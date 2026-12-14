import React, { useState } from 'react';
import { AlertTriangle, Plus, Users } from 'lucide-react';
import {
  AttendanceExceptionsSnapshot,
  GeneratedReportResult,
  ReportHistoryEntry,
} from '../types/hr';

interface ExceptionsViewProps {
  activeReport: GeneratedReportResult | null;
  inspectedHistory: ReportHistoryEntry | null;
  onAddMissingCodeToMaster: (code: string, name: string) => void;
  onGoToAttendance: () => void;
}

type ExceptionTab = 'missing' | 'partial' | 'unmatched' | 'duplicates';

export const ExceptionsView: React.FC<ExceptionsViewProps> = ({
  activeReport,
  inspectedHistory,
  onAddMissingCodeToMaster,
  onGoToAttendance,
}) => {
  const [tab, setTab] = useState<ExceptionTab>('missing');
  const [onlyWithPunches, setOnlyWithPunches] = useState(true);

  const sourceMonthLabel = inspectedHistory
    ? inspectedHistory.monthLabel
    : activeReport?.monthLabel ?? null;

  const snapshot: AttendanceExceptionsSnapshot | null = inspectedHistory
    ? inspectedHistory.exceptionsSnapshot
    : activeReport?.exceptions ?? null;

  if (!snapshot || !sourceMonthLabel) {
    return (
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#F2D6E0] bg-[#FDF2F6] text-amber-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-[#4A192C]">
          No Attendance Exceptions to Review
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-[#7D4B60]">
          Run Monthly Attendance generation first, or select an archived run from Report History to review missing punches and unmatched biometric codes.
        </p>
        <button
          type="button"
          onClick={onGoToAttendance}
          className="mt-5 rounded-lg bg-[#9D174D] px-4 py-2 text-sm font-medium text-white hover:bg-[#831843]"
        >
          Go to Monthly Attendance
        </button>
      </div>
    );
  }

  const unmatchedList = onlyWithPunches
    ? snapshot.unmatchedBiometric.filter(
        (u) => u.inPunchCount > 0 || u.outPunchCount > 0
      )
    : snapshot.unmatchedBiometric;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#F2D6E0] bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#4A192C]">
              Exceptions &amp; Missing Punches — {sourceMonthLabel}
            </h2>
            <p className="mt-1 text-xs text-[#7D4B60]">
              Employees missing from biometric remain in the Excel report with blank daily cells (never auto-marked Absent).
            </p>
          </div>
          <div className="text-xs text-[#8C5B70]">
            {inspectedHistory ? 'Archived snapshot view' : 'Live session run'}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1 rounded-lg bg-[#FDF2F6] p-1 border border-[#F5DCE5]">
          <button
            type="button"
            onClick={() => setTab('missing')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'missing'
                ? 'bg-[#9D174D] text-white shadow-sm'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            Missing in Biometric ({snapshot.missingInBiometric.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('partial')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'partial'
                ? 'bg-[#9D174D] text-white shadow-sm'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            Partial Punches ({snapshot.partialPunches.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('unmatched')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'unmatched'
                ? 'bg-[#9D174D] text-white shadow-sm'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            Unmatched Biometric ({snapshot.unmatchedBiometric.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('duplicates')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'duplicates'
                ? 'bg-[#9D174D] text-white shadow-sm'
                : 'text-[#6E3B51] hover:text-[#4A192C]'
            }`}
          >
            Duplicate Bio Codes ({snapshot.duplicateBiometric.length})
          </button>
        </div>
      </div>

      {tab === 'missing' && (
        <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="px-4 py-3">Emp. Code</th>
                <th className="px-4 py-3">Employee Name</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Reason / Observation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {snapshot.missingInBiometric.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#7D4B60]">
                    All eligible employees had biometric records for {sourceMonthLabel}.
                  </td>
                </tr>
              ) : (
                snapshot.missingInBiometric.map((item) => (
                  <tr key={item.code} className="hover:bg-[#FFF5F8]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#4A192C]">
                      {item.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#2A1822]">{item.name}</td>
                    <td className="px-4 py-3 text-xs text-[#6E3B51]">
                      {item.designation || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-amber-800">{item.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'partial' && (
        <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="px-4 py-3">Emp. Code</th>
                <th className="px-4 py-3">Employee Name</th>
                <th className="px-4 py-3">Count</th>
                <th className="px-4 py-3">Days with Missing In or Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {snapshot.partialPunches.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#7D4B60]">
                    No single/partial punch days detected.
                  </td>
                </tr>
              ) : (
                snapshot.partialPunches.map((emp) => (
                  <tr key={emp.employeeCode} className="hover:bg-[#FFF5F8]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#4A192C] align-top">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#2A1822] align-top">
                      {emp.employeeName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-amber-700 align-top tabular-nums">
                      {emp.days.length}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6E3B51]">
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {emp.days.map((d) => (
                          <span key={d.day} className="font-mono">
                            Day {d.day}:{' '}
                            <span className="text-amber-800">
                              {d.issue} ({d.inTime || d.outTime})
                            </span>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'unmatched' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-[#F2D6E0] bg-white px-4 py-3">
            <div className="text-xs text-[#6E3B51]">
              Codes found in biometric report that are not in the eligible Employee Master list for {sourceMonthLabel}.
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[#581632]">
              <input
                type="checkbox"
                checked={onlyWithPunches}
                onChange={(e) => setOnlyWithPunches(e.target.checked)}
                className="rounded border-[#DFB0C3] accent-[#9D174D]"
              />
              <span>Only show codes with punches (&gt; 0)</span>
            </label>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                  <th className="px-4 py-3">Bio Code</th>
                  <th className="px-4 py-3">Biometric Name</th>
                  <th className="px-4 py-3 text-right">In Punches</th>
                  <th className="px-4 py-3 text-right">Out Punches</th>
                  <th className="px-4 py-3">Master Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F7E7ED]">
                {unmatchedList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#7D4B60]">
                      No unmatched biometric codes under this filter.
                    </td>
                  </tr>
                ) : (
                  unmatchedList.map((u) => (
                    <tr key={u.code} className="hover:bg-[#FFF5F8]">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#4A192C]">
                        {u.code}
                      </td>
                      <td className="px-4 py-2.5 text-[#2A1822]">{u.name || '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        {u.inPunchCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        {u.outPunchCount}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#6E3B51]">
                        {u.inMasterAsExcluded
                          ? u.excludedReason || 'Excluded from this month'
                          : 'Not in Employee Master'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!u.inMasterAsExcluded ? (
                          <button
                            type="button"
                            onClick={() => onAddMissingCodeToMaster(u.code, u.name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-2.5 py-1.5 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] whitespace-nowrap"
                          >
                            <Plus className="h-3.5 w-3.5 text-[#9D174D]" />
                            <span>Add to Master</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-[#9E6E82]">
                            <Users className="h-3.5 w-3.5" />
                            <span>In Master</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'duplicates' && (
        <div className="overflow-hidden rounded-xl border border-[#F2D6E0] bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] text-xs font-semibold text-[#6E3B51]">
                <th className="px-4 py-3">Biometric Code</th>
                <th className="px-4 py-3">Occurrences</th>
                <th className="px-4 py-3">Names Found</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {snapshot.duplicateBiometric.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-sm text-[#7D4B60]">
                    No duplicate employee blocks found in biometric dump.
                  </td>
                </tr>
              ) : (
                snapshot.duplicateBiometric.map((d) => (
                  <tr key={d.code} className="hover:bg-[#FFF5F8]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#4A192C]">
                      {d.code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-amber-700 tabular-nums">
                      {d.occurrences} blocks
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6E3B51]">
                      {d.names.join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
