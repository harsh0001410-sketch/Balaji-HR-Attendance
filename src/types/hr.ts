export type EmploymentStatus = 'Active' | 'Inactive';

export type NavSection =
  | 'dashboard'
  | 'employees'
  | 'holidays'
  | 'attendance'
  | 'exceptions'
  | 'history'
  | 'settings'
  | 'install';

export interface Employee {
  id: string;
  code: string;
  name: string;
  joiningDate: string; // YYYY-MM-DD or ''
  department: string;
  designation: string;
  branch: string;
  status: EmploymentStatus;
  relievingDate: string; // YYYY-MM-DD or ''
  remarks: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeInput {
  code: string;
  name: string;
  joiningDate: string;
  department: string;
  designation: string;
  branch: string;
  status: EmploymentStatus;
  relievingDate: string;
  remarks: string;
}

export interface BiometricEmployeeRecord {
  code: string;
  name: string;
  inTimes: (string | null)[];
  outTimes: (string | null)[];
  inPunchCount: number;
  outPunchCount: number;
  rowIndex: number;
}

export interface BiometricDuplicateBlock {
  code: string;
  names: string[];
  occurrences: number;
}

export interface BiometricParseResult {
  records: Map<string, BiometricEmployeeRecord>;
  allRecordsList: BiometricEmployeeRecord[];
  duplicates: BiometricDuplicateBlock[];
  detectedMonth: string | null; // YYYY-MM
  periodLabel: string | null;
  totalBlocks: number;
}

export interface EligibleEmployeeResult {
  employee: Employee;
  reasonNote: string | null;
}

export interface ExcludedEmployeeResult {
  employee: Employee;
  reason: string;
}

export interface EligibilityEvaluation {
  reportMonth: string;
  monthStart: string;
  monthEnd: string;
  eligible: EligibleEmployeeResult[];
  excluded: ExcludedEmployeeResult[];
}

export interface PartialPunchDetail {
  employeeCode: string;
  employeeName: string;
  days: Array<{
    day: number;
    inTime: string | null;
    outTime: string | null;
    issue: 'Missing Out' | 'Missing In';
  }>;
}

export interface UnmatchedBiometricItem {
  code: string;
  name: string;
  inPunchCount: number;
  outPunchCount: number;
  inMasterAsExcluded: boolean;
  excludedReason: string | null;
}

export type DailyCellStatusKind =
  | 'present'
  | 'weekoff'
  | 'nopunch'
  | 'partial'
  | 'review'
  | 'blank';

export interface DailyCellStatus {
  label: string | null;
  kind: DailyCellStatusKind;
}

export interface AttendancePreviewRow {
  serial: number;
  code: string;
  name: string;
  designation: string;
  department: string;
  matched: boolean;
  inPunchCount: number;
  outPunchCount: number;
  partialDaysCount: number;
  inTimes: (string | null)[];
  outTimes: (string | null)[];
  dailyStatuses: DailyCellStatus[];
  reasonNote: string | null;
}

export interface AttendanceExceptionsSnapshot {
  missingInBiometric: Array<{ code: string; name: string; designation: string; reason: string }>;
  partialPunches: PartialPunchDetail[];
  duplicateBiometric: BiometricDuplicateBlock[];
  unmatchedBiometric: UnmatchedBiometricItem[];
}

export interface GeneratedReportResult {
  reportMonth: string;
  monthLabel: string;
  fileName: string;
  templateMode: 'uploaded' | 'standard';
  autoMarkDailyStatus: boolean;
  daysInMonth: number;
  eligibleCount: number;
  excludedCount: number;
  matchedCount: number;
  missingCount: number;
  sheet2Matched: number;
  sourceTotalBlocks: number;
  previewRows: AttendancePreviewRow[];
  exceptions: AttendanceExceptionsSnapshot;
  excludedEmployees: ExcludedEmployeeResult[];
  blob: Blob;
  generatedAt: string;
}

export interface ReportHistoryEntry {
  id: string;
  reportMonth: string;
  monthLabel: string;
  fileName: string;
  generatedAt: string;
  templateMode: 'uploaded' | 'standard';
  eligibleCount: number;
  excludedCount: number;
  matchedCount: number;
  missingCount: number;
  partialPunchEmployeeCount: number;
  unmatchedBioWithPunchCount: number;
  duplicateBioCount: number;
  notes: string;
  exceptionsSnapshot: AttendanceExceptionsSnapshot;
}

export interface AppSettings {
  companyName: string;
}

export interface AuthorizedUser {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'hr';
  active: boolean;
  addedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface Holiday {
  id: string;
  date: string; // YYYY-MM-DD
  day: string; // e.g., Monday
  name: string;
  type: string; // e.g., National Holiday, Festival Holiday, Company Holiday
  createdAt: string;
  updatedAt: string;
}

export interface HolidayInput {
  date: string;
  day: string;
  name: string;
  type: string;
}
