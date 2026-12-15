import ExcelJS from 'exceljs';
import {
  AttendanceExceptionsSnapshot,
  AttendancePreviewRow,
  BiometricParseResult,
  DailyCellStatus,
  EligibleEmployeeResult,
  Employee,
  GeneratedReportResult,
  Holiday,
  PartialPunchDetail,
  UnmatchedBiometricItem,
} from '../types/hr';
import {
  buildReportFileName,
  evaluateEmployeeEligibility,
  getMonthBoundaries,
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

const GRACE_IN_MINUTES = 9 * 60 + 45; // 09:45 AM (LC starts at 09:46 AM)
const SHL_START_MINUTES = 10 * 60 + 15; // 10:15 AM
const SHL_END_MINUTES = 12 * 60 + 30; // 12:30 PM (HD starts at 12:31 PM)
const STANDARD_OUT_MINUTES = 18 * 60 + 30; // 06:30 PM (EG is < 18:30)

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
    const ws =
      wb.getWorksheet('Master') ||
      wb.getWorksheet('Sheet1') ||
      wb.worksheets[0];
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

interface ExceptionReportEntry {
  empCode: string;
  empName: string;
  dayNum: number;
  isoDate: string;
  displayDate: string;
  weekday: string;
  inTime: string;
  outTime: string;
  categories: Array<'LC' | 'EG' | 'SHL' | 'HD'>;
  categoryLabel: string;
  detailText: string;
}

function formatExcelDateLabel(year: number, month: number, day: number): {
  isoDate: string;
  displayDate: string;
  weekday: string;
} {
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const monthShort = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const displayDate = `${String(day).padStart(2, '0')}-${monthShort}-${year}`;
  return { isoDate, displayDate, weekday };
}

function formatMinutesDiff(mins: number): string {
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${rem}m`;
}

function classifyDayForExceptionSheet(
  inTime: string | null,
  outTime: string | null
): {
  categories: Array<'LC' | 'EG' | 'SHL' | 'HD'>;
  detailText: string;
} | null {
  const inMins = parseTimeToMinutes(inTime);
  const outMins = parseTimeToMinutes(outTime);

  const categories: Array<'LC' | 'EG' | 'SHL' | 'HD'> = [];
  const detailParts: string[] = [];

  if (inMins !== null) {
    if (inMins > SHL_END_MINUTES) {
      categories.push('HD');
      detailParts.push(`Half Day (In ${inTime})`);
    } else if (inMins >= SHL_START_MINUTES) {
      categories.push('SHL');
      detailParts.push(`SHL (In ${inTime})`);
    } else if (inMins > GRACE_IN_MINUTES) {
      categories.push('LC');
      detailParts.push(`Late by ${formatMinutesDiff(inMins - GRACE_IN_MINUTES)}`);
    }
  }

  if (outMins !== null && outMins < STANDARD_OUT_MINUTES) {
    categories.push('EG');
    detailParts.push(`Early by ${formatMinutesDiff(STANDARD_OUT_MINUTES - outMins)}`);
  }

  if (categories.length === 0) {
    return null;
  }

  if (inTime && !outTime) {
    detailParts.push('Missing Out punch');
  } else if (!inTime && outTime) {
    detailParts.push('Missing In punch');
  }

  return {
    categories,
    detailText: detailParts.join(' · '),
  };
}

function populateExceptionSummarySheet(
  ws: ExcelJS.Worksheet,
  eligibleList: EligibleEmployeeResult[],
  biometric: BiometricParseResult,
  holidays: Holiday[],
  year: number,
  month: number,
  daysInMonth: number,
  monthLabel: string
): number {
  const holidayDatesMap = new Map<string, string>();
  for (const hol of holidays) {
    if (hol.date) {
      holidayDatesMap.set(hol.date, hol.name);
    }
  }

  const entries: ExceptionReportEntry[] = [];
  const empCounts = new Map<
    string,
    { lc: number; eg: number; shl: number; hd: number; total: number }
  >();

  let totalLc = 0;
  let totalEg = 0;
  let totalShl = 0;
  let totalHd = 0;

  for (const item of eligibleList) {
    const emp = item.employee;
    const rec = biometric.records.get(emp.code);
    if (!rec) continue;

    for (let d = 0; d < daysInMonth; d++) {
      const dayNum = d + 1;
      const dt = new Date(Date.UTC(year, month - 1, dayNum, 12, 0, 0));
      if (dt.getUTCDay() === 0) continue; // Skip Sundays

      const { isoDate, displayDate, weekday } = formatExcelDateLabel(year, month, dayNum);
      if (holidayDatesMap.has(isoDate)) continue; // Skip Company/National Holidays

      const inVal = rec.inTimes[d] ?? null;
      const outVal = rec.outTimes[d] ?? null;
      const classified = classifyDayForExceptionSheet(inVal, outVal);
      if (!classified) continue;

      const counts = empCounts.get(emp.code) || {
        lc: 0,
        eg: 0,
        shl: 0,
        hd: 0,
        total: 0,
      };
      counts.total += 1;

      for (const cat of classified.categories) {
        if (cat === 'LC') {
          counts.lc += 1;
          totalLc += 1;
        } else if (cat === 'EG') {
          counts.eg += 1;
          totalEg += 1;
        } else if (cat === 'SHL') {
          counts.shl += 1;
          totalShl += 1;
        } else if (cat === 'HD') {
          counts.hd += 1;
          totalHd += 1;
        }
      }
      empCounts.set(emp.code, counts);

      entries.push({
        empCode: emp.code,
        empName: emp.name,
        dayNum,
        isoDate,
        displayDate,
        weekday,
        inTime: inVal || '—',
        outTime: outVal || '—',
        categories: classified.categories,
        categoryLabel: classified.categories.join(' + '),
        detailText: classified.detailText,
      });
    }
  }

  // Sort cleanly: Employee Name (A -> Z), then Emp Code, then Date ascending
  entries.sort(
    (a, b) =>
      a.empName.localeCompare(b.empName, undefined, { sensitivity: 'base' }) ||
      a.empCode.localeCompare(b.empCode) ||
      a.dayNum - b.dayNum
  );

  // Column setup
  const colWidths = [7, 12, 24, 14, 8, 11, 11, 16, 28, 28];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Row 1: Title
  ws.mergeCells('A1:J1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `Balaji HR — LC / EG / SHL / HD Exception Report (${monthLabel})`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17324D' } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Exact rules legend
  ws.mergeCells('A2:J2');
  const ruleCell = ws.getCell('A2');
  ruleCell.value =
    'Rules: LC = In 09:46–10:14 (after 09:45)  |  SHL = In 10:15–12:30  |  HD (Half Day) = In > 12:30  |  EG = Out before 18:30 (6:30 PM)  |  Sundays & Holidays excluded';
  ruleCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF203247' } };
  ruleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F0F7' } };
  ruleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(2).height = 22;

  // Row 3: Quick Summary Banner
  ws.mergeCells('A3:J3');
  const summaryCell = ws.getCell('A3');
  summaryCell.value = `Summary: ${empCounts.size} Employees Flagged  ·  ${entries.length} Total Entries  |  LC: ${totalLc}  ·  EG: ${totalEg}  ·  SHL: ${totalShl}  ·  HD: ${totalHd}`;
  summaryCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9D174D' } };
  summaryCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCEBF1' } };
  summaryCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(3).height = 22;

  // Row 4: Table Headers
  const headers = [
    'S.No.',
    'Emp. Code',
    'Emp. Name',
    'Date',
    'Day',
    'In Time',
    'Out Time',
    'Category',
    'Time Detail',
    'Employee Monthly Total',
  ];
  const headerRow = ws.getRow(4);
  headerRow.height = 24;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF244A6B' } };
    cell.alignment = {
      horizontal: idx === 2 || idx === 8 || idx === 9 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E293B' } },
      left: { style: 'thin', color: { argb: 'FF1E293B' } },
      bottom: { style: 'medium', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF1E293B' } },
    };
  });

  if (entries.length === 0) {
    ws.mergeCells('A5:J5');
    const emptyCell = ws.getCell('A5');
    emptyCell.value = `No LC, EG, SHL, or Half Day exceptions found for ${monthLabel}.`;
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF166534' } };
    emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F4F2' } };
    emptyCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(5).height = 26;
  } else {
    let prevEmpCode = '';
    let empBlockParity = 0;

    entries.forEach((entry, idx) => {
      const rowNum = 5 + idx;
      const row = ws.getRow(rowNum);
      row.height = 20;

      const isNewEmployee = entry.empCode !== prevEmpCode;
      if (isNewEmployee) {
        empBlockParity = 1 - empBlockParity;
        prevEmpCode = entry.empCode;
      }

      const counts = empCounts.get(entry.empCode)!;
      const countParts: string[] = [];
      if (counts.lc > 0) countParts.push(`${counts.lc} LC`);
      if (counts.eg > 0) countParts.push(`${counts.eg} EG`);
      if (counts.shl > 0) countParts.push(`${counts.shl} SHL`);
      if (counts.hd > 0) countParts.push(`${counts.hd} HD`);
      const empSummaryStr = isNewEmployee
        ? `${counts.total} Total (${countParts.join(', ')})`
        : '';

      const rowValues = [
        idx + 1,
        entry.empCode,
        entry.empName,
        entry.displayDate,
        entry.weekday,
        entry.inTime,
        entry.outTime,
        entry.categoryLabel,
        entry.detailText,
        empSummaryStr,
      ];

      const rowBg = empBlockParity === 1 ? 'FFFFFFFF' : 'FFF8FAFC';

      rowValues.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        if (colIdx === 1) {
          cell.numFmt = '@';
        }
        cell.font = {
          name: 'Calibri',
          size: 9.5,
          bold: colIdx === 2 || colIdx === 7 || (colIdx === 9 && isNewEmployee),
          color: { argb: colIdx === 9 ? 'FF4A192C' : 'FF1E293B' },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.alignment = {
          horizontal: colIdx === 2 || colIdx === 8 || colIdx === 9 ? 'left' : 'center',
          vertical: 'middle',
        };
        cell.border = {
          top: {
            style: isNewEmployee && idx > 0 ? 'medium' : 'thin',
            color: { argb: isNewEmployee && idx > 0 ? 'FF94A3B8' : 'FFE2E8F0' },
          },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });

      // Soft color badge on Category column (Col 8 = H)
      const catCell = row.getCell(8);
      if (entry.categories.includes('HD')) {
        catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE7F3' } };
        catCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF9D174D' } };
      } else if (entry.categories.includes('SHL')) {
        catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
        catCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF9A3412' } };
      } else if (entry.categories.includes('LC') && entry.categories.includes('EG')) {
        catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E8FF' } };
        catCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF6B21A8' } };
      } else if (entry.categories.includes('LC')) {
        catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        catCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF92400E' } };
      } else if (entry.categories.includes('EG')) {
        catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
        catCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF075985' } };
      }
    });

    ws.autoFilter = `A4:J${4 + entries.length}`;
  }

  ws.views = [
    {
      state: 'frozen',
      xSplit: 0,
      ySplit: 4,
      topLeftCell: 'A5',
      activeCell: 'A5',
    },
  ];
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
    printTitlesRow: '1:4',
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.35,
      bottom: 0.35,
      header: 0.15,
      footer: 0.15,
    },
  };

  return entries.length;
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
  holidays?: Holiday[];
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
    holidays = [],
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
    const existingSheet =
      workbook.getWorksheet('Sheet1') ||
      workbook.getWorksheet('Master') ||
      workbook.worksheets[0];
    if (!existingSheet) {
      throw new Error('HR template mein Master / Sheet1 nahi mili.');
    }
    ws = existingSheet;
    ws.name = 'Master';
    // Keep column D hidden and clear D2 header so Designation is not shown on exported sheets
    ws.getColumn(4).hidden = true;
    ws.getCell(2, 4).value = null;
  } else {
    ws = workbook.addWorksheet('Master');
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

  // Replace any legacy Sheet2 / old exception tab with clean Sheet 2: LC-EG-SHL-HD
  for (const existing of [...workbook.worksheets]) {
    if (existing.id !== ws.id) {
      workbook.removeWorksheet(existing.id);
    }
  }
  const ws2 = workbook.addWorksheet('LC-EG-SHL-HD');
  const sheet2Matched = populateExceptionSummarySheet(
    ws2,
    eligibility.eligible,
    biometric,
    holidays,
    year,
    month,
    daysInMonth,
    monthLabel
  );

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
