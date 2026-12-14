import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  MonitorDown,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { BalajiLogo } from './components/BalajiLogo';
import { DashboardView } from './components/DashboardView';
import { EmployeeMasterView } from './components/EmployeeMasterView';
import { ExceptionsView } from './components/ExceptionsView';
import { HistoryView } from './components/HistoryView';
import { InstallAppView } from './components/InstallAppView';
import { MonthlyAttendanceView } from './components/MonthlyAttendanceView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import {
  loadEmployeesFromLocal,
  loadHistoryFromLocal,
  loadSettingsFromLocal,
  saveEmployeesToLocal,
  saveHistoryToLocal,
  saveSettingsToLocal,
  WorkspaceBackupPayload,
} from './lib/storage';
import {
  AppSettings,
  Employee,
  GeneratedReportResult,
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
  { id: 'attendance', label: 'Monthly Attendance', icon: FileSpreadsheet },
  { id: 'exceptions', label: 'Exceptions', icon: AlertTriangle },
  { id: 'history', label: 'Report History', icon: History },
  { id: 'settings', label: 'Settings & Backup', icon: Settings },
  { id: 'install', label: 'Install App', icon: MonitorDown },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [employees, setEmployees] = useState<Employee[]>(() =>
    loadEmployeesFromLocal()
  );
  const [history, setHistory] = useState<ReportHistoryEntry[]>(() =>
    loadHistoryFromLocal()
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

  const handleSaveEmployees = useCallback((next: Employee[]) => {
    setEmployees(next);
    saveEmployeesToLocal(next);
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
            : `rep_${report.reportMonth}_${Date.now().toString(36)}`,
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
      setEmployees(payload.employees);
      saveEmployeesToLocal(payload.employees);

      setHistory(payload.history);
      saveHistoryToLocal(payload.history);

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

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection)!;
  const activeCount = employees.filter((e) => e.status === 'Active').length;

  return (
    <div className="flex min-h-screen bg-[#FDF6F8] text-[#2A1822]">
      {/* Desktop Sidebar — Light Pink & Rose Plum HR Palette */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#F2D6E0] bg-gradient-to-b from-[#FCEBF1] via-[#FDF4F7] to-[#FFFFFF] lg:flex">
        <div className="border-b border-[#F2D6E0] bg-white px-4 py-4">
          <BalajiLogo />
          <div className="mt-2 truncate border-t border-[#F7E7ED] pt-2 text-[11px] font-medium text-[#8C4A64]">
            {settings.companyName}
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-[#9D174D] text-white shadow-sm'
                    : 'text-[#5C3144] hover:bg-[#F9DDE7]/70 hover:text-[#4A192C]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-pink-100' : 'text-[#9D174D]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#F2D6E0] bg-[#FDF2F6] px-6 py-4 text-xs text-[#6E3B51]">
          <div className="font-mono font-medium tabular-nums">
            {activeCount} active · {employees.length} total
          </div>
          <div className="mt-1 text-[11px] text-[#8C5B70]">
            Balaji HR Desktop Workspace
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#2A1822]/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-[#F2D6E0] bg-[#FDF2F6] text-[#2A1822] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#F2D6E0] bg-white px-4 py-3.5">
              <BalajiLogo compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-[#7B4259] hover:text-[#4A192C]"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#9D174D] text-white'
                        : 'text-[#5C3144] hover:bg-[#F9DDE7]/70 hover:text-[#4A192C]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-pink-100' : 'text-[#9D174D]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-8 border-b border-[#F2D6E0] bg-white/95 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#F0D3DE] bg-[#FDF6F8] p-2 text-[#581632] hover:bg-[#FCE7F3] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-lg font-semibold tracking-tight text-[#4A192C]">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeSection !== 'install' && (
              <PWAInstallButton onOpenInstallTab={() => navigate('install')} />
            )}
            {activeSection !== 'attendance' && (
              <button
                type="button"
                onClick={() => navigate('attendance')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#831843] whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Process Monthly Report</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {activeSection === 'dashboard' && (
            <DashboardView
              employees={employees}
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

          {activeSection === 'attendance' && (
            <MonthlyAttendanceView
              employees={employees}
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
              history={history}
              settings={settings}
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
