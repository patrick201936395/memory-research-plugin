import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createContext, runInContext } from "node:vm";
const script = await readFile(
  new URL("../extension/heartbeat.js", import.meta.url),
  "utf8",
);
function fixture(sendMessage = () => Promise.resolve()) {
  const timers = new Map(),
    listeners = new Map();
  let next = 0,
    calls = 0;
  const context = createContext({
    chrome: {
      runtime: {
        id: "extension-id",
        sendMessage: (msg) => {
          calls++;
          assert.equal(msg.type, "TICK");
          return sendMessage();
        },
      },
    },
    document: {
      visibilityState: "visible",
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener: (name, fn) => {
        if (listeners.get(name) === fn) listeners.delete(name);
      },
    },
    setInterval: (fn) => {
      const id = ++next;
      timers.set(id, fn);
      return id;
    },
    clearInterval: (id) => timers.delete(id),
  });
  return {
    context,
    timers,
    listeners,
    get calls() {
      return calls;
    },
    inject: () => runInContext(script, context),
    tick: () => {
      for (const fn of timers.values()) fn();
    },
  };
}
test("heartbeat stops and cleans up after synchronous context invalidation", () => {
  const f = fixture(() => {
    throw Error("Extension context invalidated.");
  });
  assert.doesNotThrow(f.inject);
  assert.equal(f.calls, 1);
  assert.equal(f.timers.size, 0);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.context.__memoryStudyHeartbeat, undefined);
  f.tick();
  assert.equal(f.calls, 1);
});
test("heartbeat stops after rejected context invalidation", async () => {
  const f = fixture(() =>
    Promise.reject(Error("Extension context invalidated.")),
  );
  f.inject();
  await Promise.resolve();
  assert.equal(f.timers.size, 0);
  assert.equal(f.listeners.size, 0);
});
test("missing runtime stops without sending; healthy reinjection starts only one timer", () => {
  const f = fixture();
  delete f.context.chrome.runtime.id;
  f.inject();
  assert.equal(f.calls, 0);
  assert.equal(f.timers.size, 0);
  f.context.chrome.runtime.id = "new-extension";
  f.inject();
  f.inject();
  assert.equal(f.calls, 1);
  assert.equal(f.timers.size, 1);
});
test("temporary worker failure keeps the heartbeat alive for recovery", async () => {
  let unavailable = true;
  const f = fixture(() =>
    unavailable
      ? Promise.reject(
          Error(
            "Could not establish connection. Receiving end does not exist.",
          ),
        )
      : Promise.resolve(),
  );
  f.inject();
  await Promise.resolve();
  assert.equal(f.timers.size, 1);
  unavailable = false;
  f.tick();
  await Promise.resolve();
  assert.equal(f.calls, 2);
  assert.equal(f.timers.size, 1);
});
test("hidden tabs do not tick; invalidation after startup removes existing listeners", () => {
  const f = fixture();
  f.inject();
  f.context.document.visibilityState = "hidden";
  f.tick();
  assert.equal(f.calls, 1);
  f.context.document.visibilityState = "visible";
  f.listeners.get("visibilitychange")();
  assert.equal(f.calls, 2);
  delete f.context.chrome.runtime.id;
  f.tick();
  assert.equal(f.timers.size, 0);
  assert.equal(f.listeners.size, 0);
});
