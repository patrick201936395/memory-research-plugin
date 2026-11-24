import { test, expect } from "./fixtures.js";
import { SCENARIOS } from "../../shared/study.js";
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
    await expect(page.locator(".memory-card")).toHaveCount(
      condition === "manual" ? 1 : 3,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    const card = await page.locator(".memory-card").first().boundingBox();
    expect(card.y).toBeLessThan(420);
    if (condition === "manual") {
      await expect(
        page.getByRole("button", { name: "Save", exact: true }),
      ).toBeInViewport();
      await expect(
        page.getByRole("button", { name: "Edit and Save", exact: true }),
      ).toBeInViewport();
      await expect(
        page.getByRole("button", { name: "Don’t Save", exact: true }),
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
test("copy prompt works before and during a session using the chosen scenario", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByLabel("Study scenario").selectOption("learning");
  await page.getByRole("button", { name: "Copy prompt", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    SCENARIOS.learning.prompt,
  );
  await page.getByLabel("Participant ID").fill("COPY001");
  await page.getByLabel("Practice with sample memories").check();
  await page.getByRole("button", { name: "Start Session" }).click();
  await page.getByRole("button", { name: "Copy prompt", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    SCENARIOS.learning.prompt,
  );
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
        await page.getByRole("button", { name: "Save", exact: true }).click();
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
