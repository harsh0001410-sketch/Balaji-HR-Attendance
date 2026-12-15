import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Edit3,
  FileDown,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  analyzeEmployeeImportFile,
  buildBlankEmployeeTemplateBlob,
  EmployeeImportAnalysis,
  exportEmployeeMasterBlob,
} from '../lib/employeeMasterExcel';
import {
  formatDisplayDate,
  preserveEmployeeCode,
  validateEmployeeInput,
} from '../lib/employeeUtils';
import { toValidFirestoreId } from '../lib/firestoreSync';
import { Employee, EmployeeInput } from '../types/hr';

interface EmployeeMasterViewProps {
  employees: Employee[];
  onSaveEmployees: (next: Employee[]) => void;
  prefillNewEmployee?: { code: string; name: string } | null;
  onClearPrefill?: () => void;
}

type StatusFilter = 'all' | 'Active' | 'Inactive';
type SortField =
  | 'default'
  | 'branch'
  | 'code'
  | 'name'
  | 'designation'
  | 'joiningDate'
  | 'status';

const EMPTY_FORM: EmployeeInput = {
  code: '',
  name: '',
  joiningDate: '',
  department: '',
  designation: '',
  branch: '',
  status: 'Active',
  relievingDate: '',
  remarks: '',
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

export const EmployeeMasterView: React.FC<EmployeeMasterViewProps> = ({
  employees,
  onSaveEmployees,
  prefillNewEmployee,
  onClearPrefill,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortField, setSortField] = useState<SortField>('default');
  const [sortAsc, setSortAsc] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleteAllConfirmOpen, setDeleteAllConfirmOpen] = useState(false);
  const [importAnalysis, setImportAnalysis] = useState<EmployeeImportAnalysis | null>(null);
  const [replaceExistingOnUpload, setReplaceExistingOnUpload] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [quickForm, setQuickForm] = useState<EmployeeInput>(EMPTY_FORM);
  const [quickError, setQuickError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (prefillNewEmployee) {
      setEditingId(null);
      setForm({
        ...EMPTY_FORM,
        code: prefillNewEmployee.code,
        name: prefillNewEmployee.name,
      });
      setFormError(null);
      setModalOpen(true);
      onClearPrefill?.();
    }
  }, [prefillNewEmployee, onClearPrefill]);

  const totalCount = employees.length;
  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'Active').length,
    [employees]
  );
  const inactiveCount = totalCount - activeCount;

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = employees.filter((emp) => {
      if (statusFilter !== 'all' && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.code.toLowerCase().includes(q) ||
        emp.name.toLowerCase().includes(q) ||
        emp.branch.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q)
      );
    });

    if (sortField === 'default') return list;

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'code') {
        const na = Number(a.code);
        const nb = Number(b.code);
        if (
          !Number.isNaN(na) &&
          !Number.isNaN(nb) &&
          a.code === String(na) &&
          b.code === String(nb)
        ) {
          cmp = na - nb;
        } else {
          cmp = a.code.localeCompare(b.code);
        }
      } else if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortField === 'branch') {
        cmp = a.branch.localeCompare(b.branch);
      } else if (sortField === 'designation') {
        cmp = a.designation.localeCompare(b.designation);
      } else if (sortField === 'joiningDate') {
        cmp = (a.joiningDate || '9999-99-99').localeCompare(
          b.joiningDate || '9999-99-99'
        );
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [employees, search, statusFilter, sortField, sortAsc]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      code: emp.code,
      name: emp.name,
      joiningDate: emp.joiningDate,
      department: emp.department,
      designation: emp.designation,
      branch: emp.branch,
      status: emp.status,
      relievingDate: emp.relievingDate,
      remarks: emp.remarks,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedInput: EmployeeInput = {
      ...form,
      code: preserveEmployeeCode(form.code),
      name: form.name.trim(),
      department: form.department.trim(),
      designation: form.designation.trim(),
      branch: form.branch.trim(),
      remarks: form.remarks.trim(),
    };
    const error = validateEmployeeInput(cleanedInput, employees, editingId || undefined);
    if (error) {
      setFormError(error);
      return;
    }

    const now = new Date().toISOString();
    if (editingId) {
      const next = employees.map((emp) =>
        emp.id === editingId
          ? {
              ...emp,
              ...cleanedInput,
              updatedAt: now,
            }
          : emp
      );
      onSaveEmployees(next);
      setFeedbackBanner(`Updated employee ${cleanedInput.code} — ${cleanedInput.name}.`);
    } else {
      const newEmp: Employee = {
        id: toValidFirestoreId(`emp_${cleanedInput.code}_${Date.now().toString(36)}`, 'emp'),
        ...cleanedInput,
        createdAt: now,
        updatedAt: now,
      };
      onSaveEmployees([...employees, newEmp]);
      setFeedbackBanner(`Added new employee ${cleanedInput.code} — ${cleanedInput.name}.`);
    }
    setModalOpen(false);
  };

  const handleToggleStatus = (emp: Employee) => {
    const nextStatus: Employee['status'] = emp.status === 'Active' ? 'Inactive' : 'Active';
    const now = new Date().toISOString();
    const next = employees.map((item) =>
      item.id === emp.id ? { ...item, status: nextStatus, updatedAt: now } : item
    );
    onSaveEmployees(next);
    setFeedbackBanner(`${emp.code} (${emp.name}) marked ${nextStatus}.`);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const next = employees.filter((e) => e.id !== deleteTarget.id);
    onSaveEmployees(next);
    setFeedbackBanner(`Deleted ${deleteTarget.code} — ${deleteTarget.name} from Employee Master.`);
    setDeleteTarget(null);
  };

  const confirmDeleteAll = () => {
    const count = employees.length;
    onSaveEmployees([]);
    setDeleteAllConfirmOpen(false);
    setFeedbackBanner(`Removed all ${count} employees. Ready for fresh Excel upload.`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const analysis = await analyzeEmployeeImportFile(file, employees);
      setReplaceExistingOnUpload(false);
      setImportAnalysis(analysis);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse uploaded Excel file.');
    }
  };

  const applyImport = () => {
    if (!importAnalysis) return;
    const now = new Date().toISOString();

    if (replaceExistingOnUpload) {
      const freshList: Employee[] = [];
      for (const row of importAnalysis.rows) {
        if (row.action === 'error') continue;
        freshList.push({
          id: toValidFirestoreId(`emp_${row.input.code}_${Math.random().toString(36).slice(2, 7)}`, 'emp'),
          ...row.input,
          createdAt: now,
          updatedAt: now,
        });
      }
      onSaveEmployees(freshList);
      setImportAnalysis(null);
      setReplaceExistingOnUpload(false);
      setFeedbackBanner(
        `Replaced old records cleanly with ${freshList.length} employees from uploaded Excel.`
      );
      return;
    }

    const byCode = new Map(employees.map((e) => [e.code, e]));
    const updatedList = [...employees];

    let created = 0;
    let updated = 0;
    for (const row of importAnalysis.rows) {
      if (row.action === 'error') continue;
      const existing = byCode.get(row.input.code);
      if (existing) {
        const idx = updatedList.findIndex((e) => e.id === existing.id);
        if (idx >= 0) {
          updatedList[idx] = {
            ...existing,
            ...row.input,
            updatedAt: now,
          };
          updated++;
        }
      } else {
        const newEmp: Employee = {
          id: toValidFirestoreId(`emp_${row.input.code}_${Math.random().toString(36).slice(2, 7)}`, 'emp'),
          ...row.input,
          createdAt: now,
          updatedAt: now,
        };
        updatedList.push(newEmp);
        byCode.set(newEmp.code, newEmp);
        created++;
      }
    }

    onSaveEmployees(updatedList);
    setImportAnalysis(null);
    setFeedbackBanner(`Excel upload complete: ${created} added, ${updated} updated.`);
  };

  const handleQuickAddEmployee = () => {
    setQuickError(null);
    const cleanedInput: EmployeeInput = {
      ...quickForm,
      code: preserveEmployeeCode(quickForm.code),
      name: quickForm.name.trim(),
      department: '',
      designation: quickForm.designation.trim(),
      branch: quickForm.branch.trim(),
      relievingDate: '',
      remarks: '',
    };
    const error = validateEmployeeInput(cleanedInput, employees);
    if (error) {
      setQuickError(error);
      return;
    }

    const now = new Date().toISOString();
    const newEmp: Employee = {
      id: toValidFirestoreId(`emp_${cleanedInput.code}_${Date.now().toString(36)}`, 'emp'),
      ...cleanedInput,
      createdAt: now,
      updatedAt: now,
    };
    onSaveEmployees([...employees, newEmp]);
    setQuickForm(EMPTY_FORM);
    setFeedbackBanner(`Added new employee ${cleanedInput.code} — ${cleanedInput.name}.`);
  };

  return (
    <div className="space-y-5">
      {/* Top Action & Metrics Bar */}
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#4A192C]">
              Active Employee Master Directory
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#7D4B60] tabular-nums">
              <span>
                Total: <strong className="font-mono text-[#4A192C]">{totalCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Active: <strong className="font-mono text-emerald-700">{activeCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Inactive: <strong className="font-mono text-[#6E3B51]">{inactiveCount}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9D174D] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#831843] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Employee</span>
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
                const blob = await exportEmployeeMasterBlob(employees);
                triggerBlobDownload(blob, 'Balaji_Active_Employees.xlsx');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3 py-2 text-xs font-medium text-[#581632] transition-colors hover:bg-[#FCE7F3] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const blob = await buildBlankEmployeeTemplateBlob();
                triggerBlobDownload(blob, 'Balaji_Active_Employees_Template.xlsx');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3 py-2 text-xs font-medium text-[#581632] transition-colors hover:bg-[#FCE7F3] whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Blank Template</span>
            </button>

            <button
              type="button"
              disabled={employees.length === 0}
              onClick={() => setDeleteAllConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              title="Remove all employees before uploading a fresh Excel sheet"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete All</span>
            </button>
          </div>
        </div>

        {/* Excel Format Hint matching HR's exact columns */}
        <div className="mt-3 rounded-lg border border-[#F5E1E8] bg-[#FDF6F8] px-3.5 py-2 text-xs text-[#6E3B51]">
          Excel Columns:{' '}
          <strong className="font-mono text-[#4A192C]">BRANCHNAME</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">EMPCODE</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">FULLNAME</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">DESIGNATIONNAME</strong> ·{' '}
          <strong className="font-mono text-[#4A192C]">JOININGDATE</strong> — seedhe apni Active Employee Excel upload karein.
        </div>

        {/* Search, Segmented Status Filter, Sort */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#F5E1E8] pt-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A66982]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by EMPCODE, FULLNAME, BRANCH, DESIGNATION..."
              className="w-full rounded-lg border border-[#EBC8D6] bg-[#FFFDFD] py-2 pl-9 pr-3 text-sm text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-[#F5DCE5] bg-[#FDF2F6] p-1">
              {(['all', 'Active', 'Inactive'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-[#9D174D] text-white shadow-sm'
                      : 'text-[#6E3B51] hover:text-[#4A192C]'
                  }`}
                >
                  {st === 'all' ? 'All' : st}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value as SortField)}
                aria-label="Sort employees"
                className="rounded-lg border border-[#EBC8D6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#581632] focus:border-[#9D174D] focus:outline-none"
              >
                <option value="default">Sort: Master Order</option>
                <option value="branch">Sort: BRANCHNAME</option>
                <option value="code">Sort: EMPCODE</option>
                <option value="name">Sort: FULLNAME</option>
                <option value="designation">Sort: DESIGNATIONNAME</option>
                <option value="joiningDate">Sort: JOININGDATE</option>
                <option value="status">Sort: Status</option>
              </select>
              {sortField !== 'default' && (
                <button
                  type="button"
                  onClick={() => setSortAsc((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#EBC8D6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#581632] hover:bg-[#FDF2F6]"
                  title="Toggle sort direction"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  <span>{sortAsc ? 'Asc' : 'Desc'}</span>
                </button>
              )}
            </div>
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

      {/* Employee Master Table matching HR Active Employee Format */}
      <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="w-14 px-4 py-3">S.No</th>
                <th className="px-4 py-3">BRANCHNAME</th>
                <th className="px-4 py-3">EMPCODE</th>
                <th className="px-4 py-3">FULLNAME</th>
                <th className="px-4 py-3">DESIGNATIONNAME</th>
                <th className="px-4 py-3">JOININGDATE</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {/* Direct Inline Quick-Add Employee Row */}
              <tr className="bg-[#FFF9FB]">
                <td className="px-4 py-2.5 text-center font-mono text-xs font-semibold text-[#9D174D]">
                  +
                </td>
                <td className="px-2 py-2">
                  <input
                    type="text"
                    value={quickForm.branch}
                    onChange={(e) => setQuickForm((p) => ({ ...p, branch: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddEmployee();
                      }
                    }}
                    placeholder="Branch"
                    aria-label="Quick add branch name"
                    className="w-full min-w-[95px] rounded-md border border-[#EBC8D6] bg-white px-2.5 py-1.5 text-xs text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="text"
                    value={quickForm.code}
                    onChange={(e) => {
                      setQuickError(null);
                      setQuickForm((p) => ({ ...p, code: e.target.value }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddEmployee();
                      }
                    }}
                    placeholder="Emp Code *"
                    aria-label="Quick add employee code"
                    className="w-full min-w-[85px] rounded-md border border-[#EBC8D6] bg-white px-2.5 py-1.5 font-mono text-xs text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="text"
                    value={quickForm.name}
                    onChange={(e) => {
                      setQuickError(null);
                      setQuickForm((p) => ({ ...p, name: e.target.value }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddEmployee();
                      }
                    }}
                    placeholder="Full Name *"
                    aria-label="Quick add employee full name"
                    className="w-full min-w-[140px] rounded-md border border-[#EBC8D6] bg-white px-2.5 py-1.5 text-xs text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="text"
                    value={quickForm.designation}
                    onChange={(e) => setQuickForm((p) => ({ ...p, designation: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddEmployee();
                      }
                    }}
                    placeholder="Designation"
                    aria-label="Quick add designation"
                    className="w-full min-w-[125px] rounded-md border border-[#EBC8D6] bg-white px-2.5 py-1.5 text-xs text-[#2A1822] placeholder:text-[#A67F90] focus:border-[#9D174D] focus:outline-none"
                  />
                </td>
                <td className="px-2 py-2">
                  <input
                    type="date"
                    value={quickForm.joiningDate}
                    onChange={(e) => setQuickForm((p) => ({ ...p, joiningDate: e.target.value }))}
                    aria-label="Quick add joining date"
                    className="w-full min-w-[120px] rounded-md border border-[#EBC8D6] bg-white px-2 py-1.5 font-mono text-xs text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                </td>
                <td className="px-2 py-2">
                  <select
                    value={quickForm.status}
                    onChange={(e) =>
                      setQuickForm((p) => ({
                        ...p,
                        status: e.target.value === 'Inactive' ? 'Inactive' : 'Active',
                      }))
                    }
                    aria-label="Quick add status"
                    className="rounded-md border border-[#EBC8D6] bg-white px-2 py-1.5 text-xs text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    onClick={handleQuickAddEmployee}
                    className="inline-flex items-center gap-1 rounded-md bg-[#9D174D] px-3 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#831843] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </td>
              </tr>
              {quickError && (
                <tr className="bg-red-50">
                  <td colSpan={8} className="px-4 py-2 text-xs font-medium text-red-700">
                    {quickError}
                  </td>
                </tr>
              )}
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-[#7D4B60]">
                    No employees match your current filter. Type above or click &ldquo;Upload Excel&rdquo; to add records.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp, idx) => (
                  <tr key={emp.id} className="transition-colors hover:bg-[#FFF5F8]">
                    <td className="px-4 py-2.5 font-mono text-xs text-[#8C5B70] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6E3B51]">
                      {emp.branch || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#4A192C] tabular-nums">
                      {emp.code}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#2A1822]">
                      {emp.name}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[#6E3B51]">
                      {emp.designation || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[#6E3B51] tabular-nums">
                      {formatDisplayDate(emp.joiningDate)}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span
                        className={`font-semibold ${
                          emp.status === 'Active' ? 'text-emerald-700' : 'text-[#8C5B70]'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="rounded p-1.5 text-[#7D4B60] hover:bg-[#FCE7F3] hover:text-[#4A192C]"
                          title="Edit employee"
                          aria-label={`Edit ${emp.name}`}
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(emp)}
                          className="rounded p-1.5 text-[#7D4B60] hover:bg-[#FCE7F3] hover:text-[#4A192C]"
                          title={emp.status === 'Active' ? 'Mark Inactive' : 'Mark Active'}
                          aria-label={
                            emp.status === 'Active'
                              ? `Mark ${emp.name} Inactive`
                              : `Mark ${emp.name} Active`
                          }
                        >
                          {emp.status === 'Active' ? (
                            <UserX className="h-4 w-4 text-amber-600" />
                          ) : (
                            <UserCheck className="h-4 w-4 text-emerald-700" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(emp)}
                          className="rounded p-1.5 text-[#7D4B60] hover:bg-red-50 hover:text-red-700"
                          title="Delete employee"
                          aria-label={`Delete ${emp.name}`}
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-3">
              <h3 className="text-base font-semibold text-[#4A192C]">
                {editingId ? 'Edit Employee' : 'Add New Employee'}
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
                    BRANCHNAME
                  </label>
                  <input
                    type="text"
                    value={form.branch}
                    onChange={(e) => setForm({ ...form, branch: e.target.value })}
                    placeholder="e.g. Head Office"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    EMPCODE *
                  </label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="e.g. 007 or 69676"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 font-mono text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#581632]">
                    FULLNAME *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Full name"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    DESIGNATIONNAME
                  </label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    placeholder="e.g. Executive"
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    JOININGDATE
                  </label>
                  <input
                    type="date"
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#581632]">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as 'Active' | 'Inactive',
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#EBC8D6] bg-white px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                {form.status === 'Inactive' && (
                  <div>
                    <label className="block text-xs font-medium text-[#581632]">
                      Relieving Date
                    </label>
                    <input
                      type="date"
                      value={form.relievingDate}
                      onChange={(e) => setForm({ ...form, relievingDate: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                    />
                  </div>
                )}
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
                  {editingId ? 'Save Changes' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Safeguard Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Delete Employee Record?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              Are you sure you want to permanently remove{' '}
              <strong className="font-mono text-[#4A192C]">{deleteTarget.code}</strong> —{' '}
              <strong>{deleteTarget.name}</strong>? Marking them <strong>Inactive</strong> keeps their historical tracking.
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
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Safeguard Confirmation Modal */}
      {deleteAllConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Delete All {employees.length} Employees?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              This will clear all <strong>{employees.length}</strong> records from Employee Master so you can upload a fresh Active Employee Excel file. Your Report History will remain safe.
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

      {/* Excel Upload Preview Modal matching HR's 5 columns */}
      {importAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-[#F2D6E0] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F5E1E8] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#4A192C]">
                  Excel Upload Preview
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E3B51] tabular-nums">
                  <span>
                    Detected format:{' '}
                    <strong>
                      {importAnalysis.sourceFormat === 'hr_monthly_sheet'
                        ? 'HR Monthly Attendance Sheet'
                        : 'Active Employee Excel'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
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
                    <th className="px-3 py-2">S.No</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">BRANCHNAME</th>
                    <th className="px-3 py-2">EMPCODE</th>
                    <th className="px-3 py-2">FULLNAME</th>
                    <th className="px-3 py-2">DESIGNATIONNAME</th>
                    <th className="px-3 py-2">JOININGDATE</th>
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F7E7ED]">
                  {importAnalysis.rows.map((row, idx) => (
                    <tr
                      key={`${row.rowNumber}_${row.input.code}`}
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
                      <td className="px-3 py-2 text-[#6E3B51]">
                        {row.input.branch || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono font-medium text-[#4A192C]">
                        {row.input.code || '—'}
                      </td>
                      <td className="px-3 py-2 text-[#2A1822]">{row.input.name || '—'}</td>
                      <td className="px-3 py-2 text-[#6E3B51]">
                        {row.input.designation || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-[#6E3B51]">
                        {row.input.joiningDate || '—'}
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
                  Replace all old records ({employees.length}) with this fresh Excel list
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
