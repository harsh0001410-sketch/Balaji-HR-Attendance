import ExcelJS from 'exceljs';
import {
  AttendanceExceptionsSnapshot,
  AttendancePreviewRow,
  BiometricParseResult,
  DailyCellStatus,
  EligibleEmployeeResult,
  Employee,
  GeneratedReportResult,
  PartialPunchDetail,
  UnmatchedBiometricItem,
} from '../types/hr';
import {
  buildReportFileName,
  evaluateEmployeeEligibility,
  getMonthBoundaries,
  normalizeName,
  preserveEmployeeCode,
} from './employeeUtils';

function columnLetter(number: number): string {
  let n = number;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function parseTimeToMinutes(value: string | null): number | null {
  if (!value) return null;
  const s = value.trim();
  const match = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes >= 60) {
    return null;
  }
  if (match[3]) {
    const ap = match[3].toUpperCase();
    if (ap === 'PM' && hours < 12) hours += 12;
    if (ap === 'AM' && hours === 12) hours = 0;
  }
  if (hours < 0 || hours > 23) return null;
  return hours * 60 + minutes;
}

const GRACE_IN_MINUTES = 9 * 60 + 46; // 09:46 AM
const STANDARD_OUT_MINUTES = 18 * 60 + 30; // 06:30 PM

function evaluateDailyCellStatus(
  inTime: string | null,
  outTime: string | null,
  isSunday: boolean,
  autoMarkDailyStatus: boolean
): DailyCellStatus {
  if (!autoMarkDailyStatus) {
    return { label: null, kind: 'blank' };
  }
  if (isSunday) {
    return { label: 'W/o', kind: 'weekoff' };
  }
  if (!inTime && !outTime) {
    return { label: 'No Punch', kind: 'nopunch' };
  }
  if (inTime && !outTime) {
    return { label: 'Only In', kind: 'partial' };
  }
  if (!inTime && outTime) {
    return { label: 'Only Out', kind: 'partial' };
  }

  const inMins = parseTimeToMinutes(inTime);
  const outMins = parseTimeToMinutes(outTime);
  if (
    inMins !== null &&
    outMins !== null &&
    inMins <= GRACE_IN_MINUTES &&
    outMins >= STANDARD_OUT_MINUTES
  ) {
    return { label: 'P', kind: 'present' };
  }

  // In > 09:46 AM or Out < 06:30 PM -> keep blank with soft yellow highlight for HR LC/SHL/EG/HD review
  return { label: null, kind: 'review' };
}

export async function detectMonthFromHrTemplate(file: File): Promise<string | null> {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.getWorksheet('Sheet1') || wb.worksheets[0];
    if (!ws) return null;
    const rawVal = ws.getCell(1, 1).value;
    let date: Date | null = null;
    if (rawVal instanceof Date) {
      date = rawVal;
    } else if (typeof rawVal === 'number' && rawVal > 20000 && rawVal < 80000) {
      const utcDays = Math.floor(rawVal - 25569);
      date = new Date(utcDays * 86400 * 1000);
    } else if (rawVal) {
      const parsed = new Date(String(rawVal));
      if (!Number.isNaN(parsed.getTime())) date = parsed;
    }
    if (date && !Number.isNaN(date.getTime())) {
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    }
  } catch {
    return null;
  }
  return null;
}

function updateCalendarHeaders(
  ws: ExcelJS.Worksheet,
  year: number,
  month: number,
  startCol: number,
  dateRow = 2,
  weekdayRow = 3,
  maxDays = 31
): number {
  const lastDay = new Date(year, month, 0).getDate();
  for (let day = 1; day <= maxDays; day++) {
    const dateCell = ws.getCell(dateRow, startCol + day - 1);
    const weekdayCell = ws.getCell(weekdayRow, startCol + day - 1);
    if (day <= lastDay) {
      const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
      dateCell.value = day;
      weekdayCell.value = date.toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
    } else {
      dateCell.value = null;
      weekdayCell.value = null;
    }
  }
  return lastDay;
}

