import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@photon-ai/pho-ui/components/button";
import { Menu } from "@photon-ai/pho-ui/components/menu";
import { Input } from "@photon-ai/pho-ui/components/input";
import {
  IconFingerprint,
  IconArrowUpRight,
  IconCopy,
  IconChevronDown,
  IconCheck,
  IconDownload,
  IconBookmark,
  IconAdjustmentsHorizontal,
  IconActivity,
  IconTrash,
  IconPencil,
  IconCircleCheck,
  IconStack2,
} from "@tabler/icons-react";
import {
  CONDITIONS,
  SCENARIOS,
  PROMPTS,
  emptyState,
  pending,
  saved,
  exportSession,
  sessionConfigErrors,
  eventsCsv,
} from "../shared/study.js";
import { read, send, subscribe } from "./bridge.js";
import "./style.css";
const descriptions = {
  automatic:
    "Memories are saved as you talk. A brief notification keeps you informed.",
  manual: "Review each proposed memory as it appears. You decide what stays.",
  summary:
    "Stay in the conversation. Review all proposed memories together at the end.",
};
const stamp = (t) =>
  new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
function App() {
  const [s, setS] = useState(emptyState()),
    [requestedPage, setPage] = useState("session"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loaded, setLoaded] = useState(false),
    [attemptedStart, setAttemptedStart] = useState(false),
    [confirmReset, setConfirmReset] = useState(false),
    [connection, setConnection] = useState("");
  const [config, setConfig] = useState({
    participantId: "",
    condition: "manual",
    scenarioId: "travel",
    processingProvider: "codex",
    interval: 8,
    demo: false,
  });
  const fieldErrors = attemptedStart ? sessionConfigErrors(config) : {};
  useEffect(() => {
    read()
      .then((state) => {
        setS(state);
        setLoaded(true);
      })
      .catch((e) => setError(e.message));
    return subscribe(setS);
  }, []);
  const act = async (a) => {
    setError("");
    setBusy(true);
    try {
      const state = await send(a);
      setS(state);
      return state;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const session = s.session,
    queue = pending(s),
    memories = saved(s),
    ended = session?.status === "ended";
  const complete = ended && queue.length === 0;
  // Completion stays participant-facing until the explicit, persisted handoff.
  const participantMode =
    !!session && (!complete || !session.studyControlsOpenedAt);
  const page = participantMode ? "session" : requestedPage;
  const reviews =
    session?.condition === "manual"
      ? s.candidates
      : session?.condition === "summary" && ended
        ? queue
        : [];
  useEffect(() => {
    if (page === "session") window.scrollTo({ top: 0 });
  }, [session?.sessionId, ended, complete, page]);
  const [selected, setSelected] = useState([]);
  useEffect(() => {
    setSelected(queue.map((c) => c.candidateId));
  }, [queue.map((c) => c.candidateId).join(",")]);
  useEffect(() => {
    if (page === "session")
      for (const c of reviews)
        if (
          c.status === "pending" &&
          !s.events.some(
            (e) =>
              e.eventType === "review_shown" && e.candidateId === c.candidateId,
          )
        )
          send({
            type: "SHOWN",
            event: "review_shown",
            id: c.candidateId,
          }).catch((e) => setError(e.message));
  }, [page, reviews.map((c) => c.candidateId).join(",")]);
  const download = async (format) => {
    const state = await act({ type: "EXPORT", format });
    if (!state) return;
    const blob = new Blob(
      [
        format === "csv"
          ? eventsCsv(state)
          : JSON.stringify(exportSession(state), null, 2),
      ],
      { type: format === "csv" ? "text/csv" : "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `memory-study-${state.session.sessionId}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const start = async () => {
    setAttemptedStart(true);
    const errors = sessionConfigErrors(config);
    if (Object.keys(errors).length) {
      setError(Object.values(errors).join(" "));
      document.getElementById(`setup-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    const state = await act({ type: "START", config });
    if (state) {
      setPage("session");
      if (state.session.demo) await act({ type: "SAMPLE" });
    }
  };
  if (!loaded)
    return (
      <main className="session-loading" role="status">
        {error || "Loading your session…"}
      </main>
    );
  if (complete && participantMode)
    return (
      <main className="completion-screen" aria-labelledby="completion-title">
        <section className="completion-content">
          <span className="completion-icon">
            <IconCircleCheck size={34} />
          </span>
          <h1 id="completion-title">You’re all done</h1>
          <p>
            Your memory review is complete.
            <br />
            Thank you for taking part.
          </p>
          <span className="completion-count">
            {memories.length === 0
              ? "No memories saved"
              : `${memories.length} ${memories.length === 1 ? "memory" : "memories"} saved`}
          </span>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="completion-handoff">
            <Button
              variant="outlined"
              disabled={busy}
              onClick={async () => {
                if (await act({ type: "RETURN_TO_CONTROLS" }))
                  setPage("session");
              }}
            >
              Return to study controls
            </Button>
          </div>
        </section>
      </main>
    );
  return (
    <div className="app">
      {!participantMode && (
        <aside className="rail">
          <a className="wordmark" href="#" onClick={(e) => e.preventDefault()}>
            <IconFingerprint size={27} />
            <span>
              Memory<span className="muted"> / study</span>
            </span>
          </a>
          <nav>
            {[
              ["session", IconAdjustmentsHorizontal, "Study session"],
              ["memories", IconBookmark, "Saved memories"],
              ["activity", IconActivity, "Activity log"],
            ].map(([p, Icon, label]) => (
              <button
                key={p}
                className={"nav-item " + (page === p ? "active" : "")}
                onClick={() => setPage(p)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {p === "memories" && (
                  <span className="count">{memories.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="rail-footer">
            <span className="status-dot" />
            Local research prototype<p>INFO 290T · Berkeley</p>
          </div>
        </aside>
      )}
      <div
        className={
          "workspace" +
          (session && page === "session" ? " in-session" : "") +
          (participantMode ? " participant-workspace" : "")
        }
      >
        {!participantMode && (
          <header>
            <span>Personal-agent memory controls</span>
            <span className="badge">
              {!session
                ? "Ready to start"
                : session.demo
                  ? "Practice session"
                  : ended
                    ? "Session complete"
                    : "Live session"}
            </span>
          </header>
        )}
        <main>
          {!(session && page === "session") && (
            <div className="page-title">
              <div>
                <p className="eyebrow">
                  {page === "session"
                    ? "Your conversation, remembered with care"
                    : page === "memories"
                      ? "A little context for next time"
                      : "Every decision, accounted for"}
                </p>
                <h1>
                  {page === "session"
                    ? "Study session"
                    : page === "memories"
                      ? "Saved memories"
                      : "Activity log"}
                </h1>
              </div>
              <span className="title-icon">
                {page === "session" ? (
                  <IconAdjustmentsHorizontal />
                ) : page === "memories" ? (
                  <IconBookmark />
                ) : (
                  <IconActivity />
                )}
              </span>
            </div>
          )}
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          {page === "session" && (
            <>
              {!session ? (
                <>
                  <section className="panel">
                    <div className="section-heading">
                      <span className="step">1</span>
                      <div>
                        <h2>Set up your session</h2>
                        <p>A fresh start for each participant and condition.</p>
                      </div>
                    </div>
                    <div className="form-grid">
                      <Input
                        label="Participant ID"
                        id="setup-participantId"
                        invalid={!!fieldErrors.participantId}
                        hint={fieldErrors.participantId}
                        placeholder="e.g. P001"
                        value={config.participantId}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            participantId: e.target.value,
                          })
                        }
                      />
                      <label>
                        Study scenario
                        <select
                          value={config.scenarioId}
                          onChange={(e) =>
                            setConfig({ ...config, scenarioId: e.target.value })
                          }
                        >
                          {Object.entries(PROMPTS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <span className="step">2</span>
                      <div>
                        <h2>Choose when to review</h2>
                        <p>The same memories. Three ways to stay in control.</p>
                      </div>
                    </div>
                    <div
                      className="conditions"
                      role="radiogroup"
                      aria-label="Memory condition"
                    >
                      {Object.entries(CONDITIONS).map(([key, label], i) => (
                        <label
                          key={key}
                          className={
                            "condition " +
                            (config.condition === key ? "chosen" : "")
                          }
                        >
                          <input
                            type="radio"
                            name="condition"
                            value={key}
                            checked={config.condition === key}
                            onChange={() =>
                              setConfig({ ...config, condition: key })
                            }
                          />
                          <div className="condition-top">
                            <span>0{i + 1}</span>
                            <span className="radio-dot">
                              {config.condition === key && (
                                <IconCheck size={12} />
                              )}
                            </span>
                          </div>
                          <h3>{label}</h3>
                          <p>{descriptions[key]}</p>
                        </label>
                      ))}
                    </div>
                  </section>
                  <section className="panel">
                    <div className="section-heading">
                      <span className="step">3</span>
                      <div>
                        <h2>Connect your processor</h2>
                        <p>
                          Use the same provider and model for all three
                          conditions.
                        </p>
                      </div>
                    </div>
                    <div className="form-grid">
                      <label>
                        Processing provider
                        <select
                          value={config.processingProvider}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              processingProvider: e.target.value,
                            })
                          }
                        >
                          <option value="codex">Codex · local account</option>
                          <option value="anthropic">Anthropic · API</option>
                        </select>
                      </label>
                      <Input
                        label="Capture interval (seconds)"
                        id="setup-interval"
                        invalid={!!fieldErrors.interval}
                        hint={
                          fieldErrors.interval ||
                          "Use whole seconds, from 5 to 15. Default: 8."
                        }
                        step="1"
                        type="number"
                        min="5"
                        max="15"
                        value={config.interval}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            interval: e.target.value,
                          })
                        }
                      />
                    </div>
                    <>
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={config.demo}
                          onChange={(e) =>
                            setConfig({ ...config, demo: e.target.checked })
                          }
                        />
                        Practice with sample memories
                      </label>
                      {!config.demo && (
                        <div className="connection">
                          <span>Local companion · 127.0.0.1:4318</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              try {
                                const r = await chrome.runtime.sendMessage({
                                  type: "HEALTH",
                                });
                                setConnection(
                                  r.error ||
                                    `Connected · ${r.providerInfo || "ready"}`,
                                );
                              } catch (e) {
                                setConnection(e.message);
                              }
                            }}
                          >
                            Check connection
                          </Button>
                          {connection && <p role="status">{connection}</p>}
                        </div>
                      )}
                    </>
                  </section>
                  <PromptCard
                    scenarioId={config.scenarioId}
                    onSelect={(scenarioId) =>
                      setConfig((current) => ({ ...current, scenarioId }))
                    }
                  />
                  <div className="start-row">
                    <p>
                      Open ChatGPT, Claude, or Gemini.
                      <br />
                      Only the visible conversation is captured.
                    </p>
                    <Button
                      suffix={IconArrowUpRight}
                      variant="filled"
                      disabled={busy || !config.participantId.trim()}
                      onClick={start}
                    >
                      Start Session
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <section
                    className={"condition-view condition-" + session.condition}
                    aria-label={CONDITIONS[session.condition]}
                  >
                    <div className="session-toolbar">
                      <PromptCard
                        key={session.sessionId}
                        scenarioId={session.scenarioId}
                        onCopied={(scenarioId) =>
                          send({ type: "PROMPT_COPIED", scenarioId })
                        }
                        buttonOnly
                      />
                      {!ended && (
                        <Button
                          size="sm"
                          variant="outlined"
                          disabled={busy || session.status !== "running"}
                          onClick={() => act({ type: "END_REQUEST" })}
                        >
                          {session.status === "ending"
                            ? "Finishing…"
                            : "End Conversation"}
                        </Button>
                      )}
                    </div>
                    <div className="condition-heading">
                      <p className="eyebrow">{CONDITIONS[session.condition]}</p>
                      <h1>
                        {session.condition === "automatic"
                          ? "Saved automatically"
                          : session.condition === "manual"
                            ? "You decide what stays"
                            : ended
                              ? "Review your memories"
                              : "Keep the conversation going"}
                      </h1>
                      <p>
                        {session.condition === "automatic"
                          ? "Memories appear here as they’re saved. Edit or remove any of them."
                          : session.condition === "manual"
                            ? "Review memories as they arrive. New ones appear below."
                            : ended
                              ? "Review everything together. Edit individual memories, then save the ones you choose."
                              : "When you’re done talking, end the conversation to review your memories together."}
                      </p>
                    </div>
                    {session.condition === "automatic" ? (
                      <section
                        className="automatic-feed"
                        aria-label="Automatically saved memories"
                      >
                        <div className="feed-heading">
                          <span>
                            {memories.length} saved{" "}
                            {memories.length === 1 ? "memory" : "memories"}
                          </span>
                          <span className="badge">
                            {ended ? "Complete" : "Saving as you talk"}
                          </span>
                        </div>
                        {memories.length ? (
                          [...memories]
                            .reverse()
                            .map((c) => (
                              <MemoryCard
                                key={c.candidateId}
                                c={c}
                                act={act}
                                busy={busy}
                              />
                            ))
                        ) : (
                          <div className="condition-empty">
                            <IconBookmark size={32} />
                            <h2>
                              {ended
                                ? "No memories saved"
                                : "Your first memory will appear here"}
                            </h2>
                            <p>
                              {ended
                                ? "No memories were saved during this conversation."
                                : "Keep chatting. There’s nothing you need to approve."}
                            </p>
                          </div>
                        )}
                      </section>
                    ) : reviews.length > 0 ? (
                      <section
                        className="review-section"
                        aria-label={
                          session.condition === "summary"
                            ? "Bulk memory review"
                            : "Memory review history"
                        }
                      >
                        <div className="review-heading">
                          <p>
                            {session.condition === "summary"
                              ? `${queue.length} memories to review`
                              : queue.length === 0
                                ? "All memories reviewed"
                                : `${queue.length} ${queue.length === 1 ? "memory" : "memories"} awaiting a decision`}
                            {session.condition === "manual" &&
                              reviews.length > queue.length && (
                                <span className="reviewed-count">
                                  {" "}
                                  · {reviews.length - queue.length} reviewed
                                </span>
                              )}
                          </p>
                          {session.condition === "summary" && (
                            <Button
                              size="sm"
                              variant="filled"
                              disabled={busy || !selected.length}
                              onClick={async () => {
                                for (const id of selected)
                                  if (
                                    !(await act({
                                      type: "DECIDE",
                                      id,
                                      decision: "save",
                                    }))
                                  )
                                    break;
                              }}
                            >
                              Save Selected ({selected.length})
                            </Button>
                          )}
                        </div>
                        {reviews.map((c) => (
                          <MemoryCard
                            key={c.candidateId}
                            c={c}
                            pending={c.status === "pending"}
                            reviewed={
                              session.condition === "manual" &&
                              c.status !== "pending"
                            }
                            sequence={
                              session.condition === "manual"
                                ? s.candidates.findIndex(
                                    (item) =>
                                      item.candidateId === c.candidateId,
                                  ) + 1
                                : undefined
                            }
                            busy={busy}
                            act={act}
                            selected={
                              session.condition === "summary"
                                ? selected.includes(c.candidateId)
                                : undefined
                            }
                            toggle={() =>
                              setSelected(
                                selected.includes(c.candidateId)
                                  ? selected.filter((x) => x !== c.candidateId)
                                  : [...selected, c.candidateId],
                              )
                            }
                          />
                        ))}
                      </section>
                    ) : (
                      <div className="condition-empty">
                        <IconStack2 size={32} />
                        <h2>
                          {ended
                            ? "All caught up"
                            : session.condition === "summary"
                              ? "Review at the end"
                              : "Ready for the next memory"}
                        </h2>
                        <p>
                          {ended
                            ? `${memories.length} memories saved. You can edit them anytime.`
                            : session.condition === "summary"
                              ? "Your proposed memories stay out of the way until you end the conversation."
                              : "Keep chatting. A proposed memory will appear here for your decision."}
                        </p>
                      </div>
                    )}
                  </section>
                  {(!participantMode ||
                    ["error", "paused", "finishing"].includes(
                      s.runtime.phase,
                    )) && (
                    <div
                      className={
                        "session-status " +
                        (s.runtime.phase === "error" ? "has-error" : "")
                      }
                      role="status"
                    >
                      <span
                        className={
                          "status-dot " +
                          (s.runtime.phase === "error" ? "bad" : "")
                        }
                      />
                      {s.runtime.message}
                    </div>
                  )}
                  {!participantMode && (
                    <details className="session-info">
                      <summary>Session details</summary>
                      <p>
                        {session.participantId} ·{" "}
                        {SCENARIOS[session.scenarioId].name}
                      </p>
                      <p>
                        {session.demo
                          ? "Sample data"
                          : session.conversationPlatform}{" "}
                        · {session.processingProvider} · Every{" "}
                        {session.interval}s
                      </p>
                    </details>
                  )}
                  {ended && !participantMode && (
                    <div className="end-actions">
                      <Button
                        variant="outlined"
                        onClick={() => setPage("memories")}
                      >
                        View saved memories
                      </Button>
                      <Button
                        suffix={IconDownload}
                        variant="filled"
                        onClick={() => download("json")}
                      >
                        Export session
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setConfirmReset(true)}
                      >
                        Reset for next condition
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {page === "memories" && (
            <>
              <div className="library-heading">
                <p>
                  {memories.length} saved{" "}
                  {memories.length === 1 ? "memory" : "memories"}
                </p>
                <span className="badge">Research memory only</span>
              </div>
              {memories.length ? (
                memories.map((c) => (
                  <MemoryCard key={c.candidateId} c={c} act={act} busy={busy} />
                ))
              ) : (
                <div className="empty">
                  <IconBookmark size={36} />
                  <h2>A place for what matters</h2>
                  <p>
                    Saved memories from this session will live here,
                    <br />
                    ready for you to edit or remove.
                  </p>
                  <Button variant="outlined" onClick={() => setPage("session")}>
                    Back to session
                  </Button>
                </div>
              )}
              <p className="footnote">
                These memories belong to this study. Your AI platform’s native
                memory is unchanged.
              </p>
            </>
          )}
          {page === "activity" && (
            <>
              <div className="library-heading">
                <p>{s.events.length} recorded events</p>
                {session && (
                  <div className="actions">
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => download("csv")}
                    >
                      CSV
                    </Button>
                    <Button
                      suffix={IconDownload}
                      variant="filled"
                      size="sm"
                      onClick={() => download("json")}
                    >
                      Export JSON
                    </Button>
                  </div>
                )}
              </div>
              {session && (
                <div className="session-details">
                  <span>Participant: {session.participantId}</span>
                  <span>{CONDITIONS[session.condition]}</span>
                  <span>
                    {session.demo
                      ? "Practice · sample data"
                      : session.conversationPlatform}
                  </span>
                </div>
              )}
              <div className="timeline">
                {[...s.events].reverse().map((e) => (
                  <div className="event" key={e.eventId}>
                    <span className="event-dot" />
                    <div>
                      <strong>{e.eventType.replaceAll("_", " ")}</strong>
                      {e.candidateId && (
                        <small>
                          Memory{" "}
                          {s.candidates.findIndex(
                            (c) => c.candidateId === e.candidateId,
                          ) + 1}
                        </small>
                      )}
                      {Object.keys(e.details).length > 0 && (
                        <details>
                          <summary>Details</summary>
                          <pre>{JSON.stringify(e.details, null, 2)}</pre>
                        </details>
                      )}
                    </div>
                    <time>{stamp(e.timestamp)}</time>
                  </div>
                ))}
              </div>
              {!s.events.length && (
                <div className="empty">
                  <IconActivity size={36} />
                  <h2>Your session starts here</h2>
                  <p>
                    Start a session to record capture, review, and memory
                    decisions.
                  </p>
                </div>
              )}
            </>
          )}
          {session && !participantMode && (
            <footer>
              <span>
                {session.participantId} · {stamp(session.startedAt)}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirmReset(true)}
              >
                Reset session
              </Button>
            </footer>
          )}
        </main>
      </div>
      {!complete && <Toasts s={s} />}
      {confirmReset && !participantMode && (
        <div className="modal-backdrop">
          <section
            className="confirm panel"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <h2 id="reset-title">Start with a clean slate?</h2>
            <p>
              This removes the current session, memories, and activity log from
              the extension. Export the session first if you need it.
            </p>
            <div className="actions">
              <Button
                autoFocus
                variant="outlined"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </Button>
              {session && (
                <Button variant="outlined" onClick={() => download("json")}>
                  Export first
                </Button>
              )}
              <Button
                variant="filled"
                onClick={async () => {
                  if (await act({ type: "RESET" })) {
                    setConfirmReset(false);
                    setPage("session");
                  }
                }}
              >
                Reset session
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
function MemoryCard({
  c,
  pending: review = false,
  reviewed = false,
  act,
  busy,
  selected,
  sequence,
  toggle,
}) {
  const [editing, setEditing] = useState(false),
    [text, setText] = useState(c.memoryText);
  return (
    <article
      className={"memory-card" + (reviewed ? " reviewed-memory" : "")}
      data-status={c.status}
    >
      <div className="memory-top">
        {sequence !== undefined && (
          <span className="memory-sequence">Memory {sequence}</span>
        )}
        <span className="category">{c.category}</span>
        <time>{stamp(c.createdAt)}</time>
        {selected !== undefined && (
          <label className="selection">
            <input
              type="checkbox"
              checked={selected}
              onChange={toggle}
              aria-label={"Select " + c.memoryText}
            />
          </label>
        )}
      </div>
      {editing && !reviewed ? (
        <label className="editor-label">
          Memory text
          <textarea
            autoFocus
            value={text}
            maxLength={2000}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      ) : (
        <h3>{c.memoryText}</h3>
      )}
      <blockquote>{c.sourceText || "No source text returned"}</blockquote>
      {reviewed ? (
        <div className="decision-status" data-status={c.status}>
          {c.status === "saved" || c.status === "edited-and-saved" ? (
            <>
              <IconCheck size={15} />
              <span>Saved</span>
            </>
          ) : (
            <span>{c.status === "deleted" ? "Deleted" : "Rejected"}</span>
          )}
          {c.decisionAt && <time>{stamp(c.decisionAt)}</time>}
        </div>
      ) : (
        <div className="actions">
          {editing ? (
            <>
              <Button
                size="sm"
                variant="filled"
                disabled={busy || !text.trim()}
                onClick={async () => {
                  if (
                    await act({
                      type: "DECIDE",
                      id: c.candidateId,
                      decision: "edit",
                      text,
                    })
                  )
                    setEditing(false);
                }}
              >
                Save changes
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setText(c.memoryText);
                }}
              >
                Cancel
              </Button>
            </>
          ) : review ? (
            <>
              <Button
                suffix={IconCheck}
                size="sm"
                variant="filled"
                disabled={busy}
                onClick={() =>
                  act({ type: "DECIDE", id: c.candidateId, decision: "save" })
                }
              >
                Save
              </Button>
              <Button
                size="sm"
                variant="outlined"
                onClick={() => setEditing(true)}
              >
                Edit and Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  act({ type: "DECIDE", id: c.candidateId, decision: "reject" })
                }
              >
                Don’t Save
              </Button>
            </>
          ) : (
            <>
              <Button
                prefix={IconPencil}
                size="sm"
                variant="ghost"
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
              <Button
                prefix={IconTrash}
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  act({ type: "DECIDE", id: c.candidateId, decision: "delete" })
                }
              >
                Delete
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
function PromptCard({
  scenarioId = "travel",
  onSelect,
  onCopied,
  buttonOnly = false,
}) {
  const [selectedId, setSelectedId] = useState(
    Object.hasOwn(PROMPTS, scenarioId) ? scenarioId : "travel",
  );
  const [copied, setCopied] = useState(false),
    [copyError, setCopyError] = useState("");
  useEffect(() => {
    setSelectedId(Object.hasOwn(PROMPTS, scenarioId) ? scenarioId : "travel");
  }, [scenarioId]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async (id) => {
    setCopied(false);
    setCopyError("");
    setSelectedId(id);
    try {
      await navigator.clipboard.writeText(PROMPTS[id].prompt);
    } catch {
      setCopyError(
        "Could not copy. Select the prompt text below and copy it manually.",
      );
      return;
    }
    setCopied(true);
    onSelect?.(id);
    try {
      await onCopied?.(id);
    } catch {
      setCopyError("Prompt copied, but the study log could not be updated.");
    }
  };
  const dropdown = (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            size="sm"
            variant="outlined"
            prefix={copied ? IconCheck : IconCopy}
            suffix={IconChevronDown}
          />
        }
      >
        {copied ? "Copied!" : "Copy prompt"}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          align="start"
          sideOffset={8}
          className="prompt-menu-positioner"
        >
          <Menu.Popup
            className="prompt-menu"
            aria-label="Choose a prompt to copy"
          >
            <Menu.Group>
              <Menu.GroupLabel>Choose a prompt to copy</Menu.GroupLabel>
              {Object.entries(PROMPTS).map(([id, item], index) => (
                <Menu.Item
                  key={id}
                  className="prompt-menu-item"
                  onClick={() => copy(id)}
                  aria-label={item.name}
                >
                  <span className="prompt-menu-number">{index + 1}</span>
                  <span className="prompt-menu-text">
                    <strong>{item.name}</strong>
                    <span>{item.prompt}</span>
                  </span>
                </Menu.Item>
              ))}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
  const feedback = (
    <>
      <span className="sr-only" role="status">
        {copied ? `${PROMPTS[selectedId].name} prompt copied to clipboard` : ""}
      </span>
      {copyError && (
        <div className="copy-error" role="alert">
          <p>{copyError}</p>
          {!copied && (
            <p className="copy-fallback">{PROMPTS[selectedId].prompt}</p>
          )}
        </div>
      )}
    </>
  );
  if (buttonOnly)
    return (
      <div className="copy-prompt-control">
        {dropdown}
        {feedback}
      </div>
    );
  return (
    <section className="prompt-card" aria-label="Conversation prompt">
      <div className="prompt-controls">
        <span>Conversation prompt</span>
        {dropdown}
      </div>
      <p>{PROMPTS[selectedId].prompt}</p>
      {feedback}
    </section>
  );
}
function Toasts({ s }) {
  const [active, setActive] = useState(null);
  useEffect(() => {
    setActive(null);
  }, [s.session?.sessionId]);
  useEffect(() => {
    if (active || !s.session) return;
    const next = s.notifications.find(
      (n) =>
        !s.events.some(
          (e) =>
            e.eventType === "notification_shown" &&
            e.candidateId === n.candidateId,
        ),
    );
    if (!next) return;
    setActive(next);
    send({
      type: "SHOWN",
      event: "notification_shown",
      id: next.candidateId,
    }).catch(() => {});
  }, [active, s.notifications, s.events, s.session?.sessionId]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setActive(null), 4000);
    return () => clearTimeout(timer);
  }, [active?.id]);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {active && (
        <div key={active.id} className="toast">
          <IconCircleCheck size={22} />
          <div>
            <strong>Memory saved</strong>
            <p>{active.text}</p>
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
