import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCodexModel } from "../companion/codex-model.mjs";
test("model selection uses account image support and priority rather than a hardcoded model", async () => {
  const read = async () =>
    JSON.stringify({
      models: [
        {
          slug: "hidden",
          visibility: "hide",
          priority: 0,
          input_modalities: ["image"],
        },
        {
          slug: "text-only",
          visibility: "list",
          priority: 0,
          input_modalities: ["text"],
        },
        {
          slug: "account-secondary",
          visibility: "list",
          priority: 2,
          input_modalities: ["image"],
        },
        {
          slug: "account-primary",
          visibility: "list",
          priority: 1,
          input_modalities: ["text", "image"],
        },
      ],
    });
  assert.equal(await resolveCodexModel({ env: {}, read }), "account-primary");
  assert.equal(
    await resolveCodexModel({ env: { CODEX_MODEL: " custom " }, read }),
    "custom",
  );
});
test("model selection falls back to desktop cache and gives actionable missing-model errors", async () => {
  const read = async (path) => {
    if (path.endsWith("/models_cache.json")) throw Error("missing");
    return JSON.stringify({
      models: [
        {
          slug: "desktop-model",
          visibility: "list",
          input_modalities: ["image"],
        },
      ],
    });
  };
  assert.equal(await resolveCodexModel({ env: {}, read }), "desktop-model");
  await assert.rejects(
    () => resolveCodexModel({ env: {}, read: async () => '{"models":[]}' }),
    /No image-capable Codex model/,
  );
});
