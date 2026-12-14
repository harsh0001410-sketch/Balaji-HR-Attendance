import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Employee, EmployeeInput, EmploymentStatus } from '../types/hr';
import {
  normalizeExcelDateToIso,
  preserveEmployeeCode,
  validateEmployeeInput,
} from './employeeUtils';

export interface EmployeeImportPreviewRow {
  rowNumber: number;
  input: EmployeeInput;
  action: 'create' | 'update' | 'error';
  errorMessage: string | null;
}

export interface EmployeeImportAnalysis {
  sourceFormat: 'master_template' | 'hr_monthly_sheet';
  totalRows: number;
  validCreates: number;
  validUpdates: number;
  errorCount: number;
  rows: EmployeeImportPreviewRow[];
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseEmploymentStatus(value: unknown): EmploymentStatus {
  const s = String(value ?? '').trim().toLowerCase();
  if (s === 'inactive' || s === 'left' || s === 'relieved' || s === 'no' || s === '0') {
    return 'Inactive';
  }
  return 'Active';
}

export async function analyzeEmployeeImportFile(
  file: File,
  existingEmployees: Employee[]
): Promise<EmployeeImportAnalysis> {
  const buffer = await file.arrayBuffer();
  return analyzeEmployeeImportBuffer(buffer, existingEmployees);
}

export function analyzeEmployeeImportBuffer(
  buffer: ArrayBuffer,
  existingEmployees: Employee[]
): EmployeeImportAnalysis {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  if (!wb.SheetNames.length) {
    throw new Error('Uploaded Excel file has no worksheets.');
  }

  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  // Check if this is an HR Monthly Attendance Sheet (Row 2 has Emp. Code & Time, or Col E has 'In')
  const isHrMonthlySheet = rows.slice(0, 5).some((row) => {
    if (!row) return false;
    const normalized = row.map(normalizeHeader);
    return (
      normalized.includes('empcode') &&
      normalized.includes('empname') &&
      normalized.includes('time')
    );
  });

  if (isHrMonthlySheet) {
    return parseFromHrMonthlyRows(rows, existingEmployees);
  }
  return parseFromStandardMasterRows(rows, existingEmployees);
}

function parseFromHrMonthlyRows(
  rows: unknown[][],
  existingEmployees: Employee[]
): EmployeeImportAnalysis {
  const headerIdx = rows.findIndex((r) => {
    if (!r) return false;
    const norm = r.map(normalizeHeader);
    return norm.includes('empcode') && norm.includes('empname');
  });
  const header = rows[headerIdx] || [];
  const norm = header.map(normalizeHeader);
  const codeCol = norm.indexOf('empcode');
  const nameCol = norm.indexOf('empname');
  const desigCol = norm.indexOf('designation');
  const timeCol = norm.indexOf('time');

  const seenCodes = new Set<string>();
  const previewRows: EmployeeImportPreviewRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const timeVal = timeCol >= 0 ? String(row[timeCol] ?? '').trim().toLowerCase() : '';
    if (timeCol >= 0 && timeVal && timeVal !== 'in') continue;

    const rawCode = row[codeCol];
    const rawName = row[nameCol];
    if (
      (rawCode === null || rawCode === undefined || String(rawCode).trim() === '') &&
      (rawName === null || rawName === undefined || String(rawName).trim() === '')
    ) {
      continue;
    }

    const code = preserveEmployeeCode(rawCode);
    const name = String(rawName ?? '').trim();
    const designation = desigCol >= 0 ? String(row[desigCol] ?? '').trim() : '';

    const input: EmployeeInput = {
      code,
      name,
      joiningDate: '',
      department: '',
      designation,
      branch: '',
      status: 'Active',
      relievingDate: '',
      remarks: '',
    };

    let errorMessage: string | null = null;
    if (!code) errorMessage = 'Missing EMPCODE';
    else if (!name) errorMessage = 'Missing FULLNAME';
    else if (seenCodes.has(code)) {
      errorMessage = `Duplicate EMPCODE "${code}" inside uploaded file`;
    }
    if (code) seenCodes.add(code);

    const existing = existingEmployees.find((e) => e.code === code);
    if (!errorMessage && existing) {
      input.joiningDate = existing.joiningDate;
      input.department = existing.department;
      input.branch = existing.branch;
      input.designation = designation || existing.designation;
      input.status = existing.status;
      input.relievingDate = existing.relievingDate;
      input.remarks = existing.remarks;
    }

    previewRows.push({
      rowNumber: r + 1,
      input,
      action: errorMessage ? 'error' : existing ? 'update' : 'create',
      errorMessage,
    });
  }

  return summarizeAnalysis('hr_monthly_sheet', previewRows);
}

