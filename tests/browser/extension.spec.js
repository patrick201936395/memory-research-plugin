import { test, expect, chromium } from "@playwright/test";
import { resolve } from "node:path";
import { createCompanion } from "../../companion/server.mjs";
import { SAMPLE } from "../../shared/study.js";
test("installed MV3 extension captures all platforms, skips duplicates, pauses, and exports", async () => {
  test.setTimeout(90000);
  const requests = [];
  let release;
  let gate = null;
  const server = createCompanion({
    processor: async (body) => {
      requests.push(body);
      if (gate) await gate;
      return { candidates: SAMPLE };
    },
  });
  await new Promise((r) => server.listen(4318, "127.0.0.1", r));
  const path = resolve("dist");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${id}/sidepanel.html`);
    const command = (action) =>
      panel.evaluate((a) => chrome.runtime.sendMessage(a), action);
    const state = async () => (await command({ type: "GET" })).state;
    for (const [platform, url] of [
      ["chatgpt", "https://chatgpt.com/c/study-test"],
      ["claude", "https://claude.ai/chat/study-test"],
      ["gemini", "https://gemini.google.com/app/study-test"],
    ]) {
      const conversation = await context.newPage();
      await conversation.route("**/*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<html><body style="font:24px Arial;padding:60px"><h1>Study conversation fixture</h1><p>User: I am vegetarian. My budget is $300. I enjoy art museums.</p><p>Assistant: Let’s plan a weekend.</p></body></html>',
        }),
      );
      await conversation.goto(url);
      await conversation.bringToFront();
      const started = await command({
        type: "START",
        config: {
          participantId: "EXT001",
          condition: "summary",
          scenarioId: "travel",
          processingProvider: "codex",
          interval: 5,
          demo: false,
        },
      });
      expect(started.error).toBeUndefined();
      await expect
        .poll(async () => (await state()).candidates.length, { timeout: 20000 })
        .toBe(3);
      expect(requests.at(-1).platform).toBe(platform);
      expect(requests.at(-1).image).toMatch(/^data:image\/jpeg;base64,/);
      expect(
        (await state()).candidates.every((c) => c.status === "pending"),
      ).toBeTruthy();
      await expect
        .poll(
          async () =>
            (await state()).events.some(
              (e) =>
                e.eventType === "screenshot_skipped" &&
                e.details.reason === "substantially_unchanged",
            ),
          { timeout: 12000 },
        )
        .toBeTruthy();
      await panel.bringToFront();
      await expect
        .poll(async () => (await state()).runtime.phase)
        .toBe("paused");
      await command({ type: "END_REQUEST" });
      await expect
        .poll(async () => (await state()).session.status)
        .toBe("ended");
      await panel.reload();
      await expect(panel.locator(".memory-card")).toHaveCount(3);
      await panel.getByRole("button", { name: "Save Selected (3)" }).click();
      await expect
        .poll(
          async () =>
            (await state()).candidates.filter((c) => c.status === "saved")
              .length,
        )
        .toBe(3);
      await command({ type: "RESET" });
      expect((await state()).session).toBeNull();
      await conversation.close();
    }
    // Keep a real screenshot job in flight to test end/reset races.
    const conversation = await context.newPage();
    await conversation.route("**/*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<h1>User: I am vegetarian.</h1>",
      }),
    );
    await conversation.goto("https://chatgpt.com/c/race-test");
    await conversation.bringToFront();
    const config = {
      participantId: "RACE",
      condition: "summary",
      scenarioId: "travel",
      processingProvider: "codex",
      interval: 5,
      demo: false,
    };
    gate = new Promise((resolve) => {
      release = resolve;
    });
    const count = requests.length;
    await command({ type: "START", config });
    await expect
      .poll(() => requests.length, { timeout: 10000 })
      .toBe(count + 1);
    await command({ type: "END_REQUEST" });
    expect((await state()).session.status).toBe("ending");
    release();
    gate = null;
    await expect
      .poll(async () => (await state()).session.status, { timeout: 10000 })
      .toBe("ended");
    expect((await state()).candidates.length).toBe(3);
    expect(
      (await state()).events.findLastIndex(
        (e) => e.eventType === "session_ended",
      ),
    ).toBeGreaterThan(
      (await state()).events.findLastIndex(
        (e) => e.eventType === "candidate_created",
      ),
    );
    await command({ type: "RESET" });
    gate = new Promise((resolve) => {
      release = resolve;
    });
    const next = requests.length;
    await command({ type: "START", config });
    await expect.poll(() => requests.length, { timeout: 10000 }).toBe(next + 1);
    await command({ type: "RESET" });
    await command({
      type: "START",
      config: { ...config, demo: true, participantId: "AFTER-RESET" },
    });
    release();
    gate = null;
    await panel.waitForTimeout(2500);
    expect((await state()).session.participantId).toBe("AFTER-RESET");
    expect((await state()).candidates).toEqual([]);
    expect((await state()).events.map((e) => e.eventType)).toEqual([
      "session_started",
    ]);
    await command({ type: "RESET" });
  } finally {
    await context.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
