import React, { useMemo, useState } from 'react';
import { Search, ArrowUpRight } from 'lucide-react';
import {
  CATEGORY_METADATA,
  FAILURE_CATEGORIES,
  type FailureCategory,
  type SeverityLevel,
  type TraceWithAnalysis,
} from '../types/monitoring';

interface FindingsExplorerTabProps {
  analyzedTraces: TraceWithAnalysis[];
  onInspectTrace: (traceId: string) => void;
}

export const FindingsExplorerTab: React.FC<FindingsExplorerTabProps> = ({
  analyzedTraces,
  onInspectTrace,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FailureCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SeverityLevel>('all');

  const allFindings = useMemo(() => {
    return analyzedTraces.flatMap((item) =>
      item.analysis.findings.map((finding) => ({
        traceId: item.trace.trace_id,
        traceTitle: item.trace.title,
        domain: item.trace.domain ?? 'General',
        finding,
      }))
    );
  }, [analyzedTraces]);

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFindings.filter((row) => {
      if (categoryFilter !== 'all' && row.finding.issue_type !== categoryFilter) return false;
      if (severityFilter !== 'all' && row.finding.severity !== severityFilter) return false;
      if (q) {
        const hay = `${row.traceId} ${row.traceTitle} ${row.finding.explanation} ${row.finding.evidence}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allFindings, categoryFilter, severityFilter, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search evidence, explanations, or trace IDs..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | FailureCategory)}
            aria-label="Filter by failure category"
            className="px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="all">All Categories</option>
            {FAILURE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_METADATA[cat].label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800">
            {(['all', 'critical', 'high', 'medium', 'low'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Findings List */}
      {allFindings.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {analyzedTraces.length === 0
            ? 'No traces have been analyzed yet. Upload or run traces in the Trace Analyzer first.'
            : 'Zero failure findings detected across the analyzed traces.'}
        </div>
      ) : filteredFindings.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No findings match your current filters.
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {filteredFindings.map((row) => {
            const sevColor =
              row.finding.severity === 'critical'
                ? 'text-red-700 dark:text-red-400'
                : row.finding.severity === 'high'
                  ? 'text-orange-700 dark:text-orange-400'
                  : row.finding.severity === 'medium'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400';

            return (
              <div key={row.finding.id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {CATEGORY_METADATA[row.finding.issue_type].label}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className={`font-semibold uppercase tracking-wide ${sevColor}`}>
                      {row.finding.severity} severity
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      Step {row.finding.affected_step}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      Confidence {Math.round(row.finding.confidence * 100)}%
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectTrace(row.traceId)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {row.traceId} · {row.traceTitle}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {row.finding.explanation}
                </p>

                <div className="rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto">
                  Evidence: {row.finding.evidence}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
