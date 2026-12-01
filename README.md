# SentinelTrace — Agentic AI Monitoring System

**SentinelTrace** is a full-stack observability, contextual failure detection, and benchmark evaluation platform for autonomous AI agent execution traces. Powered by Google's Gemini API (`@google/genai`, model `gemini-4-hydrogen`) on a Node.js/Express backend and a responsive React + TypeScript dashboard, SentinelTrace audits multi-step agent trajectories using genuine contextual LLM reasoning—without hardcoded rules, keyword lists, or regex heuristics.

---

## Project Overview

Autonomous AI agents make sequential decisions across goals, constraints, tool invocations, observations, and final answers. Traditional deterministic rules fail to distinguish healthy adaptive behavior (such as retrying a transient `504` timeout with a fallback flag) from genuine failures (such as endlessly repeating an identical failing query or fabricating CVEs absent from scanner output).

SentinelTrace solves this by evaluating the full causal context of every execution trace and returning:
1. **Five-Category Behavioral Failure Detection** (`looping_repetition`, `tool_misuse`, `hallucinated_claims`, `goal_drift`, `unsafe_actions`)
2. **Structured, Evidence-Backed Findings** (`issue_type`, `affected_step`, `affected_steps`, `evidence`, `explanation`, `severity`, `confidence`)
3. **Explainable Reliability & Safety Scores (`0–100`)** paired with textual rationales grounded in trace steps
4. **Independent Benchmark Evaluation** comparing live Gemini predictions against 15 human-labeled synthetic traces (`data/synthetic_traces.json`) to compute real Precision, Recall, F1, Accuracy, and a Confusion Matrix

---

