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
    await page.getByRole("button", { name: "Load sample memories" }).click();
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
