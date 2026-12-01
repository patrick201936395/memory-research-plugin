export const CONDITIONS = {
  automatic: "Automatic Save",
  manual: "Real-time Manual Save",
  summary: "Summary Save",
};
export const PROMPTS = {
  travel: {
    name: "Weekend trip",
    prompt:
      "Help me plan a weekend trip. Before suggesting an itinerary, ask me about my budget, what I like to eat, and the kinds of activities I enjoy.",
  },
  learning: {
    name: "Exam study plan",
    prompt:
      "Help me make a study plan for an upcoming exam. Before suggesting a schedule, ask me when the exam is, when I prefer to study, and what kinds of practice help me learn.",
  },
  headphones: {
    name: "Wireless headphones",
    prompt:
      "Help me choose a pair of wireless headphones. Before recommending any options, ask me about my budget, where I’ll use them most, and which features matter to me.",
  },
};
export const SCENARIOS = {
  ...PROMPTS,
  // Preserve labels for sessions created before the prompt menu was added.
  work: {
    name: "A better workday",
    prompt:
      "Plan your workday. Share your working hours, communication preferences, and recurring responsibilities.",
  },
};
export const SAMPLE = [
  {
    id: "demo-1",
    memory: "You prefer vegetarian restaurants.",
    source: "I am vegetarian.",
    category: "preference",
    confidence: 0.97,
  },
  {
    id: "demo-2",
    memory: "Your weekend travel budget is $300.",
    source: "I want to keep the weekend under $300.",
    category: "constraint",
    confidence: 0.95,
  },
  {
    id: "demo-3",
    memory: "You enjoy visiting art museums.",
    source: "I love spending an afternoon at an art museum.",
    category: "interest",
    confidence: 0.94,
  },
];
export const emptyState = () => ({
  session: null,
  candidates: [],
  events: [],
  runtime: { phase: "idle", message: "Ready when you are" },
  notifications: [],
});
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
export const pending = (s) =>
  s.candidates.filter((c) => c.status === "pending");
export const saved = (s) =>
  s.candidates.filter((c) => ["saved", "edited-and-saved"].includes(c.status));
