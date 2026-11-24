import { cp, mkdir, readFile } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await cp("extension", "dist/extension", { recursive: true });
await cp("shared", "dist/shared", { recursive: true });
await cp("extension/manifest.json", "dist/manifest.json");
const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
if (manifest.manifest_version !== 3) throw Error("Manifest V3 required");
console.log("Chrome extension ready: dist/");