function clearAllSheetMerges(ws: ExcelJS.Worksheet) {
  const merges = (ws.model as { merges?: string[] }).merges || [];
  for (const ref of [...merges]) {
    try {
      ws.unMergeCells(ref);
    } catch {
      // ignore if already unmerged
    }
  }
}

function setupStandardSheet1Structure(ws: ExcelJS.Worksheet) {
  clearAllSheetMerges(ws);

  const widths: Record<number, number> = {
    1: 7.5, // A: S. No.
    2: 10.5, // B: Emp. Code
    3: 22, // C: Emp. Name
    4: 20, // D: Designation
    5: 8.5, // E: Time
    37: 7.5, // AK: Total
    38: 10, // AL: P : Present
    39: 8, // AM: W/O
    40: 8, // AN: Leave
    41: 14, // AO: LC + EG + SHL
    42: 9, // AP: TOTAL
    43: 13.5, // AQ: Relaxation
    44: 8.5, // AR: shl count
    45: 17.5, // AS: Penalty
    46: 18, // AT: Remark
  };
  for (let col = 6; col <= 36; col++) {
    widths[col] = 8.4;
  }
  for (let col = 1; col <= 46; col++) {
    const c = ws.getColumn(col);
    c.width = widths[col] ?? 10;
    if (col === 4) {
      c.hidden = true;
    }
  }

  // Row 1 headers
  ws.getCell(1, 38).value = 'P : Present';
  ws.getCell(1, 39).value = 'W/O';
  ws.getCell(1, 40).value = 'Leave';
  ws.getCell(1, 41).value = 'LC : Late Coming + EG : Early Going + SHL';
  ws.getCell(1, 42).value = 'TOTAL';
  ws.getCell(1, 43).value = 'Relaxation (3SHL+3Rel)';
  ws.getCell(1, 44).value = 'shl count';
  ws.getCell(1, 45).value = 'Penalty';
  ws.getCell(1, 46).value = 'Remark';

  // Row 2 headers
  ws.getCell(2, 1).value = 'S. No.';
  ws.getCell(2, 2).value = 'Emp. Code';
  ws.getCell(2, 3).value = 'Emp. Name';
  ws.getCell(2, 4).value = null;
  ws.getCell(2, 5).value = 'Time';
  ws.getCell(2, 37).value = 'Total';

  // Header merges matching HR template layout
  const headerMerges = [
    'A2:A3',
    'B2:B3',
    'C2:C3',
    'D2:D3',
    'E2:E3',
    'AK2:AK3',
    'AL1:AL3',
    'AM1:AM3',
    'AN1:AN3',
    'AO1:AO3',
    'AP1:AP3',
    'AQ1:AQ3',
    'AR1:AR3',
    'AS1:AS3',
    'AT1:AT3',
  ];
  for (const ref of headerMerges) {
    ws.mergeCells(ref);
  }
}

function writeSummaryFormulas(ws: ExcelJS.Worksheet, inRow: number) {
  const totRow = inRow + 2;
  const range = `F${totRow}:AJ${totRow}`;

  ws.getCell(inRow, 38).value = {
    formula: `COUNTIF(${range},"P")+COUNTIF(${range},"SL")+COUNTIF(${range},"PH")+COUNTIF(${range},"NH")+COUNTIF(${range},"FH")+COUNTIF(${range},"OD")+COUNTIF(${range},"HO")+COUNTIF(${range},"HD")/2`,
  };
  ws.getCell(inRow, 39).value = {
    formula: `COUNTIF(${range},"W/o")+COUNTIF(${range},"C/O")`,
  };
  ws.getCell(inRow, 40).value = {
    formula: `COUNTIF(${range},"L")+COUNTIF(${range},"HD")/2`,
  };
  ws.getCell(inRow, 41).value = {
    formula: `COUNTIF(${range},"LC")+COUNTIF(${range},"EG")+COUNTIF(${range},"SHL")`,
  };
  ws.getCell(inRow, 42).value = {
    formula: `AL${inRow}+AM${inRow}+AN${inRow}+AO${inRow}`,
  };
  ws.getCell(inRow, 43).value = {
    formula: `AO${inRow}-6`,
  };
  ws.getCell(inRow, 44).value = {
    formula: `COUNTIF(${range},"SHL")+COUNTIF(${range},"EG")`,
  };
}

