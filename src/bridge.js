import { apply, emptyState, SAMPLE } from "../shared/study.js";
export const isExtension = !!globalThis.chrome?.runtime?.id;
const key = "memory-study-practice";
export async function read() {
  if (isExtension) {
    const r = await chrome.runtime.sendMessage({ type: "GET" });
    if (r.error) throw Error(r.error);
    return r.state;
  }
  return JSON.parse(localStorage.getItem(key) || "null") ?? emptyState();
}
let serial = Promise.resolve();
export function send(action) {
  const result = serial.then(() => perform(action));
  serial = result.catch(() => {});
  return result;
}
async function perform(action) {
  if (isExtension) {
    const r = await chrome.runtime.sendMessage(action);
    if (r.error) throw Error(r.error);
    return r.state;
  }
  let s = await read();
  if (action.type === "START")
    action = {
      ...action,
      config: {
        ...action.config,
        demo: true,
        conversationPlatform: "practice",
      },
    };
  if (action.type === "SAMPLE")
    action = { type: "INGEST", data: { candidates: SAMPLE } };
  if (action.type === "END_REQUEST") action = { type: "END" };
  s = apply(s, action);
  localStorage.setItem(key, JSON.stringify(s));
  window.dispatchEvent(new Event("study-change"));
  return s;
}
export function subscribe(fn) {
  if (isExtension) {
    const f = (changes) => {
      if (changes.study) fn(changes.study.newValue ?? emptyState());
    };
    chrome.storage.onChanged.addListener(f);
    return () => chrome.storage.onChanged.removeListener(f);
  }
  const f = () => read().then(fn);
  window.addEventListener("study-change", f);
  return () => window.removeEventListener("study-change", f);
}
