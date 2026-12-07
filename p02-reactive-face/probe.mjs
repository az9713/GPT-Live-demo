// #2 probe: does a Decisions trigger on session.input_transcript.delta work with this key, and what do the answers look like?
import { loadKey, newRun, guard, tts, liveWS, endSession, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { SESSION, attach } from './face.mjs';
loadKey(); guard(50 * RATE_ACTIVE + 0.01, 'p02 probe');
const run = newRun('p02-probe');
const h = liveWS({ run, tag: 'face', capS: 40, session: SESSION });
attach(h);
await h.say(tts('I got the job! I am so happy, I cannot believe it!'));
await h.waitReply({ maxMs: 10000 });
await h.say(tts('Wait, I do not understand the contract. What does clause four even mean?', 'David'));
await h.waitReply({ maxMs: 10000 });
h.close('probe done');
const r = await endSession(run, h, { notes: 'p02 probe: Decisions trigger (gpt-6-luna decisions tokens not counted, price per docs $0.10/1M input)' });
console.log(JSON.stringify(h.face.updates.slice(0, 40)));
console.log('updates', h.face.updates.length, r.billed_seconds, 's $' + r.cost_usd);
process.exit(0);