function rebuildSheet1FromEligibleEmployees(
  ws: ExcelJS.Worksheet,
  eligibleList: EligibleEmployeeResult[],
  biometric: BiometricParseResult,
  year: number,
  month: number,
  daysInMonth: number,
  autoMarkDailyStatus: boolean
): {
  matchedCount: number;
  missingInBiometric: AttendanceExceptionsSnapshot['missingInBiometric'];
  partialPunches: PartialPunchDetail[];
  previewRows: AttendancePreviewRow[];
  matchedCodes: Set<string>;
} {
  // Remove all existing data rows cleanly after unmerging employee-block merges
  const existingMerges = (ws.model as { merges?: string[] }).merges || [];
  for (const ref of [...existingMerges]) {
    const startRowMatch = ref.match(/^[A-Z]+(\d+):/);
    if (startRowMatch && Number(startRowMatch[1]) >= 4) {
      try {
        ws.unMergeCells(ref);
      } catch {
        // ignore
      }
    }
  }
  if (ws.rowCount > 3) {
    ws.spliceRows(4, ws.rowCount - 3);
  }

  // Ensure header merges exist (in case template was modified)
  const expectedHeaderMerges = [
    'A2:A3',
    'B2:B3',
    'C2:C3',
    'D2:D3',
    'E2:E3',
    'AK2:AK3',
    'AL1:AL3',
    'AM1:AM3',
    'AN1:AN3',
    'AO1:AO3',
    'AP1:AP3',
    'AQ1:AQ3',
    'AR1:AR3',
    'AS1:AS3',
    'AT1:AT3',
  ];
  const currentMerges = new Set((ws.model as { merges?: string[] }).merges || []);
  for (const ref of expectedHeaderMerges) {
    if (!currentMerges.has(ref)) {
      try {
        ws.mergeCells(ref);
      } catch {
        // ignore overlapping merges if custom template already merged differently
      }
    }
  }

  let matchedCount = 0;
  const missingInBiometric: AttendanceExceptionsSnapshot['missingInBiometric'] = [];
  const partialPunches: PartialPunchDetail[] = [];
  const previewRows: AttendancePreviewRow[] = [];
  const matchedCodes = new Set<string>();

  eligibleList.forEach((item, index) => {
    const emp = item.employee;
    const serial = index + 1;
    const inRow = 4 + index * 3;
    const outRow = inRow + 1;
    const totRow = inRow + 2;

    // Ensure rows exist
    ws.getRow(inRow).height = 19;
    ws.getRow(outRow).height = 19;
    ws.getRow(totRow).height = 19;

    // Populate metadata on top row of 3-row block
    ws.getCell(inRow, 1).value = serial;
    const codeCell = ws.getCell(inRow, 2);
    codeCell.value = emp.code;
    codeCell.numFmt = '@'; // preserve leading zeroes in Excel
    ws.getCell(inRow, 3).value = emp.name;
    ws.getCell(inRow, 4).value = null;

    ws.getCell(inRow, 5).value = 'In';
    ws.getCell(outRow, 5).value = 'Out';
    ws.getCell(totRow, 5).value = 'Total';

    // Clear daily cells across all 31 days & 3 rows (Daily Total row stays blank for HR)
    for (let offset = 0; offset < 3; offset++) {
      for (let d = 0; d < 31; d++) {
        ws.getCell(inRow + offset, 6 + d).value = null;
      }
    }

    // Clear Penalty and Remark
    ws.getCell(inRow, 45).value = null;
    ws.getCell(inRow, 46).value = null;

    // Write clean full-month summary formulas (fixing G:AK and F:AI template off-by-one bugs)
    writeSummaryFormulas(ws, inRow);

    // Merge vertical blocks for columns A..D and AK..AT
    for (const colNum of [1, 2, 3, 4, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46]) {
      const col = columnLetter(colNum);
      ws.mergeCells(`${col}${inRow}:${col}${totRow}`);
    }

    const sundayFlags = Array.from({ length: daysInMonth }, (_, d) => {
      return new Date(Date.UTC(year, month - 1, d + 1, 12, 0, 0)).getUTCDay() === 0;
    });

    const rec = biometric.records.get(emp.code) || null;
    if (!rec || (rec.inPunchCount === 0 && rec.outPunchCount === 0)) {
      const dailyStatuses: DailyCellStatus[] = [];
      for (let d = 0; d < daysInMonth; d++) {
        const st = evaluateDailyCellStatus(null, null, sundayFlags[d], autoMarkDailyStatus);
        dailyStatuses.push(st);
        ws.getCell(totRow, 6 + d).value = st.label;
      }

      missingInBiometric.push({
        code: emp.code,
        name: emp.name,
        designation: emp.designation,
        reason: rec
          ? 'Code found in biometric dump with 0 In/Out punches'
          : 'Employee code not present in biometric dump',
      });
      previewRows.push({
        serial,
        code: emp.code,
        name: emp.name,
        designation: emp.designation,
        department: emp.department,
        matched: false,
        inPunchCount: 0,
        outPunchCount: 0,
        partialDaysCount: 0,
        inTimes: Array(daysInMonth).fill(null),
        outTimes: Array(daysInMonth).fill(null),
        dailyStatuses,
        reasonNote: item.reasonNote,
      });
      return;
    }

    matchedCount++;
    matchedCodes.add(emp.code);

    const empPartialDays: PartialPunchDetail['days'] = [];
    const previewIn: (string | null)[] = [];
    const previewOut: (string | null)[] = [];
    const dailyStatuses: DailyCellStatus[] = [];

    for (let d = 0; d < daysInMonth; d++) {
      const inVal = rec.inTimes[d] ?? null;
      const outVal = rec.outTimes[d] ?? null;
      const st = evaluateDailyCellStatus(inVal, outVal, sundayFlags[d], autoMarkDailyStatus);

      ws.getCell(inRow, 6 + d).value = inVal;
      ws.getCell(outRow, 6 + d).value = outVal;
      ws.getCell(totRow, 6 + d).value = st.label;

      previewIn.push(inVal);
      previewOut.push(outVal);
      dailyStatuses.push(st);

      if (inVal && !outVal) {
        empPartialDays.push({ day: d + 1, inTime: inVal, outTime: null, issue: 'Missing Out' });
      } else if (!inVal && outVal) {
        empPartialDays.push({ day: d + 1, inTime: null, outTime: outVal, issue: 'Missing In' });
      }
    }

    if (empPartialDays.length > 0) {
      partialPunches.push({
        employeeCode: emp.code,
        employeeName: emp.name,
        days: empPartialDays,
      });
    }

    previewRows.push({
      serial,
      code: emp.code,
      name: emp.name,
      designation: emp.designation,
      department: emp.department,
      matched: true,
      inPunchCount: rec.inPunchCount,
      outPunchCount: rec.outPunchCount,
      partialDaysCount: empPartialDays.length,
      inTimes: previewIn,
      outTimes: previewOut,
      dailyStatuses,
      reasonNote: item.reasonNote,
    });
  });

  return {
    matchedCount,
    missingInBiometric,
    partialPunches,
    previewRows,
    matchedCodes,
  };
}

