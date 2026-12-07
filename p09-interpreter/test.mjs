// #9 automatic test. Only en-US Windows voices are installed, so the Spanish speaker is the interpreter's own
// Spanish output from phase 1, played back in phase 2 (a departure from the "caller voice = Windows TTS" rule).
// Judge: (1) phase 1 output is Spanish, (2) round trip EN → ES → EN keeps the content words, (3) lag from the WAV.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, wav, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { INSTRUCTIONS, lags, overlap } from './interpreter.mjs';
loadKey();
const CAP = 120;
guard((CAP + 10) * RATE_ACTIVE, 'p09 test');
const run = newRun('p09-test');
const h = liveWS({ run, tag: 'interp', capS: CAP, session: { model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS } });
const EN = ['Hi Grandma, I passed my driving test this morning.', 'We want to visit you in July, for two weeks.', 'Can you send me your recipe for the lemon cake?'];
const turn = async (pcm) => { const o = h.out.length, t = h.outT.length; await h.say(pcm); await h.waitReply({ quietMs: 1500, maxMs: 12000, on: 'text' }); await sleep(500); return { pcm: Buffer.concat(h.out.slice(o)), text: h.outT.slice(t).map((d) => d.delta).join('').trim() }; };
while (!h.id && !h.closed) await sleep(100);
const es = [], back = [];
for (const line of EN) es.push(await turn(tts(line)));
for (const x of es) back.push(await turn(x.pcm)); // the "Spanish speaker"
h.close('test done');
const r = await endSession(run, h, { notes: 'p09 test: EN->ES with Windows TTS, then ES->EN with the interpreter\'s own Spanish replayed' });
es.forEach((x, i) => writeFileSync(new URL(`es-${i + 1}.wav`, run.dir), wav(x.pcm)));
const spanish = (t) => /\b(el|la|que|para|mi|en|por|tu|te|de|quiero|puedes|hoy|abuela)\b/i.test(t);
const rows = EN.map((line, i) => ({ en: line, es: es[i].text, is_spanish: spanish(es[i].text), back: back[i].text, round_trip_overlap: overlap(line, back[i].text) }));
const rec = new URL('interp/recording.wav', run.dir);
const lag = existsSync(rec) ? lags(readFileSync(rec)) : [];
writeFileSync(new URL('report.json', run.dir), JSON.stringify({ rows, lag }, null, 1));
for (const x of rows) console.log(`EN  ${x.en}\nES  ${x.es}  [spanish: ${x.is_spanish}]\nEN' ${x.back}  [overlap ${x.round_trip_overlap}]`);
console.log('lag per source utterance (ms):', JSON.stringify(lag));
const pass = rows.every((x) => x.is_spanish && x.round_trip_overlap >= 0.5);
console.log(pass ? 'PASS' : 'FAIL', r.billed_seconds, 's $' + r.cost_usd);
process.exit(0);
