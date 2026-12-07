# GPT-Live demo: 10 small projects

This repository shows the OpenAI **GPT-Live API** in 10 small projects. It is for a reader who is new to GPT-Live.
Each project shows one or more API features. Each tested project has its full test inputs and outputs in this repository: the scripts, the event logs, the transcripts, the cost receipts and the audio (as MP3).

**Live pages (GitHub Pages):**

| Page | What it is |
|---|---|
| [GPT-Live — how it works, and 10 creative projects with costs](https://az9713.github.io/GPT-Live-demo/gpt-live-10-projects.html) | Start here. How GPT-Live works, with diagrams, and the plan and cost of the 10 projects. |
| [How to test the 10 projects](https://az9713.github.io/GPT-Live-demo/HOW-TO-TEST.html) | Steps to run each project yourself, with the expected results. |
| [How the phone voice test works](https://az9713.github.io/GPT-Live-demo/step2-how-it-works.html) | The plumbing of a browser-on-a-phone voice session: page, server, tunnel, OpenAI. |
| [#10 duplex evaluation results](https://az9713.github.io/GPT-Live-demo/p10-duplex-eval-lab/report.html) | Latency table from the evaluation harness. |

**Official sources:**

- API guide: <https://developers.openai.com/api/docs/guides/live>
- GPT-Live training: <https://developers.openai.com/api/training/gpt-live>
- YouTube playlist: <https://www.youtube.com/playlist?list=PLApLlEX4GtYc>

---

## GPT-Live in 2 minutes

GPT-Live is a speech-to-speech model (`gpt-live-1.1`). You stream audio in. The model streams audio and transcripts out. It can talk and listen at the same time ("full duplex"): it can say "mm-hm" while you talk, and it can start to answer before you finish.

| Idea | What it means | Projects that use it |
|---|---|---|
| **Session** | One live conversation. You pay $0.05 per active minute, billed per second. | all |
| **Transport** | How audio travels: WebSocket (server to OpenAI), WebRTC (browser to OpenAI), or SIP (a phone call). | WebSocket: all tests. WebRTC: all pages. SIP: #8 |
| **Sideband** | A second, server-side connection to a browser's session. The server sees the events and controls the session; the API key stays on the server. | #1–#9 pages |
| **Delegation** | The voice model hands a hard question to a backend and keeps the talk going. Modes: `client` (your code answers), `responses` (an OpenAI text model with tools answers), `decisions` (fast classifiers on the live transcript). | client: #4 #5 #6. responses: #8 #10. decisions: #2 |
| **Append events** | Your backend talks to the live session: `session.commentary.append` (say this), `session.thinking.append` (here is the result), `session.instructions.append` (new rule). | #4 #5 #6 #8 |
| **Triggers** | Run a Decisions classifier on each new piece of the input transcript. | #2 |
| **Forks** | Start a new session that remembers an old one, from its end. A fork bills only its own seconds. | #1 |
| **Prompt voices** | Make a new voice from a text description. | #3 |
| **Recording** | Download a stereo WAV of a stored session: left = user, right = model. | #1 #7 #9 (metrics), all receipts |
| **Webhook** | OpenAI calls your server when a phone call comes in (`live.transport.incoming`). | #8 |
| **Keypad tones** | A phone caller's key presses arrive as `transport.dtmf.received` events. | #8 |

### Findings from building this (not obvious from the docs)

1. Delegation defaults to `client`. A session with no backend says "Let me think…" and then waits in silence for about 18 s. Fix: answer every `session.delegation.created` with `session.thinking.append` (see `noBackend()` in `access-test/live-lib.mjs`).
2. In `client` delegation, all input transcript pieces arrive **before** `session.delegation.created`. So the backend can read the user's words since the last delegation.
3. A fork remembers the base talk but keeps the base instructions. You cannot change the instructions of a fork.
4. A WebSocket session needs a steady input audio stream (100 ms chunks, silence is fine), or it does not advance.
5. Standby (`idle_timeout_s`) is rejected on WebSocket: `idle_timeout_s requires a session with wake policy support`.
6. A prompt voice needs a long `script_hint`. A short one gives `400 Script hint is too short`.
7. Decisions triggers answered 145–193 ms after the word (median), for $0.10 per 1M input tokens.
8. Do not mix "you have no backend" text with a delegation policy in one prompt: the model then answers by itself (0 delegations in the #5 first run).

---

## Setup

Requirements: Windows (the automatic tests use Windows text-to-speech, System.Speech), Node 22, an OpenAI API key with GPT-Live access. #4 and #7 also need [Claude Code](https://claude.com/claude-code) (`claude` on the PATH). #10 also needs [uv](https://docs.astral.sh/uv/).

1. Clone this repository.
2. Create `.env` in the repository root with one line: `OPENAI_API_KEY=sk-…`.
3. Run `npm install` in `access-test/`.
4. Read [How to test](https://az9713.github.io/GPT-Live-demo/HOW-TO-TEST.html) for each project.

**Budget guard.** Every paid run reads `runs/ledger.csv` and refuses to start if the total would pass $12.00 (`CAP_USD` in `access-test/live-lib.mjs`). Each run writes a receipt to `runs/<time>-<name>/` and a line to the ledger. The ledger of the runs in this repository is `runs/ledger-public.csv` (52 runs, $1.93).

**Shared code** (`access-test/`):

| File | Job |
|---|---|
| `live-lib.mjs` | WebSocket session runner for tests: budget guard, Windows TTS caller voice, real-time audio pacing, receipts, recording download, `segments()` (who talked when, from the stereo WAV). |
| `serve.mjs` | Browser path: the page sends a WebRTC offer, the server (which holds the key) creates or forks the session, attaches a sideband and writes the receipt. A random `?t=` token gates session starts. |
| `live-client.js` | Page side: microphone, WebRTC, events. |
| `browser-check.mjs` | Headless Chrome with a fake microphone (a WAV file), for browser tests. |
| `receipts.mjs` | Receipt and ledger writer. |

Each project folder has `server.mjs` + `page.html` (run it yourself) and `test.mjs` (the automatic test). The page files below are previews only: they need the local server to work.

---

## The 10 projects

Status: **Tested** = an automatic test ran against the real API, inputs and outputs are in `runs/`. **Not tested** = the part never ran.
Caller voices in the tests: Windows text-to-speech (David, Zira), except where noted.

### #1 Save points for conversations — `p01-fork-rehearsal/` — Tested, PASS

Rehearse a hard talk, then fork it and try a different line from where it ended. Compare the branches.
**API features:** forks over WebSocket and over WebRTC (`client.live.sessions.fork`), recordings, sideband.
**Result:** 2 forks of one base talk both remembered it. A 25–30 s fork billed 25 s. The headless-browser test (WebRTC create + REST fork) passed. A recheck after the `noBackend()` fix cut the longest silence from about 18 s to 2.3 s.
**Inputs/outputs:** [`runs/…p01-probe-fork`](runs/2026-12-06T22-43-01-226Z-p01-probe-fork), [`runs/…p01-test`](runs/2026-12-06T22-47-03-770Z-p01-test), [`runs/…p01-recheck-fork`](runs/2026-12-06T22-50-28-479Z-p01-recheck-fork), browser runs [`1`](runs/2026-12-06T23-21-31-091Z-p01-rehearsal) [`2`](runs/2026-12-06T23-21-52-303Z-p01-rehearsal), the tree [`tree.json`](p01-fork-rehearsal/tree.json), the fake microphone [`fake-mic.wav`](p01-fork-rehearsal/fake-mic.wav).
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p01-fork-rehearsal/page.html)

### #2 A face that reacts while you talk — `p02-reactive-face/` — Tested, PASS

A cartoon face changes while you speak: confused, mood, excited.
**API features:** Decisions delegation with `triggers` on `input_transcript.delta` (3 questions per trigger).
**Result:** 4/4 labels matched the scripted lines. Word-to-face lag (median) 145–193 ms. 33,570 decision tokens cost $0.0034 for a 59 s session. GPT-Live has no video input: the face reacts to words and timing only.
**Inputs/outputs:** [`runs/…p02-probe`](runs/2026-12-06T23-15-37-149Z-p02-probe), [`runs/…p02-test`](runs/2026-12-06T23-19-03-604Z-p02-test) (`face-log.json` has every decision).
**Not tested:** a paid browser session (only page load and routes were checked).
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p02-reactive-face/page.html)

### #3 Two-voice radio drama — `p03-radio-drama/` — Tested, PASS

Two characters (Ray and Lena), two sessions, two new voices made from text prompts. Each hears the other; both hear the caller.
**API features:** prompt voices (`client.audio.voices.create`), two sessions with cross-fed audio, private instructions per character.
**Result:** 0 leaks of each character's secret facts. Ray's closing line came near the session cap. The headless-browser test (two WebRTC sessions mixed in the page) passed.
**Inputs/outputs:** [`runs/…p03-probe`](runs/2026-12-06T23-24-47-220Z-p03-probe), [`runs/…p03-test`](runs/2026-12-06T23-25-56-467Z-p03-test) (full episode: `episode.mp3`, `script.json`), browser runs [`1`](runs/2026-12-06T23-28-22-550Z-p03-drama) [`2`](runs/2026-12-06T23-28-23-523Z-p03-drama), voice IDs [`voices.json`](p03-radio-drama/voices.json).
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p03-radio-drama/page.html)

### #4 Voice cockpit for Claude Code — `p04-voice-cockpit/` — Tested, PASS

Speak a request; GPT-Live hands it to Claude Code, which works only inside `cockpit-sandbox/`. Say "stop" to kill a job.
**API features:** `client` delegation to a long-running backend; `session.thinking.append` with the result.
**Result:** Claude Code ran with `--restricted --strict-mcp-config --permission-mode acceptEdits --permission-prompts none`. A write outside the sandbox was refused. A shell command was refused. A long job was killed by its process ID.
**Inputs/outputs:** [`runs/…p04-test`](runs/2026-12-06T23-13-19-619Z-p04-test) (`turns.jsonl` has each request and Claude Code's answer).
**Not tested:** a paid browser session.
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p04-voice-cockpit/page.html)

### #5 Briefing radio — `p05-briefing-radio/` — Tested, PASS

A host reads 3 short stories while you walk. Ask "what was that number?" and the backend finds the exact line in the source file.
**API features:** `client` delegation, `session.commentary.append` to quote the exact line.
**Result:** first run FAIL (0 delegations, finding 8 above). After the prompt fix: 2/2 quotes were exact source lines, and the spoken answer was written to `sources.txt` as a `note:` line. The 3 stories are synthesized samples.
**Inputs/outputs:** [`sample-today/`](p05-briefing-radio/sample-today) (the source files), [`runs/…p05-test` (fail)](runs/2026-12-06T23-30-48-358Z-p05-test), [`runs/…p05-test` (pass)](runs/2026-12-06T23-32-41-547Z-p05-test).
**Not tested:** a paid browser session; use on a phone (HTTPS tunnel).
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p05-briefing-radio/page.html)

### #6 Audio detective — `p06-audio-detective/` — Tested, PASS

A voice-only mystery game. The engine on the server holds the truth and decides the verdict; the voice only performs.
**API features:** `client` delegation to a game engine; `session.instructions.append` for the verdict.
**Result:** probe 2/2 delegations; full game 7/7 delegations; the verdict "right" was read word for word.
**Inputs/outputs:** [`case.json`](p06-audio-detective/case.json), [`runs/…p06-probe`](runs/2026-12-06T22-52-34-355Z-p06-probe), [`runs/…p06-test`](runs/2026-12-06T22-53-22-058Z-p06-test).
**Not tested:** a paid browser session.
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p06-audio-detective/page.html)

### #7 The listener — `p07-listener/` — Tested, target NOT met

A quiet listener for a spoken journal: it says "mm-hm" and asks a short question only after a long silence. After the walk, Claude Code splits the transcript into one-fact notes and an email body is saved.
**API features:** backchannel and interruption policy in the instructions; talk share measured from the stereo recording.
**Result:** target = the listener talks under 10 % of the time. 3 runs: 27.6 %, 20.0 %, 16.8 %. The cause: the "very frequent" backchannel policy gives about 10 one-word backchannels per 26 s (4–5 s). Filing made 8 notes ([`scratch-mms/`](p07-listener/scratch-mms)). On the third run Claude Code made no new notes, because the same 8 notes were already there.
**Inputs/outputs:** runs [`1`](runs/2026-12-06T23-40-23-544Z-p07-test) [`2`](runs/2026-12-06T23-42-08-049Z-p07-test) [`3`](runs/2026-12-06T23-56-39-818Z-p07-test), each with `email-body.html` ([example](https://az9713.github.io/GPT-Live-demo/runs/2026-12-06T23-42-08-049Z-p07-test/email-body.html)).
**Not tested:** the email send; a paid browser session; use on a phone.
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p07-listener/page.html)

### #8 Phone-in red team — `p08-phone-red-team/` — Tested on the computer only; phone call NOT tested

Call in with a plan. The AI reviewer steelmans it, asks for the key number and "what if it is half?", then raises 4 objections. Press 1 (I can answer) or 2 (I cannot) after each one.
**API features:** `responses` delegation (gpt-6-luna with a `web_search` tool), SIP call accept via the `live.transport.incoming` webhook (signature checked with `client.webhooks.unwrap`), keypad events `transport.dtmf.received`.
**Result:** test with two GPT-Live sessions (reviewer and an AI caller), audio cross-fed over WebSocket. WebSocket has no keypad, so the caller said "one" or "two" and the test turned it into a press on the same score sheet the keypad uses. Run 2: correct order, 4 objections, 0 answered, 2 Responses delegations, 0 web searches. Run 1 counted the greeting as objection 1; the test was fixed. The webhook code passed a fake signed event (the accept call reached the API: 404 for the fake session ID).
**Inputs/outputs:** [`runs/…p08-test` (run 1)](runs/2026-12-06T23-45-13-522Z-p08-test), [`runs/…p08-test` (run 2)](runs/2026-12-06T23-52-45-707Z-p08-test) (`score-sheet.jsonl`).
**Not tested:** the real phone call (`call.mjs`, Twilio trial account → SIP); whether a Twilio trial account may dial SIP; the web search path; a paid browser session.
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p08-phone-red-team/page.html)

### #9 Interpreter for a family call — `p09-interpreter/` — Tested, PASS

One session between an English speaker and a Spanish speaker. It translates each way, and can start before the sentence ends.
**API features:** full-duplex speech; lag measured from the stereo recording.
**Result:** 3/3 English → Spanish → English round trips kept all key words. Translation started up to 2.2 s before the source sentence ended, and ended 1.8–3.3 s after it. The first run hit the session cap (the test waited for silence on audio that did not stop); the test now waits on the transcript.
**Caller voice exception:** only US-English Windows voices exist, so the "Spanish speaker" was the interpreter's own Spanish output, played back.
**Inputs/outputs:** [`runs/…p09-test` (run 1, cap)](runs/2026-12-06T23-35-32-482Z-p09-test), [`runs/…p09-test` (run 2)](runs/2026-12-06T23-38-10-003Z-p09-test) (`es-1.mp3`…`es-3.mp3`, `report.json`).
**Not tested:** a real Spanish speaker; a paid browser session; comparison with `gpt-realtime-translate`.
**Page preview:** [page.html](https://az9713.github.io/GPT-Live-demo/p09-interpreter/page.html)

### #10 Duplex eval lab — `p10-duplex-eval-lab/` — Tested at small size

Runs the OpenAI Cookbook evaluation harness (WALK) unchanged on 10 spoken restaurant scenarios, in two settings: `responses` and `client` delegation.
**Result:** `responses`: latency p50 1800 ms, p95 2920 ms. `client`: p50 1680 ms, p95 2240 ms. With 10 scenarios, p95 and p99 are the maximum. 2 of 10 scenarios per setting ended with a harness `response_timeout` error, although the model spoke.
**Inputs/outputs:** [`data/`](p10-duplex-eval-lab/data) (10 TTS scenarios), [`results/`](p10-duplex-eval-lab/results) (harness output, audio as MP3), [`runs/…p10-responses`](runs/2026-12-06T23-06-06-936Z-p10-responses), [`runs/…p10-client`](runs/2026-12-06T23-10-35-457Z-p10-client), [report](https://az9713.github.io/GPT-Live-demo/p10-duplex-eval-lab/report.html).
**Setup:** the harness is not in this repository. Clone `openai/openai-cookbook` (commit `dfd760b4`) into `p10-duplex-eval-lab/cookbook/`; only `examples/audio/duplex_voice_agent_evaluation` is used.
**Not tested:** the full-size run (about $10); a rerun on a second day.

---

## What is not in this repository

- No real human voice recording. All test audio is Windows text-to-speech or GPT-Live output. Audio is MP3 (48 kbit/s); the WAV files are not committed.
- No API keys, no Twilio credentials, no personal data. Local paths were removed from the logs.
- The two first access tests (a human voice on a phone) are not included.