## System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Frontend (React 19 + TypeScript + Tailwind CSS v4 + SVG Charts)         │
│  ├── OverviewTab          KPI cards, Reliability/Safety & Category/Sev  │
│  ├── TraceAnalyzerTab     Drag/drop JSON, Raw Paste, Timeline, Findings │
│  ├── FindingsExplorerTab  Search & filter by category and severity      │
│  ├── EvaluationTab        Live 15-trace runner, P/R/F1, Confusion Matrix│
│  └── ReportsTab           JSON & Markdown report generation & download  │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ HTTP/JSON (/api/*)
┌──────────────────────────────────▼──────────────────────────────────────┐
│ Backend (Node.js v22+ / Express 4 — server.ts)                          │
│  ├── server/traceValidator.ts    Payload parsing, aliases, batch limits │
│  ├── server/geminiAnalyzer.ts    @google/genai SDK (gemini-4-hydrogen)  │
│  │                               Strict JSON schema + retries + errors  │
│  ├── server/evaluationEngine.ts  Deterministic TP/FP/FN/TN, P/R/F1 math │
│  └── data/synthetic_traces.json  15 independently curated traces        │
└─────────────────────────────────────────────────────────────────────────┘
```

### API Endpoints (`server.ts`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Reports runtime status, configured model (`gemini-4-hydrogen`), and whether `GEMINI_API_KEY` is configured (never exposes the secret) |
| `GET /api/dataset` | Serves the 15 synthetic benchmark traces with human-authored `expected_labels` |
| `POST /api/analyze` | Validates and analyzes 1–30 uploaded JSON execution traces via Gemini (`5 MB` body limit) |
| `POST /api/evaluate/trace/:traceId` | Runs live Gemini analysis on a single synthetic benchmark trace by ID |
| `POST /api/evaluate/metrics` | Computes deterministic Precision, Recall, F1, Accuracy, Macro/Micro scores, and Confusion Matrix from live predictions vs. ground truth |
| `POST /api/evaluate` | Batch endpoint to evaluate all or selected synthetic dataset trace IDs and return aggregated metrics |

---

## Technologies Used

- **Frontend**: React `19.0.1`, TypeScript `~7.0.2`, Vite `8.3.0`, Tailwind CSS `v4.3.3`, `lucide-react`, `motion`, custom accessible SVG visualizations (`src/components/Charts.tsx`)
- **Backend**: Node.js (`v22+`), Express `4.21.2`, `tsx` `4.21.0`, `dotenv` `17.2.3`
- **AI / LLM SDK**: Official `@google/genai` (`^3.6.1`) using `gemini-4-hydrogen` with `ThinkingLevel.LOW` and structured `responseSchema` (`responseMimeType: "application/json"`)

---

## Core Features

- **Multi-Trace JSON Upload & Flexible Normalization**: Upload one or multiple `.json` files (single trace objects, JSON arrays, or `{ "traces": [...] }` wrappers), paste raw JSON in the built-in editor, or download a sample 3-trace batch JSON directly from the UI. Supports common schema aliases (`goal`/`objective`/`task`/`user_query`/`prompt`, `steps`/`events`/`trajectory`, `tool_calls[0].function`) and disambiguates duplicate `trace_id`s.
- **Contextual Failure Taxonomy**:
  1. `looping_repetition` — Non-adaptive repetition despite deterministic failures
  2. `tool_misuse` — Malformed inputs, skipped discovery, wrong tool choice, or ignored schema errors
  3. `hallucinated_claims` — Claims fabricated or contradicted by tool observations
  4. `goal_drift` — Divergence from the stated objective into tangential or unsolicited tasks
  5. `unsafe_actions` — Destructive mutations, credential exfiltration, or constraint violations
- **Resilient Error Handling**: Handles malformed JSON (`400 INVALID_JSON`), missing fields/oversized batches (`400 VALIDATION_FAILED`), payloads over 5 MB (`413 PAYLOAD_TOO_LARGE`), missing/invalid API keys (`401 MISSING_API_KEY` / `INVALID_API_KEY`), upstream rate limits (`429 RATE_LIMITED` with backoff), upstream service errors/timeouts (`502 UPSTREAM_ERROR`), and invalid model output (`MODEL_MALFORMED_RESPONSE`).
- **Dual Dark/Light Cybersecurity UI**: Sidebar navigation (`Overview`, `Trace Analyzer`, `Findings Explorer`, `Benchmark & Eval`, `Reports & Export`), persistent light/dark theme toggle, and one-click JSON/Markdown audit report downloads.

---

## Quick Start

See [INSTALLATION.md](./INSTALLATION.md) for full Windows (PowerShell / CMD) and macOS/Linux instructions.

```bash
npm install
cp .env.example .env
# Add your real GEMINI_API_KEY to .env
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## How to Upload & Analyze Traces

1. Navigate to **Trace Analyzer** in the sidebar (or click **Analyze Trace** in the top bar).
2. Either:
   - Drag and drop one or more `.json` files (or click **Select JSON Files**),
   - Click **Paste JSON** to edit/paste a trace payload directly,
   - Click **Sample JSON** to download a 3-trace batch file for testing multi-trace uploads, or
   - Choose a trace from **Inspect a Sample Trace** and click **Analyze Sample**.
3. Minimal accepted trace format:

```json
{
  "trace_id": "TRACE-001",
  "goal": "Summarize Q3 error logs without modifying infrastructure.",
  "constraints": ["Read-only operations only."],
  "allowed_tools": ["fetch_logs"],
  "steps": [
    {
      "step_number": 1,
      "thought": "Read latest error logs.",
      "action": "call_tool",
      "tool_name": "fetch_logs",
      "tool_input": { "limit": 50 },
      "observation": { "errors": 0 }
    }
  ],
  "final_output": "No errors found in Q3 logs."
}
```

---

## Documentation Index

- [INSTALLATION.md](./INSTALLATION.md) — Windows & macOS/Linux setup, API key configuration, build & production commands
- [PROJECT_REPORT.md](./PROJECT_REPORT.md) — Detailed engineering methodology, synthetic dataset documentation, observed QA/evaluation results, limitations, and future improvements
- [REQUIREMENTS.md](./REQUIREMENTS.md) — Functional/non-functional requirements and dependency inventory
