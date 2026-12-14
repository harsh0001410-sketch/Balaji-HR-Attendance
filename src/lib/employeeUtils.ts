import {
  EligibilityEvaluation,
  EligibleEmployeeResult,
  Employee,
  EmployeeInput,
  ExcludedEmployeeResult,
} from '../types/hr';

const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Preserves exact Employee Code strings including leading zeroes (e.g., "007", "025", "0229", "T8").
 * Only trims whitespace and removes trailing ".0" from Excel numeric conversions.
 */
export function preserveEmployeeCode(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  let s = String(value).trim();
  if (/^\d+\.0+$/.test(s)) {
    s = s.replace(/\.0+$/, '');
  }
  return s;
}

export function normalizeName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

export function isValidIsoDate(value: string): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function normalizeExcelDateToIso(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 80000) {
    // Excel serial date (1900 date system)
    const utcDays = Math.floor(value - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const s = String(value).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isValidIsoDate(s) ? s : 'INVALID';
  }
  // DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const mon = dmy[2].padStart(2, '0');
    const yr = dmy[3];
    const iso = `${yr}-${mon}-${day}`;
    return isValidIsoDate(iso) ? iso : 'INVALID';
  }
  // DD-MMM-YYYY or DD-MMM-YY (e.g. 15-May-2025 or 15 May 25)
  const dMonY = s.match(/^(\d{1,2})[\s/-]([A-Za-z]{3,9})[\s/-](\d{2,4})$/);
  if (dMonY) {
    const day = dMonY[1].padStart(2, '0');
    const monToken = dMonY[2].slice(0, 3).toLowerCase();
    const monIdx = MONTH_NAMES_SHORT.findIndex((m) => m.toLowerCase() === monToken);
    if (monIdx >= 0) {
      let yr = dMonY[3];
      if (yr.length === 2) yr = Number(yr) >= 70 ? `19${yr}` : `20${yr}`;
      const iso = `${yr}-${String(monIdx + 1).padStart(2, '0')}-${day}`;
      return isValidIsoDate(iso) ? iso : 'INVALID';
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return 'INVALID';
}

export function validateEmployeeInput(
  input: EmployeeInput,
  existingEmployees: Employee[],
  editingId?: string
): string | null {
  const code = preserveEmployeeCode(input.code);
  const name = input.name.trim();
  if (!code) return 'Employee Code is required.';
  if (!name) return 'Employee Name is required.';

  const duplicate = existingEmployees.find(
    (emp) => emp.code === code && emp.id !== editingId
  );
  if (duplicate) {
    return `Duplicate Employee Code "${code}" already exists for ${duplicate.name}.`;
  }

  if (input.joiningDate && !isValidIsoDate(input.joiningDate)) {
    return 'Joining Date must be a valid YYYY-MM-DD date.';
  }
  if (input.relievingDate && !isValidIsoDate(input.relievingDate)) {
    return 'Relieving Date must be a valid YYYY-MM-DD date.';
  }
  if (
    input.joiningDate &&
    input.relievingDate &&
    input.relievingDate < input.joiningDate
  ) {
    return 'Relieving Date cannot be earlier than Joining Date.';
  }
  return null;
}

export function getMonthBoundaries(reportMonth: string): {
  year: number;
  month: number;
  daysInMonth: number;
  monthStart: string;
  monthEnd: string;
  monthLabel: string;
  monthShortLabel: string;
} {
  const m = reportMonth.match(/^(\d{4})-(\d{2})$/);
  if (!m) {
    throw new Error(`Invalid reporting month format "${reportMonth}". Expected YYYY-MM.`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month number ${month}. Expected 01..12.`);
  }
  const daysInMonth = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(daysInMonth).padStart(2, '0');
  return {
    year,
    month,
    daysInMonth,
    monthStart: `${year}-${mm}-01`,
    monthEnd: `${year}-${mm}-${dd}`,
    monthLabel: `${MONTH_NAMES_FULL[month - 1]} ${year}`,
    monthShortLabel: `${MONTH_NAMES_SHORT[month - 1]}_${year}`,
  };
}

export function buildReportFileName(reportMonth: string): string {
  const { year, month } = getMonthBoundaries(reportMonth);
  const monthName = MONTH_NAMES_FULL[month - 1];
  return `Balaji_HR_Attendance_${monthName}_${year}.xlsx`;
}

/**
 * Evaluates which employees from Employee Master are eligible for the selected Reporting Month.
 * Rules:
 * - Future joiners (joiningDate > monthEnd) are excluded.
 * - Inactive employees are excluded unless they have a relievingDate within or after monthStart
 *   (partial-month service before relieving).
 */
export function evaluateEmployeeEligibility(
  employees: Employee[],
  reportMonth: string
): EligibilityEvaluation {
  const { monthStart, monthEnd } = getMonthBoundaries(reportMonth);
  const eligible: EligibleEmployeeResult[] = [];
  const excluded: ExcludedEmployeeResult[] = [];

  for (const emp of employees) {
    if (emp.joiningDate && emp.joiningDate > monthEnd) {
      excluded.push({
        employee: emp,
        reason: `Joined after reporting month (${emp.joiningDate})`,
      });
      continue;
    }

    if (emp.status === 'Inactive') {
      if (emp.relievingDate && emp.relievingDate >= monthStart) {
        eligible.push({
          employee: emp,
          reasonNote: `Relieved ${emp.relievingDate} (partial month eligible)`,
        });
      } else {
        excluded.push({
          employee: emp,
          reason: emp.relievingDate
            ? `Inactive (relieved ${emp.relievingDate} before month start)`
            : 'Inactive employee',
        });
      }
      continue;
    }

    let reasonNote: string | null = null;
    if (emp.joiningDate && emp.joiningDate >= monthStart && emp.joiningDate <= monthEnd) {
      reasonNote = `Joined mid-month (${emp.joiningDate})`;
    }
    eligible.push({
      employee: emp,
      reasonNote,
    });
  }

  return {
    reportMonth,
    monthStart,
    monthEnd,
    eligible,
    excluded,
  };
}

export function formatDisplayDate(iso: string): string {
  if (!iso || !isValidIsoDate(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTH_NAMES_SHORT[m - 1]} ${y}`;
}