function populateLegacySheet2(
  ws: ExcelJS.Worksheet,
  biometric: BiometricParseResult,
  daysInMonth: number
): number {
  const byName = new Map<string, ReturnType<typeof biometric.records.get>>();
  for (const rec of biometric.records.values()) {
    if (rec.name) byName.set(normalizeName(rec.name), rec);
  }
  let matched = 0;
  for (let r = 1; r <= ws.rowCount; r++) {
    const label = String(ws.getCell(r, 4).value ?? '').trim().toLowerCase();
    if (label !== 'in') continue;
    const rec = byName.get(normalizeName(ws.getCell(r, 2).value));
    for (let offset = 0; offset < 3; offset++) {
      for (let d = 0; d < 31; d++) {
        ws.getCell(r + offset, 5 + d).value = null;
      }
    }
    if (!rec) continue;
    matched++;
    for (let d = 0; d < daysInMonth; d++) {
      ws.getCell(r, 5 + d).value = rec.inTimes[d] ?? null;
      ws.getCell(r + 1, 5 + d).value = rec.outTimes[d] ?? null;
    }
  }
  return matched;
}

function applyCorporateFormatting(
  ws: ExcelJS.Worksheet,
  dayStartCol: number,
  dayCount: number,
  summaryStartCol: number,
  totalCols = 46
) {
  const navy = 'FF17324D';
  const blue = 'FF244A6B';
  const paleBlue = 'FFE8F0F7';
  const ink = 'FF203247';
  const muted = 'FF66788A';
  const borderDark = 'FF1E293B';
  const borderBlack = 'FF000000';
  const inFill = 'FFFFFFFF';
  const outFill = 'FFF4F7FA';
  const totalFill = 'FFE8F4F2';
  const weekendFill = 'FFF7F4EA';
  const lastCol = Math.max(ws.columnCount, totalCols);

  const firstDayCell = `${columnLetter(dayStartCol)}4`;
  ws.views = [
    {
      state: 'frozen',
      xSplit: dayStartCol - 1,
      ySplit: 3,
      topLeftCell: firstDayCell,
      activeCell: firstDayCell,
    },
  ];
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
    printTitlesRow: '1:3',
    margins: {
      left: 0.2,
      right: 0.2,
      top: 0.35,
      bottom: 0.35,
      header: 0.15,
      footer: 0.15,
    },
  };
  ws.properties.defaultRowHeight = 19;
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 24;
  ws.getRow(3).height = 20;

  for (let r = 1; r <= ws.rowCount; r++) {
    for (let c = 1; c <= lastCol; c++) {
      const cell = ws.getCell(r, c);
      const isTotalRow = r >= 4 && (r - 4) % 3 === 2;
      const isBlockTop = r >= 4 && (r - 4) % 3 === 0;
      const isHeaderBottom = r === 3;
      cell.font = {
        name: 'Calibri',
        size: r <= 3 ? 10 : 9,
        bold: r <= 3 || isTotalRow || (r >= 4 && c <= 3),
        color: { argb: r <= 2 ? 'FFFFFFFF' : ink },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c <= 5 ? (c === 3 || c === 4 ? 'left' : 'center') : 'center',
        wrapText: true,
      };
      cell.border = {
        top: {
          style: isBlockTop && r === 4 ? 'medium' : 'thin',
          color: { argb: r <= 3 ? borderDark : borderBlack },
        },
        left: {
          style: 'thin',
          color: { argb: r <= 3 ? borderDark : borderBlack },
        },
        bottom: {
          style: isTotalRow || isHeaderBottom ? 'medium' : 'thin',
          color: { argb: isTotalRow || isHeaderBottom ? borderBlack : borderDark },
        },
        right: {
          style: 'thin',
          color: { argb: r <= 3 ? borderDark : borderBlack },
        },
      };

      if (r === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (r === 2) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (r === 3) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: paleBlue } };
        cell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: muted } };
      } else {
        const blockRow = (r - 4) % 3;
        const fill = blockRow === 0 ? inFill : blockRow === 1 ? outFill : totalFill;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
        if (blockRow === 2) {
          cell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: 'FF26766D' } };
        }
      }
    }
  }

  for (let d = 0; d < dayCount; d++) {
    const col = dayStartCol + d;
    const weekday = String(ws.getCell(3, col).value ?? '').toLowerCase();
    if (weekday.startsWith('sat') || weekday.startsWith('sun')) {
      for (let r = 4; r <= ws.rowCount; r++) {
        if ((r - 4) % 3 !== 2) {
          ws.getCell(r, col).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: weekendFill },
          };
        }
      }
    }
  }

  for (let c = summaryStartCol; c <= lastCol; c++) {
    for (let r = 1; r <= Math.min(3, ws.rowCount); r++) {
      const cell = ws.getCell(r, c);
      if (c === summaryStartCol) {
        // AK1 is navy, AK2:AK3 is paleBlue header matching A2:A3..E2:E3
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: r === 1 ? navy : paleBlue },
        };
        cell.font = {
          name: 'Calibri',
          size: r === 1 ? 11 : 9,
          bold: true,
          color: { argb: r === 1 ? 'FFFFFFFF' : ink },
        };
      } else {
        // AL1:AL3 .. AT1:AT3 merged headers stay solid navy with crisp white bold text
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: navy },
        };
        cell.font = {
          name: 'Calibri',
          size: 9,
          bold: true,
          color: { argb: 'FFFFFFFF' },
        };
      }
    }
    for (let r = 4; r <= ws.rowCount; r++) {
      if ((r - 4) % 3 === 2) {
        ws.getCell(r, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFDCEFEA' },
        };
      }
    }
  }

  const titleCell = ws.getCell(1, 1);
  titleCell.numFmt = 'mmmm yyyy';
  titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
}

