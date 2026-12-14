import React, { useState } from 'react';
import { Eye, FileSpreadsheet, Trash2 } from 'lucide-react';
import { ReportHistoryEntry } from '../types/hr';

interface HistoryViewProps {
  history: ReportHistoryEntry[];
  onInspectHistoryExceptions: (entry: ReportHistoryEntry) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onDeleteHistory: (id: string) => void;
  onGoToGenerator: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onInspectHistoryExceptions,
  onUpdateNotes,
  onDeleteHistory,
  onGoToGenerator,
}) => {
  const [deleteTarget, setDeleteTarget] = useState<ReportHistoryEntry | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  if (history.length === 0) {
    return (
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#F2D6E0] bg-[#FDF2F6] text-[#9D174D]">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-[#4A192C]">
          No Saved Monthly Reports Yet
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#7D4B60]">
          Every time you generate a monthly attendance Excel workbook, a summary and exceptions snapshot will appear here.
        </p>
        <button
          type="button"
          onClick={onGoToGenerator}
          className="mt-5 rounded-lg bg-[#9D174D] px-4 py-2 text-sm font-medium text-white hover:bg-[#831843]"
        >
          Process Monthly Attendance
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-5">
        <h2 className="text-base font-semibold text-[#4A192C]">
          Monthly Report History
        </h2>
        <p className="mt-1 text-sm text-[#7D4B60]">
          Saved generation runs, coverage metrics, and archived exception snapshots by reporting month.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="px-4 py-3">Reporting Month</th>
                <th className="px-4 py-3">Generated File</th>
                <th className="px-4 py-3 text-right">Eligible</th>
                <th className="px-4 py-3 text-right">Matched</th>
                <th className="px-4 py-3 text-right">Missing</th>
                <th className="px-4 py-3 text-right">Partial</th>
                <th className="px-4 py-3">HR Notes</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {history.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#FFF5F8]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#4A192C]">{entry.monthLabel}</div>
                    <div className="font-mono text-xs text-[#8C5B70]">
                      {new Date(entry.generatedAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs text-[#2A1822]">{entry.fileName}</div>
                    <div className="text-xs text-[#8C5B70]">
                      {entry.templateMode === 'uploaded'
                        ? 'Uploaded HR Template'
                        : 'Standard Balaji Layout'}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-[#4A192C] tabular-nums">
                    {entry.eligibleCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                    {entry.matchedCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-amber-700 tabular-nums">
                    {entry.missingCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-[#6E3B51] tabular-nums">
                    {entry.partialPunchEmployeeCount}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#6E3B51]">
                    {editingNoteId === entry.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          className="w-44 rounded border border-[#EBC8D6] px-2 py-1 text-xs focus:border-[#9D174D] focus:outline-none"
                          placeholder="Add HR remark..."
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateNotes(entry.id, noteDraft.trim());
                            setEditingNoteId(null);
                          }}
                          className="rounded bg-[#9D174D] px-2 py-1 text-xs font-medium text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(entry.id);
                          setNoteDraft(entry.notes || '');
                        }}
                        className="text-left text-[#6E3B51] hover:text-[#4A192C] hover:underline"
                      >
                        {entry.notes || 'Add note'}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectHistoryExceptions(entry)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-2.5 py-1.5 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#9D174D]" />
                        <span>Exceptions</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        className="rounded p-1.5 text-[#7D4B60] hover:bg-red-50 hover:text-red-700"
                        aria-label={`Delete ${entry.monthLabel} history`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Delete Report History Entry?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              Remove saved summary for <strong>{deleteTarget.monthLabel}</strong>? This only removes the saved log entry; it does not affect Employee Master.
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
                onClick={() => {
                  onDeleteHistory(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
