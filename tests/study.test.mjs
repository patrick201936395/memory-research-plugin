import { test } from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  emptyState,
  SAMPLE,
  saved,
  pending,
  validateCandidates,
  platformFor,
  exportSession,
  sessionConfigErrors,
  validateSessionConfig,
} from "../shared/study.js";
const start = (condition) =>
  apply(emptyState(), {
    type: "START",
    config: {
      participantId: "P001",
      condition,
      scenarioId: "travel",
      processingProvider: "codex",
      interval: 8,
    },
  });
for (const condition of ["automatic", "manual", "summary"])
  test(`${condition}: full session, edit, reject/delete, export and reset`, () => {
    let s = start(condition);
    s = apply(s, { type: "INGEST", data: { candidates: SAMPLE } });
    assert.equal(s.candidates.length, 3);
    assert.equal(saved(s).length, condition === "automatic" ? 3 : 0);
    s = apply(s, { type: "INGEST", data: { candidates: SAMPLE } });
    assert.equal(s.candidates.length, 3);
    s = apply(s, { type: "END" });
    assert.equal(s.session.status, "ended");
    if (condition === "summary")
      assert.ok(s.events.some((e) => e.eventType === "summary_opened"));
    s = apply(s, {
      type: "DECIDE",
      id: s.candidates[0].candidateId,
      decision: "edit",
      text: "You prefer vegan restaurants.",
    });
    assert.equal(s.candidates[0].status, "edited-and-saved");
    assert.equal(s.candidates[0].originalMemoryText, SAMPLE[0].memory);
    s = apply(s, {
      type: "DECIDE",
      id: s.candidates[1].candidateId,
      decision: condition === "automatic" ? "delete" : "reject",
    });
    if (condition !== "automatic")
      s = apply(s, {
        type: "DECIDE",
        id: s.candidates[2].candidateId,
        decision: "save",
      });
    assert.equal(saved(s).length, 2);
    assert.equal(pending(s).length, 0);
    s = apply(s, {
      type: "DECIDE",
      id: s.candidates[0].candidateId,
      decision: "delete",
    });
    assert.equal(saved(s).length, 1);
    s = apply(s, { type: "EXPORT" });
    assert.equal(exportSession(s).events.at(-1).eventType, "export_created");
    assert.deepEqual(apply(s, { type: "RESET" }), emptyState());
  });
test("response validation fails closed for invalid and oversized candidates", () => {
  for (const data of [
    null,
    {},
    { candidates: [{ memory: "hi" }] },
    { candidates: [{ ...SAMPLE[0], confidence: 2 }] },
    { candidates: Array(31).fill(SAMPLE[0]) },
  ])
    assert.throws(() => validateCandidates(data));
  assert.equal(validateCandidates({ candidates: [] }).length, 0);
});
test("platform allowlist rejects lookalikes and non-https", () => {
  for (const url of [
    "https://chatgpt.com/c/123",
    "https://claude.ai/chat/123",
    "https://gemini.google.com/app/123",
  ])
    assert.ok(platformFor(url));
  for (const url of [
    "https://chatgpt.com.attacker.test",
    "http://chatgpt.com",
    "chrome://extensions",
    "https://other.test",
  ])
    assert.equal(platformFor(url), null);
});
test("late results cannot reopen ended sessions; rejected memories stay deduplicated", () => {
  let s = apply(start("manual"), {
    type: "INGEST",
    data: { candidates: SAMPLE },
  });
  s = apply(s, {
    type: "DECIDE",
    id: s.candidates[0].candidateId,
    decision: "reject",
  });
  s = apply(s, { type: "INGEST", data: { candidates: SAMPLE } });
  assert.equal(s.candidates.length, 3);
  s = apply(s, { type: "END" });
  s = apply(s, {
    type: "INGEST",
    data: { candidates: [{ ...SAMPLE[0], memory: "new" }] },
  });
  assert.equal(s.candidates.length, 3);
});
test("duplicate presentation acknowledgments are logged once", () => {
  let s = apply(start("manual"), {
    type: "INGEST",
    data: { candidates: SAMPLE },
  });
  const action = {
    type: "SHOWN",
    event: "review_shown",
    id: s.candidates[0].candidateId,
  };
  s = apply(apply(s, action), action);
  assert.equal(
    s.events.filter((e) => e.eventType === "review_shown").length,
    1,
  );
});

test("session setup identifies invalid fields and normalizes numeric input", () => {
  const config = {
    participantId: " P001 ",
    condition: "manual",
    scenarioId: "travel",
    processingProvider: "codex",
    interval: "8",
  };
  assert.deepEqual(sessionConfigErrors(config), {});
  assert.equal(validateSessionConfig(config).interval, 8);
  assert.equal(validateSessionConfig(config).participantId, "P001");
  for (const interval of ["", 0, 4, 16, 7.5, "eight", null, true]) {
    assert.deepEqual(
      Object.keys(sessionConfigErrors({ ...config, interval })),
      ["interval"],
    );
    assert.throws(
      () => validateSessionConfig({ ...config, interval }),
      /whole number from 5 to 15/,
    );
  }
  assert.throws(
    () => validateSessionConfig({ ...config, participantId: " " }),
    /Enter a participant ID/,
  );
  for (const field of ["condition", "scenarioId", "processingProvider"])
    assert.deepEqual(
      Object.keys(sessionConfigErrors({ ...config, [field]: "invalid" })),
      [field],
    );
});

test("return to study controls requires completion and persists only on explicit handoff", () => {
  let s = start("manual");
  assert.throws(
    () => apply(s, { type: "RETURN_TO_CONTROLS" }),
    /Finish the conversation/,
  );
  s = apply(s, { type: "INGEST", data: { candidates: [SAMPLE[0]] } });
  s = apply(s, { type: "END" });
  assert.throws(
    () => apply(s, { type: "RETURN_TO_CONTROLS" }),
    /Finish the conversation/,
  );
  s = apply(s, {
    type: "DECIDE",
    id: s.candidates[0].candidateId,
    decision: "reject",
  });
  assert.equal(s.session.studyControlsOpenedAt, undefined);
  s = apply(s, { type: "RETURN_TO_CONTROLS" });
  assert.ok(s.session.studyControlsOpenedAt);
  s = apply(s, { type: "RETURN_TO_CONTROLS" });
  assert.equal(
    s.events.filter((e) => e.eventType === "study_controls_opened").length,
    1,
  );
  const fresh = apply(apply(s, { type: "RESET" }), {
    type: "START",
    config: {
      participantId: "P002",
      condition: "automatic",
      scenarioId: "travel",
      processingProvider: "codex",
      interval: 8,
    },
  });
  assert.equal(fresh.session.studyControlsOpenedAt, undefined);
});
