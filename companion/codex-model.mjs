import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
// Resolve once per companion process so all study conditions keep the same model.
export async function resolveCodexModel({
  env = process.env,
  read = readFile,
  home = homedir(),
} = {}) {
  if (env.CODEX_MODEL?.trim()) return env.CODEX_MODEL.trim();
  const root = env.CODEX_HOME || join(home, ".codex");
  for (const filename of [
    "models_cache.json",
    "models_cache.codex_work_desktop.json",
  ]) {
    try {
      const cache = JSON.parse(await read(join(root, filename), "utf8"));
      const candidates = (cache.models ?? []).filter(
        (m) =>
          m.visibility === "list" &&
          typeof m.slug === "string" &&
          m.input_modalities?.includes("image"),
      );
      candidates.sort(
        (a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity),
      );
      if (candidates.length) return candidates[0].slug;
    } catch {
      /* Try the desktop account cache before reporting missing setup. */
    }
  }
  throw Object.assign(
    new Error(
      "No image-capable Codex model was found for this account. Open Codex once to refresh its model list, or set CODEX_MODEL to a model available to your account and restart the companion.",
    ),
    { permanent: true },
  );
}
let resolved;
export function codexModel() {
  return (resolved ??= resolveCodexModel().catch((error) => {
    resolved = undefined;
    throw error;
  }));
}
