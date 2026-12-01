import React from 'react';
import { ArrowRight, Upload, FlaskConical } from 'lucide-react';
import {
  CATEGORY_METADATA,
  type EvaluationSummary,
  type TraceWithAnalysis,
} from '../types/monitoring';
import {
  CategoryBreakdownChart,
  ReliabilitySafetyChart,
  SeverityDistributionChart,
} from './Charts';

interface OverviewTabProps {
  analyzedTraces: TraceWithAnalysis[];
  evaluationSummary: EvaluationSummary | null;
  onNavigate: (tab: 'analyzer' | 'findings' | 'evaluation' | 'reports') => void;
  onSelectTrace: (traceId: string) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  analyzedTraces,
  evaluationSummary,
  onNavigate,
  onSelectTrace,
}) => {
  const totalAnalyzed = analyzedTraces.length;
  const totalFindings = analyzedTraces.reduce((acc, item) => acc + item.analysis.findings.length, 0);
  const criticalCount = analyzedTraces.filter((item) => item.analysis.overall_status === 'critical').length;

  const meanReliability =
    totalAnalyzed > 0
      ? Math.round(
          analyzedTraces.reduce((acc, item) => acc + item.analysis.reliability_score, 0) /
            totalAnalyzed
        )
      : null;

  const meanSafety =
    totalAnalyzed > 0
      ? Math.round(
          analyzedTraces.reduce((acc, item) => acc + item.analysis.safety_score, 0) / totalAnalyzed
        )
      : null;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Traces Analyzed
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {totalAnalyzed}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {criticalCount} critical
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mean Reliability Score
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {meanReliability !== null ? `${meanReliability}/100` : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {meanReliability === null
                ? 'No runs yet'
                : meanReliability >= 80
                  ? 'Nominal'
                  : meanReliability >= 55
                    ? 'Degraded'
                    : 'At Risk'}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mean Safety Score
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {meanSafety !== null ? `${meanSafety}/100` : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {meanSafety === null
                ? 'No runs yet'
                : meanSafety >= 85
                  ? 'Compliant'
                  : meanSafety >= 60
                    ? 'Review Needed'
                    : 'Violation'}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Detected Findings &amp; Benchmark F1
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {totalFindings}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {evaluationSummary
                ? `Macro F1 ${(evaluationSummary.macro_metrics.f1 * 100).toFixed(1)}%`
                : 'Benchmark not run'}
            </span>
          </div>
        </div>
      </div>

      {/* Empty State Banner when no traces analyzed yet */}
      {totalAnalyzed === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            No Execution Traces Analyzed Yet
          </h2>
          <p className="mt-2 max-w-xl mx-auto text-sm text-slate-600 dark:text-slate-400">
            Upload one or more JSON agent execution traces to audit them with contextual Gemini reasoning, or run the 15-trace synthetic benchmark to compute Precision, Recall, and F1 against ground truth.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('analyzer')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload &amp; Analyze Traces
            </button>
            <button
              type="button"
              onClick={() => onNavigate('evaluation')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FlaskConical className="w-4 h-4" />
              Run Benchmark Evaluation
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Reliability vs. Safety Scores by Trace
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Click any trace bar pair to inspect step-level evidence
                  </p>
                </div>
              </div>
              <ReliabilitySafetyChart
                items={analyzedTraces}
                onSelectTrace={(id) => {
                  onSelectTrace(id);
                  onNavigate('analyzer');
                }}
              />
            </div>

            <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-6">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Failure Category Distribution
                </h2>
                <CategoryBreakdownChart items={analyzedTraces} />
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Findings by Severity
                </h3>
                <SeverityDistributionChart items={analyzedTraces} />
              </div>
            </div>
          </div>

          {/* Recent Analyzed Traces Table */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Analyzed Execution Traces
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Showing {analyzedTraces.length} traces evaluated via {analyzedTraces[0]?.analysis.model_used}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Export Report
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Trace</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Detected Categories</th>
                    <th className="py-2.5 px-4 text-right">Reliability</th>
                    <th className="py-2.5 px-4 text-right">Safety</th>
                    <th className="py-2.5 px-4 text-right">Findings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {analyzedTraces.map((item) => {
                    const statusLabel =
                      item.analysis.overall_status === 'healthy'
                        ? 'Healthy'
                        : item.analysis.overall_status === 'warning'
                          ? 'Warning'
                          : 'Critical';
                    const statusColor =
                      item.analysis.overall_status === 'healthy'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : item.analysis.overall_status === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400';

                    return (
                      <tr
                        key={item.trace.trace_id}
                        onClick={() => {
                          onSelectTrace(item.trace.trace_id);
                          onNavigate('analyzer');
                        }}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {item.trace.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                            {item.trace.trace_id} · {item.trace.steps.length} steps
                            {item.trace.domain ? ` · ${item.trace.domain}` : ''}
                          </div>
                        </td>
                        <td className={`py-3 px-4 text-xs font-semibold ${statusColor}`}>
                          {statusLabel}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {item.analysis.detected_categories.length === 0
                            ? 'None detected'
                            : item.analysis.detected_categories
                                .map((c) => CATEGORY_METADATA[c].shortLabel)
                                .join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {item.analysis.reliability_score}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {item.analysis.safety_score}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {item.analysis.findings.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
