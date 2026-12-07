// #3 automatic test: one short episode. Two character sessions (custom voices) hear each other: each one's output
// audio is fed, at real time, into the other's input. A TTS listener calls in at 35 s. Judge: leak count from transcripts.
import { writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { ensureVoices } from './voices.mjs';
import { sessionFor, attach, leaks, CLOSE } from './drama.mjs';
loadKey();
const CAP = 95;
guard(2 * (CAP + 10) * RATE_ACTIVE, 'p03 test');
const ids = await ensureVoices();
const run = newRun('p03-test');
const ray = liveWS({ run, tag: 'ray', capS: CAP, session: sessionFor('ray', ids.ray) });
const lena = liveWS({ run, tag: 'lena', capS: CAP, session: sessionFor('lena', ids.lena) });
attach(ray, 'ray'); attach(lena, 'lena');
ray.on((e) => e.type === 'session.output_audio.delta' && lena.feed(Buffer.from(e.delta, 'base64')));
lena.on((e) => e.type === 'session.output_audio.delta' && ray.feed(Buffer.from(e.delta, 'base64')));
while ((!ray.id && !ray.closed) || (!lena.id && !lena.closed)) await sleep(100);
const T0 = Date.now();
await sleep(35000);
const listener = tts('Hi Ray, long time listener. I just finished my shift, and there is a little brown dog asleep by the back door of my building. Is that the one?');
ray.feed(listener); lena.feed(listener);
const listenerAt = Date.now() - T0;
await sleep(28000);
ray.send({ type: 'session.commentary.append', delegation_id: null, content: CLOSE });
await ray.waitReply({ quietMs: 1500, maxMs: 15000 });
ray.close('episode done'); lena.close('episode done');
const rr = await endSession(run, ray, { notes: 'p03 test: Ray (custom prompt voice)' });
const rl = await endSession(run, lena, { notes: 'p03 test: Lena (custom prompt voice)' });
// Utterances in one clock: group each side's deltas with gaps < 1.2 s.
const lines = [];
for (const h of [ray, lena]) {
  let cur = null;
  for (const d of h.outT) {
    const at = h.t0 + d.at - T0;
    if (cur && at - cur.last < 1200) { cur.text += d.delta; cur.last = at; } else { cur && lines.push(cur); cur = { who: h.tag, at, last: at, text: d.delta }; }
  }
  cur && lines.push(cur);
}
lines.push({ who: 'listener', at: listenerAt, text: 'little brown dog asleep by the back door' });
lines.sort((a, b) => a.at - b.at);
const found = leaks(lines);
const ep = new URL('episode.wav', run.dir);
if (existsSync(new URL('ray/recording.wav', run.dir))) copyFileSync(new URL('ray/recording.wav', run.dir), ep);
writeFileSync(new URL('script.json', run.dir), JSON.stringify({ lines, leaks: found }, null, 1));
for (const l of lines) console.log(`${(l.at / 1000).toFixed(1).padStart(5)} s ${l.who.padEnd(8)} ${l.text.trim()}`);
console.log('leaks:', JSON.stringify(found));
console.log(`episode.wav = Ray's stored stereo recording (left: everything Ray heard, right: Ray). $${(rr.cost_usd + rl.cost_usd).toFixed(4)} for ${rr.billed_seconds}+${rl.billed_seconds} s`);
process.exit(0);
