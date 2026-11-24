// A visible conversation tab supplies ticks; MV3 alarms have a 30s minimum.
// This script never reads conversation text or changes the page.
if (!globalThis.__memoryStudyHeartbeat) {
  globalThis.__memoryStudyHeartbeat = true;
  const tick = () => {
    if (document.visibilityState === "visible")
      chrome.runtime.sendMessage({ type: "TICK" }).catch(() => {});
  };
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  tick();
}