function applyDailyStatusHighlights(
  ws: ExcelJS.Worksheet,
  previewRows: AttendancePreviewRow[],
  dayStartCol: number,
  daysInMonth: number
) {
  for (let d = 0; d < daysInMonth; d++) {
    const col = ws.getColumn(dayStartCol + d);
    if (!col.width || col.width < 8.4) {
      col.width = 8.4;
    }
  }

  previewRows.forEach((row, index) => {
    const totRow = 4 + index * 3 + 2;
    row.dailyStatuses.forEach((st, d) => {
      if (st.kind === 'blank') return;
      const cell = ws.getCell(totRow, dayStartCol + d);
      if (st.kind === 'present') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F4F2' } };
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF166534' } };
      } else if (st.kind === 'weekoff') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F4EA' } };
        cell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: 'FF6B5B3E' } };
      } else if (st.kind === 'nopunch') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE7F3' } };
        cell.font = { name: 'Calibri', size: 7.5, bold: true, color: { argb: 'FF9D174D' } };
      } else if (st.kind === 'partial') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
        cell.font = { name: 'Calibri', size: 7.5, bold: true, color: { argb: 'FFB45309' } };
      } else if (st.kind === 'review') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        cell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: 'FF92400E' } };
      }
    });
  });
}

export interface GenerateMonthlyAttendanceOptions {
  reportMonth: string; // YYYY-MM
  employees: Employee[];
  biometric: BiometricParseResult;
  templateBuffer?: ArrayBuffer | null;
  autoMarkDailyStatus?: boolean;
}

