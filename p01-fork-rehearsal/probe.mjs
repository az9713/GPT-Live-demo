// #1 probe: does a WebSocket fork of a stored session remember the talk, and does the fork bill the history again?
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
loadKey();
const CAP = 45;
guard(2 * (CAP + 10) * RATE_ACTIVE, 'p01 probe');
const run = newRun('p01-probe-fork');
const instructions = 'You play Dana, a landlord. The tenant asks about the rent increase from 1,800 to 2,100 dollars. Answer in one or two short sentences. Stay in role.';

const a = liveWS({ run, tag: 'base', capS: CAP, session: { model: 'gpt-live-1.1', store: true, audio: { format: { type: 'audio/pcm', rate: 24000 } }, instructions } });
await a.say(tts('Hi Dana. I got your letter about the rent going up to twenty one hundred.'));
await a.waitReply();
await a.say(tts('I can offer nineteen fifty, and I will sign a two year lease.'));
await a.waitReply();
a.close('base done');
const ra = await endSession(run, a, { notes: 'p01 probe base session' });
console.log('BASE', ra.billed_seconds, 's', ra.recording, '\n', ra.transcript);

await sleep(3000);
const f = liveWS({ run, tag: 'fork1', capS: CAP, fork: a.id, session: {} });
const wallStart = Date.now();
await a.done; await sleep(500);
await f.say(tts('Sorry, remind me. What number did I offer you a moment ago?'));
await f.waitReply();
f.close('fork done');
const rf = await endSession(run, f, { notes: `p01 probe fork of ${a.id}` });
console.log('FORK', rf.billed_seconds, 's billed; wall', Math.round((Date.now() - wallStart) / 1000), 's', rf.recording, '\n', rf.transcript);
process.exit(0);
