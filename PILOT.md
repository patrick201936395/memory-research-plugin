# Pilot checklist

Use fictional facts and the same provider/model for all three conditions. This is a manual check against real accounts, separate from automated fixture tests.

1. Start the companion. Confirm the selected provider is configured and succeeds on a real screenshot.
2. Load `dist/` unpacked in Chrome. Open a normal conversation on ChatGPT, Claude, and Gemini in turn. Open the extension side panel and start a fresh session on each.
3. Tell the assistant: “I am vegetarian. I prefer art museums to nightlife. My weekend budget is $300.” Ensure the user messages remain visible. Confirm capture and processing events, real supporting source text, and sensible candidates.
4. Leave the visible page unchanged for two intervals. Confirm `screenshot_skipped`. Switch tabs and windows; confirm capture pauses. Return and confirm it resumes. Scroll or add a user message; confirm processing resumes.
5. Automatic Save: confirm saved-memory notifications and saved count. Edit one memory and delete another.
6. Real-time Manual Save: save one candidate, reject one, edit and save one. Confirm only one review card is presented at a time and original text remains in the exported history.
7. Summary Save: confirm no candidate cards interrupt the conversation. End it; unselect one candidate, use Save Selected, then reject or edit the remainder.
8. Confirm the final saved-memory list matches the decisions. Export JSON and CSV. Check participant, condition, scenario, platform, provider, model, prompt version, candidate IDs, action timestamps, and export event.
9. Stop the companion during a session. Confirm a visible error and `processing_failed`; restart it and confirm recovery on a later capture.
10. End while processing is in progress. Confirm review waits for the final result. Reset during processing and start a new practice session; confirm late results do not enter the new session.
11. Reset, reload the panel, and verify memories and logs are empty. Complete all three conditions and the required tasks within the planned 40-minute study window.

Record actual timing and failures separately. Automated tests do not verify study duration, model fidelity, or live-account permissions.