export async function generateMonthlyAttendanceReport(
  options: GenerateMonthlyAttendanceOptions
): Promise<GeneratedReportResult> {
  const {
    reportMonth,
    employees,
    biometric,
    templateBuffer,
    autoMarkDailyStatus = true,
  } = options;
  const { year, month, daysInMonth, monthLabel } = getMonthBoundaries(reportMonth);
  const eligibility = evaluateEmployeeEligibility(employees, reportMonth);

  if (eligibility.eligible.length === 0) {
    throw new Error(
      `No eligible employees found for ${monthLabel}. Please check Employee Master statuses and joining dates.`
    );
  }

  const workbook = new ExcelJS.Workbook();
  let templateMode: 'uploaded' | 'standard' = 'standard';
  let ws: ExcelJS.Worksheet;

  if (templateBuffer) {
    templateMode = 'uploaded';
    await workbook.xlsx.load(templateBuffer);
    const existingSheet = workbook.getWorksheet('Sheet1');
    if (!existingSheet) {
      throw new Error('HR template mein Sheet1 nahi mili.');
    }
    ws = existingSheet;
    // Keep column D hidden and clear D2 header so Designation is not shown on exported sheets
    ws.getColumn(4).hidden = true;
    ws.getCell(2, 4).value = null;
  } else {
    ws = workbook.addWorksheet('Sheet1');
    setupStandardSheet1Structure(ws);
  }

  ws.getCell(1, 1).value = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  updateCalendarHeaders(ws, year, month, 6, 2, 3, 31);

  const sheet1Result = rebuildSheet1FromEligibleEmployees(
    ws,
    eligibility.eligible,
    biometric,
    year,
    month,
    daysInMonth,
    autoMarkDailyStatus
  );
  applyCorporateFormatting(ws, 6, daysInMonth, 37, 46);
  if (autoMarkDailyStatus) {
    applyDailyStatusHighlights(ws, sheet1Result.previewRows, 6, daysInMonth);
  }

  let sheet2Matched = 0;
  const ws2 = workbook.getWorksheet('Sheet2');
  if (ws2) {
    ws2.getCell(1, 1).value = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    updateCalendarHeaders(ws2, year, month, 5, 2, 3, 31);
    sheet2Matched = populateLegacySheet2(ws2, biometric, daysInMonth);
    applyCorporateFormatting(ws2, 5, daysInMonth, 36, Math.max(ws2.columnCount, 45));
  }

  // Compute unmatched biometric codes (codes present in biometric dump that are NOT among eligible employees)
  const masterByCode = new Map(employees.map((e) => [preserveEmployeeCode(e.code), e]));
  const excludedReasonByCode = new Map(
    eligibility.excluded.map((x) => [x.employee.code, x.reason])
  );
  const unmatchedBiometric: UnmatchedBiometricItem[] = [];

  for (const rec of biometric.records.values()) {
    if (sheet1Result.matchedCodes.has(rec.code)) continue;
    const isInEligibleWithoutData = eligibility.eligible.some((e) => e.employee.code === rec.code);
    if (isInEligibleWithoutData) continue;

    const excludedReason = excludedReasonByCode.get(rec.code) || null;
    const inMasterAsExcluded = Boolean(excludedReason) || masterByCode.has(rec.code);

    // Only highlight unmatched records that actually have punches, or belong to excluded master employees
    if (rec.inPunchCount > 0 || rec.outPunchCount > 0 || inMasterAsExcluded) {
      unmatchedBiometric.push({
        code: rec.code,
        name: rec.name,
        inPunchCount: rec.inPunchCount,
        outPunchCount: rec.outPunchCount,
        inMasterAsExcluded,
        excludedReason,
      });
    }
  }

  unmatchedBiometric.sort((a, b) => b.inPunchCount + b.outPunchCount - (a.inPunchCount + a.outPunchCount));

  workbook.calcProperties.fullCalcOnLoad = true;

  const outBuffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = buildReportFileName(reportMonth);

  return {
    reportMonth,
    monthLabel,
    fileName,
    templateMode,
    autoMarkDailyStatus,
    daysInMonth,
    eligibleCount: eligibility.eligible.length,
    excludedCount: eligibility.excluded.length,
    matchedCount: sheet1Result.matchedCount,
    missingCount: sheet1Result.missingInBiometric.length,
    sheet2Matched,
    sourceTotalBlocks: biometric.records.size,
    previewRows: sheet1Result.previewRows,
    exceptions: {
      missingInBiometric: sheet1Result.missingInBiometric,
      partialPunches: sheet1Result.partialPunches,
      duplicateBiometric: biometric.duplicates,
      unmatchedBiometric,
    },
    excludedEmployees: eligibility.excluded,
    blob,
    generatedAt: new Date().toISOString(),
  };
}
