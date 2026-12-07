// #1 recheck: one fork of the stored auto-test base, with the no-backend fallback. Does the model answer instead of waiting?
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE, noBackend } from '../access-test/live-lib.mjs';
import { load, addNode } from './tree.mjs';
loadKey(); guard(45 * RATE_ACTIVE, 'p01 recheck');
const base = load().find((n) => n.label.startsWith('auto-test: base'));
const run = newRun('p01-recheck-fork');
const f = liveWS({ run, tag: 'forkA2', capS: 35, fork: base.id, session: { store: true } });
noBackend(f);
while (!f.id && !f.closed) await sleep(100);
await f.say(tts('Here is my offer. Nineteen fifty a month, and I sign for two years. Does that work?'));
await f.waitReply({ maxMs: 15000 });
f.close('done');
const r = await endSession(run, f, { notes: 'p01 recheck: fork with no-backend fallback' });
const n = addNode({ id: f.id, parent: base.id, label: 'auto-test: fork A again, with no-backend fallback', wav: new URL('forkA2/recording.wav', run.dir), transcript: r.transcript, billed_seconds: r.billed_seconds, cost_usd: r.cost_usd });
console.log(r.billed_seconds, 's', JSON.stringify(n.metrics), '\n', r.transcript);
process.exit(0);
