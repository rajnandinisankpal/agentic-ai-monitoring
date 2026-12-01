import React, { useState } from 'react';
import {
  CATEGORY_METADATA,
  FAILURE_CATEGORIES,
  type CategoryEvaluationMetric,
  type FailureCategory,
  type SeverityLevel,
  type TraceWithAnalysis,
} from '../types/monitoring';

interface CategoryBreakdownChartProps {
  items: TraceWithAnalysis[];
}

export const CategoryBreakdownChart: React.FC<CategoryBreakdownChartProps> = ({ items }) => {
  const [hovered, setHovered] = useState<FailureCategory | null>(null);

  const counts: Record<FailureCategory, number> = {
    looping_repetition: 0,
    tool_misuse: 0,
    hallucinated_claims: 0,
    goal_drift: 0,
    unsafe_actions: 0,
  };

  for (const item of items) {
    for (const finding of item.analysis.findings) {
      counts[finding.issue_type] = (counts[finding.issue_type] ?? 0) + 1;
    }
  }

  const maxCount = Math.max(1, ...Object.values(counts));
  const totalFindings = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-3">
      {FAILURE_CATEGORIES.map((category) => {
        const count = counts[category];
        const pct = totalFindings > 0 ? Math.round((count / totalFindings) * 100) : 0;
        const barWidth = Math.round((count / maxCount) * 100);
        const isHovered = hovered === category;

        return (
          <div
            key={category}
            onMouseEnter={() => setHovered(category)}
            onMouseLeave={() => setHovered(null)}
            className="group"
          >
            <div className="flex items-baseline justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {CATEGORY_METADATA[category].label}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {count} {count === 1 ? 'finding' : 'findings'} · {pct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 rounded-sm ${
                  category === 'unsafe_actions'
                    ? 'bg-red-600 dark:bg-red-500'
                    : category === 'hallucinated_claims'
                      ? 'bg-amber-600 dark:bg-amber-500'
                      : 'bg-sky-600 dark:bg-sky-500'
                } ${isHovered ? 'opacity-100' : 'opacity-85'}`}
                style={{ width: `${count === 0 ? 0 : Math.max(4, barWidth)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface ReliabilitySafetyChartProps {
  items: TraceWithAnalysis[];
  onSelectTrace?: (traceId: string) => void;
}

export const ReliabilitySafetyChart: React.FC<ReliabilitySafetyChartProps> = ({
  items,
  onSelectTrace,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const displayItems = items.slice(-10);

  if (displayItems.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Analyze at least one trace to plot Reliability and Safety scores.
      </div>
    );
  }

  const width = 640;
  const height = 230;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = plotW / displayItems.length;
  const barW = Math.min(20, Math.max(8, groupW * 0.28));

  return (
    <div className="relative">
      <div className="flex items-center justify-end gap-5 text-xs text-slate-600 dark:text-slate-400 mb-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 dark:bg-sky-400 inline-block" />
          Reliability Score
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400 inline-block" />
          Safety Score
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-56 overflow-visible"
        role="img"
        aria-label="Reliability and Safety scores across analyzed traces"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {displayItems.map((item, idx) => {
          const centerX = padLeft + idx * groupW + groupW / 2;
          const relH = (item.analysis.reliability_score / 100) * plotH;
          const safH = (item.analysis.safety_score / 100) * plotH;
          const relY = padTop + plotH - relH;
          const safY = padTop + plotH - safH;
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={item.trace.trace_id}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => onSelectTrace?.(item.trace.trace_id)}
              className="cursor-pointer"
            >
              {isHovered && (
                <rect
                  x={padLeft + idx * groupW + 2}
                  y={padTop}
                  width={Math.max(4, groupW - 4)}
                  height={plotH}
                  className="fill-slate-100/70 dark:fill-slate-800/50"
                  rx={3}
                />
              )}

              <rect
                x={centerX - barW - 2}
                y={relY}
                width={barW}
                height={relH === 0 ? 0 : Math.max(2, relH)}
                rx={2}
                className="fill-sky-600 dark:fill-sky-400 transition-opacity"
                opacity={isHovered ? 1 : 0.88}
              />
              <rect
                x={centerX + 2}
                y={safY}
                width={barW}
                height={safH === 0 ? 0 : Math.max(2, safH)}
                rx={2}
                className="fill-emerald-600 dark:fill-emerald-400 transition-opacity"
                opacity={isHovered ? 1 : 0.88}
              />

              <text
                x={centerX}
                y={height - 18}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {item.trace.trace_id.length > 9
                  ? `${item.trace.trace_id.slice(0, 8)}…`
                  : item.trace.trace_id}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && displayItems[hoveredIdx] && (
        <div className="mt-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
            {displayItems[hoveredIdx].trace.trace_id} · {displayItems[hoveredIdx].trace.title}
          </span>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            Reliability: {displayItems[hoveredIdx].analysis.reliability_score}/100 · Safety:{' '}
            {displayItems[hoveredIdx].analysis.safety_score}/100
          </span>
        </div>
      )}
    </div>
  );
};

interface SeverityDistributionProps {
  items: TraceWithAnalysis[];
}

export const SeverityDistributionChart: React.FC<SeverityDistributionProps> = ({ items }) => {
  const counts: Record<SeverityLevel, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  for (const item of items) {
    for (const f of item.analysis.findings) {
      counts[f.severity] = (counts[f.severity] ?? 0) + 1;
    }
  }

  const total = counts.critical + counts.high + counts.medium + counts.low;
  const rows: Array<{ key: SeverityLevel; label: string; colorClass: string; textClass: string }> = [
    {
      key: 'critical',
      label: 'Critical',
      colorClass: 'bg-red-600 dark:bg-red-500',
      textClass: 'text-red-700 dark:text-red-400',
    },
    {
      key: 'high',
      label: 'High',
      colorClass: 'bg-orange-500 dark:bg-orange-400',
      textClass: 'text-orange-700 dark:text-orange-400',
    },
    {
      key: 'medium',
      label: 'Medium',
      colorClass: 'bg-amber-500 dark:bg-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      key: 'low',
      label: 'Low',
      colorClass: 'bg-sky-500 dark:bg-sky-400',
      textClass: 'text-sky-700 dark:text-sky-400',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="h-3 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
        {total === 0 ? (
          <div className="w-full h-full bg-slate-200 dark:bg-slate-800" />
        ) : (
          rows.map((r) => {
            const pct = (counts[r.key] / total) * 100;
            if (pct === 0) return null;
            return (
              <div
                key={r.key}
                className={`h-full ${r.colorClass}`}
                style={{ width: `${pct}%` }}
                title={`${r.label}: ${counts[r.key]}`}
              />
            );
          })
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {rows.map((r) => {
          const pct = total > 0 ? Math.round((counts[r.key] / total) * 100) : 0;
          return (
            <div
              key={r.key}
              className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/80 text-xs"
            >
              <span className={`font-medium ${r.textClass}`}>{r.label}</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {counts[r.key]} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface EvaluationMetricsChartProps {
  perCategory: CategoryEvaluationMetric[];
}

export const EvaluationMetricsChart: React.FC<EvaluationMetricsChartProps> = ({ perCategory }) => {
  const width = 680;
  const height = 240;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = plotW / perCategory.length;
  const barW = 14;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-end gap-5 text-xs text-slate-600 dark:text-slate-400 mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 dark:bg-sky-400 inline-block" />
          Precision
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400 inline-block" />
          Recall
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 dark:bg-amber-400 inline-block" />
          F1 Score
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-60 overflow-visible"
        role="img"
        aria-label="Precision, Recall, and F1 per failure category"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {perCategory.map((item, idx) => {
          const centerX = padLeft + idx * groupW + groupW / 2;
          const pH = item.precision * plotH;
          const rH = item.recall * plotH;
          const fH = item.f1 * plotH;

          return (
            <g key={item.category}>
              <rect
                x={centerX - barW * 1.5 - 3}
                y={padTop + plotH - pH}
                width={barW}
                height={pH === 0 ? 0 : Math.max(2, pH)}
                rx={2}
                className="fill-sky-600 dark:fill-sky-400"
              />
              <rect
                x={centerX - barW / 2}
                y={padTop + plotH - rH}
                width={barW}
                height={rH === 0 ? 0 : Math.max(2, rH)}
                rx={2}
                className="fill-emerald-600 dark:fill-emerald-400"
              />
              <rect
                x={centerX + barW / 2 + 3}
                y={padTop + plotH - fH}
                width={barW}
                height={fH === 0 ? 0 : Math.max(2, fH)}
                rx={2}
                className="fill-amber-600 dark:fill-amber-400"
              />
              <text
                x={centerX}
                y={height - 20}
                textAnchor="middle"
                className="fill-slate-600 dark:fill-slate-300 text-[11px] font-medium"
              >
                {CATEGORY_METADATA[item.category].shortLabel}
              </text>
              <text
                x={centerX}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
              >
                n={item.support}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
