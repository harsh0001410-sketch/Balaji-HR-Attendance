import React, { useRef, useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import { ATTENDANCE_POLICY_RULES } from '../data/seedEmployees';
import {
  createWorkspaceBackupBlob,
  parseWorkspaceBackupJson,
  WorkspaceBackupPayload,
} from '../lib/storage';
import { AppSettings, Employee, ReportHistoryEntry } from '../types/hr';

interface SettingsViewProps {
  employees: Employee[];
  history: ReportHistoryEntry[];
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onRestoreBackup: (payload: WorkspaceBackupPayload) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  employees,
  history,
  settings,
  onSaveSettings,
  onRestoreBackup,
}) => {
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkspaceBackupPayload | null>(null);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveWorkspaceTitle = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onSaveSettings({
      companyName: companyName.trim() || 'Balaji HR Attendance Management',
    });
    setFeedback('Workspace settings saved.');
  };

  const handleDownloadJsonBackup = () => {
    const blob = createWorkspaceBackupBlob(employees, history, settings);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Balaji_HR_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const text = await file.text();
      const payload = parseWorkspaceBackupJson(text);
      setPendingBackup(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON backup file.');
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-pink-200 bg-[#FCEBF1] px-4 py-3 text-sm text-[#581632]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Workspace Settings */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <h2 className="text-base font-semibold text-[#4A192C]">
          Workspace Settings
        </h2>
        <p className="mt-1 text-sm text-[#7D4B60]">
          Customize the company title shown in the sidebar and exported workspace backups.
        </p>

        <form onSubmit={handleSaveWorkspaceTitle} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 max-w-md">
            <label className="block text-xs font-medium text-[#581632]">
              Company / Workspace Title
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#831843]"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Title</span>
          </button>
        </form>
      </section>

      {/* Backup & Restore */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <h2 className="text-base font-semibold text-[#4A192C]">
          JSON Master Backup &amp; Restore
        </h2>
        <p className="mt-1 text-sm text-[#7D4B60]">
          Export your full Employee Master ({employees.length} records), Report History ({history.length} runs), and workspace settings as a portable JSON file for safe backup or moving across PCs.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#831843]"
          >
            <Download className="h-4 w-4" />
            <span>Download Full Backup (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-4 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3]"
          >
            <Upload className="h-4 w-4 text-[#9D174D]" />
            <span>Restore from Backup (.json)</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json"
            onChange={handleRestoreFileChange}
            className="hidden"
          />
        </div>
      </section>

      {/* HR Attendance Policy Reference (Non-Active Documentation) */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <div className="border-b border-[#F5E1E8] pb-4">
          <h2 className="text-base font-semibold text-[#4A192C]">
            Balaji HR Attendance Rules Reference (Manual HR Entry Only)
          </h2>
          <p className="mt-1 text-sm text-[#7D4B60]">
            Documented policy criteria for HR reference. Optional Auto-fill marks P, W/o, No Punch, Only In, Only Out and highlights Late/Early days in yellow for manual LC, EG, SHL, or HD entry.
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] font-semibold text-[#6E3B51]">
                <th className="px-3 py-2.5">Rule Parameter</th>
                <th className="px-3 py-2.5">Policy Criteria</th>
                <th className="px-3 py-2.5">HR Handling Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E7ED]">
              {ATTENDANCE_POLICY_RULES.map((item) => (
                <tr key={item.parameter} className="hover:bg-[#FFF5F8]">
                  <td className="px-3 py-2.5 font-semibold text-[#4A192C]">
                    {item.parameter}
                  </td>
                  <td className="px-3 py-2.5 text-[#2A1822]">{item.rule}</td>
                  <td className="px-3 py-2.5 text-[#7D4B60]">{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Restore Backup Confirmation Modal */}
      {pendingBackup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Restore Workspace Backup?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              This backup from{' '}
              <strong>
                {new Date(pendingBackup.exportedAt).toLocaleString('en-IN')}
              </strong>{' '}
              contains <strong className="font-mono">{pendingBackup.employees.length}</strong>{' '}
              employees and{' '}
              <strong className="font-mono">{pendingBackup.history.length}</strong> report
              history entries. Restoring will replace your current local Employee Master and History.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                className="rounded-lg border border-[#EBC8D6] bg-white px-4 py-2 text-sm font-medium text-[#581632] hover:bg-[#FDF2F6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRestoreBackup(pendingBackup);
                  setPendingBackup(null);
                  setFeedback(
                    `Restored ${pendingBackup.employees.length} employees and ${pendingBackup.history.length} history entries.`
                  );
                }}
                className="rounded-lg bg-[#9D174D] px-4 py-2 text-sm font-medium text-white hover:bg-[#831843]"
              >
                Confirm Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
