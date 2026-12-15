import { createSeedEmployees } from '../data/seedEmployees';
import { AppSettings, Employee, Holiday, ReportHistoryEntry } from '../types/hr';

const STORAGE_KEYS = {
  EMPLOYEES: 'balaji_hr_employees_v1',
  HOLIDAYS: 'balaji_hr_holidays_v1',
  HISTORY: 'balaji_hr_report_history_v1',
  SETTINGS: 'balaji_hr_settings_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: 'Balaji HR Attendance Management',
};

export function loadEmployeesFromLocal(): Employee[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EMPLOYEES);
    if (!raw) {
      const seeded = createSeedEmployees();
      saveEmployeesToLocal(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // ignore corrupted local storage and reseed
  }
  const seeded = createSeedEmployees();
  saveEmployeesToLocal(seeded);
  return seeded;
}

export function saveEmployeesToLocal(employees: Employee[]): void {
  localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(employees));
}

export function loadHolidaysFromLocal(): Holiday[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HOLIDAYS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHolidaysToLocal(holidays: Holiday[]): void {
  localStorage.setItem(STORAGE_KEYS.HOLIDAYS, JSON.stringify(holidays));
}

export function loadHistoryFromLocal(): ReportHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistoryToLocal(history: ReportHistoryEntry[]): void {
  localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
}

export function loadSettingsFromLocal(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      companyName: parsed.companyName || DEFAULT_SETTINGS.companyName,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettingsToLocal(settings: AppSettings): void {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

export interface WorkspaceBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  companyName: string;
  employees: Employee[];
  holidays?: Holiday[];
  history: ReportHistoryEntry[];
  settings: {
    companyName: string;
  };
}

export function createWorkspaceBackupBlob(
  employees: Employee[],
  history: ReportHistoryEntry[],
  settings: AppSettings,
  holidays: Holiday[] = []
): Blob {
  const payload: WorkspaceBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    companyName: settings.companyName,
    employees,
    holidays,
    history,
    settings: {
      companyName: settings.companyName,
    },
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
}

export function parseWorkspaceBackupJson(jsonText: string): WorkspaceBackupPayload {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.employees)) {
    throw new Error('Invalid backup JSON file: missing employees list.');
  }
  return {
    schemaVersion: 1,
    exportedAt: String(parsed.exportedAt || new Date().toISOString()),
    companyName: String(parsed.companyName || DEFAULT_SETTINGS.companyName),
    employees: parsed.employees,
    holidays: Array.isArray(parsed.holidays) ? parsed.holidays : undefined,
    history: Array.isArray(parsed.history) ? parsed.history : [],
    settings: {
      companyName: String(parsed.settings?.companyName || DEFAULT_SETTINGS.companyName),
    },
  };
}
