// A visible conversation tab supplies ticks; MV3 alarms have a 30s minimum.
// This script never reads conversation text or changes the page.
if (!globalThis.__memoryStudyHeartbeat) {
  let stopped = false;
  let timer;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
    if (globalThis.__memoryStudyHeartbeat === tick)
      delete globalThis.__memoryStudyHeartbeat;
  };
  const tick = () => {
    if (stopped || document.visibilityState !== "visible") return;
    // Reloading the extension can invalidate a content script in an open tab.
    // sendMessage may throw synchronously, before a Promise is returned.
    try {
      if (!globalThis.chrome?.runtime?.id) {
        stop();
        return;
      }
      chrome.runtime.sendMessage({ type: "TICK" }).catch((error) => {
        if (
          /extension context invalidated/i.test(String(error?.message ?? error))
        )
          stop();
        // A temporarily unavailable worker can recover on the next tick.
      });
    } catch {
      stop();
    }
  };
  globalThis.__memoryStudyHeartbeat = tick;
  timer = setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  tick();
}
