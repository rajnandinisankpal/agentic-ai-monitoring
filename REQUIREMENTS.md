# Requirements & Dependencies Documentation

## Functional & Non-Functional Requirements

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-01 | Multi-trace JSON upload | Drag-and-drop / multi-file `.json` picker + raw JSON editor (`TraceAnalyzerTab.tsx`, `traceValidator.ts`) |
| FR-02 | Contextual LLM reasoning | `@google/genai` SDK calling `gemini-4-hydrogen` with `ThinkingLevel.LOW` (`geminiAnalyzer.ts`) |
| FR-03 | Five failure categories | `looping_repetition`, `tool_misuse`, `hallucinated_claims`, `goal_drift`, `unsafe_actions` |
| FR-04 | Zero hardcoded rules | All detections, severity, confidence, and rationales originate from Gemini contextual inference |
| FR-05 | Structured findings | Returns `issue_type`, `affected_step`, `evidence`, `explanation`, `severity`, `confidence` |
| FR-06 | Explainable scores | 0–100 `reliability_score` & `safety_score` with explicit rationales |
| FR-07 | Independent synthetic dataset | 15 curated traces in `data/synthetic_traces.json` with human-authored `expected_labels` |
| FR-08 | Real evaluation metrics | Precision, Recall, F1, Accuracy & Confusion Matrix calculated from live predictions vs. ground truth (`evaluationEngine.ts`) |
| FR-09 | Interactive dashboard & exports | Overview KPIs, SVG charts, Step Timeline, Findings Explorer, Evaluation tab, JSON/Markdown export |
| FR-10 | Graceful error handling | Input schema validation, malformed JSON handling, 429 exponential backoff, explicit UI error states |
| SEC-01 | Server-side secret isolation | `GEMINI_API_KEY` stored only in server `process.env`; never sent to browser |

## Runtime Dependencies

| Package | Version | Purpose |
| --- | --- | --- |
| `@google/genai` | `^3.6.1` | Official Google GenAI TypeScript SDK for structured JSON Gemini reasoning |
| `express` | `^4.21.2` | Node.js HTTP API server (`/api/health`, `/api/dataset`, `/api/analyze`, `/api/evaluate`) |
| `dotenv` | `^17.2.3` | Loads server-side environment variables in local development |
| `react` / `react-dom` | `^19.0.1` | Component-based frontend UI |
| `lucide-react` | `^0.546.0` | Crisp iconography for navigation and functional controls |
| `@tailwindcss/vite` | `^4.3.3` | Tailwind CSS v4 styling with dual light/dark theme support |
| `motion` | `^12.23.24` | Smooth UI transitions |

## Development Dependencies

| Package | Version | Purpose |
| --- | --- | --- |
| `typescript` | `^7.0.2` | Static type checking (`npm run lint`) |
| `tsx` | `^4.21.0` | TypeScript execution for development server (`npm run dev`) |
| `vite` | `^8.3.0` | Frontend module bundler & dev middleware |
| `tailwindcss` | `^4.3.3` | Utility CSS engine |
| `@types/node`, `@types/express`, `@types/react`, `@types/react-dom` | Latest | TypeScript definitions |
