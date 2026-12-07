// #3 browser-path test (one time): the real page in headless Chrome with a fake mic. Two WebRTC sessions start,
// the page routes Ray's voice into Lena's input and back. Pass = both characters speak and Lena answers Ray.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKey, guard, wav, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { openPage } from '../access-test/browser-check.mjs';
loadKey(); guard(2 * 45 * RATE_ACTIVE, 'p03 browser test');
const fake = fileURLToPath(new URL('./fake-mic.wav', import.meta.url));
writeFileSync(fake, wav(Buffer.alloc(24000 * 2 * 60))); // the "listener" stays silent: only the two characters talk
const server = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, LIVE_TOKEN: 'browsertest' }, stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
await sleep(2500);
const page = await openPage('http://127.0.0.1:3003/?t=browsertest', fake);
try {
  await sleep(1500);
  await page.evaluate(`document.getElementById('start').click(); 1`);
  await sleep(35000);
  console.log('status:', await page.evaluate(`document.getElementById('status').textContent`));
  const script = await page.evaluate(`[...document.querySelectorAll('#script > div')].map((d) => d.textContent).join('\\n')`);
  console.log(script);
  await page.evaluate(`document.getElementById('end').click(); 1`);
  await sleep(12000);
  console.log(/Ray:/.test(script) && /Lena:/.test(script) ? 'PASS: both characters spoke on the browser path' : 'FAIL');
} finally {
  page.close();
  try { execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
}
process.exit(0);
