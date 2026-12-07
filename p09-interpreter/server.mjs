// #9 Interpreter: node server.mjs, open the printed http://127.0.0.1:3009/?t=… URL. Two people, one device, speaker on.
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { serve } from '../access-test/serve.mjs';
import { noBackend } from '../access-test/live-lib.mjs';
import { INSTRUCTIONS, lags } from './interpreter.mjs';
serve({
  name: 'p09-interpreter', port: 3009, capS: 1800, page: new URL('./page.html', import.meta.url),
  session: () => ({ model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS }),
  attach: (h) => noBackend(h),
  onClosed: (h, b, run, r, dir) => { const f = new URL('recording.wav', dir); if (existsSync(f)) writeFileSync(new URL('lag.json', run.dir), JSON.stringify(lags(readFileSync(f)), null, 1)); },
});
