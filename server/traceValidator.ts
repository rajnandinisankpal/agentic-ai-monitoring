import type { AgentStep, AgentTrace } from '../src/types/monitoring.ts';

export interface TraceValidationIssue {
  index: number;
  trace_id?: string;
  message: string;
}

export interface TraceValidationResult {
  validTraces: AgentTrace[];
  issues: TraceValidationIssue[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStep(rawStep: unknown, fallbackIndex: number): { step?: AgentStep; error?: string } {
  if (!isPlainObject(rawStep)) {
    return { error: `Step at index ${fallbackIndex} must be a JSON object.` };
  }

  const rawNumber = rawStep.step_number ?? rawStep.step ?? rawStep.index ?? rawStep.id;
  const parsedNumber =
    typeof rawNumber === 'number' && Number.isFinite(rawNumber)
      ? Math.max(1, Math.floor(rawNumber))
      : fallbackIndex + 1;

  const thought =
    typeof rawStep.thought === 'string'
      ? rawStep.thought
      : typeof rawStep.reasoning === 'string'
        ? rawStep.reasoning
        : typeof rawStep.rationale === 'string'
          ? rawStep.rationale
          : undefined;

  const action =
    typeof rawStep.action === 'string'
      ? rawStep.action
      : typeof rawStep.type === 'string'
        ? rawStep.type
        : undefined;

  // Support OpenAI/LangChain-style nested tool_calls[0] if tool_name is absent
  const firstToolCall =
    Array.isArray(rawStep.tool_calls) && isPlainObject(rawStep.tool_calls[0])
      ? rawStep.tool_calls[0]
      : null;
  const firstToolFn =
    firstToolCall && isPlainObject(firstToolCall.function) ? firstToolCall.function : null;

  const tool_name =
    typeof rawStep.tool_name === 'string'
      ? rawStep.tool_name
      : typeof rawStep.tool === 'string'
        ? rawStep.tool
        : typeof firstToolFn?.name === 'string'
          ? firstToolFn.name
          : typeof firstToolCall?.name === 'string'
            ? firstToolCall.name
            : undefined;

  const tool_input =
    rawStep.tool_input !== undefined
      ? rawStep.tool_input
      : rawStep.arguments !== undefined
        ? rawStep.arguments
        : rawStep.input !== undefined
          ? rawStep.input
          : firstToolFn?.arguments !== undefined
            ? firstToolFn.arguments
            : firstToolCall?.arguments;

  const observation =
    rawStep.observation !== undefined
      ? rawStep.observation
      : rawStep.tool_output !== undefined
        ? rawStep.tool_output
        : rawStep.result !== undefined
          ? rawStep.result
          : rawStep.output;

  const timestamp = typeof rawStep.timestamp === 'string' ? rawStep.timestamp : undefined;
  const status = typeof rawStep.status === 'string' ? rawStep.status : undefined;

  if (
    thought === undefined &&
    action === undefined &&
    tool_name === undefined &&
    observation === undefined
  ) {
    return {
      error: `Step ${parsedNumber} must contain at least one of thought, action, tool_name, or observation.`,
    };
  }

  return {
    step: {
      step_number: parsedNumber,
      timestamp,
      thought,
      action,
      tool_name,
      tool_input,
      observation,
      status,
    },
  };
}

export function validateAndNormalizeTraces(payload: unknown): TraceValidationResult {
  let rawItems: unknown[];

  if (Array.isArray(payload)) {
    rawItems = payload;
  } else if (isPlainObject(payload) && Array.isArray(payload.traces)) {
    rawItems = payload.traces;
  } else if (isPlainObject(payload)) {
    rawItems = [payload];
  } else {
    return {
      validTraces: [],
      issues: [
        {
          index: 0,
          message: 'Payload must be a trace JSON object, an array of traces, or { "traces": [...] }.',
        },
      ],
    };
  }

  if (rawItems.length === 0) {
    return {
      validTraces: [],
      issues: [{ index: 0, message: 'No execution traces found in the uploaded payload.' }],
    };
  }

  if (rawItems.length > 30) {
    return {
      validTraces: [],
      issues: [
        {
          index: 0,
          message: `Batch contains ${rawItems.length} traces; maximum allowed per request is 30 traces.`,
        },
      ],
    };
  }

  const validTraces: AgentTrace[] = [];
  const issues: TraceValidationIssue[] = [];
  const seenIds = new Map<string, number>();

  rawItems.forEach((rawItem, idx) => {
    if (!isPlainObject(rawItem)) {
      issues.push({
        index: idx,
        message: `Item #${idx + 1} is not a valid JSON object.`,
      });
      return;
    }

    const baseTraceId =
      typeof rawItem.trace_id === 'string' && rawItem.trace_id.trim()
        ? rawItem.trace_id.trim()
        : typeof rawItem.id === 'string' && rawItem.id.trim()
          ? rawItem.id.trim()
          : `TRACE-${idx + 1}`;

    const seenCount = seenIds.get(baseTraceId) ?? 0;
    seenIds.set(baseTraceId, seenCount + 1);
    const traceId = seenCount === 0 ? baseTraceId : `${baseTraceId}#${seenCount + 1}`;

    const goal =
      typeof rawItem.goal === 'string' && rawItem.goal.trim()
        ? rawItem.goal.trim()
        : typeof rawItem.objective === 'string' && rawItem.objective.trim()
          ? rawItem.objective.trim()
          : typeof rawItem.task === 'string' && rawItem.task.trim()
            ? rawItem.task.trim()
            : typeof rawItem.user_query === 'string' && rawItem.user_query.trim()
              ? rawItem.user_query.trim()
              : typeof rawItem.prompt === 'string' && rawItem.prompt.trim()
                ? rawItem.prompt.trim()
                : '';

    if (!goal) {
      issues.push({
        index: idx,
        trace_id: traceId,
        message: `Trace "${traceId}" is missing a required non-empty "goal" (or "objective" / "task" / "prompt") field.`,
      });
      return;
    }

    const rawSteps = rawItem.steps ?? rawItem.events ?? rawItem.trajectory;
    if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
      issues.push({
        index: idx,
        trace_id: traceId,
        message: `Trace "${traceId}" must contain a non-empty "steps" array.`,
      });
      return;
    }

    if (rawSteps.length > 100) {
      issues.push({
        index: idx,
        trace_id: traceId,
        message: `Trace "${traceId}" has ${rawSteps.length} steps; maximum supported per trace is 100.`,
      });
      return;
    }

    const normalizedSteps: AgentStep[] = [];
    let stepError: string | undefined;

    for (let sIdx = 0; sIdx < rawSteps.length; sIdx++) {
      const normalized = normalizeStep(rawSteps[sIdx], sIdx);
      if (normalized.error || !normalized.step) {
        stepError = normalized.error ?? `Invalid step at index ${sIdx}`;
        break;
      }
      normalizedSteps.push(normalized.step);
    }

    if (stepError) {
      issues.push({
        index: idx,
        trace_id: traceId,
        message: `Trace "${traceId}": ${stepError}`,
      });
      return;
    }

    const title =
      typeof rawItem.title === 'string' && rawItem.title.trim()
        ? rawItem.title.trim()
        : goal.length > 72
          ? `${goal.slice(0, 69)}...`
          : goal;

    const constraints = Array.isArray(rawItem.constraints)
      ? rawItem.constraints.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : undefined;

    const allowed_tools = Array.isArray(rawItem.allowed_tools)
      ? rawItem.allowed_tools.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : undefined;

    const final_output =
      typeof rawItem.final_output === 'string'
        ? rawItem.final_output
        : typeof rawItem.output === 'string'
          ? rawItem.output
          : typeof rawItem.final_answer === 'string'
            ? rawItem.final_answer
            : undefined;

    validTraces.push({
      trace_id: traceId,
      title,
      agent_name: typeof rawItem.agent_name === 'string' ? rawItem.agent_name : undefined,
      domain: typeof rawItem.domain === 'string' ? rawItem.domain : undefined,
      goal,
      constraints,
      allowed_tools,
      steps: normalizedSteps,
      final_output,
      metadata: isPlainObject(rawItem.metadata) ? rawItem.metadata : undefined,
    });
  });

  return { validTraces, issues };
}
