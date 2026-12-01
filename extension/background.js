import {
  apply,
  emptyState,
  SAMPLE,
  platformFor,
  validateCandidates,
  validateSessionConfig,
} from "../shared/study.js";
import {
  signature,
  meaningfulChange,
  retryTemporary,
} from "../shared/capture.js";
const endpoint = "http://127.0.0.1:4318";
let serial = Promise.resolve(),
  busy = false,
  lastTick = 0,
  previous = null,
  epoch = 0;
const read = async () =>
  (await chrome.storage.local.get("study")).study ?? emptyState();
function transaction(fn) {
  const task = serial.then(async () => {
    const s = await read();
    const next = await fn(s);
    if (next) await chrome.storage.local.set({ study: next });
    return next ?? s;
  });
  serial = task.catch(() => {});
  return task;
}
const dispatch = (action) => transaction((s) => apply(s, action));
const forSession = (sessionId, action) =>
  transaction((s) =>
    s.session?.sessionId === sessionId ? apply(s, action) : s,
  );
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(endpoint + path, {
      ...options,
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw Error(
      "Local companion unavailable. Run npm run companion and check the connection.",
    );
  }
  const data = await response.json();
  if (!response.ok) {
    const e = Error(data.error || `Processor returned ${response.status}`);
    e.permanent =
      response.status >= 400 &&
      response.status < 500 &&
      response.status !== 429;
    throw e;
  }
  return data;
}
async function activeTarget(session) {
  const window = await chrome.windows.get(session.windowId);
  if (!window.focused) return null;
  const [tab] = await chrome.tabs.query({
    active: true,
    windowId: session.windowId,
  });
  return tab?.id === session.tabId &&
    platformFor(tab.url) === session.conversationPlatform
    ? tab
    : null;
}
async function runtime(sessionId, phase, message) {
  await transaction((s) => {
    if (
      s.session?.sessionId !== sessionId ||
      (s.runtime.phase === phase && s.runtime.message === message)
    )
      return s;
    return apply(s, { type: "RUNTIME", runtime: { phase, message } });
  });
}
async function tick(sender) {
  if (busy) return;
  const state = await read();
  const session = state.session;
  if (
    !session ||
    session.demo ||
    session.status !== "running" ||
    sender.tab?.id !== session.tabId
  )
    return;
  if (Date.now() - lastTick < session.interval * 1000) return;
  busy = true;
  const generation = epoch;
  const sid = session.sessionId;
  try {
    const tab = await activeTarget(session);
    if (!tab) {
      await runtime(sid, "paused", "Paused · return to your conversation tab");
      return;
    }
    lastTick = Date.now();
    await runtime(sid, "capturing", "Capturing the visible conversation");
    const image = await chrome.tabs.captureVisibleTab(session.windowId, {
      format: "jpeg",
      quality: 80,
    });
    // Discard captures if focus changed during the asynchronous screenshot call.
    if (!(await activeTarget(session))) {
      await forSession(sid, {
        type: "LOG",
        event: "screenshot_skipped",
        details: { reason: "tab_changed_during_capture" },
      });
      return;
    }
    if (generation !== epoch) return;
    const capturedAt = new Date().toISOString();
    await forSession(sid, {
      type: "LOG",
      event: "screenshot_captured",
      details: { capturedAt, platform: session.conversationPlatform },
    });
    const current = await signature(image);
    if (!meaningfulChange(previous, current)) {
      await forSession(sid, {
        type: "LOG",
        event: "screenshot_skipped",
        details: { reason: "substantially_unchanged", capturedAt },
      });
      await runtime(sid, "watching", "Watching · no meaningful change");
      return;
    }
    await forSession(sid, {
      type: "LOG",
      event: "processing_started",
      details: { capturedAt, provider: session.processingProvider },
    });
    await runtime(sid, "processing", "Finding useful memories…");
    const latest = await read();
    if (latest.session?.sessionId !== sid || generation !== epoch) return;
    const body = {
      sessionId: sid,
      provider: session.processingProvider,
      platform: session.conversationPlatform,
      capturedAt,
      image,
      existingCandidates: latest.candidates.map((c) => ({
        memory: c.originalMemoryText,
        currentMemory: c.memoryText,
        status: c.status,
      })),
    };
    const result = await retryTemporary(async () => {
      const job = await request("/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (job.candidates) return job;
      for (let i = 0; i < 75; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        if (generation !== epoch)
          throw Object.assign(Error("Session reset"), { permanent: true });
        const status = await request(`/jobs/${encodeURIComponent(job.jobId)}`);
        if (status.status === "complete") return status.result;
        if (status.status === "failed")
          throw Object.assign(Error(status.error), {
            permanent: status.permanent,
          });
      }
      throw Error("Processor timed out.");
    });
    validateCandidates(result);
    if (generation !== epoch) return;
    await forSession(sid, {
      type: "LOG",
      event: "processing_completed",
      details: {
        capturedAt,
        completedAt: new Date().toISOString(),
        candidateCount: result.candidates.length,
        processor: result.processor ?? null,
      },
    });
    await forSession(sid, { type: "INGEST", data: result });
    previous = current;
    await runtime(sid, "watching", "Watching your conversation");
  } catch (e) {
    if (generation === epoch) {
      await forSession(sid, {
        type: "LOG",
        event: "processing_failed",
        details: { message: e.message },
      });
      await runtime(sid, "error", e.message);
    }
  } finally {
    busy = false;
    await transaction((s) =>
      s.session?.sessionId === sid && s.session.status === "ending"
        ? apply(s, { type: "END" })
        : s,
    );
  }
}
async function handle(message, sender) {
  if (message.type === "TICK") {
    await tick(sender);
    return {};
  }
  if (sender.url && !sender.url.startsWith(chrome.runtime.getURL("")))
    throw Error("Study controls are only available in the extension.");
  if (message.type === "GET") return { state: await read() };
  if (message.type === "HEALTH") {
    const health = await request("/health");
    return { providerInfo: health.providers.join(" / ") };
  }
  if (message.type === "START") {
    let config = validateSessionConfig(message.config);
    if (!config.demo) {
      const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      const platform = platformFor(tab?.url);
      if (!platform)
        throw Error(
          "Open a ChatGPT, Claude, or Gemini conversation in this window first.",
        );
      await request("/health");
      config = {
        ...config,
        tabId: tab.id,
        windowId: tab.windowId,
        conversationPlatform: platform,
      };
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["extension/heartbeat.js"],
      });
    } else config.conversationPlatform = "practice";
    previous = null;
    lastTick = 0;
    return { state: await dispatch({ type: "START", config }) };
  }
  if (message.type === "RESET") {
    epoch++;
    previous = null;
    lastTick = 0;
    return { state: await dispatch(message) };
  }
  if (message.type === "END_REQUEST") {
    let s = await dispatch(message);
    if (!busy) s = await dispatch({ type: "END" });
    return { state: s };
  }
  if (message.type === "SAMPLE") {
    const s = await read();
    if (!s.session?.demo)
      throw Error("Sample memories are only available in practice sessions.");
    return {
      state: await dispatch({ type: "INGEST", data: { candidates: SAMPLE } }),
    };
  }
  if (
    ![
      "DECIDE",
      "SHOWN",
      "EXPORT",
      "RETURN_TO_CONTROLS",
      "PROMPT_COPIED",
    ].includes(message.type)
  )
    throw Error("Unknown control.");
  return { state: await dispatch(message) };
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender)
    .then(reply)
    .catch((e) => reply({ error: e.message }));
  return true;
});
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {});
async function checkPause() {
  const s = await read();
  if (
    s.session?.status === "running" &&
    !s.session.demo &&
    !(await activeTarget(s.session).catch(() => null))
  )
    await runtime(
      s.session.sessionId,
      "paused",
      "Paused · return to your conversation tab",
    );
}
chrome.tabs.onActivated.addListener(() => checkPause().catch(() => {}));
chrome.windows.onFocusChanged.addListener(() => checkPause().catch(() => {}));
chrome.tabs.onRemoved.addListener(async (id) => {
  const s = await read();
  if (s.session?.tabId === id && s.session.status === "running") {
    await dispatch({ type: "END_REQUEST" });
    if (!busy) await dispatch({ type: "END" });
  }
});
// A worker restart must never strand an explicit End request.
transaction((s) => {
  if (s.session?.status === "ending") {
    s = apply(s, {
      type: "LOG",
      event: "processing_failed",
      details: { message: "Capture interrupted by worker restart" },
    });
    return apply(s, { type: "END" });
  }
  return s;
}).catch(() => {});
