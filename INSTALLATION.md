# Installation & Setup Guide — SentinelTrace

This guide provides step-by-step instructions for installing, configuring, building, and running **SentinelTrace** locally on **Windows** and **macOS / Linux**.

---

## 1. Prerequisites

- **Node.js**: `v22.x` or later (verified on `v22.23.5`) — [https://nodejs.org/](https://nodejs.org/)
- **npm**: `v10.x` or later (bundled with Node.js)
- **Google Gemini API Key**: Obtained from Google AI Studio (`https://aistudio.google.com/`).

Verify your installed versions:

```bash
node -v
npm -v
```

---

## 2. Windows Installation Instructions

### Option A: Windows PowerShell (Recommended)

1. **Clone or open the project folder**:

```powershell
cd C:\path\to\sentineltrace
```

2. **Install npm dependencies**:

```powershell
npm install
```

3. **Create `.env` from `.env.example`**:

```powershell
Copy-Item .env.example .env
```

4. **Configure your Gemini API Key**:

Open `.env` in Notepad or VS Code (`notepad .env`) and replace `MY_GEMINI_API_KEY` with your real API key:

```env
GEMINI_API_KEY="your_actual_gemini_api_key"
APP_URL="http://localhost:3000"
```

> **Security Rule**: Never rename this variable to `VITE_GEMINI_API_KEY` and never commit `.env` to Git (`.gitignore` excludes `.env*` automatically). All `@google/genai` calls execute strictly on the Express backend (`server/geminiAnalyzer.ts`).

5. **Run the application in Development Mode**:

```powershell
npm run dev
```

The server starts on `http://localhost:3000` (`SentinelTrace server listening on http://localhost:3000`).

6. **Type-check, build, and run in Production Mode (PowerShell)**:

```powershell
npm run lint
npm run build
$env:NODE_ENV="production"; npm start
```

> **Windows Execution Policy Note**: If PowerShell blocks `npm` scripts with a `PSSecurityException` (`running scripts is disabled on this system`), run:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```

---

### Option B: Windows Command Prompt (`cmd.exe`)

```cmd
cd C:\path\to\sentineltrace
npm install
copy .env.example .env
notepad .env
npm run dev
```

For production build and execution in Command Prompt:

```cmd
npm run lint
npm run build
set NODE_ENV=production&& npm start
```

---

## 3. macOS / Linux Installation Instructions

```bash
cd /path/to/sentineltrace
npm install
cp .env.example .env
# Edit .env and set GEMINI_API_KEY="your_actual_gemini_api_key"
npm run dev
```

Type-check, production build, and production start:

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

---

## 4. Available npm Scripts (`package.json`)

| Command | Underlying Action | Purpose |
| :--- | :--- | :--- |
| `npm run dev` | `tsx server.ts` | Starts Express API + Vite dev middleware on port `3000` |
| `npm run lint` | `tsc --noEmit` | Runs full TypeScript type checking across frontend and backend |
| `npm run build` | `vite build` | Compiles production frontend bundle into `dist/` |
| `npm start` | `node server.ts` | Starts Express server (serves `dist/` when `NODE_ENV=production`) |
| `npm run clean` | `rm -rf dist server.js` | Removes build artifacts (Linux/macOS; on Windows PowerShell use `Remove-Item -Recurse -Force dist -ErrorAction Ignore`) |

---

## 5. How to Configure the API Key Safely

- **Local Development**: Set `GEMINI_API_KEY` in `.env` (`dotenv/config` is imported on line 1 of `server.ts`) or export it in your shell environment.
- **Cloud / AI Studio Deployment**: Set `GEMINI_API_KEY` in **Settings > Secrets** (or your host's secret manager).
- **Readiness Check**: Open `http://localhost:3000/api/health` (or view the UI banner—if `GEMINI_API_KEY` is missing or still `"MY_GEMINI_API_KEY"`, SentinelTrace displays an amber server configuration notice and returns `401 MISSING_API_KEY` on `/api/analyze`).

---

## 6. How to Upload Traces & Run Evaluations

### Uploading Custom Traces
1. Open `http://localhost:3000` and select **Trace Analyzer** in the left sidebar.
2. Upload `.json` files via drag-and-drop or **Select JSON Files** (multi-file selection supported, max `30` traces per request, max `5 MB` HTTP JSON payload, max `100` steps per trace).
3. Accepted JSON formats:
   - Single trace object (`{ "goal": "...", "steps": [...] }`)
   - Array of trace objects (`[ { ... }, { ... } ]`)
   - Wrapped object (`{ "traces": [ { ... }, { ... } ] }`)
   - OpenAI/LangChain-style `tool_calls[0].function` steps and field aliases (`objective`, `task`, `user_query`, `prompt`, `events`, `trajectory`) are automatically normalized by `server/traceValidator.ts`.
4. To test multi-trace upload quickly, click **Sample JSON** to download a 3-trace JSON file (`sample-agent-traces-batch.json`) and upload it back.

### Running Benchmark Evaluation & Downloading Reports
1. Open **Benchmark & Eval** in the sidebar.
2. Keep all 15 synthetic traces selected, click **Select 6-Trace Subset**, or toggle individual checkboxes.
3. Click **Run Live Evaluation** to stream traces sequentially through Gemini (`POST /api/evaluate/trace/:traceId`) and compute real Precision, Recall, F1, and Confusion Matrix metrics (`POST /api/evaluate/metrics`).
4. Open **Reports & Export** to preview or download the complete audit report in **JSON** or **Markdown** format.

---

## 7. Troubleshooting

| Error Code / Symptom | Cause | Resolution |
| :--- | :--- | :--- |
| `401 MISSING_API_KEY` | `GEMINI_API_KEY` is empty or left as `"MY_GEMINI_API_KEY"` | Set a valid key in `.env` (or Secrets) and restart `npm run dev` |
| `401 INVALID_API_KEY` | Gemini rejected the key (`400 API_KEY_INVALID` / `403 PERMISSION_DENIED`) | Verify your API key is active and has Gemini API access enabled |
| `429 RATE_LIMITED` | Upstream Gemini RPM/RPD quota exhausted (`429 RESOURCE_EXHAUSTED`) | Wait briefly and retry, run a smaller trace subset (e.g., 1–6 traces), or use a billing-enabled Gemini API key |
| `502 UPSTREAM_ERROR` | Gemini `503 UNAVAILABLE` spike or `45s` request timeout | Retry the trace via the UI **Retry Request** button |
| `400 INVALID_JSON` / `VALIDATION_FAILED` | Malformed JSON syntax, missing `goal`, empty `steps`, or `>30` traces | Fix JSON syntax or split large trace batches to `<= 30` traces |
| `413 PAYLOAD_TOO_LARGE` | Request body exceeds `5 MB` | Split uploaded trace files into smaller batches |
