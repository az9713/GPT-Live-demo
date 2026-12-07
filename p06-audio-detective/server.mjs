// #6 Audio detective: node server.mjs, then open the printed http://127.0.0.1:3006/?t=… URL. Use a headset.
import { writeFileSync } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { attach, INSTRUCTIONS, CASE } from './engine.mjs';
const games = new Map();
serve({
  name: 'p06-detective', port: 3006, capS: 900, page: new URL('./page.html', import.meta.url),
  session: () => ({ model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS, delegation: { type: 'client' } }),
  attach: (h) => games.set(h.id, attach(h)),
  onClosed: (h, b, run) => writeFileSync(new URL('engine-log.json', run.dir), JSON.stringify(games.get(h.id), null, 1)),
  routes: (app, { ok }) => {
    app.get('/api/case', (req, res) => res.json({ title: CASE.title, intro: CASE.intro, suspects: Object.values(CASE.suspects).map((s) => `${s.name}, ${s.role}`) }));
    app.get('/api/game', (req, res) => { if (!ok(req, res)) return; const g = games.get(req.query.id); res.json(g ? { current: g.current, verdict: g.verdict, log: g.log.filter((x) => x.delegation) } : {}); });
  },
});
