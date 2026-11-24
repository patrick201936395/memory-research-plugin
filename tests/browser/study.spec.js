import { test, expect } from "./fixtures.js";
for (const condition of [
  "Automatic Save",
  "Real-time Manual Save",
  "Summary Save",
]) {
  test(`${condition}: participant decisions persist and export`, async ({
    page,
  }) => {
    await page.getByLabel("Practice with sample memories").check();
    await page.getByLabel("Participant ID").fill("P001");
    await page.getByRole("radio", { name: condition, exact: false }).check();
    await page.getByRole("button", { name: "Start Session" }).click();
    if (condition === "Automatic Save")
      await expect(page.getByText("Memory saved", { exact: true })).toHaveCount(
        1,
      );
    if (condition === "Summary Save")
      await expect(page.locator(".memory-card")).toHaveCount(0);
    if (condition === "Real-time Manual Save") {
      await expect(page.locator(".memory-card")).toHaveCount(3);
      await page
        .getByRole("button", { name: "Edit and Save", exact: true })
        .first()
        .click();
      await page
        .getByLabel("Memory text")
        .fill("You prefer vegan restaurants.");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(
        page.locator('.memory-card[data-status="pending"]'),
      ).toHaveCount(2);
      await page
        .getByRole("button", { name: "Don’t Save", exact: true })
        .first()
        .click();
      await expect(
        page.locator('.memory-card[data-status="pending"]'),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "Save", exact: true }).click();
    }
    await page.getByRole("button", { name: "End Conversation" }).click();
    if (condition === "Summary Save") {
      await expect(page.locator(".memory-card")).toHaveCount(3);
      await page.getByRole("checkbox").first().uncheck();
      await page.getByRole("button", { name: "Save Selected (2)" }).click();
      await expect(page.locator(".memory-card")).toHaveCount(1);
      await page
        .getByRole("button", { name: "Don’t Save", exact: true })
        .first()
        .click();
    }
    await page
      .getByRole("button", { name: "Return to study controls" })
      .click();
    await page.getByRole("button", { name: "View saved memories" }).click();
    await expect(page.locator(".memory-card")).toHaveCount(
      condition === "Automatic Save" ? 3 : 2,
    );
    await page.reload();
    await page.getByRole("button", { name: /Saved memories/ }).click();
    await expect(page.locator(".memory-card")).toHaveCount(
      condition === "Automatic Save" ? 3 : 2,
    );
    await page
      .getByRole("button", { name: "Delete", exact: true })
      .first()
      .click();
    await expect(page.locator(".memory-card")).toHaveCount(
      condition === "Automatic Save" ? 2 : 1,
    );
    await page.getByRole("button", { name: "Activity log" }).click();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const file = await downloaded;
    const stream = await file.createReadStream();
    let json = "";
    for await (const chunk of stream) json += chunk;
    const data = JSON.parse(json);
    expect(data.session.participantId).toBe("P001");
    expect(data.events.at(-1).eventType).toBe("export_created");
    expect(
      data.events.some((e) => e.eventType === "memory_deleted"),
    ).toBeTruthy();
    await page
      .getByRole("button", { name: "Reset session", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Reset session" })
      .click();
    await page.getByRole("button", { name: /Saved memories/ }).click();
    await expect(page.locator(".memory-card")).toHaveCount(0);
  });
}
test("narrow side panel and desktop render without overflow or runtime errors", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.reload();
  await page.screenshot({
    path: "test-results/study-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 900 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/study-panel.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("invalid capture interval points to the field and can be corrected", async ({
  page,
}) => {
  await page.getByLabel("Practice with sample memories").check();
  await page.getByLabel("Participant ID").fill("P001");
  const interval = page.getByLabel("Capture interval (seconds)");
  await interval.fill("2");
  await page.getByRole("button", { name: "Start Session" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Capture interval must be a whole number from 5 to 15 seconds",
  );
  await expect(interval).toBeFocused();
  await interval.fill("8");
  await page.getByRole("button", { name: "Start Session" }).click();
  await expect(
    page.getByRole("button", { name: "End Conversation" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
