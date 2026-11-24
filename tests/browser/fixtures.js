import { test as base, expect, chromium } from "@playwright/test";
import { resolve } from "node:path";
export const test = base.extend({
  page: async ({}, use) => {
    const path = resolve("dist");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      viewport: { width: 1280, height: 1000 },
      args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
    });
    try {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker"));
      const page = await context.newPage();
      await page.goto(
        `chrome-extension://${new URL(worker.url()).host}/sidepanel.html`,
      );
      await use(page);
    } finally {
      await context.close();
    }
  },
});
export { expect };
