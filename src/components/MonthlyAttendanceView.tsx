import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Search,
  Upload,
} from 'lucide-react';
import {
  detectMonthFromHrTemplate,
  generateMonthlyAttendanceReport,
} from '../lib/attendanceReportGenerator';
import { readBiometricFile } from '../lib/biometricParser';
import { evaluateEmployeeEligibility } from '../lib/employeeUtils';
import {
  BiometricParseResult,
  Employee,
  GeneratedReportResult,
  Holiday,
  ReportHistoryEntry,
} from '../types/hr';

interface MonthlyAttendanceViewProps {
  employees: Employee[];
  holidays: Holiday[];
  history: ReportHistoryEntry[];
  activeReport: GeneratedReportResult | null;
  onReportGenerated: (report: GeneratedReportResult, overwriteExistingMonth: boolean) => void;
  onOpenExceptions: () => void;
}

const MAX_FILE_SIZE = 30 * 1024 * 1024;

export const MonthlyAttendanceView: React.FC<MonthlyAttendanceViewProps> = ({
  employees,
  holidays,
  history,
  activeReport,
  onReportGenerated,
  onOpenExceptions,
}) => {
  const [biometricFile, setBiometricFile] = useState<File | null>(null);
  const [biometricData, setBiometricData] = useState<BiometricParseResult | null>(null);
  const [templateMode, setTemplateMode] = useState<'standard' | 'uploaded'>('standard');
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [reportMonth, setReportMonth] = useState<string>('');
  const [manualMonthSelected, setManualMonthSelected] = useState(false);
  const [autoMarkDailyStatus, setAutoMarkDailyStatus] = useState(true);
  const monthInputRef = useRef<HTMLInputElement | null>(null);

  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [showExcluded, setShowExcluded] = useState(false);
  const [overwriteConfirmOpen, setOverwriteConfirmOpen] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');

  const eligibility = useMemo(() => {
    if (!/^\d{4}-\d{2}$/.test(reportMonth)) return null;
    try {
      return evaluateEmployeeEligibility(employees, reportMonth);
    } catch {
      return null;
    }
  }, [employees, reportMonth]);

  const monthMismatchWarning = useMemo(() => {
    if (!biometricData?.detectedMonth || !reportMonth) return null;
    if (biometricData.detectedMonth !== reportMonth) {
      return `Biometric file period (${biometricData.periodLabel || biometricData.detectedMonth}) differs from selected Reporting Month (${reportMonth}).`;
    }
    return null;
  }, [biometricData, reportMonth]);

  const existingHistoryForMonth = useMemo(
    () => history.find((h) => h.reportMonth === reportMonth) || null,
    [history, reportMonth]
  );

  const handleBiometricUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage(`${file.name}: file must be smaller than 30 MB.`);
      return;
    }

    try {
      const parsed = await readBiometricFile(file);
      setBiometricFile(file);
      setBiometricData(parsed);

      if (parsed.detectedMonth) {
        setReportMonth(parsed.detectedMonth);
        setManualMonthSelected(false);
        setStatusMessage(
          `Biometric file loaded (${parsed.records.size} employees). Reporting Month auto-detected: ${parsed.periodLabel || parsed.detectedMonth}.`
        );
      } else {
        setStatusMessage(
          `Biometric file loaded (${parsed.records.size} unique codes across ${parsed.totalBlocks} blocks).`
        );
      }
    } catch (err) {
      setBiometricFile(null);
      setBiometricData(null);
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to read biometric file.'
      );
    }
  };

  const handleTemplateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);

    if (file.size > MAX_FILE_SIZE) {
      setErrorMessage(`${file.name}: file must be smaller than 30 MB.`);
      return;
    }
    if (!/\.xlsx$/i.test(file.name)) {
      setErrorMessage('Uploaded HR template must be in .xlsx format.');
      return;
    }

    setTemplateFile(file);
    setTemplateMode('uploaded');

    if (!manualMonthSelected) {
      const detected = await detectMonthFromHrTemplate(file);
      if (detected) {
        setReportMonth(detected);
        setStatusMessage(
          `Template loaded. Reporting Month read from cell A1: ${detected}.`
        );
      }
    }
  };

  const runGeneration = async (overwriteConfirmed: boolean) => {
    if (!biometricData || !reportMonth) return;
    if (templateMode === 'uploaded' && !templateFile) {
      setErrorMessage('Please upload an HR .xlsx template or switch to Standard Balaji Format.');
      return;
    }

    setProcessing(true);
    setErrorMessage(null);
    setStatusMessage('Generating monthly attendance Excel workbook in browser...');

    try {
      const templateBuffer =
        templateMode === 'uploaded' && templateFile
          ? await templateFile.arrayBuffer()
          : null;

      const result = await generateMonthlyAttendanceReport({
        reportMonth,
        employees,
        holidays,
        biometric: biometricData,
        templateBuffer,
        autoMarkDailyStatus,
      });

      onReportGenerated(result, overwriteConfirmed);
      setStatusMessage(
        `Report generated cleanly: ${result.fileName} (${result.matchedCount}/${result.eligibleCount} eligible employees matched).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to generate monthly attendance Excel.'
      );
      setStatusMessage(null);
    } finally {
      setProcessing(false);
    }
  };

  const handleGenerateClick = () => {
    if (!biometricData || !reportMonth) return;
    if (existingHistoryForMonth) {
      setOverwriteConfirmOpen(true);
      return;
    }
    void runGeneration(false);
  };

  const handleDownloadActive = () => {
    if (!activeReport) return;
    const url = URL.createObjectURL(activeReport.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeReport.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  };

  const filteredPreviewRows = useMemo(() => {
    if (!activeReport) return [];
    const q = previewSearch.trim().toLowerCase();
    if (!q) return activeReport.previewRows;
    return activeReport.previewRows.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q)
    );
  }, [activeReport, previewSearch]);

  const canGenerate =
    Boolean(biometricData) &&
    /^\d{4}-\d{2}$/.test(reportMonth) &&
    (templateMode === 'standard' || Boolean(templateFile)) &&
    !processing;

  return (
    <div className="space-y-6">
      {/* Input Configuration Card */}
      <section className="rounded-xl border border-[#F2D6E0] bg-white p-6">
        <div className="border-b border-[#F5E1E8] pb-4">
          <h2 className="text-base font-semibold text-[#4A192C]">
            Generate Monthly Attendance Report
          </h2>
          <p className="mt-1 text-sm text-[#7D4B60]">
            All Excel parsing and workbook generation runs locally in your browser. All existing HR summary formulas stay unchanged.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* 1. Biometric Upload */}
          <div className="rounded-xl border border-[#F2D6E0] bg-[#FDF6F8] p-4">
            <div className="text-xs font-semibold text-[#581632]">
              1. Biometric Work Duration Dump (.xls / .xlsx)
            </div>
            <p className="mt-1 text-xs text-[#7D4B60]">
              Upload machine export containing InTime &amp; OutTime blocks.
            </p>
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#DFB0C3] bg-white px-3 py-3 text-xs font-medium text-[#581632] transition-colors hover:border-[#9D174D] hover:bg-[#FFF8FA]">
              <Upload className="h-4 w-4 text-[#9D174D]" />
              <span className="truncate">
                {biometricFile ? biometricFile.name : 'Select Biometric File'}
              </span>
              <input
                type="file"
                accept=".xls,.xlsx"
                onChange={handleBiometricUpload}
                className="hidden"
              />
            </label>
            {biometricData && (
              <div className="mt-2.5 text-xs text-[#6E3B51] tabular-nums">
                Parsed <strong className="font-mono text-[#4A192C]">{biometricData.records.size}</strong> codes
                {biometricData.duplicates.length > 0 && (
                  <span className="text-amber-700">
                    {' '}
                    · {biometricData.duplicates.length} duplicate codes
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 2. HR Template Mode */}
          <div className="rounded-xl border border-[#F2D6E0] bg-[#FDF6F8] p-4">
            <div className="text-xs font-semibold text-[#581632]">
              2. HR Workbook Layout
            </div>
            <div className="mt-2 flex items-center gap-1 rounded-lg bg-[#F5DCE5]/70 p-1">
              <button
                type="button"
                onClick={() => setTemplateMode('standard')}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  templateMode === 'standard'
                    ? 'bg-[#9D174D] text-white shadow-sm'
                    : 'text-[#6E3B51] hover:text-[#4A192C]'
                }`}
              >
                Standard Balaji
              </button>
              <button
                type="button"
                onClick={() => setTemplateMode('uploaded')}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  templateMode === 'uploaded'
                    ? 'bg-[#9D174D] text-white shadow-sm'
                    : 'text-[#6E3B51] hover:text-[#4A192C]'
                }`}
              >
                Upload .xlsx Template
              </button>
            </div>

            {templateMode === 'standard' ? (
              <p className="mt-3 text-xs text-[#7D4B60]">
                Builds the <strong>Master</strong> sheet automatically from Employee Master plus Sheet 2 (<strong>LC-EG-SHL-HD</strong>) with date &amp; time breakdown.
              </p>
            ) : (
              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#DFB0C3] bg-white px-3 py-2.5 text-xs font-medium text-[#581632] transition-colors hover:border-[#9D174D]">
                <FileSpreadsheet className="h-4 w-4 text-[#9D174D]" />
                <span className="truncate">
                  {templateFile ? templateFile.name : 'Select HR .xlsx Template'}
                </span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handleTemplateUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* 3. Reporting Month */}
          <div className="rounded-xl border border-[#F2D6E0] bg-[#FDF6F8] p-4">
            <label
              htmlFor="reporting-month-input"
              className="block text-xs font-semibold text-[#581632]"
            >
              3. Reporting Month (YYYY-MM)
            </label>
            <p className="mt-1 text-xs text-[#7D4B60]">
              Auto-reads from uploaded file or select explicitly (never defaults to today&rsquo;s clock).
            </p>
            <div className="relative mt-3">
              <input
                ref={monthInputRef}
                id="reporting-month-input"
                type="month"
                value={reportMonth}
                onChange={(e) => {
                  setReportMonth(e.target.value);
                  setManualMonthSelected(true);
                }}
                onClick={() => {
                  try {
                    (
                      monthInputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null
                    )?.showPicker?.();
                  } catch {
                    // Fallback to default browser input focus
                  }
                }}
                className={`w-full cursor-pointer rounded-lg border border-[#EBC8D6] bg-white px-3 py-2 font-mono text-sm focus:border-[#9D174D] focus:outline-none ${
                  reportMonth ? 'text-[#2A1822]' : 'month-input-empty text-transparent'
                }`}
              />
              {!reportMonth && (
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-[#8C5B70]">
                  Select Month
                </span>
              )}
            </div>
            {eligibility && (
              <div className="mt-2.5 text-xs text-[#6E3B51] tabular-nums">
                Eligible:{' '}
                <strong className="font-mono text-emerald-700">
                  {eligibility.eligible.length}
                </strong>{' '}
                · Excluded:{' '}
                <strong className="font-mono text-[#4A192C]">
                  {eligibility.excluded.length}
                </strong>
              </div>
            )}
          </div>
        </div>

        {/* Excluded preview toggle */}
        {eligibility && eligibility.excluded.length > 0 && (
          <div className="mt-4 rounded-xl border border-[#F2D6E0] bg-[#FDF2F6] px-4 py-3">
            <button
              type="button"
              onClick={() => setShowExcluded((prev) => !prev)}
              className="flex w-full items-center justify-between text-xs font-medium text-[#581632]"
            >
              <span>
                {eligibility.excluded.length} employee(s) excluded for {reportMonth} based on Joining/Relieving Dates or Inactive status
              </span>
              {showExcluded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {showExcluded && (
              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#F0D3DE] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                {eligibility.excluded.map((ex) => (
                  <div key={ex.employee.id} className="text-xs text-[#6E3B51]">
                    <span className="font-mono font-semibold text-[#4A192C]">
                      {ex.employee.code}
                    </span>{' '}
                    · {ex.employee.name} — <span className="text-[#8C5B70]">{ex.reason}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {monthMismatchWarning && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{monthMismatchWarning}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMessage}
          </div>
        )}

        {statusMessage && !errorMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-pink-200 bg-[#FCEBF1] px-4 py-3 text-sm text-[#581632]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#9D174D]" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Auto-fill Daily Status Toggle */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#F2D6E0] bg-[#FDF6F8] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-semibold text-[#581632]">
              Auto-fill Daily Status (P / W/o / No Punch / Only In / Only Out)
            </div>
            <p className="mt-0.5 text-xs text-[#7D4B60]">
              Marks Present (&le; 09:45 &amp; &ge; 18:30), Sunday as W/o, missing punches, and highlights Late/Early cells in light yellow for HR manual LC/SHL/EG/HD entry (plus Sheet 2 breakdown).
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoMarkDailyStatus}
            onClick={() => setAutoMarkDailyStatus((prev) => !prev)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              autoMarkDailyStatus
                ? 'border-[#9D174D] bg-[#9D174D] text-white'
                : 'border-[#EBC8D6] bg-white text-[#581632] hover:bg-[#FCE7F3]'
            }`}
          >
            <span>{autoMarkDailyStatus ? 'ON · Auto-mark & Highlight' : 'OFF · Keep Total Blank'}</span>
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#F5E1E8] pt-4">
          <div className="text-xs text-[#7D4B60]">
            Master directory currently has <strong className="font-mono text-[#4A192C]">{employees.length}</strong> total employees.
          </div>
          <button
            type="button"
            disabled={!canGenerate}
            onClick={handleGenerateClick}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9D174D] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#831843] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>{processing ? 'Processing...' : 'Generate Monthly Excel'}</span>
          </button>
        </div>
      </section>

      {/* Result & Interactive Browser Preview */}
      {activeReport && (
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6 space-y-5">
          <div className="flex flex-col gap-4 border-b border-[#F5E1E8] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#4A192C]">
                Generated Report: {activeReport.monthLabel}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E3B51] tabular-nums">
                <span className="font-mono">{activeReport.fileName}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Matched:{' '}
                  <strong className="font-mono text-emerald-700">
                    {activeReport.matchedCount}/{activeReport.eligibleCount}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Missing:{' '}
                  <strong className="font-mono text-amber-700">
                    {activeReport.missingCount}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Partial Days Staff:{' '}
                  <strong className="font-mono text-[#4A192C]">
                    {activeReport.exceptions.partialPunches.length}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Unmatched Bio:{' '}
                  <strong className="font-mono text-[#4A192C]">
                    {
                      activeReport.exceptions.unmatchedBiometric.filter(
                        (u) => u.inPunchCount > 0 || u.outPunchCount > 0
                      ).length
                    }
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenExceptions}
                className="rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3.5 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] whitespace-nowrap"
              >
                Inspect Exceptions
              </button>
              <button
                type="button"
                onClick={handleDownloadActive}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[#831843] whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>Download {activeReport.fileName}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A66982]" />
              <input
                type="text"
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                placeholder="Filter preview by code or name..."
                className="w-full rounded-lg border border-[#EBC8D6] py-1.5 pl-9 pr-3 text-xs text-[#2A1822] focus:border-[#9D174D] focus:outline-none"
              />
            </div>
            <div className="text-xs text-[#7D4B60]">
              Showing {filteredPreviewRows.length} eligible employees across {activeReport.daysInMonth} days
            </div>
          </div>

          {activeReport.autoMarkDailyStatus && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#F2D6E0] bg-[#FDF6F8] px-3.5 py-2.5 text-[11px] text-[#581632]">
              <span className="font-semibold">Status Legend:</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-emerald-300 bg-[#E8F4F2]" />
                <strong>P</strong> Present (&le;09:45 &amp; &ge;18:30)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-stone-300 bg-[#F7F4EA]" />
                <strong>W/o</strong> Sunday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-pink-300 bg-[#FCE7F3]" />
                <strong>No Punch</strong> Missing both
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-orange-300 bg-[#FFEDD5]" />
                <strong>Only In / Only Out</strong> Single punch
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded border border-amber-300 bg-[#FEF3C7]" />
                <strong>Yellow Blank</strong> Late / Early (HR manual entry)
              </span>
            </div>
          )}

          {/* Horizontal scrollable matrix preview */}
          <div className="overflow-x-auto rounded-xl border border-[#F2D6E0]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#F2D6E0] bg-[#FDF2F6] font-semibold text-[#6E3B51]">
                  <th className="sticky left-0 z-10 bg-[#FDF2F6] px-3 py-2 border-r border-[#F2D6E0]">
                    S.No
                  </th>
                  <th className="sticky left-11 z-10 bg-[#FDF2F6] px-3 py-2 border-r border-[#F2D6E0]">
                    Code
                  </th>
                  <th className="px-3 py-2 min-w-[160px]">Employee Name</th>
                  <th className="px-3 py-2">Match</th>
                  <th className="px-2 py-2">Row</th>
                  {Array.from({ length: activeReport.daysInMonth }, (_, i) => (
                    <th key={i + 1} className="px-2 py-2 text-center font-mono min-w-[64px]">
                      {i + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F7E7ED]">
                {filteredPreviewRows.map((row) => {
                  const rowSpan = activeReport.autoMarkDailyStatus ? 3 : 2;
                  return (
                    <React.Fragment key={row.code}>
                      <tr className={row.matched ? 'bg-white' : 'bg-amber-50/40'}>
                        <td
                          rowSpan={rowSpan}
                          className="sticky left-0 z-10 border-r border-[#F2D6E0] bg-inherit px-3 py-2 font-mono text-[#8C5B70] tabular-nums align-middle"
                        >
                          {row.serial}
                        </td>
                        <td
                          rowSpan={rowSpan}
                          className="sticky left-11 z-10 border-r border-[#F2D6E0] bg-inherit px-3 py-2 font-mono font-semibold text-[#4A192C] tabular-nums align-middle"
                        >
                          {row.code}
                        </td>
                        <td rowSpan={rowSpan} className="px-3 py-2 align-middle">
                          <div className="font-medium text-[#2A1822]">{row.name}</div>
                          {row.reasonNote && (
                            <div className="text-[11px] text-[#7D4B60]">{row.reasonNote}</div>
                          )}
                        </td>
                        <td rowSpan={rowSpan} className="px-3 py-2 align-middle whitespace-nowrap">
                          {row.matched ? (
                            <span className="font-semibold text-emerald-700">
                              Matched ({row.inPunchCount}/{row.outPunchCount})
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700">Missing</span>
                          )}
                        </td>
                        <td className="px-2 py-1 font-medium text-[#8C5B70]">In</td>
                        {row.inTimes.map((t, idx) => (
                          <td
                            key={idx}
                            className="px-2 py-1 text-center font-mono text-[11px] text-[#2A1822] tabular-nums"
                          >
                            {t || ''}
                          </td>
                        ))}
                      </tr>
                      <tr className={row.matched ? 'bg-[#FFF8FA]' : 'bg-amber-50/40'}>
                        <td className="px-2 py-1 font-medium text-[#8C5B70]">Out</td>
                        {row.outTimes.map((t, idx) => (
                          <td
                            key={idx}
                            className="px-2 py-1 text-center font-mono text-[11px] text-[#6E3B51] tabular-nums"
                          >
                            {t || ''}
                          </td>
                        ))}
                      </tr>
                      {activeReport.autoMarkDailyStatus && (
                        <tr className="border-b-2 border-[#EBC8D6] bg-[#FDF6F8]">
                          <td className="px-2 py-1 font-semibold text-[#581632]">Total</td>
                          {row.dailyStatuses.map((st, idx) => {
                            let cellClass = 'text-[#6E3B51]';
                            if (st.kind === 'present') {
                              cellClass = 'bg-[#E8F4F2] font-semibold text-[#166534]';
                            } else if (st.kind === 'weekoff') {
                              cellClass = 'bg-[#F7F4EA] font-semibold text-[#6B5B3E]';
                            } else if (st.kind === 'nopunch') {
                              cellClass = 'bg-[#FCE7F3] font-semibold text-[#9D174D]';
                            } else if (st.kind === 'partial') {
                              cellClass = 'bg-[#FFEDD5] font-semibold text-[#B45309]';
                            } else if (st.kind === 'review') {
                              cellClass = 'bg-[#FEF3C7] text-[#92400E]';
                            }
                            return (
                              <td
                                key={idx}
                                className={`px-1.5 py-1 text-center text-[10px] whitespace-nowrap ${cellClass}`}
                                title={
                                  st.kind === 'review'
                                    ? 'Late/Early punch — blank cell highlighted for HR manual LC/SHL/EG/HD entry'
                                    : st.label || ''
                                }
                              >
                                {st.label || ''}
                              </td>
                            );
                          })}
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Overwrite History Confirmation Modal */}
      {overwriteConfirmOpen && existingHistoryForMonth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1822]/45 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-[#F2D6E0] bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-[#4A192C]">
              Replace Existing History for {existingHistoryForMonth.monthLabel}?
            </h3>
            <p className="mt-2 text-sm text-[#6E3B51]">
              A saved report run already exists for{' '}
              <strong>{existingHistoryForMonth.monthLabel}</strong> (generated{' '}
              {new Date(existingHistoryForMonth.generatedAt).toLocaleDateString('en-IN')}). Do you want to update the saved history entry with this new generation?
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverwriteConfirmOpen(false)}
                className="rounded-lg border border-[#EBC8D6] bg-white px-3.5 py-2 text-xs font-medium text-[#581632] hover:bg-[#FDF2F6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverwriteConfirmOpen(false);
                  void runGeneration(false);
                }}
                className="rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3.5 py-2 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3]"
              >
                Download Only (Keep Old History)
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverwriteConfirmOpen(false);
                  void runGeneration(true);
                }}
                className="rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white hover:bg-[#831843]"
              >
                Overwrite &amp; Generate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
