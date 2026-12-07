// #8 Phone-in red team, real phone path (NOT run by Claude: it needs the user on the phone).
// Phone → Twilio number → GET /twiml (Dial Sip to OpenAI) → OpenAI sends the webhook live.transport.incoming to
// POST /webhook → this server verifies the signature and accepts the call → sideband: score sheet from keypad tones.
// Needs in ../.env (the user adds them; never printed): OPENAI_PROJECT_ID=proj_…, OPENAI_WEBHOOK_SECRET=whsec_…
// Public URL: a tunnel to port 3008. The /twiml URL carries ?t=<token>; /webhook is checked by its signature.
import { readFileSync } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { newRun, guard, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { sessionConfig, scoreSheet, attach } from './redteam.mjs';
const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k) => process.env[k] || env.match(new RegExp(`^${k}=["']?([^"'\\r\\n]+)`, 'm'))?.[1];
const PROJECT = get('OPENAI_PROJECT_ID'), SECRET = get('OPENAI_WEBHOOK_SECRET');
const CAP = 600;
const sheets = new Map();
serve({
  name: 'p08-redteam', port: 3008, capS: CAP, page: new URL('./page.html', import.meta.url),
  session: () => sessionConfig(), // browser path (no keypad there: the page has 1 / 2 buttons)
  attach: (h, body, run) => { const s = scoreSheet(new URL('score-sheet.jsonl', run.dir)); sheets.set(h.id, s); attach(h, s); setTimeout(() => h.send({ type: 'session.commentary.append', delegation_id: null, content: 'The call is connected. Greet the caller, say you are an AI red-team reviewer, and ask them to state the plan in two sentences.' }), 1500); },
  extraUsd: (h) => +(h.searches * 0.01).toFixed(4),
  routes: (app, { ok, live, client, watch }) => {
    app.post('/twiml', (req, res) => ok(req, res) && res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response><Dial><Sip>sip:${PROJECT}@sip.api.openai.com;transport=tls</Sip></Dial></Response>`));
    app.post('/webhook', async (req, res) => {
      let ev;
      try { ev = await client.webhooks.unwrap(req.rawBody, req.headers, SECRET); } catch { return res.status(400).end(); }
      res.status(200).end();
      if (ev.type !== 'live.transport.incoming') return;
      const id = ev.data.session_id;
      try { guard(CAP * RATE_ACTIVE, 'p08 call'); } catch (err) { console.log(err.message); return client.live.sessions.reject(id, { status_code: 486 }).catch(() => {}); }
      try { await client.live.sessions.accept(id, { session: { type: 'live', ...sessionConfig() } }); } catch (err) { return console.log('accept failed', err.status, err.message); }
      watch(id, newRun('p08-call'), { transport: 'sip (phone) + sideband' });
    });
    app.post('/api/press', (req, res) => { if (!ok(req, res)) return; live.get(req.body.session_id)?.press(String(req.body.digit), 'page button'); res.status(204).end(); });
    app.get('/api/sheet', (req, res) => ok(req, res) && res.json(sheets.get(req.query.id)?.rows ?? []));
  },
});
if (!PROJECT || !SECRET) console.log('Phone path OFF: OPENAI_PROJECT_ID or OPENAI_WEBHOOK_SECRET missing in .env. Browser path works.');
