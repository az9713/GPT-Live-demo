// Step 2: WebRTC session from a phone browser (through a cloudflared tunnel), with receipts.
// The server creates the session (key stays here), then attaches a sideband to log every event,
// enforce a 180 s cap, and write the receipt when session.closed arrives.
import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { SidebandWS } from 'openai/resources/live/sideband/ws';
import { loadKey, newRun, slim, downloadRecording, finish } from './receipts.mjs';

loadKey();
const client = new OpenAI({ maxRetries: 0 });
const TOKEN = randomBytes(12).toString('hex'); // the tunnel URL is public; only holders of this token can start a session
const CAP_MS = 180_000;
const runs = new Map(); // session_id -> { run, transcriptIn, transcriptOut }

const app = express();
app.use(express.json({ limit: '64kb' }));
app.get('/', (req, res) => res.sendFile(fileURLToPath(new URL('step2-page.html', import.meta.url))));

app.post('/api/session', async (req, res) => {
  if (req.query.t !== TOKEN) return res.status(403).json({ error: 'bad token' });
  if (runs.size) return res.status(409).json({ error: 'a session is already running' });
  const run = newRun('step2-webrtc-phone');
  try {
    const live = await client.live.create({
      session: {
        model: 'gpt-live-1.1',
        store: true,
        instructions: 'You are a friendly test partner. Chat casually with the user. Keep each answer to one or two short sentences.',
      },
      transport: { type: 'webrtc', sdp: req.body.sdp },
    });
    const id = live.session.id;
    const state = { run, transcriptIn: '', transcriptOut: '', t0: Date.now() };
    runs.set(id, state);
    run.log({ local: 'created', session_id: id });
    watch(id, state);
    res.status(201).json({ sdp: live.transport.sdp, session_id: id });
  } catch (err) {
    run.log({ local: 'create_failed', status: err.status, message: err.message });
    res.status(502).json({ error: err.message });
  }
});

// Page-side evidence: screen lock / unlock (visibilitychange), connection state, button presses.
app.post('/api/page', (req, res) => {
  if (req.query.t !== TOKEN) return res.status(403).end();
  const s = runs.get(req.body.session_id);
  if (s) s.run.log({ ms: Date.now() - s.t0, page: req.body.event });
  res.status(204).end();
});

async function watch(id, state) {
  const sb = new SidebandWS(client, { session_id: id });
  const cap = setTimeout(() => { state.run.log({ local: 'cap reached, sending session.close' }); try { sb.send({ type: 'session.close' }); } catch {} }, CAP_MS);
  let closed = null;
  for await (const m of sb.stream()) {
    if (m.type !== 'message') { if (m.type === 'error' || m.type === 'close') state.run.log({ local: `sideband ${m.type}`, detail: m.error?.message ?? m.reason }); if (m.type === 'close') break; continue; }
    const e = m.message;
    if (e.type === 'session.input_audio.append' || e.type === 'session.output_audio.delta') continue; // audio is in recording.wav
    state.run.log({ ms: Date.now() - state.t0, event: slim(e) });
    if (e.type === 'session.input_transcript.delta') state.transcriptIn += e.delta ?? '';
    if (e.type === 'session.output_transcript.delta') state.transcriptOut += e.delta ?? '';
    if (e.type === 'session.closed') { closed = e; break; }
  }
  clearTimeout(cap);
  sb.close?.({ code: 1000, reason: 'done' });
  const recording = await downloadRecording(id, state.run.dir);
  const r = finish(state.run, {
    session_id: id, model: 'gpt-live-1.1', transport: 'webrtc (phone browser via cloudflared)',
    billed_seconds: closed?.usage?.seconds ?? 'unknown', close_reason: closed?.reason ?? 'sideband ended without session.closed',
    recording, transcript: `USER: ${state.transcriptIn.trim()} || MODEL: ${state.transcriptOut.trim()}`,
    notes: 'screen-lock test; see events.jsonl page events for lock/unlock times',
  });
  if (typeof r.billed_seconds !== 'number') r.cost_usd = 'unknown';
  console.log('RECEIPT', JSON.stringify(r, null, 2));
  runs.delete(id);
}

app.listen(3000, '127.0.0.1', () => console.log(`READY http://127.0.0.1:3000/?t=${TOKEN}`));
