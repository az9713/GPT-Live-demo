// Browser path shared by the projects: the page makes a WebRTC offer, this server (which holds the key)
// creates or forks the Live session, attaches a sideband, gives the project backend the same `handle`
// shape as liveWS, and writes the receipt when session.closed arrives.
import express from 'express';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { SidebandWS } from 'openai/resources/live/sideband/ws';
import { loadKey, newRun, slim, downloadRecording, finish, guard, RATE_ACTIVE, segments } from './live-lib.mjs';

export function serve({ name, port = 3000, page, session, attach = () => {}, capS = 300, routes = () => {}, onClosed = () => {}, extraUsd = () => 0 }) {
  loadKey();
  const client = new OpenAI({ maxRetries: 0 });
  const TOKEN = process.env.LIVE_TOKEN || randomBytes(12).toString('hex'); // a tunnel URL is public: the token gates session starts
  const live = new Map();
  const app = express();
  app.use(express.json({ limit: '256kb', verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } })); // raw body: webhook signatures (#8)
  const ok = (req, res) => (req.query.t === TOKEN ? true : (res.status(403).json({ error: 'bad token' }), false));
  app.get('/', (req, res) => res.sendFile(fileURLToPath(page)));
  app.get('/live-client.js', (req, res) => res.sendFile(fileURLToPath(new URL('./live-client.js', import.meta.url))));

  app.post('/api/session', async (req, res) => {
    if (!ok(req, res)) return;
    try { guard(capS * RATE_ACTIVE, name); } catch (err) { return res.status(402).json({ error: err.message }); }
    const run = newRun(name);
    try {
      const cfg = await session(req.body);
      const r = req.body.fork
        ? await client.live.sessions.fork(req.body.fork, { transport: { type: 'webrtc', sdp: req.body.sdp }, session: { store: true } })
        : await client.live.create({ session: cfg, transport: { type: 'webrtc', sdp: req.body.sdp } });
      const id = r.session.id;
      run.log({ local: 'created', session_id: id, fork: req.body.fork ?? null });
      watch(id, run, req.body);
      res.status(201).json({ sdp: r.transport.sdp, session_id: id });
    } catch (err) {
      run.log({ local: 'create_failed', status: err.status, message: err.message });
      res.status(502).json({ error: err.message });
    }
  });
  app.post('/api/end', (req, res) => { if (!ok(req, res)) return; live.get(req.body.session_id)?.close('page End'); res.status(204).end(); });
  routes(app, { ok, live, client, watch: (id, run, body) => watch(id, run, body) });

  async function watch(id, run, body) {
    const sb = new SidebandWS(client, { session_id: id });
    const listeners = [];
    const h = {
      id, tag: 'main', inT: [], outT: [], t0: Date.now(), body,
      on: (fn) => listeners.push(fn),
      send: (e) => { try { sb.send(e); run.log({ ms: Date.now() - h.t0, sent: slim(e) }); } catch (err) { run.log({ local: 'send failed', err: err.message }); } },
      text: (side) => h[side].map((d) => d.delta).join('').trim(),
      close: (why) => { run.log({ local: 'closing', why }); try { sb.send({ type: 'session.close' }); } catch {} },
    };
    live.set(id, h);
    await attach(h, body, run);
    const cap = setTimeout(() => h.close(`${capS} s cap`), capS * 1000);
    let closed = null;
    for await (const m of sb.stream()) {
      if (m.type !== 'message') { if (m.type === 'error' || m.type === 'close') run.log({ local: `sideband ${m.type}`, detail: m.error?.message ?? m.reason }); if (m.type === 'close') break; continue; }
      const e = m.message;
      if (e.type === 'session.input_audio.append' || e.type === 'session.output_audio.delta') continue;
      run.log({ ms: Date.now() - h.t0, event: slim(e) });
      if (e.type === 'session.input_transcript.delta') h.inT.push({ ...e, at: Date.now() - h.t0 });
      if (e.type === 'session.output_transcript.delta') h.outT.push({ ...e, at: Date.now() - h.t0 });
      for (const fn of listeners) { try { await fn(e, h); } catch (err) { run.log({ local: 'handler error', err: err.stack }); } }
      if (e.type === 'session.closed') { closed = e; break; }
    }
    clearTimeout(cap);
    try { sb.close({ code: 1000, reason: 'done' }); } catch {}
    live.delete(id);
    const dir = new URL('main/', run.dir); mkdirSync(dir, { recursive: true });
    writeFileSync(new URL('transcript.json', dir), JSON.stringify({ in: h.inT.map(({ delta, start_ms, end_ms }) => ({ delta, start_ms, end_ms })), out: h.outT.map(({ delta, start_ms, end_ms }) => ({ delta, start_ms, end_ms })) }, null, 1));
    const recording = await downloadRecording(id, dir);
    const billed = closed?.usage?.seconds ?? Math.ceil((Date.now() - h.t0) / 1000);
    const r = finish({ ...run, dir, name: `${run.name}/main` }, {
      session_id: id, model: 'gpt-live-1.1', transport: body.transport ?? 'webrtc (browser) + sideband', billed_seconds: billed, extra_usd: extraUsd(h),
      close_reason: closed?.reason ?? 'sideband ended without session.closed (billed = wall clock)', recording,
      transcript: `USER: ${h.text('inT')} || MODEL: ${h.text('outT')}`, notes: `${name}${body.fork ? ` fork of ${body.fork}` : ''}`,
    });
    console.log('RECEIPT', r.run, r.billed_seconds, 's', '$' + r.cost_usd);
    await onClosed(h, body, run, r, dir);
  }

  app.listen(port, '127.0.0.1', () => console.log(`READY http://127.0.0.1:${port}/?t=${TOKEN}`));
  return app;
}
export { segments };