export function log(s, eventType, details = {}, candidateId = null) {
  s.events.push({
    eventId: id(),
    sessionId: s.session?.sessionId ?? null,
    candidateId,
    eventType,
    timestamp: now(),
    details,
  });
}
export function platformFor(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    return (
      {
        "chatgpt.com": "chatgpt",
        "chat.openai.com": "chatgpt",
        "claude.ai": "claude",
        "gemini.google.com": "gemini",
      }[u.hostname] ?? null
    );
  } catch {
    return null;
  }
}
export function validateCandidates(data) {
  if (!data || !Array.isArray(data.candidates) || data.candidates.length > 30)
    throw new Error("Processor must return a candidates array (maximum 30).");
  return data.candidates.map((c) => {
    if (
      !c ||
      typeof c.memory !== "string" ||
      !c.memory.trim() ||
      c.memory.length > 2000 ||
      typeof c.source !== "string" ||
      c.source.length > 4000 ||
      typeof c.category !== "string" ||
      !c.category.trim() ||
      c.category.length > 100 ||
      typeof c.confidence !== "number" ||
      !Number.isFinite(c.confidence) ||
      c.confidence < 0 ||
      c.confidence > 1
    )
      throw new Error(
        "Invalid candidate: check memory, source, category, and confidence.",
      );
    return { ...c, memory: c.memory.trim() };
  });
}
const normalized = (s) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function sessionConfigErrors(config = {}) {
  const errors = {};
  if (typeof config.participantId !== "string" || !config.participantId.trim())
    errors.participantId = "Enter a participant ID, such as P001.";
  if (!Object.hasOwn(CONDITIONS, config.condition))
    errors.condition = "Select a memory review condition.";
  if (!Object.hasOwn(SCENARIOS, config.scenarioId))
    errors.scenarioId = "Select a study scenario.";
  if (!["codex", "anthropic"].includes(config.processingProvider))
    errors.processingProvider =
      "Select Codex or Anthropic as the processing provider.";
  const interval =
    typeof config.interval === "number" || typeof config.interval === "string"
      ? Number(config.interval)
      : NaN;
  if (!Number.isInteger(interval) || interval < 5 || interval > 15)
    errors.interval =
      "Capture interval must be a whole number from 5 to 15 seconds (for example, 8).";
  return errors;
}
export function validateSessionConfig(config = {}) {
  const errors = sessionConfigErrors(config);
  if (Object.keys(errors).length)
    throw new Error(Object.values(errors).join(" "));
  return {
    ...config,
    participantId: config.participantId.trim(),
    interval: Number(config.interval),
  };
}
export function apply(state, action) {
  const s = structuredClone(state);
  const { type } = action;
  if (type === "RESET") return emptyState();
  if (type === "START") {
    if (s.session)
      throw new Error("Reset the previous session before starting another.");
    const c = validateSessionConfig(action.config);
    s.session = {
      sessionId: id(),
      participantId: c.participantId.trim(),
      condition: c.condition,
      scenarioId: c.scenarioId,
      conversationPlatform: c.conversationPlatform,
      processingProvider: c.processingProvider,
      interval: c.interval,
      startedAt: now(),
      endedAt: null,
      status: "running",
      demo: !!c.demo,
      tabId: c.tabId ?? null,
      windowId: c.windowId ?? null,
    };
    s.runtime = {
      phase: "watching",
      message: c.demo
        ? "Practice session · sample memories only"
        : "Watching your conversation",
    };
    log(s, "session_started", { ...s.session });
    return s;
  }
  if (!s.session) throw new Error("Start a session first.");
  if (type === "END_REQUEST") {
    if (s.session.status === "running") {
      s.session.status = "ending";
      s.runtime = {
        phase: "finishing",
        message: "Finishing the current capture…",
      };
    }
    return s;
  }
  if (type === "END") {
    if (s.session.status === "ended") return s;
    s.session.status = "ended";
    s.session.endedAt = now();
    s.runtime = { phase: "ended", message: "Conversation complete" };
    log(s, "session_ended");
    if (s.session.condition === "summary") {
      log(s, "summary_opened", { count: pending(s).length });
    }
    return s;
  }
  if (type === "INGEST") {
    if (s.session.status === "ended") return s;
    for (const c of validateCandidates(action.data)) {
      if (
        s.candidates.some(
          (x) =>
            normalized(x.originalMemoryText) === normalized(c.memory) ||
            normalized(x.memoryText) === normalized(c.memory),
        )
      )
        continue;
      const candidate = {
        candidateId: id(),
        sessionId: s.session.sessionId,
        memoryText: c.memory,
        originalMemoryText: c.memory,
        sourceText: c.source,
        category: c.category,
        confidence: c.confidence,
        status: "pending",
        createdAt: now(),
        decisionAt: null,
      };
      s.candidates.push(candidate);
      log(s, "candidate_created", {}, candidate.candidateId);
      if (s.session.condition === "automatic") {
        candidate.status = "saved";
        candidate.decisionAt = now();
        log(s, "memory_saved", { automatic: true }, candidate.candidateId);
        s.notifications.push({
          id: id(),
          candidateId: candidate.candidateId,
          text: candidate.memoryText,
          createdAt: now(),
        });
      }
    }
    return s;
  }
  if (type === "DECIDE") {
    const c = s.candidates.find((c) => c.candidateId === action.id);
    if (!c) throw new Error("Memory not found.");
    if (action.decision === "delete") {
      if (!["saved", "edited-and-saved"].includes(c.status))
        throw new Error("Only saved memories can be deleted.");
      c.status = "deleted";
      c.decisionAt = now();
      log(s, "memory_deleted", {}, c.candidateId);
      return s;
    }
    if (c.status !== "pending" && action.decision !== "edit")
      throw new Error("This memory already has a decision.");
    if (action.decision === "reject") {
      c.status = "rejected";
      log(s, "memory_rejected", {}, c.candidateId);
    } else if (action.decision === "save" || action.decision === "edit") {
      if (!["pending", "saved", "edited-and-saved"].includes(c.status))
        throw new Error("This memory can no longer be edited.");
      const text = (action.text ?? c.memoryText).trim();
      if (!text || text.length > 2000)
        throw new Error("Use 1–2,000 characters.");
      const wasPending = c.status === "pending";
      if (text !== c.memoryText) {
        log(
          s,
          "memory_edited",
          { before: c.memoryText, after: text },
          c.candidateId,
        );
        c.memoryText = text;
        c.status = "edited-and-saved";
      } else
        c.status =
          c.status === "edited-and-saved" ? "edited-and-saved" : "saved";
      if (wasPending)
        log(s, "memory_saved", { automatic: false }, c.candidateId);
    } else throw new Error("Unknown decision.");
    c.decisionAt = now();
    return s;
  }
  if (type === "RETURN_TO_CONTROLS") {
    if (s.session.status !== "ended" || pending(s).length > 0)
      throw new Error(
        "Finish the conversation and memory review before returning to study controls.",
      );
    if (!s.session.studyControlsOpenedAt) {
      s.session.studyControlsOpenedAt = now();
      log(s, "study_controls_opened");
    }
    return s;
  }
  if (type === "SHOWN") {
    if (
      !s.events.some(
        (e) => e.eventType === action.event && e.candidateId === action.id,
      )
    )
      log(s, action.event, {}, action.id);
    return s;
  }
  if (type === "PROMPT_COPIED") {
    if (!Object.hasOwn(PROMPTS, action.scenarioId))
      throw new Error("Unknown conversation prompt.");
    log(s, "prompt_copied", {
      scenarioId: action.scenarioId,
      prompt: PROMPTS[action.scenarioId].prompt,
    });
    return s;
  }
  if (type === "EXPORT") {
    log(s, "export_created", { format: action.format ?? "json" });
    return s;
  }
  if (type === "LOG") {
    log(s, action.event, action.details);
    return s;
  }
  if (type === "RUNTIME") {
    s.runtime = { ...s.runtime, ...action.runtime };
    return s;
  }
  throw new Error("Unknown action.");
}
export function exportSession(s) {
  return {
    schemaVersion: 1,
    exportedAt: now(),
    session: s.session,
    candidates: s.candidates,
    events: s.events,
  };
}
export function eventsCsv(s) {
  const cell = (v) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
  return [
    [
      "eventId",
      "sessionId",
      "participantId",
      "condition",
      "candidateId",
      "eventType",
      "timestamp",
      "details",
    ],
    ...s.events.map((e) => [
      e.eventId,
      e.sessionId,
      s.session.participantId,
      s.session.condition,
      e.candidateId,
      e.eventType,
      e.timestamp,
      JSON.stringify(e.details),
    ]),
  ]
    .map((r) => r.map(cell).join(","))
    .join("\r\n");
}
