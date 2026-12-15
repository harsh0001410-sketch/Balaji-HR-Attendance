import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  History,
  PieChart,
  Settings,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Employee,
  GeneratedReportResult,
  Holiday,
  NavSection,
  ReportHistoryEntry,
} from '../types/hr';

interface DashboardViewProps {
  employees: Employee[];
  holidays?: Holiday[];
  history: ReportHistoryEntry[];
  activeReport: GeneratedReportResult | null;
  onNavigate: (section: NavSection) => void;
}

interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color: string;
  gradientId: string;
  gradientFrom: string;
  gradientTo: string;
  textColor: string;
}

type TrendRange = '6M' | '12M' | 'ALL';
type RightChartMode = 'daily' | 'trend';

export const DashboardView: React.FC<DashboardViewProps> = ({
  employees,
  holidays = [],
  history,
  activeReport,
  onNavigate,
}) => {
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('auto');
  const [trendRange, setTrendRange] = useState<TrendRange>('6M');
  const [rightChartMode, setRightChartMode] = useState<RightChartMode>('trend');

  const totalCount = employees.length;
  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'Active').length,
    [employees]
  );
  const inactiveCount = totalCount - activeCount;
  const activePct = totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0;

  // Resolve active vs selected history period for Coverage & Exceptions cards
  const periodOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string }> = [];
    if (activeReport) {
      opts.push({
        key: 'active',
        label: `${activeReport.monthLabel} (Current)`,
      });
    }
    for (const item of history) {
      if (activeReport && item.reportMonth === activeReport.reportMonth) continue;
      opts.push({ key: item.id, label: item.monthLabel });
    }
    return opts;
  }, [activeReport, history]);

  const effectivePeriodKey = useMemo(() => {
    if (selectedPeriodKey !== 'auto') {
      if (selectedPeriodKey === 'active' && activeReport) return 'active';
      if (history.some((h) => h.id === selectedPeriodKey)) return selectedPeriodKey;
    }
    if (activeReport) return 'active';
    if (history[0]) return history[0].id;
    return 'none';
  }, [selectedPeriodKey, activeReport, history]);

  const selectedHistoryEntry = useMemo(
    () =>
      effectivePeriodKey !== 'active' && effectivePeriodKey !== 'none'
        ? history.find((h) => h.id === effectivePeriodKey) || null
        : null,
    [effectivePeriodKey, history]
  );

  const usingActiveReport = effectivePeriodKey === 'active' && activeReport !== null;

  const currentMonthLabel = usingActiveReport
    ? activeReport.monthLabel
    : selectedHistoryEntry?.monthLabel ?? null;
  const currentEligible = usingActiveReport
    ? activeReport.eligibleCount
    : selectedHistoryEntry?.eligibleCount ?? null;
  const currentMatched = usingActiveReport
    ? activeReport.matchedCount
    : selectedHistoryEntry?.matchedCount ?? null;
  const currentMissing = usingActiveReport
    ? activeReport.missingCount
    : selectedHistoryEntry?.missingCount ?? null;
  const currentExcluded = usingActiveReport
    ? activeReport.excludedCount
    : selectedHistoryEntry?.excludedCount ?? inactiveCount;
  const currentPartial = usingActiveReport
    ? activeReport.exceptions.partialPunches.length
    : selectedHistoryEntry?.partialPunchEmployeeCount ?? 0;
  const currentUnmatched = usingActiveReport
    ? activeReport.exceptions.unmatchedBiometric.filter(
        (u) => u.inPunchCount > 0 || u.outPunchCount > 0
      ).length
    : selectedHistoryEntry?.unmatchedBioWithPunchCount ?? 0;
  const currentDuplicates = usingActiveReport
    ? activeReport.exceptions.duplicateBiometric.length
    : selectedHistoryEntry?.duplicateBioCount ?? 0;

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
          gradientId: 'donutGradMatched',
          gradientFrom: '#38BDF8',
          gradientTo: '#10B981',
          textColor: 'text-emerald-300',
        },
        {
          id: 'missing',
          label: 'Missing in Biometric',
          value: currentMissing,
          color: '#F59E0B',
          gradientId: 'donutGradMissing',
          gradientFrom: '#FBBF24',
          gradientTo: '#F97316',
          textColor: 'text-amber-300',
        },
        {
          id: 'excluded',
          label: 'Inactive / Excluded',
          value: currentExcluded,
          color: '#F43F5E',
          gradientId: 'donutGradExcluded',
          gradientFrom: '#FB7185',
          gradientTo: '#E11D48',
          textColor: 'text-rose-300',
        },
      ];
      return {
        title: `Attendance Coverage (${currentMonthLabel})`,
        subtitle: 'Eligible & excluded staff distribution for selected cycle',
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
          gradientId: 'donutGradActive',
          gradientFrom: '#38BDF8',
          gradientTo: '#10B981',
          textColor: 'text-emerald-300',
        },
        {
          id: 'inactive',
          label: 'Inactive Employees',
          value: inactiveCount,
          color: '#F43F5E',
          gradientId: 'donutGradInactive',
          gradientFrom: '#FB7185',
          gradientTo: '#E11D48',
          textColor: 'text-rose-300',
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
    const radius = 60;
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
          barColor: 'bg-gradient-to-r from-emerald-500 to-teal-400',
          textColor: 'text-emerald-300',
        },
        {
          label: 'Week Off / Holiday (W/o)',
          count: counts.weekoff,
          pct: Math.round((counts.weekoff / totalCells) * 100),
          barColor: 'bg-gradient-to-r from-sky-500 to-indigo-400',
          textColor: 'text-sky-300',
        },
        {
          label: 'Late / Early Review',
          count: counts.review,
          pct: Math.round((counts.review / totalCells) * 100),
          barColor: 'bg-gradient-to-r from-amber-500 to-yellow-400',
          textColor: 'text-amber-300',
        },
        {
          label: 'Single Punch (Only In/Out)',
          count: counts.partial,
          pct: Math.round((counts.partial / totalCells) * 100),
          barColor: 'bg-gradient-to-r from-orange-500 to-amber-400',
          textColor: 'text-orange-300',
        },
        {
          label: 'No Punch',
          count: counts.nopunch,
          pct: Math.round((counts.nopunch / totalCells) * 100),
          barColor: 'bg-gradient-to-r from-rose-500 to-pink-400',
          textColor: 'text-rose-300',
        },
      ],
    };
  }, [activeReport]);

  // History Monthly Trend (chronological left-to-right, controlled by 6M / 12M / ALL)
  const historyTrend = useMemo(() => {
    const sortedChrono = [...history].sort((a, b) =>
      a.reportMonth.localeCompare(b.reportMonth)
    );
    const limit = trendRange === '6M' ? 6 : trendRange === '12M' ? 12 : sortedChrono.length;
    const sliced = sortedChrono.slice(-limit);
    return {
      items: sliced.map((item) => {
        const eligible = Math.max(1, item.eligibleCount);
        const matchRate = Math.min(
          100,
          Math.round((item.matchedCount / eligible) * 100)
        );
        const cleanCount = Math.max(
          0,
          item.matchedCount - item.partialPunchEmployeeCount
        );
        const cleanRate = Math.min(100, Math.round((cleanCount / eligible) * 100));
        return {
          ...item,
          matchRate,
          cleanRate,
          cleanCount,
        };
      }),
    };
  }, [history, trendRange]);

  const showDailyPanel = Boolean(
    dailyBreakdown && (rightChartMode === 'daily' || historyTrend.items.length === 0)
  );

  const exceptionBars = useMemo(() => {
    const items = [
      {
        label: 'Missing in Biometric',
        count: currentMissing ?? 0,
        color: 'bg-gradient-to-r from-amber-500 to-orange-400',
        text: 'text-amber-300',
      },
      {
        label: 'Single-Punch Staff',
        count: currentPartial,
        color: 'bg-gradient-to-r from-orange-500 to-rose-400',
        text: 'text-orange-300',
      },
      {
        label: 'Unmatched Biometric Codes',
        count: currentUnmatched,
        color: 'bg-gradient-to-r from-rose-500 to-pink-500',
        text: 'text-rose-300',
      },
      {
        label: 'Duplicate Biometric Codes',
        count: currentDuplicates,
        color: 'bg-gradient-to-r from-violet-500 to-indigo-400',
        text: 'text-violet-300',
      },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.count));
    return { items, maxVal };
  }, [currentMissing, currentPartial, currentUnmatched, currentDuplicates]);

  const hoveredArc = donutArcs.find((a) => a.id === hoveredSegment) || null;

  return (
    <div className="space-y-6">
      {/* Executive Dark Navy Glass Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-blue-400/20 bg-gradient-to-r from-[#0B1B3E] via-[#0F275C] to-[#1B3A8A] p-6 shadow-[0_20px_50px_-24px_rgba(37,99,235,0.65)]">
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {/* Circular HR Team Medallion Emblem */}
            <div className="flex items-center gap-5 shrink-0">
              <div className="relative flex h-20 w-20 items-center justify-center rounded-full border-2 border-sky-400/65 bg-gradient-to-br from-[#132C66] via-[#0B1B3E] to-[#071128] shadow-[0_0_28px_rgba(56,189,248,0.28)] sm:h-24 sm:w-24">
                <div className="pointer-events-none absolute inset-1.5 rounded-full border border-sky-300/20" />
                <svg
                  viewBox="0 0 64 64"
                  className="h-11 w-11 sm:h-12 sm:w-12 drop-shadow-[0_2px_10px_rgba(56,189,248,0.45)]"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="heroTeamIconGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#7DD3FC" />
                      <stop offset="55%" stopColor="#38BDF8" />
                      <stop offset="100%" stopColor="#2563EB" />
                    </linearGradient>
                  </defs>
                  {/* Left person */}
                  <circle cx="17" cy="25" r="5.2" fill="url(#heroTeamIconGrad)" opacity="0.88" />
                  <path
                    d="M8.5 44.5c0-5.2 3.8-9.2 8.5-9.2 2.2 0 4.2.9 5.7 2.4-2.1 2.2-3.4 5-3.7 8.1H9.7c-.7 0-1.2-.6-1.2-1.3Z"
                    fill="url(#heroTeamIconGrad)"
                    opacity="0.85"
                  />
                  {/* Right person */}
                  <circle cx="47" cy="25" r="5.2" fill="url(#heroTeamIconGrad)" opacity="0.88" />
                  <path
                    d="M55.5 44.5c0 .7-.5 1.3-1.2 1.3h-9.3c-.3-3.1-1.6-5.9-3.7-8.1 1.5-1.5 3.5-2.4 5.7-2.4 4.7 0 8.5 4 8.5 9.2Z"
                    fill="url(#heroTeamIconGrad)"
                    opacity="0.85"
                  />
                  {/* Center foreground person */}
                  <circle cx="32" cy="20.5" r="6.8" fill="url(#heroTeamIconGrad)" />
                  <path
                    d="M19.5 46.5c0-6.8 5.6-12.2 12.5-12.2s12.5 5.4 12.5 12.2c0 1.1-.9 2-2 2h-21c-1.1 0-2-.9-2-2Z"
                    fill="url(#heroTeamIconGrad)"
                  />
                </svg>
              </div>
              <div className="hidden h-16 w-px bg-gradient-to-b from-transparent via-sky-400/50 to-transparent sm:block" />
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300">
                Balaji Group · Attendance Command Center
              </div>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                HR Attendance &amp;{' '}
                <span className="bg-gradient-to-r from-sky-300 via-cyan-300 to-blue-200 bg-clip-text text-transparent">
                  Biometric Analytics
                </span>
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300/95">
                {currentMonthLabel
                  ? `Latest processed cycle: ${currentMonthLabel} (${currentMatched ?? 0}/${currentEligible ?? activeCount} matched). Manage your active roster and export formatted HR Excel sheets.`
                  : `${activeCount} active employees ready in Master Directory. Upload your biometric Work Duration report to generate this month's Excel sheet.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#0EA5E9] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_-6px_rgba(14,165,233,0.65)] transition-all hover:from-[#1D4ED8] hover:to-[#0284C7] whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>Employee Master</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_-6px_rgba(139,92,246,0.65)] transition-all hover:from-[#4F46E5] hover:to-[#7C3AED] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Generate Monthly Excel</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 4 Dark Navy Glass KPI Cards */}
      <section aria-label="Workforce and report metrics">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Total Workforce */}
          <div className="relative overflow-hidden rounded-2xl border border-blue-500/25 border-b-2 border-b-blue-500 bg-[#0D1833]/90 p-5 backdrop-blur-md transition-all hover:border-blue-400/50 hover:shadow-[0_12px_30px_-12px_rgba(59,130,246,0.45)]">
            <Users className="pointer-events-none absolute -bottom-2 -right-2 h-20 w-20 text-blue-400/[0.07]" />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Total Employees
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                  {totalCount}
                </div>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-lg shadow-blue-500/25">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
                style={{ width: totalCount > 0 ? '100%' : '0%' }}
              />
            </div>
            <div className="relative mt-2.5 text-xs text-slate-400 tabular-nums">
              <span className="font-medium text-sky-300">{activeCount} active</span> ·{' '}
              {inactiveCount} inactive in directory
            </div>
          </div>

          {/* KPI 2: Active Workforce */}
          <div className="relative overflow-hidden rounded-2xl border border-emerald-500/25 border-b-2 border-b-emerald-500 bg-[#0D1833]/90 p-5 backdrop-blur-md transition-all hover:border-emerald-400/50 hover:shadow-[0_12px_30px_-12px_rgba(16,185,129,0.45)]">
            <BarChart3 className="pointer-events-none absolute -bottom-2 -right-2 h-20 w-20 text-emerald-400/[0.07]" />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Active Ratio
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                  {activePct}%
                </div>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/25">
                <UserCheck className="h-5 w-5" />
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all"
                style={{ width: `${activePct}%` }}
              />
            </div>
            <div className="relative mt-2.5 text-xs text-slate-400 tabular-nums">
              <strong className="font-mono text-emerald-300">{activeCount}</strong> active
              employees eligible
            </div>
          </div>

          {/* KPI 3: Biometric Match Rate */}
          <div className="relative overflow-hidden rounded-2xl border border-violet-500/25 border-b-2 border-b-violet-500 bg-[#0D1833]/90 p-5 backdrop-blur-md transition-all hover:border-violet-400/50 hover:shadow-[0_12px_30px_-12px_rgba(139,92,246,0.45)]">
            <CheckCircle2 className="pointer-events-none absolute -bottom-2 -right-2 h-20 w-20 text-violet-400/[0.07]" />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Biometric Match
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                  {matchPct !== null ? `${matchPct}%` : '—'}
                </div>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-500/25">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-400 transition-all"
                style={{ width: `${matchPct ?? 0}%` }}
              />
            </div>
            <div className="relative mt-2.5 truncate text-xs text-slate-400 tabular-nums">
              {currentMatched !== null && currentEligible !== null
                ? `${currentMatched} of ${currentEligible} matched (${currentMonthLabel})`
                : 'Generate a report to see match rate'}
            </div>
          </div>

          {/* KPI 4: Exceptions & Attention */}
          <div className="relative overflow-hidden rounded-2xl border border-amber-500/25 border-b-2 border-b-amber-500 bg-[#0D1833]/90 p-5 backdrop-blur-md transition-all hover:border-amber-400/50 hover:shadow-[0_12px_30px_-12px_rgba(245,158,11,0.45)]">
            <AlertTriangle className="pointer-events-none absolute -bottom-2 -right-2 h-20 w-20 text-amber-400/[0.07]" />
            <div className="relative flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Exceptions / Alerts
                </div>
                <div className="mt-2 font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                  {currentMatched !== null ? totalExceptions : history.length}
                </div>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-lg shadow-amber-500/25">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all"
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
            <div className="relative mt-2.5 truncate text-xs text-slate-400 tabular-nums">
              {currentMatched !== null
                ? `${currentMissing ?? 0} missing · ${currentPartial} partial · ${currentUnmatched} unmatched`
                : `${history.length} saved monthly reports`}
            </div>
          </div>
        </div>
      </section>

      {/* Visual Charts Row: Donut Chart + Monthly Trend / Daily Status */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 1: Interactive SVG Donut Chart */}
        <section className="rounded-2xl border border-white/10 bg-[#0D1833]/90 p-6 backdrop-blur-md lg:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <PieChart className="h-4 w-4 shrink-0 text-sky-400" />
                <h3 className="truncate text-base font-semibold text-white">
                  {donutData.title}
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-400">{donutData.subtitle}</p>
            </div>

            {periodOptions.length > 0 && (
              <select
                value={effectivePeriodKey}
                onChange={(e) => setSelectedPeriodKey(e.target.value)}
                aria-label="Select reporting month for attendance coverage"
                className="dark-control rounded-xl border border-white/15 bg-[#081023] px-3 py-1.5 text-xs font-medium text-slate-200 outline-none transition-colors hover:border-sky-400/50 focus:border-sky-400"
              >
                {periodOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative flex shrink-0 items-center justify-center">
              <svg viewBox="0 0 160 160" className="h-44 w-44 -rotate-90 drop-shadow-[0_0_16px_rgba(16,185,129,0.18)]">
                <defs>
                  {donutArcs.map((arc) => (
                    <linearGradient
                      key={arc.gradientId}
                      id={arc.gradientId}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor={arc.gradientFrom} />
                      <stop offset="100%" stopColor={arc.gradientTo} />
                    </linearGradient>
                  ))}
                </defs>
                <circle
                  cx="80"
                  cy="80"
                  r="60"
                  fill="none"
                  stroke="#172544"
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
                      stroke={`url(#${arc.gradientId})`}
                      strokeWidth={isHovered ? 24 : 20}
                      strokeLinecap="butt"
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
                <div className="font-mono text-2xl font-bold text-white tabular-nums">
                  {hoveredArc ? `${hoveredArc.pct}%` : donutData.centerLabel}
                </div>
                <div className="mt-0.5 max-w-[92px] text-[11px] font-medium text-slate-400">
                  {hoveredArc ? hoveredArc.label : donutData.centerSub}
                </div>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2.5">
              {donutArcs.map((seg) => (
                <div
                  key={seg.id}
                  onMouseEnter={() => setHoveredSegment(seg.id)}
                  onMouseLeave={() => setHoveredSegment(null)}
                  className={`cursor-pointer rounded-xl border p-3 transition-all ${
                    hoveredSegment === seg.id
                      ? 'border-sky-400/40 bg-white/[0.08]'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-200">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className={`font-mono font-semibold tabular-nums ${seg.textColor}`}>
                      {seg.value} ({seg.pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${seg.pct}%`,
                        background: `linear-gradient(90deg, ${seg.gradientFrom}, ${seg.gradientTo})`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Chart 2: Monthly Report Match Trend / Daily Attendance Distribution */}
        <section className="rounded-2xl border border-white/10 bg-[#0D1833]/90 p-6 backdrop-blur-md lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-sky-400" />
                <h3 className="text-base font-semibold text-white">
                  {showDailyPanel
                    ? `Daily Status Breakdown — ${activeReport?.monthLabel}`
                    : historyTrend.items.length > 0
                    ? 'Monthly Report Match Trend'
                    : 'Monthly Attendance Pipeline'}
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {showDailyPanel
                  ? `Across ${activeReport?.eligibleCount} eligible employees × ${activeReport?.daysInMonth} days`
                  : historyTrend.items.length > 0
                  ? 'Biometric match rate vs clean two-punch attendance across saved cycles'
                  : 'Complete these 3 quick steps to visualize your monthly attendance analytics'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {dailyBreakdown && historyTrend.items.length > 0 && (
                <div className="inline-flex rounded-xl border border-white/10 bg-[#081023] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setRightChartMode('trend')}
                    className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                      rightChartMode === 'trend'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Trend
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightChartMode('daily')}
                    className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                      rightChartMode === 'daily'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Daily
                  </button>
                </div>
              )}

              {!showDailyPanel && historyTrend.items.length > 0 && (
                <div className="inline-flex rounded-xl border border-white/10 bg-[#081023] p-0.5 text-xs">
                  {(['6M', '12M', 'ALL'] as TrendRange[]).map((range) => (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setTrendRange(range)}
                      className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                        trendRange === range
                          ? 'bg-gradient-to-r from-[#1D63ED] to-[#0EA5E9] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {range === 'ALL' ? 'All' : range}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showDailyPanel && dailyBreakdown ? (
            <div className="mt-5 space-y-4">
              {/* Multi-color stacked overview strip */}
              <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-white/10">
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
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">{item.label}</span>
                      <span className={`font-mono font-semibold tabular-nums ${item.textColor}`}>
                        {item.count} cells ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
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
            <div className="mt-6">
              <div className="relative flex gap-3">
                {/* Y-axis scale */}
                <div className="flex h-52 flex-col justify-between pb-1 text-right font-mono text-[10px] text-slate-400 tabular-nums">
                  <span>100%</span>
                  <span>75%</span>
                  <span>50%</span>
                  <span>25%</span>
                  <span>0%</span>
                </div>

                {/* Bars & horizontal gridlines */}
                <div className="relative flex-1">
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-1">
                    {[0, 1, 2, 3, 4].map((line) => (
                      <div
                        key={line}
                        className="w-full border-b border-dashed border-white/10"
                      />
                    ))}
                  </div>

                  <div className="relative z-10 flex h-52 items-end gap-3 px-2 pb-1">
                    {historyTrend.items.map((item) => {
                      const matchH = Math.max(8, Math.round((item.matchRate / 100) * 176));
                      const cleanH = Math.max(8, Math.round((item.cleanRate / 100) * 176));
                      return (
                        <div
                          key={item.id}
                          className="flex flex-1 flex-col items-center justify-end"
                        >
                          <div className="flex w-full max-w-[72px] items-end justify-center gap-1.5">
                            <div className="group flex flex-col items-center">
                              <span className="mb-1 font-mono text-[10px] font-semibold text-sky-300 tabular-nums">
                                {item.matchRate}%
                              </span>
                              <div
                                className="w-4 rounded-t-md bg-gradient-to-t from-blue-600 via-sky-500 to-cyan-400 transition-all group-hover:brightness-110 sm:w-5"
                                style={{ height: `${matchH}px` }}
                                title={`${item.monthLabel} Match Rate: ${item.matchedCount}/${item.eligibleCount} (${item.matchRate}%)`}
                              />
                            </div>
                            <div className="group flex flex-col items-center">
                              <span className="mb-1 font-mono text-[10px] font-semibold text-violet-300 tabular-nums">
                                {item.cleanRate}%
                              </span>
                              <div
                                className="w-4 rounded-t-md bg-gradient-to-t from-indigo-600 via-violet-500 to-purple-400 transition-all group-hover:brightness-110 sm:w-5"
                                style={{ height: `${cleanH}px` }}
                                title={`${item.monthLabel} Two-Punch Clean: ${item.cleanCount}/${item.eligibleCount} (${item.cleanRate}%)`}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex gap-3 pl-9 pr-2">
                {historyTrend.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex-1 truncate text-center font-mono text-[11px] font-medium text-slate-300"
                  >
                    {item.monthLabel}
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-6 text-xs text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-r from-blue-500 to-cyan-400" />
                  Biometric Match %
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-r from-indigo-500 to-purple-400" />
                  Clean Two-Punch %
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4">
                <div className="font-mono text-xs font-bold text-emerald-300">STEP 01 · READY</div>
                <div className="mt-1.5 text-sm font-semibold text-white">
                  Employee Master ({activeCount} Active)
                </div>
                <p className="mt-1 text-xs text-slate-300/90">
                  Manage staff codes, designations, joining dates, or quick-add employees anytime.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('employees')}
                  className="mt-3 text-xs font-semibold text-emerald-300 hover:text-emerald-200 hover:underline"
                >
                  Open Directory &rarr;
                </button>
              </div>

              <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.07] p-4">
                <div className="font-mono text-xs font-bold text-sky-300">STEP 02 · NEXT</div>
                <div className="mt-1.5 text-sm font-semibold text-white">
                  Upload Biometric Dump
                </div>
                <p className="mt-1 text-xs text-slate-300/90">
                  Upload machine Work Duration `.xls` / `.xlsx` to match all active staff.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="mt-3 text-xs font-semibold text-sky-300 hover:text-sky-200 hover:underline"
                >
                  Go to Attendance &rarr;
                </button>
              </div>

              <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.07] p-4">
                <div className="font-mono text-xs font-bold text-violet-300">STEP 03 · EXPORT</div>
                <div className="mt-1.5 text-sm font-semibold text-white">
                  Auto-Mark &amp; Download
                </div>
                <p className="mt-1 text-xs text-slate-300/90">
                  Export Master + LC-EG-SHL-HD sheets with Sundays &amp; Holidays auto-excluded.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="mt-3 text-xs font-semibold text-violet-300 hover:text-violet-200 hover:underline"
                >
                  Generate Sheet &rarr;
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Exception Breakdown + Recent Monthly Runs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Exceptions Horizontal Bars */}
        <section className="rounded-2xl border border-white/10 bg-[#0D1833]/90 p-6 backdrop-blur-md lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                Exception Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {currentMonthLabel
                  ? `Issues detected for ${currentMonthLabel}`
                  : 'Run Monthly Attendance to inspect biometric exceptions'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exceptions')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/40 hover:bg-white/[0.12] hover:text-white whitespace-nowrap"
            >
              <span>Inspect</span>
              <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {exceptionBars.items.map((bar) => {
              const pct = Math.round((bar.count / exceptionBars.maxVal) * 100);
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{bar.label}</span>
                    <span className={`font-mono font-semibold tabular-nums ${bar.text}`}>
                      {bar.count}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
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

        {/* Recent Monthly Runs */}
        <section className="rounded-2xl border border-white/10 bg-[#0D1833]/90 p-6 backdrop-blur-md lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                Recent Monthly Runs
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Cloud &amp; browser synced report history
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 hover:underline whitespace-nowrap"
            >
              <span>All History</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {history.length === 0 ? (
            <div className="mt-5 flex flex-col items-start gap-3 rounded-xl border border-dashed border-white/15 bg-white/[0.03] p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                <History className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-300">
                No saved monthly runs yet. Once you generate an attendance report, monthly trends and match statistics appear here automatically.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl bg-gradient-to-r from-[#1D63ED] to-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white hover:from-[#1D4ED8] hover:to-[#0284C7]"
              >
                Generate First Report
              </button>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-white/10">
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
                      <div className="text-sm font-semibold text-white">
                        {run.monthLabel}
                      </div>
                      <div className="truncate font-mono text-xs text-slate-400">
                        {run.fileName}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="font-mono text-xs font-semibold text-emerald-300">
                          {run.matchedCount}/{run.eligibleCount} matched
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {rate}% coverage
                        </div>
                      </div>
                      <div className="flex h-8 w-1.5 items-end overflow-hidden rounded-full bg-white/10">
                        <div
                          className="w-full rounded-full bg-gradient-to-t from-emerald-500 to-cyan-400"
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

      {/* Bottom Quick Actions Dock */}
      <section aria-label="Quick workspace actions">
        <div className="grid grid-cols-1 gap-2 rounded-2xl border border-white/10 bg-[#0D1833]/90 p-2.5 backdrop-blur-md sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm">
                <Users className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  Employee Master
                </div>
                <div className="truncate text-xs text-slate-400 tabular-nums">
                  {employees.length} employees in roster
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-sm">
                <Download className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  Monthly Excel
                </div>
                <div className="truncate text-xs text-slate-400">
                  Master &amp; LC-EG-SHL-HD sheets
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('holidays')}
            className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-sm">
                <CalendarDays className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  Holiday List
                </div>
                <div className="truncate text-xs text-slate-400 tabular-nums">
                  {holidays.length} holidays configured
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
                <Settings className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-white">
                  Settings &amp; Backup
                </div>
                <div className="truncate text-xs text-slate-400">
                  Cloud sync &amp; team access
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          </button>
        </div>
      </section>
    </div>
  );
};
