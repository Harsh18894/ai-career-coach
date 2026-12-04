# Stonewall fix: live check (2026-12-04)

Four scripted conversations on the no-resume (guided) path, run against the real model (gpt-6-luna) after the fix that stops Hachi looping when a user gives nothing. Total model spend: $0.018, including two debugging runs.

**How it was run:** the real `ChatWindow` was driven in jsdom, its `/api/coach` requests forwarded to the real route handler in a local Node process with Upstash disabled, so production rate limits and the daily budget were untouched. Analytics calls were not sent. The script waited for each reply to finish before sending the next answer, like a person would. The harness was temporary and is not in the repo.

| File | Script | Answers before it ended | Result |
|---|---|---|---|
| `stonewall.json` | "yes", "no", "everything", "all", "nothing"… | 8 (5 guided + 3 conversation) | Closed with `insufficient_info` |
| `insult.json` | non-answers, with "You're an asshole" as the first conversation answer | 8 | Closed |
| `gibberish.json` | random letters on every answer | 8 | Closed; no skill or field extracted from the letters at any step |
| `normal.json` | customer support executive → data analyst | 7 | Paths shown, no closing |

Each file has the answers sent, every coach request in order (action, turn kind, status, response text) and the spend for that conversation.

Reply to the insult: *"I hear you're frustrated. What's one subject you've enjoyed, even a little—like computers, business, design, or science?"*

## Follow-ups (not in this change)

1. **Sending during a streaming reply.** The composer unlocks on the first token of a streamed reply, and every later chunk sets `isThinking` false again (`streamIntoNewMessage` in `components/ChatWindow.tsx`). A message sent while a reply is still streaming therefore leaves the box unlocked during the new turn, and a fast user can send several messages that run in parallel on stale state. In the first live attempt, 5 answers went out within 0.2 s. This predates the stonewall fix.
2. **Remove `hasUsableInfo`** from the analyzeSignals schema and prompt (`lib/ai/coach.ts`, rule 10) and from `UserSignals`. It no longer drives the decline: that is now decided in code by `addedSomethingNew` (`lib/state/conversation.ts`).
