import { test } from "node:test";
import assert from "node:assert/strict";
import { meaningfulChange, retryTemporary } from "../shared/capture.js";
import { createCompanion } from "../companion/server.mjs";
import { validateRequest } from "../companion/processor.mjs";
import { SAMPLE } from "../shared/study.js";
test("image comparison skips identical and tiny noise but detects new text", () => {
  const a = new Uint8Array(20000).fill(255),
    b = a.slice();
  assert.ok(meaningfulChange(null, a));
  assert.equal(meaningfulChange(a, b), false);
  b[0] = 254;
  assert.equal(meaningfulChange(a, b), false);
  b.fill(0, 0, 150);
  assert.ok(meaningfulChange(a, b));
});
test("temporary errors retry once; permanent validation/auth failures do not", async () => {
  let count = 0;
  assert.equal(
    await retryTemporary(
      async () => {
        if (++count === 1) throw Error("network");
        return 42;
      },
      { sleep: async () => {} },
    ),
    42,
  );
  assert.equal(count, 2);
  count = 0;
  await assert.rejects(() =>
    retryTemporary(
      async () => {
        count++;
        throw Object.assign(Error("invalid"), { permanent: true });
      },
      { sleep: async () => {} },
    ),
  );
  assert.equal(count, 1);
  count = 0;
  await assert.rejects(() =>
    retryTemporary(
      async () => {
        count++;
        throw Error("network");
      },
      { sleep: async () => {} },
    ),
  );
  assert.equal(count, 2);
});
const body = {
  sessionId: "test",
  provider: "codex",
  platform: "chatgpt",
  capturedAt: new Date().toISOString(),
  image: "data:image/png;base64,aGVsbG8=",
  existingCandidates: [],
};
test("companion request validation rejects unsupported platform/image", () => {
  assert.equal(validateRequest(body), body);
  assert.throws(() => validateRequest({ ...body, platform: "other" }));
  assert.throws(() =>
    validateRequest({ ...body, image: "https://example.com" }),
  );
});
test("companion accepts screenshot, polls results, and blocks webpage origins", async () => {
  let received;
  const server = createCompanion({
    processor: async (input) => {
      received = input;
      return { candidates: SAMPLE };
    },
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(url + "/health")).status, 200);
    assert.equal(
      (
        await fetch(url + "/health", {
          headers: { origin: "https://evil.test" },
        })
      ).status,
      403,
    );
    const response = await fetch(url + "/process", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "chrome-extension://" + "a".repeat(32),
      },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 202);
    const { jobId } = await response.json();
    let result;
    for (let i = 0; i < 10; i++) {
      result = await (await fetch(url + "/jobs/" + jobId)).json();
      if (result.status === "complete") break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(received.image, body.image);
    assert.deepEqual(result.result.candidates, SAMPLE);
    assert.equal(
      (
        await fetch(url + "/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
      400,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
