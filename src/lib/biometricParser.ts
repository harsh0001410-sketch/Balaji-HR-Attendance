import * as XLSX from 'xlsx';
import {
  BiometricDuplicateBlock,
  BiometricEmployeeRecord,
  BiometricParseResult,
} from '../types/hr';
import { preserveEmployeeCode } from './employeeUtils';

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function normalizePunchTime(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 0 && value < 1) {
      const mins = Math.round(value * 1440) % 1440;
      return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    }
    return String(value);
  }
  const s = String(value).trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2]);
    if (m[3]) {
      const ap = m[3].toUpperCase();
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
    }
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return s;
}

function getCell(row: unknown[] | undefined, index: number): unknown {
  return row && index < row.length ? row[index] : null;
}

function detectBiometricPeriod(rows: unknown[][]): {
  detectedMonth: string | null;
  periodLabel: string | null;
} {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r];
    if (!row) continue;
    for (let c = 0; c < Math.min(row.length, 10); c++) {
      const text = String(row[c] ?? '').trim();
      if (!text) continue;
      // e.g. "May 01 2026  To  May 31 2026"
      const m = text.match(
        /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}\s+(\d{4})\b/i
      );
      if (m) {
        const monthNum = MONTH_NAME_MAP[m[1].toLowerCase()];
        const yearNum = Number(m[2]);
        if (monthNum && yearNum >= 2000 && yearNum <= 2100) {
          return {
            detectedMonth: `${yearNum}-${String(monthNum).padStart(2, '0')}`,
            periodLabel: text.replace(/\s+/g, ' '),
          };
        }
      }
    }
  }
  return { detectedMonth: null, periodLabel: null };
}

export function parseBiometricBuffer(buffer: ArrayBuffer): BiometricParseResult {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  if (!workbook.SheetNames.length) {
    throw new Error('Biometric file mein koi worksheet nahi mili.');
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  const { detectedMonth, periodLabel } = detectBiometricPeriod(rows);

  const records = new Map<string, BiometricEmployeeRecord>();
  const allRecordsList: BiometricEmployeeRecord[] = [];
  const occurrencesByCode = new Map<string, { names: string[]; count: number }>();
  let totalBlocks = 0;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (String(getCell(row, 0) ?? '').trim().toLowerCase() !== 'employee:') {
      continue;
    }
    const header = String(getCell(row, 3) ?? '').trim();
    const match = header.match(/^([^:]+?)\s*:\s*(.*?)\s*$/);
    if (!match) continue;

    const code = preserveEmployeeCode(match[1]);
    const name = match[2].trim();
    if (!code) continue;

    totalBlocks++;
    const inRow = rows[r + 2] || [];
    const outRow = rows[r + 3] || [];
    const inTimes: (string | null)[] = [];
    const outTimes: (string | null)[] = [];
    let inPunchCount = 0;
    let outPunchCount = 0;

    for (let c = 2; c < 33; c++) {
      const inVal = normalizePunchTime(getCell(inRow, c));
      const outVal = normalizePunchTime(getCell(outRow, c));
      inTimes.push(inVal);
      outTimes.push(outVal);
      if (inVal) inPunchCount++;
      if (outVal) outPunchCount++;
    }

    const record: BiometricEmployeeRecord = {
      code,
      name,
      inTimes,
      outTimes,
      inPunchCount,
      outPunchCount,
      rowIndex: r + 1,
    };
    allRecordsList.push(record);

    const occ = occurrencesByCode.get(code) || { names: [], count: 0 };
    occ.count += 1;
    if (name && !occ.names.includes(name)) occ.names.push(name);
    occurrencesByCode.set(code, occ);

    const existing = records.get(code);
    if (!existing || inPunchCount + outPunchCount > existing.inPunchCount + existing.outPunchCount) {
      records.set(code, record);
    }
  }

  if (!records.size) {
    throw new Error(
      'Biometric file mein employee records nahi mile. Kripya Work Duration Report (.xls/.xlsx) upload karein.'
    );
  }

  const duplicates: BiometricDuplicateBlock[] = [];
  for (const [code, occ] of occurrencesByCode.entries()) {
    if (occ.count > 1) {
      duplicates.push({
        code,
        names: occ.names,
        occurrences: occ.count,
      });
    }
  }

  return {
    records,
    allRecordsList,
    duplicates,
    detectedMonth,
    periodLabel,
    totalBlocks,
  };
}

export async function readBiometricFile(file: File): Promise<BiometricParseResult> {
  const buffer = await file.arrayBuffer();
  return parseBiometricBuffer(buffer);
}
