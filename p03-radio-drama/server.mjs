// #3 Radio drama: node server.mjs, open the printed http://127.0.0.1:3003/?t=… URL. Use a headset.
// The page opens one WebRTC session per character and routes each character's voice into the other's input.
import { serve } from '../access-test/serve.mjs';
import { loadKey } from '../access-test/live-lib.mjs';
import { ensureVoices } from './voices.mjs';
import { sessionFor, attach, CLOSE, BIBLE } from './drama.mjs';
loadKey();
const ids = await ensureVoices();
const cast = new Map(); // `${episode}:${character}` -> handle
serve({
  name: 'p03-drama', port: 3003, capS: 600, page: new URL('./page.html', import.meta.url),
  session: (b) => { if (!BIBLE.characters[b.character]) throw new Error('unknown character'); return sessionFor(b.character, ids[b.character]); },
  attach: (h, b) => { attach(h, b.character); cast.set(`${b.episode}:${b.character}`, h); },
  routes: (app, { ok }) => {
    app.get('/api/bible', (req, res) => res.json({ title: BIBLE.title, setting: BIBLE.setting, characters: Object.entries(BIBLE.characters).map(([k, c]) => ({ k, role: c.role })) }));
    app.post('/api/close-show', (req, res) => { if (!ok(req, res)) return; cast.get(`${req.body.episode}:ray`)?.send({ type: 'session.commentary.append', delegation_id: null, content: CLOSE }); res.status(204).end(); });
  },
});
