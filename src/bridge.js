import { emptyState } from "../shared/study.js";
export async function read() {
  const response = await chrome.runtime.sendMessage({ type: "GET" });
  if (response.error) throw Error(response.error);
  return response.state;
}
let serial = Promise.resolve();
export function send(action) {
  const result = serial.then(async () => {
    const response = await chrome.runtime.sendMessage(action);
    if (response.error) throw Error(response.error);
    return response.state;
  });
  serial = result.catch(() => {});
  return result;
}
export function subscribe(fn) {
  const listener = (changes) => {
    if (changes.study) fn(changes.study.newValue ?? emptyState());
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
