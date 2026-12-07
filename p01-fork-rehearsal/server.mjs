// #1 Save points for conversations: rehearse, end, fork from any finished session, compare branches.
// Run: node server.mjs   then open the printed http://127.0.0.1:3001/?t=… URL.
import { createReadStream } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { noBackend, NO_BACKEND } from '../access-test/live-lib.mjs';
import { load, addNode } from './tree.mjs';

const DEFAULT = 'You play Dana, a landlord. The tenant wants to talk about the rent increase from 1,800 to 2,100 dollars a month. Be firm but fair. Answer in one or two short sentences. Stay in role.';
serve({
  name: 'p01-rehearsal', port: 3001, capS: 600, page: new URL('./page.html', import.meta.url),
  session: (b) => ({ model: 'gpt-live-1.1', store: true, instructions: (b.scenario || DEFAULT).slice(0, 4000) + ' ' + NO_BACKEND }),
  attach: (h) => noBackend(h),
  onClosed: (h, body, run, r, dir) => addNode({ id: h.id, parent: body.fork ?? null, label: body.label || (body.fork ? 'fork' : 'start'), wav: new URL('recording.wav', dir), transcript: r.transcript, billed_seconds: r.billed_seconds, cost_usd: r.cost_usd }),
  routes: (app, { ok }) => {
    app.get('/api/tree', (req, res) => ok(req, res) && res.json(load()));
    app.get('/api/audio', (req, res) => { if (!ok(req, res)) return; const n = load().find((x) => x.id === req.query.id); n?.wav ? createReadStream(new URL(n.wav, import.meta.url)).on('error', () => res.status(404).end()).pipe(res.type('audio/wav')) : res.status(404).end(); });
  },
});
