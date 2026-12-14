import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileSpreadsheet,
  History,
  PieChart,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Employee,
  GeneratedReportResult,
  NavSection,
  ReportHistoryEntry,
} from '../types/hr';

interface DashboardViewProps {
  employees: Employee[];
  history: ReportHistoryEntry[];
  activeReport: GeneratedReportResult | null;
  onNavigate: (section: NavSection) => void;
}

interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color: string;
  bgTint: string;
  textColor: string;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  employees,
  history,
  activeReport,
  onNavigate,
}) => {
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);

  const totalCount = employees.length;
  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'Active').length,
    [employees]
  );
  const inactiveCount = totalCount - activeCount;
  const activePct = totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0;

  const latestHistory = history[0] || null;

  const currentMonthLabel = activeReport
    ? activeReport.monthLabel
    : latestHistory?.monthLabel ?? null;
  const currentEligible = activeReport
    ? activeReport.eligibleCount
    : latestHistory?.eligibleCount ?? null;
  const currentMatched = activeReport
    ? activeReport.matchedCount
    : latestHistory?.matchedCount ?? null;
  const currentMissing = activeReport
    ? activeReport.missingCount
    : latestHistory?.missingCount ?? null;
  const currentExcluded = activeReport
    ? activeReport.excludedCount
    : latestHistory?.excludedCount ?? inactiveCount;
  const currentPartial = activeReport
    ? activeReport.exceptions.partialPunches.length
    : latestHistory?.partialPunchEmployeeCount ?? 0;
  const currentUnmatched = activeReport
    ? activeReport.exceptions.unmatchedBiometric.filter(
        (u) => u.inPunchCount > 0 || u.outPunchCount > 0
      ).length
    : latestHistory?.unmatchedBioWithPunchCount ?? 0;
  const currentDuplicates = activeReport
    ? activeReport.exceptions.duplicateBiometric.length
    : latestHistory?.duplicateBioCount ?? 0;

  const matchPct =
    currentMatched !== null && currentEligible && currentEligible > 0
      ? Math.round((currentMatched / currentEligible) * 100)
      : null;

  const totalExceptions =
    (currentMissing ?? 0) + currentPartial + currentUnmatched + currentDuplicates;

  // Donut Chart Segments
  const donutData = useMemo(() => {
    if (currentMatched !== null && currentMissing !== null) {
      const segments: DonutSegment[] = [
        {
          id: 'matched',
          label: 'Biometric Matched',
          value: currentMatched,
          color: '#10B981',
          bgTint: 'bg-emerald-50',
          textColor: 'text-emerald-700',
        },
        {
          id: 'missing',
          label: 'Missing in Biometric',
          value: currentMissing,
          color: '#F59E0B',
          bgTint: 'bg-amber-50',
          textColor: 'text-amber-700',
        },
        {
          id: 'excluded',
          label: 'Inactive / Excluded',
          value: currentExcluded,
          color: '#F43F5E',
          bgTint: 'bg-rose-50',
          textColor: 'text-rose-700',
        },
      ];
      return {
        title: `Attendance Coverage (${currentMonthLabel})`,
        subtitle: 'Eligible & inactive staff distribution for latest report',
        centerLabel: matchPct !== null ? `${matchPct}%` : '—',
        centerSub: 'Match Rate',
        segments,
      };
    }

    return {
      title: 'Workforce Status Breakdown',
      subtitle: 'Active vs Inactive records in Employee Master',
      centerLabel: `${activePct}%`,
      centerSub: 'Active Staff',
      segments: [
        {
          id: 'active',
          label: 'Active Employees',
          value: activeCount,
          color: '#10B981',
          bgTint: 'bg-emerald-50',
          textColor: 'text-emerald-700',
        },
        {
          id: 'inactive',
          label: 'Inactive Employees',
          value: inactiveCount,
          color: '#F43F5E',
          bgTint: 'bg-rose-50',
          textColor: 'text-rose-700',
        },
      ],
    };
  }, [
    currentMatched,
    currentMissing,
    currentExcluded,
    currentMonthLabel,
    matchPct,
    activePct,
    activeCount,
    inactiveCount,
  ]);

  const donutTotal = useMemo(
    () => donutData.segments.reduce((acc, s) => acc + s.value, 0),
    [donutData]
  );

  const donutArcs = useMemo(() => {
    const radius = 62;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return donutData.segments.map((seg) => {
      const ratio = donutTotal > 0 ? seg.value / donutTotal : 0;
      const length = ratio * circumference;
      const arc = {
        ...seg,
        radius,
        circumference,
        dashArray: `${length} ${circumference}`,
        dashOffset: -offset,
        pct: Math.round(ratio * 100),
      };
      offset += length;
      return arc;
    });
  }, [donutData, donutTotal]);

  // Daily Attendance Breakdown from Active Report (if autoMarkDailyStatus enabled)
  const dailyBreakdown = useMemo(() => {
    if (!activeReport || !activeReport.autoMarkDailyStatus) return null;
    const counts = {
      present: 0,
      weekoff: 0,
      review: 0,
      partial: 0,
      nopunch: 0,
    };
    for (const row of activeReport.previewRows) {
      for (const st of row.dailyStatuses) {
        if (st.kind === 'present') counts.present++;
        else if (st.kind === 'weekoff') counts.weekoff++;
        else if (st.kind === 'review') counts.review++;
        else if (st.kind === 'partial') counts.partial++;
        else if (st.kind === 'nopunch') counts.nopunch++;
      }
    }
    const totalCells =
      counts.present + counts.weekoff + counts.review + counts.partial + counts.nopunch;
    if (totalCells === 0) return null;

    return {
      totalCells,
      items: [
        {
          label: 'Present (P)',
          count: counts.present,
          pct: Math.round((counts.present / totalCells) * 100),
          barColor: 'bg-emerald-500',
          textColor: 'text-emerald-700',
        },
        {
          label: 'Week Off (W/o)',
          count: counts.weekoff,
          pct: Math.round((counts.weekoff / totalCells) * 100),
          barColor: 'bg-indigo-500',
          textColor: 'text-indigo-700',
        },
        {
          label: 'Late / Early Review',
          count: counts.review,
          pct: Math.round((counts.review / totalCells) * 100),
          barColor: 'bg-amber-400',
          textColor: 'text-amber-700',
        },
        {
          label: 'Single Punch (Only In/Out)',
          count: counts.partial,
          pct: Math.round((counts.partial / totalCells) * 100),
          barColor: 'bg-orange-500',
          textColor: 'text-orange-700',
        },
        {
          label: 'No Punch',
          count: counts.nopunch,
          pct: Math.round((counts.nopunch / totalCells) * 100),
          barColor: 'bg-pink-500',
          textColor: 'text-pink-700',
        },
      ],
    };
  }, [activeReport]);

  // History Monthly Trend (up to 6 most recent runs, chronological left-to-right)
  const historyTrend = useMemo(() => {
    const recent = [...history].slice(0, 6).reverse();
    const maxEligible = Math.max(
      1,
      ...recent.map((h) => Math.max(h.eligibleCount, h.matchedCount + h.missingCount))
    );
    return { items: recent, maxEligible };
  }, [history]);

  const exceptionBars = useMemo(() => {
    const items = [
      {
        label: 'Missing in Biometric',
        count: currentMissing ?? 0,
        color: 'bg-amber-500',
        text: 'text-amber-700',
      },
      {
        label: 'Single-Punch Staff',
        count: currentPartial,
        color: 'bg-orange-500',
        text: 'text-orange-700',
      },
      {
        label: 'Unmatched Biometric Codes',
        count: currentUnmatched,
        color: 'bg-rose-500',
        text: 'text-rose-700',
      },
      {
        label: 'Duplicate Biometric Codes',
        count: currentDuplicates,
        color: 'bg-violet-500',
        text: 'text-violet-700',
      },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.count));
    return { items, maxVal };
  }, [currentMissing, currentPartial, currentUnmatched, currentDuplicates]);

  const hoveredArc = donutArcs.find((a) => a.id === hoveredSegment) || null;

  return (
    <div className="space-y-6">
      {/* Vibrant HR Executive Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#831843] via-[#BE185D] to-[#E11D48] p-6 text-white shadow-sm">
        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-pink-100">
              Balaji Group · Attendance Command Center
            </div>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
              HR Attendance &amp; Biometric Analytics
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-pink-50/90">
              {currentMonthLabel
                ? `Latest processed cycle: ${currentMonthLabel} (${currentMatched ?? 0}/${currentEligible ?? activeCount} matched). Manage your active roster and export formatted HR Excel sheets.`
                : `${activeCount} active employees ready in Master Directory. Upload your biometric Work Duration report to generate this month's Excel sheet.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/25 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>Employee Master</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#9D174D] shadow-sm transition-colors hover:bg-pink-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Generate Monthly Excel</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4 Colorful KPI Cards */}
      <section aria-label="Workforce and report metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Total Workforce */}
          <div className="rounded-xl border border-[#F2D6E0] bg-white p-5 transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#8C4A64]">
                  Total Employees
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-[#4A192C] tabular-nums">
                  {totalCount}
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-rose-600 text-white shadow-sm">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-pink-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-500"
                style={{ width: totalCount > 0 ? '100%' : '0%' }}
              />
            </div>
            <div className="mt-2 text-xs text-[#7D4B60]">
              {activeCount} active · {inactiveCount} inactive in directory
            </div>
          </div>

          {/* KPI 2: Active Workforce */}
          <div className="rounded-xl border border-emerald-200/80 bg-white p-5 transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Active Ratio
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
                  {activePct}%
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                <UserCheck className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-emerald-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                style={{ width: `${activePct}%` }}
              />
            </div>
            <div className="mt-2 text-xs text-[#6E3B51]">
              <strong className="font-mono text-emerald-700">{activeCount}</strong> active employees eligible
            </div>
          </div>

          {/* KPI 3: Biometric Match Rate */}
          <div className="rounded-xl border border-violet-200/80 bg-white p-5 transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-violet-700">
                  Biometric Match
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-violet-700 tabular-nums">
                  {matchPct !== null ? `${matchPct}%` : '—'}
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-sm">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-violet-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all"
                style={{ width: `${matchPct ?? 0}%` }}
              />
            </div>
            <div className="mt-2 text-xs text-[#6E3B51]">
              {currentMatched !== null && currentEligible !== null
                ? `${currentMatched} of ${currentEligible} matched (${currentMonthLabel})`
                : 'Generate a report to see match rate'}
            </div>
          </div>

          {/* KPI 4: Exceptions & Attention */}
          <div className="rounded-xl border border-amber-200/80 bg-white p-5 transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                  Exceptions / Alerts
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-amber-700 tabular-nums">
                  {currentMatched !== null ? totalExceptions : history.length}
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                style={{
                  width:
                    currentMatched !== null
                      ? `${Math.min(100, Math.max(8, totalExceptions * 4))}%`
                      : history.length > 0
                      ? '100%'
                      : '0%',
                }}
              />
            </div>
            <div className="mt-2 text-xs text-[#6E3B51]">
              {currentMatched !== null
                ? `${currentMissing ?? 0} missing · ${currentPartial} partial · ${currentUnmatched} unmatched`
                : `${history.length} saved monthly reports`}
            </div>
          </div>
        </div>
      </section>

      {/* Visual Charts Row: Donut Chart + Daily Pulse / Monthly Trend Bar Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 1: Interactive SVG Donut Chart */}
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#4A192C]">
                {donutData.title}
              </h3>
              <p className="mt-0.5 text-xs text-[#7D4B60]">{donutData.subtitle}</p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FCEBF1] text-[#9D174D]">
              <PieChart className="h-4 w-4" />
            </div>
          </div>

          <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative flex shrink-0 items-center justify-center">
              <svg viewBox="0 0 160 160" className="h-44 w-44 -rotate-90">
                <circle
                  cx="80"
                  cy="80"
                  r="62"
                  fill="none"
                  stroke="#FCE7F3"
                  strokeWidth="20"
                />
                {donutArcs.map((arc) => {
                  const isHovered = hoveredSegment === arc.id;
                  return (
                    <circle
                      key={arc.id}
                      cx="80"
                      cy="80"
                      r={arc.radius}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={isHovered ? 24 : 20}
                      strokeDasharray={arc.dashArray}
                      strokeDashoffset={arc.dashOffset}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setHoveredSegment(arc.id)}
                      onMouseLeave={() => setHoveredSegment(null)}
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <div className="font-mono text-2xl font-bold text-[#4A192C] tabular-nums">
                  {hoveredArc ? `${hoveredArc.pct}%` : donutData.centerLabel}
                </div>
                <div className="mt-0.5 max-w-[90px] text-[11px] font-medium text-[#7D4B60]">
                  {hoveredArc ? hoveredArc.label : donutData.centerSub}
                </div>
              </div>
            </div>

            <div className="w-full flex-1 space-y-3">
              {donutArcs.map((seg) => (
                <div
                  key={seg.id}
                  onMouseEnter={() => setHoveredSegment(seg.id)}
                  onMouseLeave={() => setHoveredSegment(null)}
                  className={`rounded-lg border p-2.5 transition-colors cursor-pointer ${
                    hoveredSegment === seg.id
                      ? 'border-[#DFB0C3] bg-[#FDF6F8]'
                      : 'border-[#F5E1E8] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium text-[#4A192C]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className={`font-mono font-semibold tabular-nums ${seg.textColor}`}>
                      {seg.value} ({seg.pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${seg.pct}%`,
                        backgroundColor: seg.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Chart 2: Daily Attendance Distribution OR Monthly Report History Bar Chart */}
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#4A192C]">
                {dailyBreakdown
                  ? `Daily Status Breakdown — ${activeReport?.monthLabel}`
                  : historyTrend.items.length > 0
                  ? 'Monthly Report Match Trend'
                  : 'Monthly Attendance Pipeline'}
              </h3>
              <p className="mt-0.5 text-xs text-[#7D4B60]">
                {dailyBreakdown
                  ? `Across ${activeReport?.eligibleCount} eligible employees × ${activeReport?.daysInMonth} days`
                  : historyTrend.items.length > 0
                  ? 'Biometric matched vs missing & partial staff across generated months'
                  : 'Complete these 3 quick steps to visualize your monthly attendance analytics'}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <BarChart3 className="h-4 w-4" />
            </div>
          </div>

          {dailyBreakdown ? (
            <div className="mt-5 space-y-4">
              {/* Multi-color stacked overview strip */}
              <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#FDF2F6]">
                {dailyBreakdown.items.map((item) => (
                  <div
                    key={item.label}
                    className={`${item.barColor} transition-all`}
                    style={{ width: `${Math.max(item.pct, item.count > 0 ? 2 : 0)}%` }}
                    title={`${item.label}: ${item.count} (${item.pct}%)`}
                  />
                ))}
              </div>

              <div className="space-y-3">
                {dailyBreakdown.items.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#4A192C]">{item.label}</span>
                      <span className={`font-mono font-semibold tabular-nums ${item.textColor}`}>
                        {item.count} cells ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FDF2F6]">
                      <div
                        className={`h-full rounded-full ${item.barColor} transition-all duration-300`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : historyTrend.items.length > 0 ? (
            <div className="mt-5">
              <div className="flex h-52 items-end gap-4 border-b border-[#F2D6E0] px-2 pb-2">
                {historyTrend.items.map((item) => {
                  const matchedH = Math.max(
                    6,
                    Math.round((item.matchedCount / historyTrend.maxEligible) * 160)
                  );
                  const missingH = Math.max(
                    item.missingCount > 0 ? 6 : 0,
                    Math.round((item.missingCount / historyTrend.maxEligible) * 160)
                  );
                  const partialH = Math.max(
                    item.partialPunchEmployeeCount > 0 ? 6 : 0,
                    Math.round(
                      (item.partialPunchEmployeeCount / historyTrend.maxEligible) * 160
                    )
                  );
                  return (
                    <div
                      key={item.id}
                      className="flex flex-1 flex-col items-center justify-end gap-2"
                    >
                      <div className="flex w-full max-w-[78px] items-end justify-center gap-1.5">
                        <div className="flex flex-col items-center">
                          <span className="mb-1 font-mono text-[10px] font-semibold text-emerald-700">
                            {item.matchedCount}
                          </span>
                          <div
                            className="w-5 rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400"
                            style={{ height: `${matchedH}px` }}
                            title={`Matched: ${item.matchedCount}`}
                          />
                        </div>
                        <div className="flex flex-col items-center">
                          {item.missingCount > 0 && (
                            <span className="mb-1 font-mono text-[10px] font-semibold text-amber-700">
                              {item.missingCount}
                            </span>
                          )}
                          <div
                            className="w-5 rounded-t-md bg-gradient-to-t from-amber-500 to-amber-300"
                            style={{ height: `${missingH}px` }}
                            title={`Missing: ${item.missingCount}`}
                          />
                        </div>
                        <div className="flex flex-col items-center">
                          {item.partialPunchEmployeeCount > 0 && (
                            <span className="mb-1 font-mono text-[10px] font-semibold text-pink-700">
                              {item.partialPunchEmployeeCount}
                            </span>
                          )}
                          <div
                            className="w-5 rounded-t-md bg-gradient-to-t from-pink-600 to-rose-400"
                            style={{ height: `${partialH}px` }}
                            title={`Partial Staff: ${item.partialPunchEmployeeCount}`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex gap-4 px-2">
                {historyTrend.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex-1 truncate text-center font-mono text-[11px] font-medium text-[#581632]"
                  >
                    {item.monthLabel}
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#6E3B51]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Matched
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                  Missing in Biometric
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-pink-500" />
                  Single-Punch Staff
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="font-mono text-xs font-bold text-emerald-700">STEP 01 · READY</div>
                <div className="mt-1.5 text-sm font-semibold text-[#2A1822]">
                  Employee Master ({activeCount} Active)
                </div>
                <p className="mt-1 text-xs text-[#6E3B51]">
                  Upload Excel with S.No, Emp. Code, Emp. Name &amp; Status anytime.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('employees')}
                  className="mt-3 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Open Directory &rarr;
                </button>
              </div>

              <div className="rounded-xl border border-pink-200 bg-[#FDF2F6] p-4">
                <div className="font-mono text-xs font-bold text-[#9D174D]">STEP 02 · NEXT</div>
                <div className="mt-1.5 text-sm font-semibold text-[#2A1822]">
                  Upload Biometric Dump
                </div>
                <p className="mt-1 text-xs text-[#6E3B51]">
                  Upload machine Work Duration `.xls` / `.xlsx` to match all active staff.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="mt-3 text-xs font-semibold text-[#9D174D] hover:underline"
                >
                  Go to Attendance &rarr;
                </button>
              </div>

              <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
                <div className="font-mono text-xs font-bold text-violet-700">STEP 03 · EXPORT</div>
                <div className="mt-1.5 text-sm font-semibold text-[#2A1822]">
                  Auto-Mark &amp; Download
                </div>
                <p className="mt-1 text-xs text-[#6E3B51]">
                  Get Present, Week Off, Missing Punch highlights &amp; HR formulas ready.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="mt-3 text-xs font-semibold text-violet-700 hover:underline"
                >
                  Generate Sheet &rarr;
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Exception Breakdown Chart + Quick Workflow / Recent Reports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Exceptions Horizontal Bars */}
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#4A192C]">
                Exception Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-[#7D4B60]">
                {currentMonthLabel
                  ? `Issues detected for ${currentMonthLabel}`
                  : 'Run Monthly Attendance to inspect biometric exceptions'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exceptions')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#EBC8D6] bg-[#FDF6F8] px-3 py-1.5 text-xs font-medium text-[#581632] hover:bg-[#FCE7F3] whitespace-nowrap"
            >
              <span>Inspect</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {exceptionBars.items.map((bar) => {
              const pct = Math.round((bar.count / exceptionBars.maxVal) * 100);
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#4A192C]">{bar.label}</span>
                    <span className={`font-mono font-semibold tabular-nums ${bar.text}`}>
                      {bar.count}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FDF2F6]">
                    <div
                      className={`h-full rounded-full ${bar.color} transition-all duration-300`}
                      style={{ width: bar.count > 0 ? `${Math.max(pct, 6)}%` : '0%' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Monthly Runs / Quick Actions */}
        <section className="rounded-xl border border-[#F2D6E0] bg-white p-6 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#F5E1E8] pb-4">
            <div>
              <h3 className="text-base font-semibold text-[#4A192C]">
                Recent Monthly Runs
              </h3>
              <p className="mt-0.5 text-xs text-[#7D4B60]">
                Saved browser report history
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#9D174D] hover:underline whitespace-nowrap"
            >
              <span>All History</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {history.length === 0 ? (
            <div className="mt-5 flex flex-col items-start gap-3 rounded-xl border border-dashed border-[#EBC8D6] bg-[#FDF6F8] p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FCEBF1] text-[#9D174D]">
                <History className="h-5 w-5" />
              </div>
              <p className="text-sm text-[#6E3B51]">
                No saved monthly runs yet. Once you generate an attendance report, monthly trends and match statistics appear here automatically.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-lg bg-[#9D174D] px-4 py-2 text-xs font-medium text-white hover:bg-[#831843]"
              >
                Generate First Report
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[#F5E1E8]">
              {history.slice(0, 4).map((run) => {
                const rate =
                  run.eligibleCount > 0
                    ? Math.round((run.matchedCount / run.eligibleCount) * 100)
                    : 0;
                return (
                  <div
                    key={run.id}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#4A192C]">
                        {run.monthLabel}
                      </div>
                      <div className="truncate font-mono text-xs text-[#7D4B60]">
                        {run.fileName}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="font-mono text-xs font-semibold text-emerald-700">
                          {run.matchedCount}/{run.eligibleCount} matched
                        </div>
                        <div className="font-mono text-[11px] text-[#8C5B70]">
                          {rate}% coverage
                        </div>
                      </div>
                      <div className="h-8 w-1.5 overflow-hidden rounded-full bg-pink-100">
                        <div
                          className="w-full rounded-full bg-emerald-500"
                          style={{ height: `${rate}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
