import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Holiday, HolidayInput } from '../types/hr';
import { isValidIsoDate, normalizeExcelDateToIso } from './employeeUtils';

export interface HolidayImportPreviewRow {
  rowNumber: number;
  input: HolidayInput;
  action: 'create' | 'update' | 'error';
  errorMessage: string | null;
}

export interface HolidayImportAnalysis {
  totalRows: number;
  validCreates: number;
  validUpdates: number;
  errorCount: number;
  rows: HolidayImportPreviewRow[];
}

export const HOLIDAY_TYPE_OPTIONS = [
  'National Holiday',
  'Festival Holiday',
  'Gazetted Holiday',
  'Public Holiday',
  'Company Holiday',
  'Restricted Holiday',
];

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function computeWeekdayName(isoDate: string): string {
  if (!isoDate || !isValidIsoDate(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

export function validateHolidayInput(
  input: HolidayInput,
  existingHolidays: Holiday[],
  editingId?: string
): string | null {
  const date = input.date.trim();
  const name = input.name.trim();
  if (!date || !isValidIsoDate(date)) {
    return 'Valid Date (YYYY-MM-DD) is required.';
  }
  if (!name) {
    return 'Holiday Name is required.';
  }
  const duplicate = existingHolidays.find(
    (h) => h.date === date && h.id !== editingId
  );
  if (duplicate) {
    return `A holiday on ${date} ("${duplicate.name}") already exists.`;
  }
  return null;
}

export async function analyzeHolidayImportFile(
  file: File,
  existingHolidays: Holiday[]
): Promise<HolidayImportAnalysis> {
  const buffer = await file.arrayBuffer();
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

  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r];
    if (!row) continue;
    const norm = row.map(normalizeHeader);
    const hasDate = norm.some((h) => h === 'date' || h === 'holidaydate');
    const hasName = norm.some(
      (h) =>
        h === 'holidayname' ||
        h === 'holiday' ||
        h === 'name' ||
        h === 'occasion'
    );
    if (hasDate && hasName) {
      headerRowIdx = r;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Could not find Date and Holiday Name columns. Expected columns: S.No., Date, Day, Holiday Name, Type.'
    );
  }

  const header = rows[headerRowIdx].map(normalizeHeader);
  const findCol = (candidates: string[]) =>
    header.findIndex((h) => candidates.includes(h));

  const dateCol = findCol(['date', 'holidaydate']);
  const dayCol = findCol(['day', 'weekday']);
  const nameCol = findCol(['holidayname', 'holiday', 'name', 'occasion']);
  const typeCol = findCol(['type', 'holidaytype', 'category']);

  const seenDates = new Set<string>();
  const previewRows: HolidayImportPreviewRow[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (
      !row ||
      row.every(
        (cell) => cell === null || cell === undefined || String(cell).trim() === ''
      )
    ) {
      continue;
    }

    const rawDate = row[dateCol];
    const normalizedDate = normalizeExcelDateToIso(rawDate);
    const name = String(row[nameCol] ?? '').trim();
    const rawDay = dayCol >= 0 ? String(row[dayCol] ?? '').trim() : '';
    const computedDay =
      normalizedDate && normalizedDate !== 'INVALID'
        ? computeWeekdayName(normalizedDate)
        : '';
    const day = rawDay || computedDay;
    const type =
      typeCol >= 0
        ? String(row[typeCol] ?? '').trim() || 'Company Holiday'
        : 'Company Holiday';

    const input: HolidayInput = {
      date: normalizedDate === 'INVALID' ? '' : normalizedDate,
      day,
      name,
      type,
    };

    const existing = existingHolidays.find((h) => h.date === input.date);
    let errorMessage: string | null = null;
    if (normalizedDate === 'INVALID' || !input.date) {
      errorMessage = 'Invalid Date (use YYYY-MM-DD or DD/MM/YYYY)';
    } else if (!name) {
      errorMessage = 'Holiday Name is required';
    } else if (seenDates.has(input.date)) {
      errorMessage = `Duplicate Date "${input.date}" inside uploaded file`;
    }

    if (input.date) seenDates.add(input.date);

    previewRows.push({
      rowNumber: r + 1,
      input,
      action: errorMessage ? 'error' : existing ? 'update' : 'create',
      errorMessage,
    });
  }

  let validCreates = 0;
  let validUpdates = 0;
  let errorCount = 0;
  for (const row of previewRows) {
    if (row.action === 'create') validCreates++;
    else if (row.action === 'update') validUpdates++;
    else errorCount++;
  }

  return {
    totalRows: previewRows.length,
    validCreates,
    validUpdates,
    errorCount,
    rows: previewRows,
  };
}

export async function buildSampleHolidayTemplateBlob(): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Holiday List');
  const headers = ['S.No.', 'Date', 'Day', 'Holiday Name', 'Type'];
  ws.addRow(headers);

  const sampleRows = [
    [1, '2026-01-26', 'Monday', 'Republic Day', 'National Holiday'],
    [2, '2026-03-04', 'Wednesday', 'Holi', 'Festival Holiday'],
    [3, '2026-08-15', 'Saturday', 'Independence Day', 'National Holiday'],
    [4, '2026-10-02', 'Friday', 'Gandhi Jayanti', 'National Holiday'],
    [5, '2026-11-08', 'Sunday', 'Diwali', 'Festival Holiday'],
  ];

  for (const r of sampleRows) {
    ws.addRow(r);
  }

  styleHolidaySheet(ws, headers.length);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function exportHolidayListBlob(holidays: Holiday[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Holiday List');
  const headers = ['S.No.', 'Date', 'Day', 'Holiday Name', 'Type'];
  ws.addRow(headers);

  holidays.forEach((h, idx) => {
    ws.addRow([
      idx + 1,
      h.date,
      h.day || computeWeekdayName(h.date),
      h.name,
      h.type || 'Company Holiday',
    ]);
  });

  styleHolidaySheet(ws, headers.length);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function styleHolidaySheet(ws: ExcelJS.Worksheet, colCount: number) {
  const widths = [10, 16, 16, 34, 22];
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
        horizontal: c === 1 || c === 2 || c === 3 ? 'center' : 'left',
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
