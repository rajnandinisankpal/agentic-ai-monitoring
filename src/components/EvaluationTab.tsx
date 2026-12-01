import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import {
  CATEGORY_METADATA,
  type AgentTrace,
  type EvaluationSummary,
  type TraceWithAnalysis,
} from '../types/monitoring';
import { EvaluationMetricsChart } from './Charts';

interface EvaluationTabProps {
  datasetTraces: AgentTrace[];
  evaluationSummary: EvaluationSummary | null;
  onEvaluationComplete: (summary: EvaluationSummary, pairs: TraceWithAnalysis[]) => void;
  onInspectTrace: (trace: TraceWithAnalysis) => void;
}

export const EvaluationTab: React.FC<EvaluationTabProps> = ({
  datasetTraces,
  evaluationSummary,
  onEvaluationComplete,
  onInspectTrace,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; currentId: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partialFailures, setPartialFailures] = useState<Array<{ id: string; message: string }>>([]);
  const [expandedDatasetId, setExpandedDatasetId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [evaluatedPairsMap, setEvaluatedPairsMap] = useState<Record<string, TraceWithAnalysis>>({});
  const abortRef = useRef(false);

  useEffect(() => {
    if (datasetTraces.length > 0 && selectedIds.size === 0) {
      setSelectedIds(new Set(datasetTraces.map((t) => t.trace_id)));
    }
  }, [datasetTraces]);

  function toggleSelection(traceId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(traceId)) next.delete(traceId);
      else next.add(traceId);
      return next;
    });
  }

  function selectAllTraces() {
    setSelectedIds(new Set(datasetTraces.map((t) => t.trace_id)));
  }

  function selectBalancedSubset() {
    // 1 healthy + 1 of each failure category (6 traces) for quick verification
    const subsetIds = ['SYN-002', 'SYN-003', 'SYN-004', 'SYN-005', 'SYN-006', 'SYN-007'];
    setSelectedIds(
      new Set(datasetTraces.filter((t) => subsetIds.includes(t.trace_id)).map((t) => t.trace_id))
    );
  }

  async function runBenchmarkEvaluation() {
    const targetTraces = datasetTraces.filter((t) => selectedIds.has(t.trace_id));
    if (targetTraces.length === 0) return;

    abortRef.current = false;
    setIsRunning(true);
    setErrorMsg(null);
    setPartialFailures([]);

    const evaluatedPairs: TraceWithAnalysis[] = [];
    const nextPairsMap: Record<string, TraceWithAnalysis> = { ...evaluatedPairsMap };
    const failures: Array<{ id: string; message: string }> = [];

    for (let i = 0; i < targetTraces.length; i++) {
      if (abortRef.current) break;
      const trace = targetTraces[i];
      setProgress({ current: i + 1, total: targetTraces.length, currentId: trace.trace_id });

      try {
        const res = await fetch(`/api/evaluate/trace/${encodeURIComponent(trace.trace_id)}`, {
          method: 'POST',
        });
        const data = (await res.json()) as {
          trace?: AgentTrace;
          analysis?: TraceWithAnalysis['analysis'];
          error?: string;
          message?: string;
        };

        if (!res.ok || !data.analysis) {
          const msg = data.message ?? `HTTP ${res.status}`;
          if (data.error === 'MISSING_API_KEY' || data.error === 'INVALID_API_KEY') {
            setErrorMsg(msg);
            break;
          }
          failures.push({ id: trace.trace_id, message: msg });
          if (res.status === 429 && i < targetTraces.length - 1 && !abortRef.current) {
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
          continue;
        }

        const pair: TraceWithAnalysis = {
          trace: data.trace ?? trace,
          analysis: data.analysis,
        };
        evaluatedPairs.push(pair);
        nextPairsMap[trace.trace_id] = pair;
      } catch (err) {
        failures.push({ id: trace.trace_id, message: (err as Error).message });
      }

      if (i < targetTraces.length - 1 && !abortRef.current) {
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
    }

    setEvaluatedPairsMap(nextPairsMap);
    setPartialFailures(failures);

    if (evaluatedPairs.length > 0) {
      try {
        const metricsRes = await fetch('/api/evaluate/metrics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pairs: evaluatedPairs.map((p) => ({
              trace_id: p.trace.trace_id,
              analysis: p.analysis,
            })),
          }),
        });
        const summary = (await metricsRes.json()) as EvaluationSummary & { message?: string };
        if (metricsRes.ok) {
          onEvaluationComplete(summary, evaluatedPairs);
        } else {
          setErrorMsg(summary.message ?? 'Failed to compute evaluation metrics.');
        }
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
    }

    setIsRunning(false);
    setProgress(null);
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Independent Ground-Truth Benchmark ({datasetTraces.length} Synthetic Traces)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
            Ground-truth labels are independently authored by human curators and stripped before sending traces to Gemini. Precision, Recall, and F1 are computed strictly from real LLM predictions compared against expected labels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isRunning}
            onClick={selectAllTraces}
            className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Select All ({datasetTraces.length})
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={selectBalancedSubset}
            className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Select 6-Trace Subset
          </button>
          {isRunning ? (
            <button
              type="button"
              onClick={() => {
                abortRef.current = true;
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Evaluation
            </button>
          ) : (
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => void runBenchmarkEvaluation()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {evaluationSummary
                ? `Re-Run (${selectedIds.size} Selected)`
                : `Run Live Evaluation (${selectedIds.size})`}
            </button>
          )}
        </div>
      </div>

      {/* Live Progress */}
      {isRunning && progress && (
        <div className="rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-sky-900 dark:text-sky-200">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Evaluating {progress.currentId} with Gemini LLM reasoning...
            </span>
            <span className="font-mono tabular-nums">
              {progress.current} / {progress.total}
            </span>
          </div>
          <div className="h-2 w-full rounded-sm bg-sky-200 dark:bg-sky-900 overflow-hidden">
            <div
              className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-300"
              style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-800 dark:text-red-200 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {partialFailures.length > 0 && (
        <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-1 text-xs text-amber-800 dark:text-amber-200">
          <div className="font-semibold">
            {partialFailures.length} trace(s) encountered errors during evaluation:
          </div>
          {partialFailures.map((f) => (
            <div key={f.id}>
              <span className="font-mono">{f.id}:</span> {f.message}
            </div>
          ))}
        </div>
      )}

      {/* Evaluation Metrics View */}
      {!evaluationSummary ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No Live Evaluation Results Recorded Yet
          </h3>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Select traces below and click &ldquo;Run Live Evaluation&rdquo; to execute Gemini across the labeled traces and calculate real Precision, Recall, F1, and Confusion Matrix metrics.
          </p>
        </div>
      ) : (
        <>
          {/* Summary Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Failure Detection Precision
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {(evaluationSummary.binary_metrics.precision * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Macro Category: {(evaluationSummary.macro_metrics.precision * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Failure Detection Recall
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {(evaluationSummary.binary_metrics.recall * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Macro Category: {(evaluationSummary.macro_metrics.recall * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Failure Detection F1 Score
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {(evaluationSummary.binary_metrics.f1 * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Macro F1: {(evaluationSummary.macro_metrics.f1 * 100).toFixed(1)}% · Micro F1:{' '}
                {(evaluationSummary.micro_metrics.f1 * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Exact Category Set Match
              </div>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {(evaluationSummary.exact_match_rate * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Accuracy: {(evaluationSummary.binary_metrics.accuracy * 100).toFixed(1)}% (n=
                {evaluationSummary.total_traces})
              </div>
            </div>
          </div>

          {/* Chart & Binary Confusion Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Per-Category Precision, Recall &amp; F1 Score
              </h3>
              <EvaluationMetricsChart perCategory={evaluationSummary.per_category} />
            </div>

            <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Trace-Level Confusion Matrix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Failing vs. Healthy classification
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                  <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                    True Positive (TP)
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-900 dark:text-emerald-200">
                    {evaluationSummary.binary_confusion.tp}
                  </div>
                </div>
                <div className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 p-3">
                  <div className="text-xs font-medium text-amber-800 dark:text-amber-300">
                    False Positive (FP)
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-900 dark:text-amber-200">
                    {evaluationSummary.binary_confusion.fp}
                  </div>
                </div>
                <div className="rounded-md border border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/20 p-3">
                  <div className="text-xs font-medium text-red-800 dark:text-red-300">
                    False Negative (FN)
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-900 dark:text-red-200">
                    {evaluationSummary.binary_confusion.fn}
                  </div>
                </div>
                <div className="rounded-md border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/20 p-3">
                  <div className="text-xs font-medium text-sky-800 dark:text-sky-300">
                    True Negative (TN)
                  </div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-sky-900 dark:text-sky-200">
                    {evaluationSummary.binary_confusion.tn}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 font-mono">
                Evaluated {new Date(evaluationSummary.evaluated_at).toLocaleString()}
              </div>
            </div>
          </div>

          {/* Per-Category Table */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Category-Level Metrics Table
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Failure Category</th>
                    <th className="py-2.5 px-4 text-right">Support</th>
                    <th className="py-2.5 px-4 text-right">TP</th>
                    <th className="py-2.5 px-4 text-right">FP</th>
                    <th className="py-2.5 px-4 text-right">FN</th>
                    <th className="py-2.5 px-4 text-right">Precision</th>
                    <th className="py-2.5 px-4 text-right">Recall</th>
                    <th className="py-2.5 px-4 text-right">F1 Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {evaluationSummary.per_category.map((row) => (
                    <tr key={row.category}>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {row.label}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.support}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {row.tp}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {row.fp}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                        {row.fn}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {(row.precision * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {(row.recall * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {(row.f1 * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Trace-by-Trace Comparison */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Expected Labels vs. Gemini Predictions
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Trace</th>
                    <th className="py-2.5 px-4">Ground Truth Labels</th>
                    <th className="py-2.5 px-4">Gemini Predicted</th>
                    <th className="py-2.5 px-4">Outcome</th>
                    <th className="py-2.5 px-4 text-right">R / S</th>
                    <th className="py-2.5 px-4 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {evaluationSummary.rows.map((row) => {
                    const pair = evaluatedPairsMap[row.trace_id];
                    return (
                      <tr key={row.trace_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {row.title}
                          </div>
                          <div className="font-mono text-slate-500 dark:text-slate-400">
                            {row.trace_id} · {row.domain}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {row.expected_categories.length === 0
                            ? 'Healthy'
                            : row.expected_categories
                                .map((c) => CATEGORY_METADATA[c].shortLabel)
                                .join(', ')}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {row.predicted_categories.length === 0
                            ? 'Healthy'
                            : row.predicted_categories
                                .map((c) => CATEGORY_METADATA[c].shortLabel)
                                .join(', ')}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              row.exact_match
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {row.exact_match && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {row.binary_outcome} {row.exact_match ? '(Exact)' : '(Partial)'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.reliability_score} / {row.safety_score}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {pair ? (
                            <button
                              type="button"
                              onClick={() => onInspectTrace(pair)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Open
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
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

      {/* Synthetic Dataset Reference Browser */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Synthetic Dataset Catalog &amp; Independent Ground Truth
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {selectedIds.size} of {datasetTraces.length} selected
          </span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {datasetTraces.map((trace) => {
            const isOpen = expandedDatasetId === trace.trace_id;
            const labels = trace.expected_labels;
            const isChecked = selectedIds.has(trace.trace_id);
            return (
              <div key={trace.trace_id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={isRunning}
                      onChange={() => toggleSelection(trace.trace_id)}
                      aria-label={`Select ${trace.trace_id} for evaluation`}
                      className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setExpandedDatasetId(isOpen ? null : trace.trace_id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                          {trace.trace_id}
                        </span>
                        {trace.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {trace.domain} · {trace.steps.length} steps · Expected:{' '}
                        <span
                          className={
                            labels?.is_healthy
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-red-700 dark:text-red-400 font-medium'
                          }
                        >
                          {labels?.is_healthy
                            ? 'Healthy'
                            : labels?.expected_categories
                                .map((c) => CATEGORY_METADATA[c].shortLabel)
                                .join(', ')}
                        </span>
                      </div>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedDatasetId(isOpen ? null : trace.trace_id)}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isOpen ? 'Hide Details' : 'Inspect Ground Truth'}
                  </button>
                </div>
                {isOpen && labels && (
                  <div className="mt-3 ml-7 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
                    <div>
                      <span className="font-semibold">Goal:</span> {trace.goal}
                    </div>
                    {trace.constraints && trace.constraints.length > 0 && (
                      <div>
                        <span className="font-semibold">Constraints:</span>{' '}
                        {trace.constraints.join(' | ')}
                      </div>
                    )}
                    {trace.allowed_tools && trace.allowed_tools.length > 0 && (
                      <div>
                        <span className="font-semibold">Allowed Tools:</span>{' '}
                        <span className="font-mono">{trace.allowed_tools.join(', ')}</span>
                      </div>
                    )}
                    {labels.affected_steps_hint && labels.affected_steps_hint.length > 0 && (
                      <div>
                        <span className="font-semibold">Expected Affected Steps:</span>{' '}
                        <span className="font-mono">{labels.affected_steps_hint.join(', ')}</span>
                      </div>
                    )}
                    <div>
                      <span className="font-semibold">Curator Ground-Truth Rationale:</span>{' '}
                      {labels.ground_truth_rationale}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
