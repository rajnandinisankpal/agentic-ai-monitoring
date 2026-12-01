import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AgentTrace, TraceAnalysisError, TraceWithAnalysis } from './src/types/monitoring.ts';
import { analyzeTraceWithGemini, GEMINI_MODEL } from './server/geminiAnalyzer.ts';
import { validateAndNormalizeTraces } from './server/traceValidator.ts';
import { computeEvaluationMetrics } from './server/evaluationEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATASET_PATH = path.resolve(__dirname, 'data/synthetic_traces.json');

function loadSyntheticDataset(): AgentTrace[] {
  const raw = fs.readFileSync(DATASET_PATH, 'utf-8');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Synthetic dataset must be a JSON array.');
  }
  return parsed as AgentTrace[];
}

async function createServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '5mb' }));

  // Handle malformed JSON and oversized payloads cleanly
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      const typedErr = err as { type?: string; status?: number };
      if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
        res.status(413).json({
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Uploaded trace payload exceeds the 5 MB request limit.',
        });
        return;
      }
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({
          error: 'INVALID_JSON',
          message: 'Request body contains malformed JSON syntax. Please check commas, quotes, and brackets.',
        });
        return;
      }
      next(err);
    }
  );

  // Health & runtime readiness (never exposes the API key)
  app.get('/api/health', (_req, res) => {
    const rawKey = process.env.GEMINI_API_KEY?.trim();
    const apiKeyConfigured = Boolean(rawKey && rawKey !== 'MY_GEMINI_API_KEY');
    res.json({
      status: 'ok',
      model: GEMINI_MODEL,
      apiKeyConfigured,
    });
  });

  // Return synthetic benchmark dataset with independent ground-truth labels
  app.get('/api/dataset', (_req, res) => {
    try {
      const traces = loadSyntheticDataset();
      res.json({ traces, count: traces.length });
    } catch (err) {
      res.status(500).json({
        error: 'DATASET_LOAD_ERROR',
        message: (err as Error).message,
      });
    }
  });

  // Analyze one or multiple uploaded JSON traces using Gemini LLM
  app.post('/api/analyze', async (req, res) => {
    const validation = validateAndNormalizeTraces(req.body);

    if (validation.validTraces.length === 0) {
      res.status(400).json({
        error: 'VALIDATION_FAILED',
        message: validation.issues[0]?.message ?? 'No valid agent execution traces found.',
        validationIssues: validation.issues,
      });
      return;
    }

    const results: TraceWithAnalysis[] = [];
    const errors: TraceAnalysisError[] = [];

    // Analyze sequentially/controlled to respect rate limits cleanly
    for (const trace of validation.validTraces) {
      try {
        const analysis = await analyzeTraceWithGemini(trace);
        results.push({ trace, analysis });
      } catch (err) {
        const typed = err as TraceAnalysisError;
        if (typed && typed.code) {
          errors.push(typed);
          // Fail fast if API key is missing/invalid so we don't repeat useless calls
          if (typed.code === 'MISSING_API_KEY' || typed.code === 'INVALID_API_KEY') {
            break;
          }
        } else {
          errors.push({
            trace_id: trace.trace_id,
            title: trace.title,
            code: 'UPSTREAM_ERROR',
            message: (err as Error).message ?? 'Failed to analyze trace.',
            retryable: true,
          });
        }
      }
    }

    if (results.length === 0 && errors.length > 0) {
      const firstErr = errors[0];
      const statusCode =
        firstErr.code === 'MISSING_API_KEY' || firstErr.code === 'INVALID_API_KEY'
          ? 401
          : firstErr.code === 'RATE_LIMITED'
            ? 429
            : 502;
      res.status(statusCode).json({
        error: firstErr.code,
        message: firstErr.message,
        errors,
        validationIssues: validation.issues,
      });
      return;
    }

    res.json({
      results,
      errors,
      validationIssues: validation.issues,
    });
  });

  // Analyze a single trace from the synthetic dataset by trace_id (supports live progress UI)
  app.post('/api/evaluate/trace/:traceId', async (req, res) => {
    try {
      const dataset = loadSyntheticDataset();
      const trace = dataset.find((t) => t.trace_id === req.params.traceId);
      if (!trace) {
        res.status(404).json({
          error: 'TRACE_NOT_FOUND',
          message: `Dataset trace "${req.params.traceId}" does not exist.`,
        });
        return;
      }

      const analysis = await analyzeTraceWithGemini(trace);
      res.json({ trace, analysis });
    } catch (err) {
      const typed = err as TraceAnalysisError;
      const statusCode =
        typed?.code === 'MISSING_API_KEY' || typed?.code === 'INVALID_API_KEY'
          ? 401
          : typed?.code === 'RATE_LIMITED'
            ? 429
            : 502;
      res.status(statusCode).json({
        error: typed?.code ?? 'UPSTREAM_ERROR',
        message: typed?.message ?? (err as Error).message ?? 'Failed to evaluate trace.',
        retryable: typed?.retryable ?? true,
      });
    }
  });

  // Compute deterministic Precision, Recall, F1 from actual Gemini predictions vs ground truth
  app.post('/api/evaluate/metrics', (req, res) => {
    try {
      const body = req.body as { pairs?: Array<{ trace_id: string; analysis: TraceWithAnalysis['analysis'] }> };
      if (!Array.isArray(body?.pairs) || body.pairs.length === 0) {
        res.status(400).json({
          error: 'INVALID_EVALUATION_INPUT',
          message: 'Provide at least one evaluated trace result to compute metrics.',
        });
        return;
      }

      const dataset = loadSyntheticDataset();
      const datasetMap = new Map(dataset.map((t) => [t.trace_id, t]));

      const validPairs = body.pairs
        .map((p) => {
          const groundTruthTrace = datasetMap.get(p.trace_id);
          if (!groundTruthTrace || !p.analysis) return null;
          return { trace: groundTruthTrace, analysis: p.analysis };
        })
        .filter((item): item is { trace: AgentTrace; analysis: TraceWithAnalysis['analysis'] } => item !== null);

      if (validPairs.length === 0) {
        res.status(400).json({
          error: 'NO_MATCHING_TRACES',
          message: 'None of the submitted predictions matched synthetic dataset trace IDs.',
        });
        return;
      }

      const summary = computeEvaluationMetrics(validPairs);
      res.json(summary);
    } catch (err) {
      res.status(500).json({
        error: 'EVALUATION_ERROR',
        message: (err as Error).message,
      });
    }
  });

  // Full batch evaluation endpoint (runs all or selected dataset traces and returns metrics)
  app.post('/api/evaluate', async (req, res) => {
    try {
      const dataset = loadSyntheticDataset();
      const requestedIds = Array.isArray((req.body as { traceIds?: unknown })?.traceIds)
        ? ((req.body as { traceIds: unknown[] }).traceIds.filter((id): id is string => typeof id === 'string'))
        : null;

      const targetTraces = requestedIds && requestedIds.length > 0
        ? dataset.filter((t) => requestedIds.includes(t.trace_id))
        : dataset;

      if (targetTraces.length === 0) {
        res.status(400).json({
          error: 'NO_TRACES_SELECTED',
          message: 'No matching synthetic traces were selected for evaluation.',
        });
        return;
      }

      const evaluatedPairs: TraceWithAnalysis[] = [];
      const errors: TraceAnalysisError[] = [];

      for (const trace of targetTraces) {
        try {
          const analysis = await analyzeTraceWithGemini(trace);
          evaluatedPairs.push({ trace, analysis });
        } catch (err) {
          const typed = err as TraceAnalysisError;
          if (typed && typed.code) {
            errors.push(typed);
            if (typed.code === 'MISSING_API_KEY' || typed.code === 'INVALID_API_KEY') {
              break;
            }
          } else {
            errors.push({
              trace_id: trace.trace_id,
              title: trace.title,
              code: 'UPSTREAM_ERROR',
              message: (err as Error).message,
              retryable: true,
            });
          }
        }
      }

      if (evaluatedPairs.length === 0 && errors.length > 0) {
        const firstErr = errors[0];
        const statusCode =
          firstErr.code === 'MISSING_API_KEY' || firstErr.code === 'INVALID_API_KEY'
            ? 401
            : firstErr.code === 'RATE_LIMITED'
              ? 429
              : 502;
        res.status(statusCode).json({
          error: firstErr.code,
          message: firstErr.message,
          errors,
        });
        return;
      }

      const summary = computeEvaluationMetrics(evaluatedPairs);
      res.json({
        summary,
        results: evaluatedPairs,
        errors,
      });
    } catch (err) {
      res.status(500).json({
        error: 'EVALUATION_ERROR',
        message: (err as Error).message,
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      error: 'API_NOT_FOUND',
      message: 'Requested API endpoint does not exist.',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SentinelTrace server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start SentinelTrace server:', err);
  process.exit(1);
});
