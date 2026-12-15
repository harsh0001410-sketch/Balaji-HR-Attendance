import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Download,
  Edit3,
  FileDown,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatDisplayDate } from '../lib/employeeUtils';
import { toValidFirestoreId } from '../lib/firestoreSync';
import {
  analyzeHolidayImportFile,
  buildSampleHolidayTemplateBlob,
  computeWeekdayName,
  exportHolidayListBlob,
  HOLIDAY_TYPE_OPTIONS,
  HolidayImportAnalysis,
  validateHolidayInput,
} from '../lib/holidayExcel';
import { Holiday, HolidayInput } from '../types/hr';

interface HolidaysViewProps {
  holidays: Holiday[];
  onSaveHolidays: (next: Holiday[]) => void;
}

const EMPTY_FORM: HolidayInput = {
  date: '',
  day: '',
  name: '',
  type: 'National Holiday',
};

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const HolidaysView: React.FC<HolidaysViewProps> = ({
  holidays,
  onSaveHolidays,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<HolidayInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [deleteAllConfirmOpen, setDeleteAllConfirmOpen] = useState(false);

  const [importAnalysis, setImportAnalysis] = useState<HolidayImportAnalysis | null>(null);
  const [replaceExistingOnUpload, setReplaceExistingOnUpload] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const h of holidays) {
      if (h.type) set.add(h.type);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [holidays]);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...holidays]
      .sort((a, b) => a.date.localeCompare(b.date))
      .filter((h) => {
        if (typeFilter !== 'all' && h.type !== typeFilter) return false;
        if (!q) return true;
        return (
          h.date.toLowerCase().includes(q) ||
          h.day.toLowerCase().includes(q) ||
          h.name.toLowerCase().includes(q) ||
          h.type.toLowerCase().includes(q)
        );
      });
  }, [holidays, search, typeFilter]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (h: Holiday) => {
    setEditingId(h.id);
    setForm({
      date: h.date,
      day: h.day || computeWeekdayName(h.date),
      name: h.name,
      type: h.type || 'Company Holiday',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleDateChange = (nextDate: string) => {
    const computedDay = computeWeekdayName(nextDate);
    setForm((prev) => ({
      ...prev,
      date: nextDate,
      day: computedDay || prev.day,
    }));
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: HolidayInput = {
      date: form.date.trim(),
      day: form.day.trim() || computeWeekdayName(form.date.trim()),
      name: form.name.trim(),
      type: form.type.trim() || 'Company Holiday',
    };
    const error = validateHolidayInput(cleaned, holidays, editingId || undefined);
    if (error) {
      setFormError(error);
      return;
    }

    const now = new Date().toISOString();
    if (editingId) {
      const next = holidays.map((h) =>
        h.id === editingId
          ? {
              ...h,
              ...cleaned,
              updatedAt: now,
            }
          : h
      );
      onSaveHolidays(next);
      setFeedbackBanner(`Updated holiday "${cleaned.name}" (${cleaned.date}).`);
    } else {
      const newHol: Holiday = {
        id: toValidFirestoreId(`hol_${cleaned.date}_${Date.now().toString(36)}`, 'hol'),
        ...cleaned,
        createdAt: now,
        updatedAt: now,
      };
      onSaveHolidays([...holidays, newHol]);
      setFeedbackBanner(`Added holiday "${cleaned.name}" (${cleaned.date}).`);
    }
    setModalOpen(false);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    onSaveHolidays(holidays.filter((h) => h.id !== deleteTarget.id));
    setFeedbackBanner(`Removed "${deleteTarget.name}" (${deleteTarget.date}).`);
    setDeleteTarget(null);
  };

  const confirmDeleteAll = () => {
    const count = holidays.length;
    onSaveHolidays([]);
    setDeleteAllConfirmOpen(false);
    setFeedbackBanner(`Removed all ${count} holidays. Ready for fresh Holiday Excel upload.`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const analysis = await analyzeHolidayImportFile(file, holidays);
      setReplaceExistingOnUpload(false);
      setImportAnalysis(analysis);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to parse uploaded Holiday Excel file.'
      );
    }
  };

  const applyImport = () => {
    if (!importAnalysis) return;
    const now = new Date().toISOString();

    if (replaceExistingOnUpload) {
      const freshList: Holiday[] = [];
      for (const row of importAnalysis.rows) {
        if (row.action === 'error') continue;
        freshList.push({
          id: toValidFirestoreId(
            `hol_${row.input.date}_${Math.random().toString(36).slice(2, 7)}`,
            'hol'
          ),
          ...row.input,
          createdAt: now,
          updatedAt: now,
        });
      }
      onSaveHolidays(freshList);
      setImportAnalysis(null);
      setReplaceExistingOnUpload(false);
      setFeedbackBanner(
        `Replaced holiday list cleanly with ${freshList.length} holidays from uploaded Excel.`
      );
      return;
    }

    const byDate = new Map(holidays.map((h) => [h.date, h]));
    const updatedList = [...holidays];
    let created = 0;
    let updated = 0;

    for (const row of importAnalysis.rows) {
      if (row.action === 'error') continue;
      const existing = byDate.get(row.input.date);
      if (existing) {
        const idx = updatedList.findIndex((h) => h.id === existing.id);
        if (idx >= 0) {
          updatedList[idx] = {
            ...existing,
            ...row.input,
            updatedAt: now,
          };
          updated++;
        }
      } else {
        const newHol: Holiday = {
          id: toValidFirestoreId(
            `hol_${row.input.date}_${Math.random().toString(36).slice(2, 7)}`,
            'hol'
          ),
          ...row.input,
          createdAt: now,
          updatedAt: now,
        };
        updatedList.push(newHol);
        byDate.set(newHol.date, newHol);
        created++;
      }
    }

    onSaveHolidays(updatedList);
    setImportAnalysis(null);
    setFeedbackBanner(`Holiday Excel upload complete: ${created} added, ${updated} updated.`);
  };

  return (
    <div className="space-y-5">
      {/* Top Action & Metrics Bar */}
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#4A192C]">
              Company Holiday List
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#7D4B60] tabular-nums">
              <span>
                Total Holidays:{' '}
                <strong className="font-mono text-[#4A192C]">{holidays.length}</strong>
              </span>
              {availableTypes.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Categories:{' '}
                    <strong className="font-mono text-[#4A192C]">
                      {availableTypes.length}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9D174D] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#831843] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Holiday</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#BE185D] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#9D174D] whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Excel</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={async () => {
                const blob = await buildSampleHolidayTemplateBlob();
                triggerBlobDownload(blob, 'Balaji_Holiday_List_Sample.xlsx');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3 py-2 text-xs font-medium text-[#581632] transition-colors hover:bg-[#FCE7F3] whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5 text-[#9D174D]" />
              <span>Sample Excel</span>
            </button>

            <button
              type="button"
              disabled={holidays.length === 0}
              onClick={async () => {
                const blob = await exportHolidayListBlob(sortedAndFiltered);
                triggerBlobDownload(blob, 'Balaji_Holiday_List.xlsx');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3 py-2 text-xs font-medium text-[#581632] transition-colors hover:bg-[#FCE7F3] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              disabled={holidays.length === 0}
              onClick={() => setDeleteAllConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete All</span>
            </button>
          </div>
        </div>

        {/* Excel Format Hint matching exact requested columns */}
        <div className="mt-3 rounded-lg border border-[#F5E1E8] bg-[#FDF6F8] px-3.5 py-2 text-xs text-[#6E3B51]">
          Excel Columns:{' '}
          <strong className="font-mono text-[#4A192C]">S.No.</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">Date</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">Day</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">Holiday Name</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">Type</strong> — Download Sample Excel ya seedhe apni Holiday List upload karein.
        </div>

        {/* Search & Type Filter */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#F5E1E8] pt-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A66982]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Date, Day, Holiday Name, or Type..."
              className="w-full rounded-lg border border-[#EBC8D6] bg-[#FFFDFD] py-2 pl-9 pr-3 text-sm text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by holiday type"
              className="rounded-lg border border-[#EBC8D6] bg-white px-3 py-2 text-xs font-medium text-[#581632] focus:border-[#9D174D] focus:outline-none"
            >
              <option value="all">All Types</option>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {feedbackBanner && (
        <div className="flex items-center justify-between rounded-xl border border-pink-200 bg-[#FCEBF1] px-4 py-3 text-sm text-[#581632]">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-[#8C4A64] hover:text-[#4A192C]"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {importError && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-red-700 hover:text-red-900"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Holiday Table with Exact 5 Columns */}
      <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="w-16 px-4 py-3">S.No.</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Day</th>
                <th className="px-4 py-3">Holiday Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {sortedAndFiltered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-[#F2D6E0] bg-[#FDF2F6] text-[#9D174D]">
                      <CalendarDays className="h-5 w-5" />
                    </div>
                    <div className="mt-3 text-sm font-medium text-[#4A192C]">
                      No Holidays Added Yet
                    </div>
                    <p className="mt-1 text-xs text-[#7D4B60]">
                      Download the Sample Excel template, fill your company holidays, and click Upload Excel.
                    </p>
                  </td>
                </tr>
              ) : (
                sortedAndFiltered.map((hol, idx) => (
                  <tr key={hol.id} className="transition-colors hover:bg-[#FFF5F8]">
                    <td className="px-4 py-2.5 font-mono text-xs text-[#8C5B70] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#4A192C] tabular-nums">
                      {formatDisplayDate(hol.date)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6E3B51]">
                      {hol.day || computeWeekdayName(hol.date)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#2A1822]">
                      {hol.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className="inline-block rounded-md border border-[#F2D6E0] bg-[#FDF6F8] px-2 py-0.5 font-medium text-[#581632]">
                        {hol.type || 'Company Holiday'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(hol)}
                          className="rounded p-1.5 text-[#7D4B60] hover:bg-[#FCE7F3] hover:text-[#4A192C]"
                          title="Edit holiday"
                          aria-label={`Edit ${hol.name}`}
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(hol)}
                          className="rounded p-1.5 text-[#7D4B60] hover:bg-red-50 hover:text-red-700"
                          title="Delete holiday"
                          aria-label={`Delete ${hol.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Holiday Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-3">
              <h3 className="text-base font-semibold text-[#4A192C]">
                {editingId ? 'Edit Holiday' : 'Add New Holiday'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#8C5B70] hover:text-[#4A192C]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    Date *
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    Day
                  </label>
                  <input
                    type="text"
                    value={form.day}
                    onChange={(e) => setForm({ ...form, day: e.target.value })}
                    placeholder="Auto from Date"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#581632]">
                    Holiday Name *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Republic Day, Diwali, Holi"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#581632]">
                    Type
                  </label>
                  <input
                    list="holiday-type-suggestions"
                    type="text"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    placeholder="e.g. National Holiday, Festival Holiday"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                  <datalist id="holiday-type-suggestions">
                    {HOLIDAY_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#F5E1E8] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#EBC8D6] bg-white px-4 py-2 text-sm font-medium text-[#581632] hover:bg-[#FDF2F6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#9D174D] px-4 py-2 text-sm font-medium text-white hover:bg-[#831843]"
                >
                  {editingId ? 'Save Changes' : 'Add Holiday'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Single Holiday Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Delete Holiday?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              Remove <strong>{deleteTarget.name}</strong> ({formatDisplayDate(deleteTarget.date)}) from the Holiday List?
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#EBC8D6] bg-white px-4 py-2 text-sm font-medium text-[#581632] hover:bg-[#FDF2F6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete Holiday
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Holidays Modal */}
      {deleteAllConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Delete All {holidays.length} Holidays?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              This will clear all saved holidays so you can upload a fresh Holiday List Excel file.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteAllConfirmOpen(false)}
                className="rounded-lg border border-[#EBC8D6] bg-white px-4 py-2 text-sm font-medium text-[#581632] hover:bg-[#FDF2F6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteAll}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Yes, Delete All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Upload Preview Modal */}
      {importAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-[#F2D6E0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F5E1E8] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#4A192C]">
                  Holiday Excel Upload Preview
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E3B51] tabular-nums">
                  <span className="text-emerald-700">
                    New: <strong className="font-mono">{importAnalysis.validCreates}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#4A192C]">
                    Updates: <strong className="font-mono">{importAnalysis.validUpdates}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={importAnalysis.errorCount > 0 ? 'text-red-700' : 'text-[#8C5B70]'}>
                    Errors: <strong className="font-mono">{importAnalysis.errorCount}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportAnalysis(null)}
                className="rounded p-1 text-[#8C5B70] hover:text-[#4A192C]"
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-6">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] font-semibold text-[#6E3B51]">
                    <th className="px-3 py-2">S.No.</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Day</th>
                    <th className="px-3 py-2">Holiday Name</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F7E7ED]">
                  {importAnalysis.rows.map((row, idx) => (
                    <tr
                      key={`${row.rowNumber}_${row.input.date}_${idx}`}
                      className={row.action === 'error' ? 'bg-red-50/60' : ''}
                    >
                      <td className="px-3 py-2 font-mono text-[#8C5B70]">{idx + 1}</td>
                      <td className="px-3 py-2 font-semibold">
                        {row.action === 'create' && (
                          <span className="text-emerald-700">Add</span>
                        )}
                        {row.action === 'update' && (
                          <span className="text-[#9D174D]">Update</span>
                        )}
                        {row.action === 'error' && (
                          <span className="text-red-700">Skip (Error)</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#4A192C]">
                        {row.input.date || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#6E3B51]">
                        {row.input.day || '—'}
                      </td>
                      <td className="px-3 py-2 font-medium text-[#2A1822]">
                        {row.input.name || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#6E3B51]">
                        {row.input.type || '—'}
                      </td>
                      <td className="px-3 py-2 text-red-700">{row.errorMessage || 'Valid'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#F5E1E8] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#581632]">
                <input
                  type="checkbox"
                  checked={replaceExistingOnUpload}
                  onChange={(e) => setReplaceExistingOnUpload(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DFB0C3] text-[#9D174D] focus:ring-[#9D174D]"
                />
                <span>
                  Replace all old holidays ({holidays.length}) with this uploaded Excel list
                </span>
              </label>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportAnalysis(null)}
                  className="rounded-lg border border-[#EBC8D6] bg-white px-4 py-2 text-sm font-medium text-[#581632] hover:bg-[#FDF2F6]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importAnalysis.validCreates + importAnalysis.validUpdates === 0}
                  onClick={applyImport}
                  className="rounded-lg bg-[#9D174D] px-4 py-2 text-sm font-medium text-white hover:bg-[#831843] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {replaceExistingOnUpload
                    ? `Replace All & Upload (${importAnalysis.validCreates + importAnalysis.validUpdates})`
                    : `Confirm Upload (${importAnalysis.validCreates + importAnalysis.validUpdates})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
