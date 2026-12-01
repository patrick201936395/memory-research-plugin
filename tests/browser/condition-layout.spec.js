import { test, expect } from "./fixtures.js";
import { SCENARIOS, PROMPTS } from "../../shared/study.js";
for (const [condition, name] of [
  ["automatic", "Automatic Save"],
  ["manual", "Real-time Manual Save"],
  ["summary", "Summary Save"],
]) {
  test(`${condition}: memories are the primary session view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByLabel("Participant ID").fill("P001");
    await page.getByLabel("Practice with sample memories").check();
    await page.getByRole("radio", { name, exact: false }).check();
    await page.getByRole("button", { name: "Start Session" }).click();
    await expect(
      page.getByRole("heading", { name: "Study session", exact: true }),
    ).toHaveCount(0);
    if (condition === "summary") {
      await expect(page.locator(".memory-card")).toHaveCount(0);
      await page.getByRole("button", { name: "End Conversation" }).click();
    }
    await expect(page.locator(".memory-card")).toHaveCount(3);
    await page.evaluate(() => window.scrollTo(0, 0));
    const card = await page.locator(".memory-card").first().boundingBox();
    expect(card.y).toBeLessThan(420);
    if (condition === "manual") {
      await expect(
        page.getByRole("button", { name: "Save", exact: true }).first(),
      ).toBeInViewport();
      await expect(
        page
          .getByRole("button", { name: "Edit and Save", exact: true })
          .first(),
      ).toBeInViewport();
      await expect(
        page.getByRole("button", { name: "Don’t Save", exact: true }).first(),
      ).toBeInViewport();
    }
    if (condition === "summary")
      await expect(
        page.getByRole("button", { name: "Save Selected (3)" }),
      ).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/condition-${condition}.png`,
      fullPage: true,
    });
  });
}
test("prompt dropdown copies all three exact prompts before and during a session", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  for (const [id, item] of Object.entries(PROMPTS)) {
    await page.getByRole("button", { name: /Copy prompt|Copied!/ }).click();
    await expect(page.getByRole("menuitem")).toHaveCount(3);
    await page.getByRole("menuitem", { name: item.name, exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      item.prompt,
    );
    await expect(page.getByLabel("Study scenario")).toHaveValue(id);
  }
  await page.getByLabel("Participant ID").fill("COPY001");
  await page.getByLabel("Practice with sample memories").check();
  await page.getByRole("button", { name: "Start Session" }).click();
  for (const [id, item] of Object.entries(PROMPTS)) {
    await page.getByRole("button", { name: /Copy prompt|Copied!/ }).click();
    await page.getByRole("menuitem", { name: item.name, exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      item.prompt,
    );
    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const { state } = await chrome.runtime.sendMessage({ type: "GET" });
          return state.events
            .filter((e) => e.eventType === "prompt_copied")
            .at(-1)?.details.scenarioId;
        }),
      )
      .toBe(id);
  }
});
test("prompt dropdown fits a narrow panel and supports keyboard dismissal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByRole("button", { name: "Copy prompt" }).press("ArrowDown");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem")).toHaveCount(3);
  const box = await page.getByRole("menu").boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "test-results/prompt-menu.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy prompt" })).toBeFocused();
});

for (const [condition, name] of [
  ["automatic", "Automatic Save"],
  ["manual", "Real-time Manual Save"],
  ["summary", "Summary Save"],
]) {
  test(`${condition}: completion keeps researcher controls hidden until explicit return`, async ({
    page,
  }) => {
    await page.getByLabel("Participant ID").fill("PRIVATE-ID");
    await page.getByLabel("Practice with sample memories").check();
    await page.getByRole("radio", { name, exact: false }).check();
    await page.getByRole("button", { name: "Start Session" }).click();
    const assertParticipant = async () => {
      await expect(page.locator("nav")).toHaveCount(0);
      await expect(page.locator(".rail")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Activity log" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", {
          name: /Reset|Export|Load sample|View saved/,
        }),
      ).toHaveCount(0);
      await expect(
        page.getByText("Session details", { exact: true }),
      ).toHaveCount(0);
      await expect(page.getByText("Show prompt", { exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByText("PRIVATE-ID", { exact: false })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("button", { name: "Copy prompt" }),
      ).toBeVisible();
    };
    await assertParticipant();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "End Conversation" }),
    ).toBeVisible();
    await assertParticipant();
    await page.getByRole("button", { name: "End Conversation" }).click();
    if (condition === "summary") {
      await expect(page.locator(".memory-card")).toHaveCount(3);
      await assertParticipant();
      await page.getByRole("button", { name: "Save Selected (3)" }).click();
    }
    if (condition === "manual") {
      await assertParticipant();
      for (let i = 0; i < 3; i++)
        await page
          .getByRole("button", { name: "Save", exact: true })
          .first()
          .click();
    }
    await expect(
      page.getByRole("heading", { name: "You’re all done" }),
    ).toBeVisible();
    await expect(page.locator("nav")).toHaveCount(0);
    await expect(page.getByRole("button")).toHaveCount(1);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "You’re all done" }),
    ).toBeVisible();
    await expect(page.locator("nav")).toHaveCount(0);
    await expect(page.getByRole("button")).toHaveCount(1);
    await page
      .getByRole("button", { name: "Return to study controls" })
      .click();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Activity log" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reset session", exact: true }),
    ).toBeVisible();
  });
}

