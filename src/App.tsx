import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  Cloud,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorDown,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AccessDeniedView } from './components/AccessDeniedView';
import { AuthLoginView } from './components/AuthLoginView';
import { BalajiLogo } from './components/BalajiLogo';
import { DashboardView } from './components/DashboardView';
import { EmployeeMasterView } from './components/EmployeeMasterView';
import { ExceptionsView } from './components/ExceptionsView';
import { HistoryView } from './components/HistoryView';
import { HolidaysView } from './components/HolidaysView';
import { InstallAppView } from './components/InstallAppView';
import { MonthlyAttendanceView } from './components/MonthlyAttendanceView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { CloudSyncState, SettingsView } from './components/SettingsView';
import { VerifyEmailView } from './components/VerifyEmailView';
import { auth, signOutUser } from './lib/firebase';
import {
  buildSyncedSnapshot,
  checkUserAuthorization,
  commitWorkspaceBatchDiff,
  loadWorkspaceFromFirestore,
  normalizeEmployeeIds,
  normalizeHistoryIds,
  normalizeHolidayIds,
  SyncedWorkspaceSnapshot,
  toValidFirestoreId,
} from './lib/firestoreSync';
import {
  DEFAULT_SETTINGS,
  loadEmployeesFromLocal,
  loadHistoryFromLocal,
  loadHolidaysFromLocal,
  loadSettingsFromLocal,
  saveEmployeesToLocal,
  saveHistoryToLocal,
  saveHolidaysToLocal,
  saveSettingsToLocal,
  WorkspaceBackupPayload,
} from './lib/storage';
import {
  AppSettings,
  Employee,
  GeneratedReportResult,
  Holiday,
  NavSection,
  ReportHistoryEntry,
} from './types/hr';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'employees', label: 'Employee Master', icon: Users },
  { id: 'holidays', label: 'Holiday List', icon: CalendarDays },
  { id: 'attendance', label: 'Monthly Attendance', icon: FileSpreadsheet },
  { id: 'exceptions', label: 'Exceptions', icon: AlertTriangle },
  { id: 'history', label: 'Report History', icon: History },
  { id: 'settings', label: 'Settings & Backup', icon: Settings },
  { id: 'install', label: 'Install App', icon: MonitorDown },
];

const SYNC_DEBOUNCE_MS = 1200;