function parseFromStandardMasterRows(
  rows: unknown[][],
  existingEmployees: Employee[]
): EmployeeImportAnalysis {
  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const row = rows[r];
    if (!row) continue;
    const norm = row.map(normalizeHeader);
    if (
      norm.some((h) => h === 'empcode' || h === 'employeecode' || h === 'code') &&
      norm.some(
        (h) =>
          h === 'fullname' ||
          h === 'employeename' ||
          h === 'empname' ||
          h === 'name'
      )
    ) {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find EMPCODE and FULLNAME columns. Expected columns: BRANCHNAME, EMPCODE, FULLNAME, DESIGNATIONNAME, JOININGDATE.'
    );
  }

  const header = rows[headerRowIdx].map(normalizeHeader);
  const findCol = (candidates: string[]) => header.findIndex((h) => candidates.includes(h));

  const branchCol = findCol(['branchname', 'branch', 'branchsite', 'site', 'location']);
  const codeCol = findCol(['empcode', 'employeecode', 'code']);
  const nameCol = findCol(['fullname', 'employeename', 'empname', 'name']);
  const desigCol = findCol(['designationname', 'designation', 'role', 'title']);
  const joiningCol = findCol(['joiningdate', 'doj', 'dateofjoining']);
  const deptCol = findCol(['department', 'departmentname', 'dept']);
  const statusCol = findCol(['employmentstatus', 'status']);
  const relievingCol = findCol(['relievingdate', 'dol', 'dateofleaving', 'exitdate']);
  const remarksCol = findCol(['remarks', 'remark', 'notes']);

  const seenCodes = new Set<string>();
  const previewRows: EmployeeImportPreviewRow[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (
      !row ||
      row.every((cell) => cell === null || cell === undefined || String(cell).trim() === '')
    ) {
      continue;
    }

    const code = preserveEmployeeCode(row[codeCol]);
    const name = String(row[nameCol] ?? '').trim();
    const existing = existingEmployees.find((e) => e.code === code);
    const joiningDate =
      joiningCol >= 0 ? normalizeExcelDateToIso(row[joiningCol]) : existing?.joiningDate || '';
    const relievingDate =
      relievingCol >= 0
        ? normalizeExcelDateToIso(row[relievingCol])
        : existing?.relievingDate || '';

    const input: EmployeeInput = {
      code,
      name,
      joiningDate: joiningDate === 'INVALID' ? '' : joiningDate,
      department: deptCol >= 0 ? String(row[deptCol] ?? '').trim() : existing?.department || '',
      designation:
        desigCol >= 0 ? String(row[desigCol] ?? '').trim() : existing?.designation || '',
      branch: branchCol >= 0 ? String(row[branchCol] ?? '').trim() : existing?.branch || '',
      status: statusCol >= 0 ? parseEmploymentStatus(row[statusCol]) : 'Active',
      relievingDate: relievingDate === 'INVALID' ? '' : relievingDate,
      remarks: remarksCol >= 0 ? String(row[remarksCol] ?? '').trim() : existing?.remarks || '',
    };

    let errorMessage: string | null = null;
    if (joiningDate === 'INVALID') {
      errorMessage = 'Invalid JOININGDATE format (use YYYY-MM-DD or DD/MM/YYYY)';
    } else if (relievingDate === 'INVALID') {
      errorMessage = 'Invalid Relieving Date format';
    } else if (seenCodes.has(code)) {
      errorMessage = `Duplicate EMPCODE "${code}" inside uploaded file`;
    } else {
      errorMessage = validateEmployeeInput(input, existingEmployees, existing?.id);
    }

    if (code) seenCodes.add(code);

    previewRows.push({
      rowNumber: r + 1,
      input,
      action: errorMessage ? 'error' : existing ? 'update' : 'create',
      errorMessage,
    });
  }

  return summarizeAnalysis('master_template', previewRows);
}

function summarizeAnalysis(
  sourceFormat: 'master_template' | 'hr_monthly_sheet',
  rows: EmployeeImportPreviewRow[]
): EmployeeImportAnalysis {
  let validCreates = 0;
  let validUpdates = 0;
  let errorCount = 0;
  for (const r of rows) {
    if (r.action === 'create') validCreates++;
    else if (r.action === 'update') validUpdates++;
    else errorCount++;
  }
  return {
    sourceFormat,
    totalRows: rows.length,
    validCreates,
    validUpdates,
    errorCount,
    rows,
  };
}

export async function buildBlankEmployeeTemplateBlob(): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Active Employees');
  const headers = [
    'BRANCHNAME',
    'EMPCODE',
    'FULLNAME',
    'DESIGNATIONNAME',
    'JOININGDATE',
  ];
  ws.addRow(headers);
  const sampleRow = ws.addRow([
    'Head Office',
    '007',
    'Sample Employee',
    'Executive',
    '2026-05-01',
  ]);
  sampleRow.getCell(2).numFmt = '@';

  styleMasterSheet(ws, headers.length);
  // Pre-format EMPCODE column (Col B) as text for 500 rows so leading zeroes survive Excel edits
  for (let r = 2; r <= 500; r++) {
    ws.getCell(r, 2).numFmt = '@';
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function exportEmployeeMasterBlob(employees: Employee[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Active Employees');
  const headers = [
    'BRANCHNAME',
    'EMPCODE',
    'FULLNAME',
    'DESIGNATIONNAME',
    'JOININGDATE',
  ];
  ws.addRow(headers);

  for (const emp of employees) {
    const row = ws.addRow([
      emp.branch || '',
      emp.code,
      emp.name,
      emp.designation || '',
      emp.joiningDate || '',
    ]);
    row.getCell(2).numFmt = '@';
  }

  styleMasterSheet(ws, headers.length);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function styleMasterSheet(ws: ExcelJS.Worksheet, colCount: number) {
  const widths = [22, 16, 32, 26, 16];
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  ws.views = [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2', activeCell: 'A2' }];
  ws.getRow(1).height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = ws.getCell(1, c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9D174D' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F172A' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF0F172A' } },
      right: { style: 'thin', color: { argb: 'FF0F172A' } },
    };
  }
  for (let r = 2; r <= ws.rowCount; r++) {
    ws.getRow(r).height = 21;
    for (let c = 1; c <= colCount; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 2 || c === 5 ? 'center' : 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };
    }
  }
}
