import {
  collection,
  deleteDoc,
  doc,
  FieldValue,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppSettings,
  AttendanceExceptionsSnapshot,
  AuthorizedUser,
  Employee,
  Holiday,
  ReportHistoryEntry,
} from '../types/hr';
import { db, handleFirestoreError, OperationType } from './firebase';

export const ADMIN_EMAIL = 'dhr44514@gmail.com';
export const SHARED_WORKSPACE_ID = 'balaji_main';
const MAX_BATCH_OPS = 450;

export function toEmailDocId(email: string): string {
  return String(email || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
}

export function toValidFirestoreId(rawId: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned && cleaned.length <= 128) {
    return cleaned;
  }
  if (cleaned.length > 128) {
    return cleaned.slice(0, 128);
  }
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampStr(val: unknown, maxLen: number): string {
  const s = String(val ?? '');
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonNegInt(val: unknown): number {
  const n = Math.trunc(Number(val) || 0);
  if (n < 0) return 0;
  if (n > 100000) return 100000;
  return n;
}

export async function checkUserAuthorization(
  email: string
): Promise<{ authorized: boolean; role: 'admin' | 'hr' | null }> {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) {
    return { authorized: false, role: null };
  }
  if (normalized === ADMIN_EMAIL) {
    return { authorized: true, role: 'admin' };
  }

  const emailId = toEmailDocId(normalized);
  const path = `authorized_users/${emailId}`;
  try {
    const snap = await getDoc(doc(db, 'authorized_users', emailId));
    if (!snap.exists()) {
      return { authorized: false, role: null };
    }
    const data = snap.data();
    if (data.active === true && String(data.email || '').toLowerCase() === normalized) {
      return {
        authorized: true,
        role: data.role === 'admin' ? 'admin' : 'hr',
      };
    }
    return { authorized: false, role: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listAuthorizedUsers(): Promise<AuthorizedUser[]> {
  try {
    const q = query(collection(db, 'authorized_users'), limit(50));
    const snap = await getDocs(q);
    const list: AuthorizedUser[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        email: String(data.email || ''),
        displayName: String(data.displayName || ''),
        role: data.role === 'admin' ? 'admin' : 'hr',
        active: Boolean(data.active),
        addedByUid: String(data.addedByUid || ''),
        createdAt: String(data.createdAt || ''),
        updatedAt: String(data.updatedAt || ''),
      };
    });
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'authorized_users');
  }
}

export async function upsertAuthorizedUser(
  adminUid: string,
  input: {
    email: string;
    displayName: string;
    active: boolean;
    existingCreatedAt?: string;
  }
): Promise<AuthorizedUser> {
  const normalized = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Please enter a valid Gmail / Google email address.');
  }
  if (normalized === ADMIN_EMAIL) {
    throw new Error(`${ADMIN_EMAIL} is already the permanent workspace Admin.`);
  }

  const emailId = toEmailDocId(normalized);
  const path = `authorized_users/${emailId}`;
  const now = new Date().toISOString();

  if (input.existingCreatedAt) {
    try {
      await updateDoc(doc(db, 'authorized_users', emailId), {
        displayName: clampStr(input.displayName.trim(), 120),
        role: 'hr',
        active: Boolean(input.active),
        updatedAt: now,
        syncedAt: serverTimestamp(),
      });
      return {
        id: emailId,
        email: normalized,
        displayName: clampStr(input.displayName.trim(), 120),
        role: 'hr',
        active: Boolean(input.active),
        addedByUid: adminUid,
        createdAt: input.existingCreatedAt,
        updatedAt: now,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const existingSnap = await getDoc(doc(db, 'authorized_users', emailId));
  if (existingSnap.exists()) {
    const existingData = existingSnap.data();
    try {
      await updateDoc(doc(db, 'authorized_users', emailId), {
        displayName: clampStr(input.displayName.trim(), 120),
        role: 'hr',
        active: Boolean(input.active),
        updatedAt: now,
        syncedAt: serverTimestamp(),
      });
      return {
        id: emailId,
        email: normalized,
        displayName: clampStr(input.displayName.trim(), 120),
        role: 'hr',
        active: Boolean(input.active),
        addedByUid: String(existingData.addedByUid || adminUid),
        createdAt: String(existingData.createdAt || now),
        updatedAt: now,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  try {
    await setDoc(doc(db, 'authorized_users', emailId), {
      email: clampStr(normalized, 160),
      displayName: clampStr(input.displayName.trim(), 120),
      role: 'hr',
      active: Boolean(input.active),
      addedByUid: clampStr(adminUid, 128),
      createdAt: now,
      updatedAt: now,
      syncedAt: serverTimestamp(),
    });
    return {
      id: emailId,
      email: normalized,
      displayName: clampStr(input.displayName.trim(), 120),
      role: 'hr',
      active: Boolean(input.active),
      addedByUid: adminUid,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAuthorizedUser(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (normalized === ADMIN_EMAIL) {
    throw new Error('Cannot remove the primary workspace Admin.');
  }
  const emailId = toEmailDocId(normalized);
  const path = `authorized_users/${emailId}`;
  try {
    await deleteDoc(doc(db, 'authorized_users', emailId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeExceptionsSnapshot(
  snap: AttendanceExceptionsSnapshot | undefined
): AttendanceExceptionsSnapshot {
  const safeMissing = Array.isArray(snap?.missingInBiometric)
    ? snap.missingInBiometric.slice(0, 500).map((item) => ({
        code: clampStr(item.code, 64),
        name: clampStr(item.name, 200),
        designation: clampStr(item.designation, 160),
        reason: clampStr(item.reason, 240),
      }))
    : [];

  const safePartial = Array.isArray(snap?.partialPunches)
    ? snap.partialPunches.slice(0, 500).map((item) => ({
        employeeCode: clampStr(item.employeeCode, 64),
        employeeName: clampStr(item.employeeName, 200),
        days: Array.isArray(item.days)
          ? item.days.slice(0, 31).map((d) => ({
              day: clampNonNegInt(d.day),
              inTime: d.inTime ? clampStr(d.inTime, 20) : null,
              outTime: d.outTime ? clampStr(d.outTime, 20) : null,
              issue: d.issue === 'Missing In' ? ('Missing In' as const) : ('Missing Out' as const),
            }))
          : [],
      }))
    : [];

  const safeDuplicates = Array.isArray(snap?.duplicateBiometric)
    ? snap.duplicateBiometric.slice(0, 500).map((item) => ({
        code: clampStr(item.code, 64),
        names: Array.isArray(item.names)
          ? item.names.slice(0, 20).map((n) => clampStr(n, 200))
          : [],
        occurrences: clampNonNegInt(item.occurrences),
      }))
    : [];

  const safeUnmatched = Array.isArray(snap?.unmatchedBiometric)
    ? snap.unmatchedBiometric.slice(0, 500).map((item) => ({
        code: clampStr(item.code, 64),
        name: clampStr(item.name, 200),
        inPunchCount: clampNonNegInt(item.inPunchCount),
        outPunchCount: clampNonNegInt(item.outPunchCount),
        inMasterAsExcluded: Boolean(item.inMasterAsExcluded),
        excludedReason: item.excludedReason ? clampStr(item.excludedReason, 240) : null,
      }))
    : [];

  return {
    missingInBiometric: safeMissing,
    partialPunches: safePartial,
    duplicateBiometric: safeDuplicates,
    unmatchedBiometric: safeUnmatched,
  };
}

export function normalizeEmployeeIds(employees: Employee[]): Employee[] {
  const seen = new Set<string>();
  return employees.map((emp, idx) => {
    let candidate = toValidFirestoreId(emp.id || `emp_${emp.code}`, `emp_${idx}`);
    if (seen.has(candidate)) {
      candidate = toValidFirestoreId(`${candidate}_${idx}`, `emp_${idx}`);
    }
    seen.add(candidate);
    if (candidate === emp.id) return emp;
    return { ...emp, id: candidate };
  });
}

export function normalizeHolidayIds(holidays: Holiday[]): Holiday[] {
  const seen = new Set<string>();
  return holidays.map((hol, idx) => {
    let candidate = toValidFirestoreId(hol.id || `hol_${hol.date}`, `hol_${idx}`);
    if (seen.has(candidate)) {
      candidate = toValidFirestoreId(`${candidate}_${idx}`, `hol_${idx}`);
    }
    seen.add(candidate);
    if (candidate === hol.id) return hol;
    return { ...hol, id: candidate };
  });
}

export function normalizeHistoryIds(history: ReportHistoryEntry[]): ReportHistoryEntry[] {
  const seen = new Set<string>();
  return history.map((entry, idx) => {
    let candidate = toValidFirestoreId(entry.id || `rep_${entry.reportMonth}`, `rep_${idx}`);
    if (seen.has(candidate)) {
      candidate = toValidFirestoreId(`${candidate}_${idx}`, `rep_${idx}`);
    }
    seen.add(candidate);
    if (candidate === entry.id) return entry;
    return { ...entry, id: candidate };
  });
}

interface FirestoreEmployeePayload {
  workspaceId: string;
  updatedByUid: string;
  id: string;
  code: string;
  name: string;
  joiningDate: string;
  department: string;
  designation: string;
  branch: string;
  status: 'Active' | 'Inactive';
  relievingDate: string;
  remarks: string;
  createdAt: string;
  updatedAt: string;
  syncedAt: FieldValue;
}

interface FirestoreHolidayPayload {
  workspaceId: string;
  updatedByUid: string;
  id: string;
  date: string;
  day: string;
  name: string;
  type: string;
  createdAt: string;
  updatedAt: string;
  syncedAt: FieldValue;
}

interface FirestoreReportHistoryPayload {
  workspaceId: string;
  updatedByUid: string;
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
  syncedAt: FieldValue;
}

interface FirestoreWorkspaceSettingsPayload {
  workspaceId: string;
  updatedByUid: string;
  companyName: string;
  updatedAt: string;
  syncedAt: FieldValue;
}

function buildEmployeePayload(
  emp: Employee,
  uid: string,
  preservedCreatedAt?: string
): FirestoreEmployeePayload {
  const now = new Date().toISOString();
  return {
    workspaceId: SHARED_WORKSPACE_ID,
    updatedByUid: clampStr(uid, 128),
    id: toValidFirestoreId(emp.id, 'emp'),
    code: clampStr(emp.code || 'UNKNOWN', 64),
    name: clampStr(emp.name || 'Unnamed Employee', 200),
    joiningDate: clampStr(emp.joiningDate, 20),
    department: clampStr(emp.department, 120),
    designation: clampStr(emp.designation, 160),
    branch: clampStr(emp.branch, 160),
    status: emp.status === 'Inactive' ? 'Inactive' : 'Active',
    relievingDate: clampStr(emp.relievingDate, 20),
    remarks: clampStr(emp.remarks, 500),
    createdAt: clampStr(preservedCreatedAt || emp.createdAt || now, 64),
    updatedAt: clampStr(emp.updatedAt || now, 64),
    syncedAt: serverTimestamp(),
  };
}

function buildHolidayPayload(
  hol: Holiday,
  uid: string,
  preservedCreatedAt?: string
): FirestoreHolidayPayload {
  const now = new Date().toISOString();
  const safeDate = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(hol.date)
    ? hol.date
    : '2026-01-01';
  return {
    workspaceId: SHARED_WORKSPACE_ID,
    updatedByUid: clampStr(uid, 128),
    id: toValidFirestoreId(hol.id, 'hol'),
    date: safeDate,
    day: clampStr(hol.day || 'Monday', 32),
    name: clampStr(hol.name || 'Holiday', 200),
    type: clampStr(hol.type || 'Company Holiday', 80),
    createdAt: clampStr(preservedCreatedAt || hol.createdAt || now, 64),
    updatedAt: clampStr(hol.updatedAt || now, 64),
    syncedAt: serverTimestamp(),
  };
}

function buildHistoryPayload(
  entry: ReportHistoryEntry,
  uid: string
): FirestoreReportHistoryPayload {
  const now = new Date().toISOString();
  const safeMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(entry.reportMonth)
    ? entry.reportMonth
    : '2026-01';
  return {
    workspaceId: SHARED_WORKSPACE_ID,
    updatedByUid: clampStr(uid, 128),
    id: toValidFirestoreId(entry.id, 'rep'),
    reportMonth: safeMonth,
    monthLabel: clampStr(entry.monthLabel || safeMonth, 40),
    fileName: clampStr(entry.fileName || 'Attendance_Report.xlsx', 200),
    generatedAt: clampStr(entry.generatedAt || now, 64),
    templateMode: entry.templateMode === 'uploaded' ? 'uploaded' : 'standard',
    eligibleCount: clampNonNegInt(entry.eligibleCount),
    excludedCount: clampNonNegInt(entry.excludedCount),
    matchedCount: clampNonNegInt(entry.matchedCount),
    missingCount: clampNonNegInt(entry.missingCount),
    partialPunchEmployeeCount: clampNonNegInt(entry.partialPunchEmployeeCount),
    unmatchedBioWithPunchCount: clampNonNegInt(entry.unmatchedBioWithPunchCount),
    duplicateBioCount: clampNonNegInt(entry.duplicateBioCount),
    notes: clampStr(entry.notes, 1000),
    exceptionsSnapshot: sanitizeExceptionsSnapshot(entry.exceptionsSnapshot),
    syncedAt: serverTimestamp(),
  };
}

function buildSettingsPayload(
  settings: AppSettings,
  uid: string
): FirestoreWorkspaceSettingsPayload {
  return {
    workspaceId: SHARED_WORKSPACE_ID,
    updatedByUid: clampStr(uid, 128),
    companyName: clampStr(settings.companyName.trim() || 'Balaji HR Attendance Management', 160),
    updatedAt: new Date().toISOString(),
    syncedAt: serverTimestamp(),
  };
}

export function serializeEmployeeForDiff(emp: Employee): string {
  return JSON.stringify({
    id: emp.id,
    code: emp.code,
    name: emp.name,
    joiningDate: emp.joiningDate,
    department: emp.department,
    designation: emp.designation,
    branch: emp.branch,
    status: emp.status,
    relievingDate: emp.relievingDate,
    remarks: emp.remarks,
    updatedAt: emp.updatedAt,
  });
}

export function serializeHolidayForDiff(hol: Holiday): string {
  return JSON.stringify({
    id: hol.id,
    date: hol.date,
    day: hol.day,
    name: hol.name,
    type: hol.type,
    updatedAt: hol.updatedAt,
  });
}

export function serializeHistoryForDiff(entry: ReportHistoryEntry): string {
  return JSON.stringify({
    id: entry.id,
    reportMonth: entry.reportMonth,
    monthLabel: entry.monthLabel,
    fileName: entry.fileName,
    generatedAt: entry.generatedAt,
    templateMode: entry.templateMode,
    eligibleCount: entry.eligibleCount,
    excludedCount: entry.excludedCount,
    matchedCount: entry.matchedCount,
    missingCount: entry.missingCount,
    partialPunchEmployeeCount: entry.partialPunchEmployeeCount,
    unmatchedBioWithPunchCount: entry.unmatchedBioWithPunchCount,
    duplicateBioCount: entry.duplicateBioCount,
    notes: entry.notes,
    exceptionsSnapshot: entry.exceptionsSnapshot,
  });
}

export interface CloudWorkspaceLoadResult {
  hasCloudWorkspace: boolean;
  employees: Employee[];
  holidays: Holiday[];
  history: ReportHistoryEntry[];
  settings: AppSettings | null;
}

export async function loadWorkspaceFromFirestore(): Promise<CloudWorkspaceLoadResult> {
  let employees: Employee[] = [];
  let holidays: Holiday[] = [];
  let history: ReportHistoryEntry[] = [];
  let settings: AppSettings | null = null;
  let settingsExists = false;

  try {
    const empQuery = query(
      collection(db, 'employees'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID),
      limit(1000)
    );
    const empSnap = await getDocs(empQuery);
    employees = empSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        code: String(data.code || ''),
        name: String(data.name || ''),
        joiningDate: String(data.joiningDate || ''),
        department: String(data.department || ''),
        designation: String(data.designation || ''),
        branch: String(data.branch || ''),
        status: data.status === 'Inactive' ? 'Inactive' : 'Active',
        relievingDate: String(data.relievingDate || ''),
        remarks: String(data.remarks || ''),
        createdAt: String(data.createdAt || ''),
        updatedAt: String(data.updatedAt || ''),
      };
    });
    employees.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.code.localeCompare(b.code));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
  }

  try {
    const holQuery = query(
      collection(db, 'holidays'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID),
      limit(500)
    );
    const holSnap = await getDocs(holQuery);
    holidays = holSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        date: String(data.date || ''),
        day: String(data.day || ''),
        name: String(data.name || ''),
        type: String(data.type || ''),
        createdAt: String(data.createdAt || ''),
        updatedAt: String(data.updatedAt || ''),
      };
    });
    holidays.sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'holidays');
  }

  try {
    const histQuery = query(
      collection(db, 'report_history'),
      where('workspaceId', '==', SHARED_WORKSPACE_ID),
      limit(200)
    );
    const histSnap = await getDocs(histQuery);
    history = histSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        reportMonth: String(data.reportMonth || ''),
        monthLabel: String(data.monthLabel || ''),
        fileName: String(data.fileName || ''),
        generatedAt: String(data.generatedAt || ''),
        templateMode: data.templateMode === 'uploaded' ? 'uploaded' : 'standard',
        eligibleCount: Number(data.eligibleCount || 0),
        excludedCount: Number(data.excludedCount || 0),
        matchedCount: Number(data.matchedCount || 0),
        missingCount: Number(data.missingCount || 0),
        partialPunchEmployeeCount: Number(data.partialPunchEmployeeCount || 0),
        unmatchedBioWithPunchCount: Number(data.unmatchedBioWithPunchCount || 0),
        duplicateBioCount: Number(data.duplicateBioCount || 0),
        notes: String(data.notes || ''),
        exceptionsSnapshot: sanitizeExceptionsSnapshot(data.exceptionsSnapshot),
      };
    });
    history.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'report_history');
  }

  const settingsPath = `workspace_settings/${SHARED_WORKSPACE_ID}`;
  try {
    const settingsSnap = await getDoc(doc(db, 'workspace_settings', SHARED_WORKSPACE_ID));
    if (settingsSnap.exists()) {
      settingsExists = true;
      const data = settingsSnap.data();
      settings = {
        companyName: String(data.companyName || 'Balaji HR Attendance Management'),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }

  return {
    hasCloudWorkspace:
      settingsExists || employees.length > 0 || holidays.length > 0 || history.length > 0,
    employees,
    holidays,
    history,
    settings,
  };
}

export interface SyncedWorkspaceSnapshot {
  employees: Map<string, { hash: string; createdAt: string }>;
  holidays: Map<string, { hash: string; createdAt: string }>;
  history: Map<string, string>;
  companyName: string | null;
}

export function buildSyncedSnapshot(
  employees: Employee[],
  holidays: Holiday[],
  history: ReportHistoryEntry[],
  companyName: string | null
): SyncedWorkspaceSnapshot {
  const empMap = new Map<string, { hash: string; createdAt: string }>();
  for (const emp of employees) {
    empMap.set(emp.id, {
      hash: serializeEmployeeForDiff(emp),
      createdAt: emp.createdAt,
    });
  }

  const holMap = new Map<string, { hash: string; createdAt: string }>();
  for (const hol of holidays) {
    holMap.set(hol.id, {
      hash: serializeHolidayForDiff(hol),
      createdAt: hol.createdAt,
    });
  }

  const histMap = new Map<string, string>();
  for (const entry of history) {
    histMap.set(entry.id, serializeHistoryForDiff(entry));
  }

  return {
    employees: empMap,
    holidays: holMap,
    history: histMap,
    companyName,
  };
}

interface BatchOperation {
  kind: 'set' | 'delete';
  collectionName: 'employees' | 'holidays' | 'report_history' | 'workspace_settings';
  docId: string;
  data?: unknown;
}

export async function commitWorkspaceBatchDiff(
  uid: string,
  current: {
    employees: Employee[];
    holidays: Holiday[];
    history: ReportHistoryEntry[];
    settings: AppSettings;
  },
  previous: SyncedWorkspaceSnapshot
): Promise<SyncedWorkspaceSnapshot> {
  const normalizedEmployees = normalizeEmployeeIds(current.employees);
  const normalizedHolidays = normalizeHolidayIds(current.holidays);
  const normalizedHistory = normalizeHistoryIds(current.history);

  const ops: BatchOperation[] = [];

  const currentEmpIds = new Set<string>();
  for (const emp of normalizedEmployees) {
    currentEmpIds.add(emp.id);
    const prev = previous.employees.get(emp.id);
    const nextHash = serializeEmployeeForDiff(emp);
    if (!prev || prev.hash !== nextHash) {
      ops.push({
        kind: 'set',
        collectionName: 'employees',
        docId: emp.id,
        data: buildEmployeePayload(emp, uid, prev?.createdAt),
      });
    }
  }
  for (const oldId of previous.employees.keys()) {
    if (!currentEmpIds.has(oldId)) {
      ops.push({
        kind: 'delete',
        collectionName: 'employees',
        docId: oldId,
      });
    }
  }

  const currentHolIds = new Set<string>();
  for (const hol of normalizedHolidays) {
    currentHolIds.add(hol.id);
    const prev = previous.holidays.get(hol.id);
    const nextHash = serializeHolidayForDiff(hol);
    if (!prev || prev.hash !== nextHash) {
      ops.push({
        kind: 'set',
        collectionName: 'holidays',
        docId: hol.id,
        data: buildHolidayPayload(hol, uid, prev?.createdAt),
      });
    }
  }
  for (const oldId of previous.holidays.keys()) {
    if (!currentHolIds.has(oldId)) {
      ops.push({
        kind: 'delete',
        collectionName: 'holidays',
        docId: oldId,
      });
    }
  }

  const currentHistIds = new Set<string>();
  for (const entry of normalizedHistory) {
    currentHistIds.add(entry.id);
    const prevHash = previous.history.get(entry.id);
    const nextHash = serializeHistoryForDiff(entry);
    if (!prevHash || prevHash !== nextHash) {
      ops.push({
        kind: 'set',
        collectionName: 'report_history',
        docId: entry.id,
        data: buildHistoryPayload(entry, uid),
      });
    }
  }
  for (const oldId of previous.history.keys()) {
    if (!currentHistIds.has(oldId)) {
      ops.push({
        kind: 'delete',
        collectionName: 'report_history',
        docId: oldId,
      });
    }
  }

  const targetCompanyName =
    current.settings.companyName.trim() || 'Balaji HR Attendance Management';
  if (previous.companyName !== targetCompanyName) {
    ops.push({
      kind: 'set',
      collectionName: 'workspace_settings',
      docId: SHARED_WORKSPACE_ID,
      data: buildSettingsPayload(
        { companyName: targetCompanyName },
        uid
      ),
    });
  }

  if (ops.length === 0) {
    return previous;
  }

  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.collectionName, op.docId);
      if (op.kind === 'set') {
        batch.set(ref, op.data);
      } else {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      const samplePath = chunk[0]
        ? `${chunk[0].collectionName}/${chunk[0].docId}`
        : null;
      handleFirestoreError(error, OperationType.WRITE, samplePath);
    }
  }

  return buildSyncedSnapshot(
    normalizedEmployees,
    normalizedHolidays,
    normalizedHistory,
    targetCompanyName
  );
}
