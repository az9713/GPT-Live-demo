// #1 browser-path test (one time): the real page in headless Chrome with a fake mic. Start a rehearsal over WebRTC,
// End, then press "Fork" on it (REST fork with an SDP offer). Checks that both sessions land in tree.json with receipts.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKey, guard, tts, wav, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { openPage } from '../access-test/browser-check.mjs';
import { load } from './tree.mjs';
loadKey(); guard(2 * 60 * RATE_ACTIVE, 'p01 browser test');
const fake = fileURLToPath(new URL('./fake-mic.wav', import.meta.url));
const sil = (s) => Buffer.alloc(Math.round(s * 24000) * 2);
writeFileSync(fake, wav(Buffer.concat([sil(2), tts('Hi Dana. The new rent of twenty one hundred is too much for me.'), sil(8), tts('Could we meet in the middle, at nineteen fifty?'), sil(20)])));
const server = spawn(process.execPath, ['server.mjs'], { cwd: fileURLToPath(new URL('.', import.meta.url)), env: { ...process.env, LIVE_TOKEN: 'browsertest' }, stdio: ['ignore', 'pipe', 'inherit'] });
server.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
await sleep(1500);
const before = load().length;
const page = await openPage('http://127.0.0.1:3001/?t=browsertest', fake);
try {
  await sleep(1500);
  await page.evaluate(`document.getElementById('label').value = 'browser-test: base'; document.getElementById('start').click(); 1`);
  await sleep(25000);
  console.log('status:', await page.evaluate(`document.getElementById('status').textContent`));
  await page.evaluate(`document.getElementById('end').click(); 1`);
  let base; for (let i = 0; i < 40 && !base; i++) { await sleep(1000); base = load().slice(before).find((n) => n.label === 'browser-test: base'); }
  if (!base) throw new Error('base session never reached tree.json');
  console.log('base node:', base.id, base.billed_seconds, 's', JSON.stringify(base.metrics), base.transcript);
  await page.evaluate(`document.getElementById('label').value = 'browser-test: fork'; go('${base.id}'); 1`);
  await sleep(18000);
  console.log('status:', await page.evaluate(`document.getElementById('status').textContent`));
  await page.evaluate(`document.getElementById('end').click(); 1`);
  let fork; for (let i = 0; i < 40 && !fork; i++) { await sleep(1000); fork = load().slice(before).find((n) => n.label === 'browser-test: fork'); }
  console.log('fork node:', fork?.id, fork?.parent === base.id ? 'parent OK' : 'PARENT WRONG', fork?.billed_seconds, 's', fork?.transcript);
  console.log(fork?.parent === base.id && base.metrics && fork.metrics ? 'PASS' : 'FAIL');
} finally {
  page.close();
  try { execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
}
process.exit(0);
