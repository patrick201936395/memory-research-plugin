# Memory Study

A working Manifest V3 Chrome research prototype for **INFO 290T Personal-Agent Memory Controls**. It captures the visible ChatGPT, Claude, or Gemini conversation and compares Automatic Save, Real-time Manual Save, and Summary Save. The extension keeps a separate local research memory store; it never changes platform-native memory.

## Run the MVP

1. In this folder, run `npm install` and `npm run build` (the delivered `dist/` is already built).
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select this project's **dist** folder.
3. Start the local processor with `npm run companion`. Keep the terminal open.
4. Open a ChatGPT, Claude, or Gemini conversation. Click the extension's toolbar icon to open its **side panel**. Keep the panel open during the session so notifications and immediate reviews are visible.
5. Enter the participant ID, select the condition and scenario, select the processor, check the connection, and click **Start Session**.
6. Have a short conversation. The extension captures the original conversation tab every 8 seconds by default (configurable from 5–15). It pauses while another tab or window is active.
7. Click **End Conversation**. Any in-flight processing finishes before summary review opens. Decide on the proposed memories. The participant sees a completion screen; choose **Return to study controls** to edit or delete saved memories and **Export session**.
8. **Reset session** before the next condition. Reset removes local session data, candidates, and logs. Previously downloaded files remain on disk.

### Processor setup

**Codex:** Install the Codex CLI and run `codex login` once in your terminal. The companion uses that account, an ephemeral read-only invocation, and a temporary screenshot file that is deleted after processing. It ignores user configuration to avoid loading unrelated MCP integrations. The model is selected from your local Codex account’s cached image-capable models and kept fixed for the companion process. Override with `CODEX_MODEL` or set `CODEX_BIN` to the CLI's absolute path before starting the companion. The installed CLI must support `exec --image --output-schema --ephemeral --ignore-user-config`.

```sh
npm run companion
```

**Anthropic:** Set `ANTHROPIC_API_KEY` in the companion's terminal environment. Default model: `claude-sonnet-4-5-20250929`; override with `ANTHROPIC_MODEL`. API credentials stay in the local companion, never in the extension. Anthropic API usage requires an API account; a Claude website subscription alone is not an API credential.

Both adapters use the same versioned extraction instructions across conditions. The provider and interval are locked at session start; use one model configuration for all conditions for a participant. Processing-completed events include provider, model, and prompt version. An unavailable CLI, missing key, timeout, or invalid output produces a visible error and a `processing_failed` event. Temporary failures retry once; errors never generate invented memories.

### Practice without an account

Choose **Practice with sample memories** inside the extension. Start a session to load sample memories automatically. Practice mode is clearly labeled and marks exports with `session.demo: true`; it performs no capture or model calls. It supports every study decision, edit/delete, JSON/CSV export, and reset.

## What is included

- Actual **@photon-ai/pho-ui** buttons and inputs, Tailwind theme/tokens, and locally bundled PolySans/Geist fonts, following [Photon's component setup](https://design.photon.codes/getting-started).
- All three conditions with a common saved-memory manager (text, category, supporting source, created time, edit/delete).
- Persisted session state and required timestamped events. JSON exports include session metadata, full candidate history, and event details. CSV exports flatten the event log.
- Supported-domain and original-tab checks before and after capture; perceptual comparison of downsampled screenshots; one processing operation at a time.
- Local HTTP companion on `127.0.0.1:4318`, bounded requests, asynchronous jobs, structured output validation, retry, and Codex / Anthropic adapters.
- End waits for processing. Reset invalidates late results. Closing the conversation tab ends the session as a fallback. Worker restart recovers an unfinished end request.

## Capture and data boundaries

Chrome's `captureVisibleTab` API requires either a user-granted `activeTab` permission or `<all_urls>`. This research build declares `<all_urls>` to support periodic captures without a fresh toolbar gesture; application code accepts only the three named platforms and the original session tab. Content scripts are installed only on those platforms and send timer ticks; they do not read page text. No automated scrolling or full-page capture is implemented.

Keep the side panel visible: it is the participant's review surface. Screenshot timing uses a 1-second heartbeat from the visible conversation tab because MV3 alarms cannot schedule at 5–15 second intervals. Hidden tabs, browser suspension, processor latency, or a closed browser can delay captures. The capture interval is a minimum cadence; processing never overlaps.

Screenshots are sent only to the loopback companion, then to the chosen processor. They are not stored in extension storage or exports. Codex temporarily writes one image in an isolated OS temporary directory and removes it in a `finally` block. The companion stores processing results in memory for five minutes and rejects ordinary webpage origins. Candidate source text and edit history are retained in the session log for research. Reset clears the extension's study state but cannot recall an already-submitted processor request or an exported file.

Deduplication combines normalized text matching with a processor prompt containing all prior candidates, including rejected/deleted ones. It is not a guarantee against semantically equivalent rewordings. Image comparison is a heuristic; test small text changes and scrolling in your pilot. Only explicit **End Conversation** should be used in the controlled comparison.

## Development and verification

```sh
npm test                 # state machine, screenshot comparison, retry, local endpoint
npx playwright install chromium
npm run build
npm run test:browser     # participant flows, responsive layouts, installed MV3 capture
```

Browser tests use synthetic conversation pages at the supported hostnames and a deterministic fixture processor. They test genuine Chromium extension APIs and screenshot transmission without accessing participant accounts. They do not establish model extraction quality or authenticated live-site compatibility. Before a participant pilot, run the short checklist in [PILOT.md](PILOT.md) on real accounts and your configured processor.

## Structure

- `src/`: Photon React side panel, connected exclusively to the extension runtime.
- `shared/study.js`: candidate state machine, validation, event logging, and exports.
- `shared/capture.js`: image signature/comparison and temporary-failure retry.
- `extension/`: Manifest V3 worker and visible-tab heartbeat.
- `companion/`: loopback endpoint, structured processor adapters, and versioned prompt.
- `tests/`: core, endpoint, browser, and installed-extension checks.

Work was implemented in `feature/study-ui` and `feature/capture-pipeline` worktrees and merged into `main`. The existing `trace` project is independent and unchanged.
