// #7 The listener: node server.mjs, open the printed URL. On a phone the page needs HTTPS: see HOW-TO-TEST.html.
// After End: talk share from the stored WAV, notes filed by Claude Code into scratch-mms/, email body saved as a file.
// No email is sent from here: ask Claude in the terminal to send it (one approved send at a time).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../access-test/serve.mjs';
import { noBackend } from '../access-test/live-lib.mjs';
import { INSTRUCTIONS, talkShare, fileNotes, emailBody, NOTES_DIR } from './listener.mjs';
const results = new Map();
serve({
  name: 'p07-listener', port: 3007, capS: 1800, page: new URL('./page.html', import.meta.url),
  session: () => ({ model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS }),
  attach: (h) => { noBackend(h); results.set(h.id, { state: 'live' }); },
  onClosed: async (h, b, run, r, dir) => {
    results.set(h.id, { state: 'filing' });
    const rec = new URL('recording.wav', dir);
    const share = existsSync(rec) ? talkShare(readFileSync(rec)) : { user_s: 0, model_s: 0, model_share: 0 };
    const date = new Date().toISOString().slice(0, 10), transcript = h.text('inT');
    const filed = transcript ? await fileNotes(transcript, date) : { made: [], result: 'empty transcript' };
    const mail = emailBody({ date, transcript, made: filed.made, share });
    const emailFile = new URL('email-body.html', run.dir);
    writeFileSync(emailFile, mail.html);
    results.set(h.id, { state: 'done', share, made: filed.made, notes_dir: NOTES_DIR, email_file: fileURLToPath(emailFile), subject: mail.subject });
  },
  routes: (app, { ok }) => app.get('/api/result', (req, res) => ok(req, res) && res.json(results.get(req.query.id) ?? {})),
});
