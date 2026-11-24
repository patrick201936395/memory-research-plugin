import http from "node:http";
import { pathToFileURL } from "node:url";
import { processScreenshot, validateRequest } from "./processor.mjs";
export function createCompanion({ processor = processScreenshot } = {}) {
  const jobs = new Map();
  let running = 0;
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const allowedOrigin =
      !origin || /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
    if (!allowedOrigin || !/^127\.0\.0\.1:\d+$/.test(host ?? "")) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    const json = (code, value) => {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value));
    };
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      json(200, {
        status: "ok",
        providers: [
          "Codex CLI",
          ...(process.env.ANTHROPIC_API_KEY ? ["Anthropic API"] : []),
        ],
        promptVersion: "memory-study-v1",
      });
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/jobs/")) {
      const job = jobs.get(req.url.slice(6));
      json(job ? 200 : 404, job ?? { error: "Job not found." });
      return;
    }
    if (req.method !== "POST" || req.url !== "/process") {
      json(404, { error: "Not found." });
      return;
    }
    if (!req.headers["content-type"]?.startsWith("application/json")) {
      json(415, { error: "Send application/json." });
      return;
    }
    if (running >= 2) {
      json(429, { error: "Processor is busy. Try again shortly." });
      return;
    }
    try {
      let chunks = [],
        size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 12 * 1024 * 1024) {
          json(413, { error: "Screenshot exceeds 12 MB." });
          return;
        }
        chunks.push(chunk);
      }
      const body = validateRequest(
        JSON.parse(Buffer.concat(chunks).toString("utf8")),
      );
      const jobId = crypto.randomUUID();
      jobs.set(jobId, { status: "processing" });
      running++;
      json(202, { jobId });
      // The image lives only in this job; neither requests nor images are logged.
      Promise.resolve()
        .then(() => processor(body))
        .then((result) => jobs.set(jobId, { status: "complete", result }))
        .catch((e) =>
          jobs.set(jobId, {
            status: "failed",
            error: e.message,
            permanent: !!e.permanent,
          }),
        )
        .finally(() => {
          running--;
          setTimeout(() => jobs.delete(jobId), 5 * 60 * 1000).unref();
        });
    } catch (e) {
      json(e.status ?? 400, { error: e.message });
    }
  });
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const server = createCompanion();
  server.listen(4318, "127.0.0.1", () =>
    console.log(
      "Memory Study companion listening on http://127.0.0.1:4318\nCodex: existing CLI login · Anthropic: ANTHROPIC_API_KEY\nKeep this terminal open during your study.",
    ),
  );
}
