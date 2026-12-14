/* Balaji HR Attendance Generator
   All source/template processing is performed in the user's browser.
   No attendance workbook is transmitted to a server.
*/
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const sourceInput = $('sourceFile');
  const templateInput = $('templateFile');
  const monthInput = $('reportMonth');
  const generateBtn = $('generateBtn');
  const statusBox = $('status');
  const resultBox = $('result');
  const MAX_FILE_SIZE = 30 * 1024 * 1024;

  // The report month is taken from the uploaded HR template date (A1), not today's date.
  monthInput.value = '';
  monthInput.dataset.manual = '0';

  sourceInput.addEventListener('change', () => {
    $('sourceLabel').textContent = sourceInput.files[0]?.name || 'Choose biometric Excel file';
    updateButton();
  });
  templateInput.addEventListener('change', async () => {
    const file = templateInput.files[0];
    $('templateLabel').textContent = file?.name || 'Choose HR format Excel template';
    if (file && monthInput.dataset.manual !== '1' && typeof ExcelJS !== 'undefined') {
      try {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await file.arrayBuffer());
        const dateValue = wb.getWorksheet('Sheet1')?.getCell(1, 1)?.value;
        const date = dateValue instanceof Date ? dateValue : (dateValue ? new Date(dateValue) : null);
        if (date && !Number.isNaN(date.getTime())) {
          monthInput.value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          setStatus(`Template se report month set hua: ${date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}. Aap chahein to month badal sakte hain.`);
        }
      } catch (error) {
        setStatus('Template ka month auto-read nahi hua. Report month manually select karein.', 'error');
      }
    }
    updateButton();
  });
  monthInput.addEventListener('change', () => { monthInput.dataset.manual = '1'; updateButton(); });
  generateBtn.addEventListener('click', generateReport);

  function updateButton() {
    generateBtn.disabled = !(sourceInput.files.length && templateInput.files.length && monthInput.value);
  }
  function setStatus(message, kind = '') {
    statusBox.className = `status ${kind}`.trim();
    statusBox.textContent = message;
  }
  function cleanCode(value) {
    if (value === null || value === undefined || value === '') return '';
    let s = String(value).trim();
    if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
    return s.replace(/^0+(?=\d)/, '');
  }
  function normName(value) {
    return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  }
  function normTime(value) {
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
  function getCell(row, index) { return row && index < row.length ? row[index] : null; }

  async function readSource(file) {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array', cellDates: true });
    if (!workbook.SheetNames.length) throw new Error('Biometric file mein koi worksheet nahi mili.');
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: true });
    const records = new Map();
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (String(getCell(row, 0) ?? '').trim().toLowerCase() !== 'employee:') continue;
      const header = String(getCell(row, 3) ?? '').trim();
      const match = header.match(/^([^:]+?)\s*:\s*(.*?)\s*$/);
      if (!match) continue;
      const code = cleanCode(match[1]);
      const name = match[2].trim();
      if (!code) continue;
      const inRow = rows[r + 2] || [];
      const outRow = rows[r + 3] || [];
      const inTimes = [];
      const outTimes = [];
      for (let c = 2; c < 33; c++) {
        inTimes.push(normTime(getCell(inRow, c)));
        outTimes.push(normTime(getCell(outRow, c)));
      }
      records.set(code, { code, name, in: inTimes, out: outTimes });
    }
    if (!records.size) throw new Error('Employee records nahi mile. Kya aapne Work Duration Report upload ki hai?');
    return records;
  }

  function findRecord(records, code) {
    // Employee Codes are treated as unique identifiers. Never merge old/new codes.
    return records.get(code) || null;
  }

  function updateCalendar(ws, year, month, startCol, dateRow = 2, weekdayRow = 3, maxDays = 31) {
    const lastDay = new Date(year, month, 0).getDate();
    for (let day = 1; day <= maxDays; day++) {
      const dateCell = ws.getCell(dateRow, startCol + day - 1);
      const weekdayCell = ws.getCell(weekdayRow, startCol + day - 1);
      if (day <= lastDay) {
        const date = new Date(year, month - 1, day);
        dateCell.value = day;
        weekdayCell.value = date.toLocaleDateString('en-US', { weekday: 'short' });
      } else {
        dateCell.value = null;
        weekdayCell.value = null;
      }
    }
    return lastDay;
  }

  function clearEmployeeRows(ws, inRow, startCol, maxDays) {
    for (let offset = 0; offset < 3; offset++) {
      for (let day = 0; day < maxDays; day++) ws.getCell(inRow + offset, startCol + day).value = null;
    }
  }

  function populateSheet1(ws, records, daysInMonth) {
    let matched = 0;
    let serial = 0;
    const blank = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const code = cleanCode(ws.getCell(r, 2).value);
      const label = String(ws.getCell(r, 5).value ?? '').trim().toLowerCase();
      if (!code || label !== 'in') continue;
      const name = String(ws.getCell(r, 3).value ?? '').trim();
      // Repair old gaps/duplicates in the template S. No. column.
      ws.getCell(r, 1).value = ++serial;
      const rec = findRecord(records, code);
      clearEmployeeRows(ws, r, 6, 31);
      // Clear HR manual-entry cells (Penalty and Remark), without touching formulas.
      ws.getCell(r, 45).value = null; // AS: Penalty
      ws.getCell(r, 46).value = null; // AT: Remark
      if (!rec) {
        blank.push(`${code} - ${name}`);
        continue;
      }
      matched++;
      for (let d = 0; d < daysInMonth; d++) {
        ws.getCell(r, 6 + d).value = rec.in[d] ?? null;
        ws.getCell(r + 1, 6 + d).value = rec.out[d] ?? null;
        // The daily Total row is deliberately left blank for HR's manual adjustments.
      }
    }
    return { matched, blank };
  }

  function populateSheet2(ws, records, daysInMonth) {
    const byName = new Map();
    for (const rec of records.values()) if (rec.name) byName.set(normName(rec.name), rec);
    let matched = 0;
    for (let r = 1; r <= ws.rowCount; r++) {
      const label = String(ws.getCell(r, 4).value ?? '').trim().toLowerCase();
      if (label !== 'in') continue;
      const rec = byName.get(normName(ws.getCell(r, 2).value));
      clearEmployeeRows(ws, r, 5, 31);
      if (!rec) continue;
      matched++;
      for (let d = 0; d < daysInMonth; d++) {
        ws.getCell(r, 5 + d).value = rec.in[d] ?? null;
        ws.getCell(r + 1, 5 + d).value = rec.out[d] ?? null;
      }
    }
    return matched;
  }

  function columnLetter(number) {
    let n = number, result = '';
    while (n > 0) { const rem = (n - 1) % 26; result = String.fromCharCode(65 + rem) + result; n = Math.floor((n - 1) / 26); }
    return result;
  }

  function applyProfessionalFormatting(ws, dayStartCol, dayCount, summaryStartCol) {
    const navy = '17324D';
    const blue = '244A6B';
    const paleBlue = 'E8F0F7';
    const ink = '203247';
    const muted = '66788A';
    const line = 'D5DFE8';
    const inFill = 'FFFFFF';
    const outFill = 'F4F7FA';
    const totalFill = 'E8F4F2';
    const weekendFill = 'F7F4EA';
    const lastCol = ws.columnCount;

    const firstDayCell = `${columnLetter(dayStartCol)}4`;
    ws.views = [{ state: 'frozen', xSplit: dayStartCol - 1, ySplit: 3, topLeftCell: firstDayCell, activeCell: firstDayCell }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.2, right: 0.2, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 } };
    ws.properties.defaultRowHeight = 19;
    ws.getRow(1).height = 30;
    ws.getRow(2).height = 24;
    ws.getRow(3).height = 20;

    for (let r = 1; r <= ws.rowCount; r++) {
      for (let c = 1; c <= lastCol; c++) {
        const cell = ws.getCell(r, c);
        cell.font = { name: 'Aptos', size: r <= 3 ? 10 : 9, bold: r <= 3 || (r >= 4 && (r - 6) % 3 === 0), color: { argb: r <= 2 ? 'FFFFFFFF' : ink } };
        cell.alignment = { vertical: 'middle', horizontal: c <= 5 ? (c === 3 || c === 4 ? 'left' : 'center') : 'center', wrapText: true };
        cell.border = {
          top: { style: 'hair', color: { argb: line } },
          left: { style: 'hair', color: { argb: line } },
          bottom: { style: r >= 4 && (r - 6) % 3 === 0 ? 'thin' : 'hair', color: { argb: line } },
          right: { style: 'hair', color: { argb: line } }
        };
        if (r === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navy } };
          cell.font = { name: 'Aptos Display', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
        } else if (r === 2) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } };
          cell.font = { name: 'Aptos', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
        } else if (r === 3) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: paleBlue } };
          cell.font = { name: 'Aptos', size: 8, bold: true, color: { argb: muted } };
        } else {
          const blockRow = (r - 4) % 3;
          const fill = blockRow === 0 ? inFill : blockRow === 1 ? outFill : totalFill;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
          if (blockRow === 2) cell.font = { name: 'Aptos', size: 8, bold: true, color: { argb: '26766D' } };
        }
      }
    }

    // Make weekend columns subtly distinct without overpowering the attendance values.
    for (let d = 0; d < dayCount; d++) {
      const col = dayStartCol + d;
      const weekday = String(ws.getCell(3, col).value ?? '').toLowerCase();
      if (weekday.startsWith('sat') || weekday.startsWith('sun')) {
        for (let r = 4; r <= ws.rowCount; r++) {
          if ((r - 4) % 3 !== 2) ws.getCell(r, col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: weekendFill } };
        }
      }
    }

    // Summary columns use a restrained teal accent; formulas and values are untouched.
    for (let c = summaryStartCol; c <= lastCol; c++) {
      for (let r = 1; r <= Math.min(3, ws.rowCount); r++) {
        ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r === 3 ? 'DCEBEA' : navy } };
      }
      for (let r = 4; r <= ws.rowCount; r++) {
        const cell = ws.getCell(r, c);
        if ((r - 4) % 3 === 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'DCEFEA' } };
      }
    }

    // Date title is readable and consistent in the exported workbook.
    const titleCell = ws.getCell(1, 1);
    titleCell.numFmt = 'mmmm yyyy';
    titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  }

  async function generateReport() {
    resultBox.classList.add('hidden');
    resultBox.innerHTML = '';
    const source = sourceInput.files[0];
    const template = templateInput.files[0];
    if (!source || !template || !monthInput.value) return;
    for (const file of [source, template]) {
      if (file.size > MAX_FILE_SIZE) { setStatus(`${file.name}: file 30 MB se chhoti honi chahiye.`, 'error'); return; }
    }
    if (!/\.xlsx$/i.test(template.name)) { setStatus('HR template .xlsx format mein honi chahiye.', 'error'); return; }
    if (typeof XLSX === 'undefined' || typeof ExcelJS === 'undefined') {
      setStatus('Excel processing libraries load nahi hui. Internet connection check karke page refresh karein.', 'error'); return;
    }
    const [year, month] = monthInput.value.split('-').map(Number);
    if (!year || month < 1 || month > 12) { setStatus('Sahi report month select karein.', 'error'); return; }
    generateBtn.disabled = true;
    generateBtn.querySelector('span').textContent = 'Processing…';
    setStatus('Files browser mein process ho rahi hain. Is tab ko band na karein.');
    try {
      const records = await readSource(source);
      const templateBytes = await template.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(templateBytes);
      const ws = workbook.getWorksheet('Sheet1');
      if (!ws) throw new Error('HR template mein Sheet1 nahi mili.');
      const days = new Date(year, month, 0).getDate();
      ws.getCell(1, 1).value = new Date(year, month - 1, 1);
      updateCalendar(ws, year, month, 6, 2, 3, 31);
      const stats = populateSheet1(ws, records, days);
      applyProfessionalFormatting(ws, 6, days, 37);
      let sheet2Matched = 0;
      const ws2 = workbook.getWorksheet('Sheet2');
      if (ws2) {
        ws2.getCell(1, 1).value = new Date(year, month - 1, 1);
        updateCalendar(ws2, year, month, 5, 2, 3, 31);
        sheet2Matched = populateSheet2(ws2, records, days);
        applyProfessionalFormatting(ws2, 5, days, 36);
      }
      workbook.calcProperties.fullCalcOnLoad = true;
      workbook.calcProperties.forceFullCalc = true;
      workbook.calcProperties.calcMode = 'auto';
      const out = await workbook.xlsx.writeBuffer();
      const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const fileName = `Balaji_Monthly_Status_${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][month - 1]}_${year}.xlsx`;
      showResult({ ...stats, sourceCount: records.size, sheet2Matched, fileName, url, dayCount: days });
      setStatus('Report successfully generate ho gayi. Download karke Excel mein open karein.', 'success');
    } catch (error) {
      console.error(error);
      setStatus(`Report generate nahi hui: ${error.message || error}`, 'error');
    } finally {
      generateBtn.disabled = false;
      generateBtn.querySelector('span').textContent = 'Generate Monthly Excel';
    }
  }

  function showResult(stats) {
    const missingHtml = stats.blank.length
      ? `<div class="missing"><strong>Template mein attendance record nahi mila:</strong><br>${stats.blank.map(escapeHtml).join('<br>')}<br><span>Ye employees template mein rahenge; unki daily cells blank hongi.</span></div>`
      : '<div class="missing">Template ke sabhi listed employees ke liye source match mil gaya.</div>';
    resultBox.innerHTML = `
      <h3>Monthly report ready</h3>
      <div class="stats">
        <div class="stat"><strong>${stats.sourceCount}</strong><span>Source employees</span></div>
        <div class="stat"><strong>${stats.matched}</strong><span>Sheet1 matched</span></div>
        <div class="stat"><strong>${stats.blank.length}</strong><span>Without source match</span></div>
      </div>
      ${missingHtml}
      <a class="download-button" id="downloadLink" href="${stats.url}" download="${escapeHtml(stats.fileName)}">↓ Download ${escapeHtml(stats.fileName)}</a>`;
    resultBox.classList.remove('hidden');
    $('downloadLink').addEventListener('click', () => {
      setTimeout(() => URL.revokeObjectURL(stats.url), 60000);
    }, { once: true });
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
})();