function extractReadableSyncError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(msg) as { error?: string; operationType?: string; path?: string };
    if (parsed && parsed.error) {
      return `${parsed.error} (${parsed.operationType || 'sync'} on ${parsed.path || 'cloud'})`;
    }
  } catch {
    // not JSON
  }
  return msg;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [checkingAccess, setCheckingAccess] = useState(false);
  const [accessCheckedUid, setAccessCheckedUid] = useState<string | null>(null);
  const [accessRole, setAccessRole] = useState<'admin' | 'hr' | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [cloudLoadedUid, setCloudLoadedUid] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [employees, setEmployees] = useState<Employee[]>(() =>
    normalizeEmployeeIds(loadEmployeesFromLocal())
  );
  const [holidays, setHolidays] = useState<Holiday[]>(() =>
    normalizeHolidayIds(loadHolidaysFromLocal())
  );
  const [history, setHistory] = useState<ReportHistoryEntry[]>(() =>
    normalizeHistoryIds(loadHistoryFromLocal())
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    loadSettingsFromLocal()
  );

  const [activeReport, setActiveReport] = useState<GeneratedReportResult | null>(
    null
  );
  const [inspectedHistory, setInspectedHistory] =
    useState<ReportHistoryEntry | null>(null);
  const [prefillNewEmployee, setPrefillNewEmployee] = useState<{
    code: string;
    name: string;
  } | null>(null);

  const lastSyncedSnapshotRef = useRef<SyncedWorkspaceSnapshot | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef({ employees, holidays, history, settings });
  latestStateRef.current = { employees, holidays, history, settings };

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (!nextUser) {
        setUser(null);
        setEmailVerified(false);
        setAccessCheckedUid(null);
        setAccessRole(null);
        setAccessError(null);
        setCloudLoadedUid(null);
        lastSyncedSnapshotRef.current = null;
        setSyncState('idle');
        setSyncError(null);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      setUser(nextUser);
      setEmailVerified(Boolean(nextUser.emailVerified));
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const verifyUserAccess = useCallback(async (currentUser: User) => {
    setCheckingAccess(true);
    setAccessError(null);
    try {
      const result = await checkUserAuthorization(currentUser.email || '');
      setAccessRole(result.authorized ? result.role : null);
      setAccessCheckedUid(currentUser.uid);
    } catch (err) {
      setAccessRole(null);
      setAccessCheckedUid(currentUser.uid);
      setAccessError(extractReadableSyncError(err));
    } finally {
      setCheckingAccess(false);
    }
  }, []);

  // Verify user against Admin + authorized_users allowlist
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    if (accessCheckedUid === user.uid) return;
    void verifyUserAccess(user);
  }, [authReady, user, emailVerified, accessCheckedUid, verifyUserAccess]);

  const loadOrSeedCloudWorkspace = useCallback(
    async (uid: string, role: 'admin' | 'hr') => {
      setSyncState('loading');
      setSyncError(null);

      try {
        const cloud = await loadWorkspaceFromFirestore();

        if (cloud.hasCloudWorkspace) {
          const nextEmployees = normalizeEmployeeIds(cloud.employees);
          const nextHolidays = normalizeHolidayIds(cloud.holidays);
          const nextHistory = normalizeHistoryIds(cloud.history);
          const nextSettings = cloud.settings || DEFAULT_SETTINGS;

          setEmployees(nextEmployees);
          saveEmployeesToLocal(nextEmployees);

          setHolidays(nextHolidays);
          saveHolidaysToLocal(nextHolidays);

          setHistory(nextHistory);
          saveHistoryToLocal(nextHistory);

          setSettings(nextSettings);
          saveSettingsToLocal(nextSettings);

          lastSyncedSnapshotRef.current = buildSyncedSnapshot(
            nextEmployees,
            nextHolidays,
            nextHistory,
            nextSettings.companyName
          );
        } else if (role === 'admin') {
          // Shared cloud workspace is empty on first Admin setup: upload local data once
          const localEmployees = normalizeEmployeeIds(loadEmployeesFromLocal());
          const localHolidays = normalizeHolidayIds(loadHolidaysFromLocal());
          const localHistory = normalizeHistoryIds(loadHistoryFromLocal());
          const localSettings = loadSettingsFromLocal();

          setEmployees(localEmployees);
          saveEmployeesToLocal(localEmployees);

          setHolidays(localHolidays);
          saveHolidaysToLocal(localHolidays);

          setHistory(localHistory);
          saveHistoryToLocal(localHistory);

          setSettings(localSettings);
          saveSettingsToLocal(localSettings);

          const emptyBaseline = buildSyncedSnapshot([], [], [], null);
          const nextSnapshot = await commitWorkspaceBatchDiff(
            uid,
            {
              employees: localEmployees,
              holidays: localHolidays,
              history: localHistory,
              settings: localSettings,
            },
            emptyBaseline
          );
          lastSyncedSnapshotRef.current = nextSnapshot;
        } else {
          // HR member opened before Admin initialized cloud: start with empty synced baseline
          lastSyncedSnapshotRef.current = buildSyncedSnapshot([], [], [], null);
        }

        setCloudLoadedUid(uid);
        setLastSyncedAt(new Date().toISOString());
        setSyncState('synced');
      } catch (err) {
        setSyncError(extractReadableSyncError(err));
        setSyncState('error');
      }
    },
    []
  );

  // Initial one-time Firestore load when authorized user signs in
  useEffect(() => {
    if (!authReady || !user || !emailVerified) return;
    if (accessCheckedUid !== user.uid || !accessRole) return;
    if (cloudLoadedUid === user.uid) return;
    void loadOrSeedCloudWorkspace(user.uid, accessRole);
  }, [authReady, user, emailVerified, accessCheckedUid, accessRole, cloudLoadedUid, loadOrSeedCloudWorkspace]);

  const flushBatchSync = useCallback(async (uid: string) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const previous = lastSyncedSnapshotRef.current;
    if (!previous) return;

    setSyncState('syncing');
    setSyncError(null);
    try {
      const nextSnapshot = await commitWorkspaceBatchDiff(
        uid,
        latestStateRef.current,
        previous
      );
      lastSyncedSnapshotRef.current = nextSnapshot;
      setLastSyncedAt(new Date().toISOString());
      setSyncState('synced');
    } catch (err) {
      setSyncError(extractReadableSyncError(err));
      setSyncState('error');
    }
  }, []);

  const scheduleBatchSync = useCallback(
    (uid: string) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void flushBatchSync(uid);
      }, SYNC_DEBOUNCE_MS);
    },
    [flushBatchSync]
  );

  // Trigger debounced Firestore batch sync after initial cloud load whenever state changes
  useEffect(() => {
    if (!user || !accessRole || cloudLoadedUid !== user.uid || !lastSyncedSnapshotRef.current) {
      return;
    }
    scheduleBatchSync(user.uid);
  }, [employees, holidays, history, settings, user, accessRole, cloudLoadedUid, scheduleBatchSync]);

  // Clear pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleManualSyncNow = useCallback(() => {
    if (!user || !accessRole) return;
    if (cloudLoadedUid !== user.uid || !lastSyncedSnapshotRef.current) {
      void loadOrSeedCloudWorkspace(user.uid, accessRole);
    } else {
      void flushBatchSync(user.uid);
    }
  }, [user, accessRole, cloudLoadedUid, loadOrSeedCloudWorkspace, flushBatchSync]);

  const handleSignOut = useCallback(async () => {
    if (user && accessRole && cloudLoadedUid === user.uid && lastSyncedSnapshotRef.current) {
      try {
        await flushBatchSync(user.uid);
      } catch {
        // Proceed with sign out even if offline
      }
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setActiveReport(null);
    setInspectedHistory(null);
    await signOutUser();
  }, [user, accessRole, cloudLoadedUid, flushBatchSync]);

  const handleSaveEmployees = useCallback((next: Employee[]) => {
    const normalized = normalizeEmployeeIds(next);
    setEmployees(normalized);
    saveEmployeesToLocal(normalized);
  }, []);

  const handleSaveHolidays = useCallback((next: Holiday[]) => {
    const normalized = normalizeHolidayIds(next);
    setHolidays(normalized);
    saveHolidaysToLocal(normalized);
  }, []);

  const handleSaveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettingsToLocal(next);
  }, []);

  const handleReportGenerated = useCallback(
    (report: GeneratedReportResult, overwriteExistingMonth: boolean) => {
      setActiveReport(report);
      setInspectedHistory(null);

      const existingIdx = history.findIndex(
        (h) => h.reportMonth === report.reportMonth
      );

      if (existingIdx >= 0 && !overwriteExistingMonth) {
        return;
      }

      const newEntry: ReportHistoryEntry = {
        id:
          existingIdx >= 0
            ? history[existingIdx].id
            : toValidFirestoreId(
                `rep_${report.reportMonth}_${Date.now().toString(36)}`,
                'rep'
              ),
        reportMonth: report.reportMonth,
        monthLabel: report.monthLabel,
        fileName: report.fileName,
        generatedAt: report.generatedAt,
        templateMode: report.templateMode,
        eligibleCount: report.eligibleCount,
        excludedCount: report.excludedCount,
        matchedCount: report.matchedCount,
        missingCount: report.missingCount,
        partialPunchEmployeeCount: report.exceptions.partialPunches.length,
        unmatchedBioWithPunchCount: report.exceptions.unmatchedBiometric.filter(
          (u) => u.inPunchCount > 0 || u.outPunchCount > 0
        ).length,
        duplicateBioCount: report.exceptions.duplicateBiometric.length,
        notes: existingIdx >= 0 ? history[existingIdx].notes : '',
        exceptionsSnapshot: report.exceptions,
      };

      const nextHistory =
        existingIdx >= 0
          ? history.map((item, idx) => (idx === existingIdx ? newEntry : item))
          : [newEntry, ...history];

      nextHistory.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
      setHistory(nextHistory);
      saveHistoryToLocal(nextHistory);
    },
    [history]
  );

  const handleUpdateHistoryNotes = useCallback(
    (id: string, notes: string) => {
      const next = history.map((h) => (h.id === id ? { ...h, notes } : h));
      setHistory(next);
      saveHistoryToLocal(next);
    },
    [history]
  );

  const handleDeleteHistory = useCallback(
    (id: string) => {
      const next = history.filter((h) => h.id !== id);
      setHistory(next);
      saveHistoryToLocal(next);
      if (inspectedHistory?.id === id) {
        setInspectedHistory(null);
      }
    },
    [history, inspectedHistory]
  );

  const handleRestoreBackup = useCallback(
    (payload: WorkspaceBackupPayload) => {
      const normalizedEmps = normalizeEmployeeIds(payload.employees);
      const normalizedHist = normalizeHistoryIds(payload.history);

      setEmployees(normalizedEmps);
      saveEmployeesToLocal(normalizedEmps);

      if (payload.holidays) {
        const normalizedHols = normalizeHolidayIds(payload.holidays);
        setHolidays(normalizedHols);
        saveHolidaysToLocal(normalizedHols);
      }

      setHistory(normalizedHist);
      saveHistoryToLocal(normalizedHist);

      const nextSettings: AppSettings = {
        ...settings,
        companyName: payload.settings.companyName,
      };
      setSettings(nextSettings);
      saveSettingsToLocal(nextSettings);
    },
    [settings]
  );

  const navigate = (section: NavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060C1B] bg-[radial-gradient(ellipse_at_top,_rgba(29,99,237,0.18),_transparent_60%)] p-6 text-slate-100">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-[#0D1833]/90 px-8 py-8 shadow-2xl backdrop-blur-md">
          <BalajiLogo variant="dark" />
          <div className="text-sm font-medium text-slate-200">
            Initializing Balaji HR Workspace...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthLoginView externalError={authError} />;
  }

  if (!emailVerified) {
    return (
      <VerifyEmailView
        user={user}
        onVerified={() => setEmailVerified(true)}
        onSignOut={() => void signOutUser()}
      />
    );
  }

  if (checkingAccess || accessCheckedUid !== user.uid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060C1B] bg-[radial-gradient(ellipse_at_top,_rgba(29,99,237,0.18),_transparent_60%)] p-6 text-slate-100">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0D1833]/90 px-8 py-8 text-center shadow-2xl backdrop-blur-md">
          <BalajiLogo variant="dark" />
          <div className="mt-1 text-sm font-semibold text-white">
            Verifying Authorized HR Access...
          </div>
          <div className="font-mono text-xs text-sky-300/90">{user.email}</div>
        </div>
      </div>
    );
  }

  if (!accessRole) {
    return (
      <AccessDeniedView
        userEmail={user.email || ''}
        checking={checkingAccess}
        errorMessage={accessError}
        onRecheck={() => void verifyUserAccess(user)}
        onSignOut={() => void signOutUser()}
      />
    );
  }

  if (syncState === 'loading' && cloudLoadedUid !== user.uid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060C1B] bg-[radial-gradient(ellipse_at_top,_rgba(29,99,237,0.18),_transparent_60%)] p-6 text-slate-100">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0D1833]/90 px-8 py-8 text-center shadow-2xl backdrop-blur-md">
          <BalajiLogo variant="dark" />
          <div className="mt-1 text-sm font-semibold text-white">
            Loading Shared Balaji HR Workspace...
          </div>
          <div className="font-mono text-xs text-sky-300/90">{user.email}</div>
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection)!;
  const activeCount = employees.filter((e) => e.status === 'Active').length;

  const formattedLastSynced = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const userEmailLabel = user.email || 'Authorized HR';
  const userInitials =
    userEmailLabel
      .split('@')[0]
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || 'HR';

  return (
    <div className="flex min-h-screen bg-[#060C1B] text-slate-100">
      {/* Desktop Sidebar — Deep Navy Glassmorphism Shell */}
      <aside className="relative hidden w-64 shrink-0 flex-col border-r border-white/10 bg-gradient-to-b from-[#091329] via-[#081023] to-[#060C1B] lg:flex">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-[radial-gradient(circle_at_bottom_left,_rgba(14,165,233,0.14),_transparent_70%)]" />

        <div className="relative border-b border-white/10 px-4 py-4">
          <BalajiLogo variant="dark" />
          <div className="mt-2 truncate px-0.5 text-[11px] font-medium tracking-wide text-slate-400">
            {settings.companyName}
          </div>
        </div>

        <nav className="relative flex-1 space-y-1.5 px-3 py-5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-[#1D63ED] to-[#0EA5E9] text-white shadow-[0_8px_22px_-6px_rgba(29,99,237,0.7)]'
                    : 'text-slate-300/90 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-white' : 'text-sky-400/85'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="relative p-3.5">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-xs text-slate-300 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-medium text-sky-300 tabular-nums">
                {activeCount} active · {employees.length} total
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            </div>
            <div
              className="mt-2 truncate font-mono text-[11px] font-medium text-white"
              title={user.email || ''}
            >
              {user.email}
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-sky-400">
              {accessRole === 'admin' ? 'Workspace Admin' : 'Authorized HR Team'}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <Cloud
                  className={`h-3.5 w-3.5 ${
                    syncState === 'error'
                      ? 'text-amber-400'
                      : syncState === 'syncing'
                      ? 'text-sky-400'
                      : 'text-emerald-400'
                  }`}
                />
                {syncState === 'syncing'
                  ? 'Syncing...'
                  : syncState === 'error'
                  ? 'Local cache'
                  : 'Cloud synced'}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.12] hover:text-white"
              >
                <LogOut className="h-3 w-3 text-sky-400" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#020612]/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col border-r border-white/10 bg-gradient-to-b from-[#091329] to-[#060C1B] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
              <BalajiLogo compact variant="dark" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg border border-white/10 bg-white/[0.06] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1.5 px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-[#1D63ED] to-[#0EA5E9] text-white shadow-md'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-white' : 'text-sky-400/85'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 bg-white/[0.03] px-4 py-3.5 text-xs text-slate-300">
              <div className="truncate font-mono text-[11px] font-medium text-white">
                {user.email}
              </div>
              <div className="mt-0.5 text-[10px] font-medium text-sky-400">
                {accessRole === 'admin' ? 'Workspace Admin' : 'Authorized HR Team'}
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.12]"
              >
                <LogOut className="h-3.5 w-3.5 text-sky-400" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col bg-[radial-gradient(ellipse_at_top_right,_rgba(29,99,237,0.12),_transparent_55%)]">
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-4 border-b border-white/10 bg-[#0A1328]/85 px-4 py-2.5 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl border border-white/15 bg-gradient-to-br from-[#1D63ED] to-[#0EA5E9] p-2 text-white shadow-sm lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-400 sm:block">
                Welcome back · {settings.companyName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {formattedLastSynced && (
              <div className="hidden items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 xl:flex">
                <Calendar className="h-3.5 w-3.5 text-sky-400" />
                <div className="leading-tight">
                  <div className="text-[10px] text-slate-400">Last Synced</div>
                  <div className="font-mono text-[11px] font-medium text-slate-200 tabular-nums">
                    {formattedLastSynced}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate('settings')}
              className="hidden items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.08] md:flex"
              title={userEmailLabel}
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-[11px] font-bold text-white">
                {userInitials}
              </div>
              <div className="max-w-[220px] leading-tight">
                <div className="truncate font-mono text-xs font-semibold text-white">
                  {userEmailLabel}
                </div>
                <div className="truncate text-[10px] text-sky-400">
                  {accessRole === 'admin' ? 'Workspace Admin' : 'HR Team'}
                </div>
              </div>
            </button>

            {activeSection !== 'install' && (
              <PWAInstallButton onOpenInstallTab={() => navigate('install')} />
            )}
            {activeSection !== 'attendance' && (
              <button
                type="button"
                onClick={() => navigate('attendance')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(37,99,235,0.6)] transition-all hover:from-[#1D4ED8] hover:to-[#6D28D9] whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Process Monthly Report</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {syncError && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-950/50 px-4 py-3 text-xs text-amber-200 backdrop-blur-sm">
              <span>
                Cloud Firestore sync warning: {syncError}. Changes are still saved in local browser cache.
              </span>
              <button
                type="button"
                onClick={handleManualSyncNow}
                className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
              >
                Retry Sync
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              employees={employees}
              holidays={holidays}
              history={history}
              activeReport={activeReport}
              onNavigate={navigate}
            />
          )}

          {activeSection === 'employees' && (
            <EmployeeMasterView
              employees={employees}
              onSaveEmployees={handleSaveEmployees}
              prefillNewEmployee={prefillNewEmployee}
              onClearPrefill={() => setPrefillNewEmployee(null)}
            />
          )}

          {activeSection === 'holidays' && (
            <HolidaysView
              holidays={holidays}
              onSaveHolidays={handleSaveHolidays}
            />
          )}

          {activeSection === 'attendance' && (
            <MonthlyAttendanceView
              employees={employees}
              holidays={holidays}
              history={history}
              activeReport={activeReport}
              onReportGenerated={handleReportGenerated}
              onOpenExceptions={() => {
                setInspectedHistory(null);
                navigate('exceptions');
              }}
            />
          )}

          {activeSection === 'exceptions' && (
            <ExceptionsView
              activeReport={activeReport}
              inspectedHistory={inspectedHistory}
              onAddMissingCodeToMaster={(code, name) => {
                setPrefillNewEmployee({ code, name });
                navigate('employees');
              }}
              onGoToAttendance={() => navigate('attendance')}
            />
          )}

          {activeSection === 'history' && (
            <HistoryView
              history={history}
              onInspectHistoryExceptions={(entry) => {
                setInspectedHistory(entry);
                navigate('exceptions');
              }}
              onUpdateNotes={handleUpdateHistoryNotes}
              onDeleteHistory={handleDeleteHistory}
              onGoToGenerator={() => navigate('attendance')}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              employees={employees}
              holidays={holidays}
              history={history}
              settings={settings}
              userUid={user.uid}
              userEmail={user.email || ''}
              isAdmin={accessRole === 'admin'}
              syncState={syncState}
              syncError={syncError}
              lastSyncedAt={lastSyncedAt}
              onSyncNow={handleManualSyncNow}
              onSignOut={handleSignOut}
              onSaveSettings={handleSaveSettings}
              onRestoreBackup={handleRestoreBackup}
            />
          )}

          {activeSection === 'install' && <InstallAppView />}
        </main>
      </div>
      <OfflineIndicator />
    </div>
  );
}
