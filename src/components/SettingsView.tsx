import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { ATTENDANCE_POLICY_RULES } from '../data/seedEmployees';
import {
  ADMIN_EMAIL,
  listAuthorizedUsers,
  removeAuthorizedUser,
  upsertAuthorizedUser,
} from '../lib/firestoreSync';
import {
  createWorkspaceBackupBlob,
  parseWorkspaceBackupJson,
  WorkspaceBackupPayload,
} from '../lib/storage';
import {
  AppSettings,
  AuthorizedUser,
  Employee,
  Holiday,
  ReportHistoryEntry,
} from '../types/hr';

export type CloudSyncState = 'idle' | 'loading' | 'syncing' | 'synced' | 'error';

interface SettingsViewProps {
  employees: Employee[];
  holidays: Holiday[];
  history: ReportHistoryEntry[];
  settings: AppSettings;
  userUid: string;
  userEmail: string;
  isAdmin: boolean;
  syncState: CloudSyncState;
  syncError: string | null;
  lastSyncedAt: string | null;
  onSyncNow: () => void;
  onSignOut: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onRestoreBackup: (payload: WorkspaceBackupPayload) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  employees,
  holidays,
  history,
  settings,
  userUid,
  userEmail,
  isAdmin,
  syncState,
  syncError,
  lastSyncedAt,
  onSyncNow,
  onSignOut,
  onSaveSettings,
  onRestoreBackup,
}) => {
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkspaceBackupPayload | null>(null);

  // Admin-managed 2-3 user allowlist state
  const [teamUsers, setTeamUsers] = useState<AuthorizedUser[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [savingUser, setSavingUser] = useState(false);
  const [copiedAppLink, setCopiedAppLink] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCompanyName(settings.companyName);
  }, [settings.companyName]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    setLoadingTeam(true);
    listAuthorizedUsers()
      .then((users) => {
        if (!cancelled) setTeamUsers(users);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load authorized users.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTeam(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const handleAddTeamUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setSavingUser(true);
    try {
      const saved = await upsertAuthorizedUser(userUid, {
        email: newEmail,
        displayName: newDisplayName,
        active: true,
      });
      setTeamUsers((prev) => {
        const idx = prev.findIndex((u) => u.id === saved.id);
        if (idx >= 0) {
          return prev.map((u) => (u.id === saved.id ? saved : u));
        }
        return [...prev, saved];
      });
      setNewEmail('');
      setNewDisplayName('');
      setFeedback(`Granted HR workspace access to ${saved.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add authorized user.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleTeamUser = async (member: AuthorizedUser) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const updated = await upsertAuthorizedUser(userUid, {
        email: member.email,
        displayName: member.displayName,
        active: !member.active,
        existingCreatedAt: member.createdAt,
      });
      setTeamUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(
        `${member.email} access ${updated.active ? 'enabled' : 'paused'}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update user access.');
    }
  };

  const handleRemoveTeamUser = async (member: AuthorizedUser) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await removeAuthorizedUser(member.email);
      setTeamUsers((prev) => prev.filter((u) => u.id !== member.id));
      setFeedback(`Removed ${member.email} from authorized HR users.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove user.');
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedAppLink(true);
      setTimeout(() => setCopiedAppLink(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveWorkspaceTitle = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onSaveSettings({
      companyName: companyName.trim() || 'Balaji HR Attendance Management',
    });
    setFeedback('Workspace settings saved.');
  };

  const handleDownloadJsonBackup = () => {
    const blob = createWorkspaceBackupBlob(employees, history, settings, holidays);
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

      {/* Signed-in Google Account & Cloud Firestore Sync */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#4A192C]">
              Signed-In Account &amp; Cloud Firestore Sync
            </h2>
            <p className="mt-1 text-sm text-[#7D4B60]">
              Signed in as <strong className="font-mono text-[#4A192C]">{userEmail}</strong> ({isAdmin ? 'Admin' : 'Authorized HR Member'}). Shared Balaji HR data syncs automatically in batches with offline browser caching.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#6E3B51]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Cloud className="h-3.5 w-3.5 text-[#9D174D]" />
                {syncState === 'syncing' || syncState === 'loading'
                  ? 'Syncing with Cloud Firestore...'
                  : syncState === 'error'
                  ? 'Cloud sync paused (saved locally)'
                  : lastSyncedAt
                  ? `Cloud synced (${new Date(lastSyncedAt).toLocaleTimeString('en-IN')})`
                  : 'Connected to Cloud Firestore'}
              </span>
            </div>
            {syncError && (
              <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {syncError}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncState === 'syncing' || syncState === 'loading'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3.5 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#9D174D] ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
              <span>Sync Now</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>

      {/* Admin-Managed Authorized HR Users (2-3 PC Access Control) */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-[#F5E1E8] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#9D174D]" />
              <h2 className="text-base font-semibold text-[#4A192C]">
                Authorized HR Users (2–3 PC Access Control)
              </h2>
            </div>
            <p className="mt-1 text-sm text-[#7D4B60]">
              Only the Admin and active allowlisted Google or Company Email accounts below can sign in, install on their PC, and share this HR workspace.
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3.5 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] shrink-0 whitespace-nowrap"
          >
            {copiedAppLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>App Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#9D174D]" />
                <span>Copy App Link for Team PCs</span>
              </>
            )}
          </button>
        </div>

        {isAdmin ? (
          <>
            <form
              onSubmit={handleAddTeamUser}
              className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#581632]">
                  Team Member Email (Gmail or Company) *
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. sourcing@balajisecurityservices.com"
                  className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                />
              </div>
              <div className="sm:w-56">
                <label className="block text-xs font-medium text-[#581632]">
                  Name / PC Label
                </label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="e.g. HR Laptop 2"
                  className="mt-1 w-full rounded-lg border border-[#EBC8D6] px-3 py-2 text-sm text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingUser}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#831843] disabled:opacity-60 whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{savingUser ? 'Adding...' : 'Grant Access'}</span>
              </button>
            </form>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] font-semibold text-[#6E3B51]">
                    <th className="px-3 py-2.5">Authorized Email</th>
                    <th className="px-3 py-2.5">Name / PC Label</th>
                    <th className="px-3 py-2.5">Role</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F7E7ED]">
                  <tr className="bg-[#FFF9FB]">
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#4A192C]">
                      {ADMIN_EMAIL}
                    </td>
                    <td className="px-3 py-2.5 text-[#6E3B51]">Primary Owner PC</td>
                    <td className="px-3 py-2.5 font-medium text-[#9D174D]">Admin</td>
                    <td className="px-3 py-2.5 font-semibold text-emerald-700">
                      Always Active
                    </td>
                    <td className="px-3 py-2.5 text-right text-[#8C5B70]">Protected</td>
                  </tr>
                  {loadingTeam ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-[#7D4B60]">
                        Loading team access list...
                      </td>
                    </tr>
                  ) : teamUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-[#7D4B60]">
                        No additional HR emails added yet. Add 1–2 team Gmail or company emails above to share this workspace.
                      </td>
                    </tr>
                  ) : (
                    teamUsers.map((member) => (
                      <tr key={member.id} className="hover:bg-[#FFF5F8]">
                        <td className="px-3 py-2.5 font-mono text-[#2A1822]">
                          {member.email}
                        </td>
                        <td className="px-3 py-2.5 text-[#6E3B51]">
                          {member.displayName || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-[#581632]">HR Team</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              member.active ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {member.active ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleTeamUser(member)}
                              className="rounded border border-[#EBC8D6] bg-white px-2.5 py-1 text-[11px] font-medium text-[#581632] hover:bg-[#FCE7F3]"
                            >
                              {member.active ? 'Pause' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveTeamUser(member)}
                              className="rounded p-1 text-[#7D4B60] hover:bg-red-50 hover:text-red-700"
                              title={`Remove ${member.email}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="mt-4 rounded-lg border border-[#F5E1E8] bg-[#FDF6F8] px-4 py-3 text-xs text-[#581632]">
            Your account (<strong className="font-mono">{userEmail}</strong>) is authorized as an HR Team Member. Only the workspace Admin (<strong className="font-mono">{ADMIN_EMAIL}</strong>) can add or revoke team emails.
          </div>
        )}
      </section>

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
          Export your full Employee Master ({employees.length} records), Holiday List ({holidays.length} holidays), Report History ({history.length} runs), and workspace settings as a portable JSON file for safe backup or moving across PCs.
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
              employees,{' '}
              <strong className="font-mono">{pendingBackup.holidays?.length ?? 0}</strong>{' '}
              holidays, and{' '}
              <strong className="font-mono">{pendingBackup.history.length}</strong> report
              history entries. Restoring will replace your current local Employee Master, Holiday List, and History.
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
                    `Restored ${pendingBackup.employees.length} employees, ${pendingBackup.holidays?.length ?? 0} holidays, and ${pendingBackup.history.length} history entries.`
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