test("real-time memories append below existing decisions and preserve an edit in progress", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.evaluate(() =>
    chrome.runtime.sendMessage({
      type: "START",
      config: {
        participantId: "STACK",
        condition: "manual",
        scenarioId: "travel",
        processingProvider: "codex",
        interval: 8,
        demo: true,
      },
    }),
  );
  const add = async (memory) =>
    page.evaluate(async (memory) => {
      const { apply } = await import(chrome.runtime.getURL("shared/study.js"));
      const { study } = await chrome.storage.local.get("study");
      await chrome.storage.local.set({
        study: apply(study, {
          type: "INGEST",
          data: {
            candidates: [
              {
                memory,
                source: "User statement",
                category: "preference",
                confidence: 0.95,
              },
            ],
          },
        }),
      });
    }, memory);
  await add("First memory");
  const cards = page.locator(".memory-card");
  await expect(cards).toHaveCount(1);
  await cards.first().getByRole("button", { name: "Edit and Save" }).click();
  await page.getByLabel("Memory text").fill("Edited first memory");
  await add("Second memory");
  await expect(cards).toHaveCount(2);
  await add("Third memory");
  await expect(cards).toHaveCount(3);
  await expect(page.locator(".memory-sequence")).toHaveText([
    "Memory 1",
    "Memory 2",
    "Memory 3",
  ]);
  await expect(page.getByLabel("Memory text")).toHaveValue(
    "Edited first memory",
  );
  await expect(cards.nth(1).getByRole("heading")).toHaveText("Second memory");
  await expect(cards.nth(2).getByRole("heading")).toHaveText("Third memory");
  await expect(page.getByText("3 memories awaiting a decision")).toBeVisible();
  const boxes = await Promise.all(
    [0, 1, 2].map((i) => cards.nth(i).boundingBox()),
  );
  expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height);
  expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].height);
  await cards.nth(2).getByRole("button", { name: "Save", exact: true }).click();
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(2).locator(".decision-status")).toContainText("Saved");
  await expect(cards.nth(2).getByRole("button")).toHaveCount(0);
  await expect(page.getByLabel("Memory text")).toHaveValue(
    "Edited first memory",
  );
  await cards.first().getByRole("button", { name: "Save changes" }).click();
  await expect(cards.first().locator(".decision-status")).toContainText(
    "Saved",
  );
  await expect(cards.first().getByRole("heading")).toHaveText(
    "Edited first memory",
  );
  await cards.nth(1).getByRole("button", { name: "Don’t Save" }).click();
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(1).locator(".decision-status")).toContainText(
    "Rejected",
  );
  await expect(cards.nth(1).getByRole("heading")).toHaveText("Second memory");
  await expect(
    page.getByText("All memories reviewed", { exact: false }),
  ).toBeVisible();
  await expect(cards.getByRole("button")).toHaveCount(0);
  await page.reload();
  await expect(cards).toHaveCount(3);
  await expect(page.locator(".memory-sequence")).toHaveText([
    "Memory 1",
    "Memory 2",
    "Memory 3",
  ]);
  await expect(cards.first()).toHaveAttribute(
    "data-status",
    "edited-and-saved",
  );
  await expect(cards.nth(1)).toHaveAttribute("data-status", "rejected");
  await expect(cards.nth(2)).toHaveAttribute("data-status", "saved");
  await page.screenshot({
    path: "test-results/review-history.png",
    fullPage: true,
  });
  await add("Fourth memory");
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(3).getByRole("heading")).toHaveText("Fourth memory");
  await expect(cards.nth(3)).toHaveAttribute("data-status", "pending");
  await expect(
    page.getByText("1 memory awaiting a decision", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "End Conversation" }).click();
  await expect(cards).toHaveCount(4);
  await cards.nth(3).getByRole("button", { name: "Don’t Save" }).click();
  await expect(
    page.getByRole("heading", { name: "You’re all done" }),
  ).toBeVisible();
});
