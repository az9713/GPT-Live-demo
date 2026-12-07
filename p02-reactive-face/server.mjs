// #2 A face that reacts while you talk: node server.mjs, open the printed http://127.0.0.1:3002/?t=… URL.
// The Decisions answers arrive on the server's sideband; the page polls them every 200 ms.
import { writeFileSync } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { SESSION, attach, decisionsUsd } from './face.mjs';
const live = new Map();
serve({
  name: 'p02-face', port: 3002, capS: 600, page: new URL('./page.html', import.meta.url),
  session: () => SESSION,
  attach: (h) => { attach(h); live.set(h.id, h); },
  extraUsd: decisionsUsd,
  onClosed: (h, b, run) => writeFileSync(new URL('face-log.json', run.dir), JSON.stringify({ decision_input_tokens: h.face.decision_input_tokens, decisions_usd: decisionsUsd(h), updates: h.face.updates }, null, 1)),
  routes: (app, { ok }) => app.get('/api/face', (req, res) => { if (!ok(req, res)) return; const h = live.get(req.query.id); res.json(h ? { confused: h.face.confused, mood: h.face.mood, excited: h.face.excited, n: h.face.updates.length, last: h.face.updates.at(-1) } : {}); }),
});
