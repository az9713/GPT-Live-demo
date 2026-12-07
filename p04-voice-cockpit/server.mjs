// #4 Voice cockpit for Claude Code: node server.mjs, open the printed http://127.0.0.1:3004/?t=… URL. Use a headset.
// Claude Code works only in ../cockpit-sandbox (see backend.mjs for the confinement flags).
import { serve } from '../access-test/serve.mjs';
import { attach, INSTRUCTIONS, SANDBOX } from './backend.mjs';
const sessions = new Map();
serve({
  name: 'p04-cockpit', port: 3004, capS: 900, page: new URL('./page.html', import.meta.url),
  session: () => ({ model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS, delegation: { type: 'client' } }),
  attach: (h, b, run) => { attach(h, new URL('turns.jsonl', run.dir)); sessions.set(h.id, h); },
  routes: (app, { ok }) => app.get('/api/jobs', (req, res) => ok(req, res) && res.json({ sandbox: SANDBOX, jobs: sessions.get(req.query.id)?.jobs ?? [] })),
});
