// #5 Briefing radio: node server.mjs, open the printed URL. On a phone the page needs HTTPS: see HOW-TO-TEST.html.
// Uses only the synthesized sample folder sample-today/ (no real today_* file goes to OpenAI).
import { copyFileSync, existsSync } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { attach, INSTRUCTIONS, DIR, ARTICLES } from './briefing.mjs';
const live = new Map();
serve({
  name: 'p05-briefing', port: 3005, capS: 900, page: new URL('./page.html', import.meta.url),
  session: () => ({ model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS, delegation: { type: 'client' } }),
  attach: (h) => { attach(h); live.set(h.id, h); setTimeout(() => h.send({ type: 'session.commentary.append', delegation_id: null, content: 'Start the show now.' }), 1500); },
  onClosed: (h, b, run) => existsSync(new URL('sources.txt', DIR)) && copyFileSync(new URL('sources.txt', DIR), new URL('sources-after.txt', run.dir)),
  routes: (app, { ok }) => {
    app.get('/api/show', (req, res) => res.json(ARTICLES.map((a) => ({ title: a.title, summary: a.summary }))));
    app.get('/api/state', (req, res) => { if (!ok(req, res)) return; const h = live.get(req.query.id); res.json(h ? { quotes: h.quotes, notes: h.notes } : {}); });
  },
});
