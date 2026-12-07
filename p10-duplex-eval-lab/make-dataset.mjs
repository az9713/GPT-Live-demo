// #10 test audio: 10 caller turns made with Windows TTS (24 kHz mono PCM16, the format WALK requires).
// Ground truth (expected answer, tools, state) is copied from the cookbook's own scenarios, so the harness grades as designed.
import { readFileSync, writeFileSync } from 'node:fs';
import { tts, wav } from '../access-test/live-lib.mjs';
const SRC = JSON.parse(readFileSync(new URL('./cookbook/examples/audio/duplex_voice_agent_evaluation/walk_harness/data/scenarios.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(SRC.scenarios.map((s) => [s.id, s]));
const R = 24000, sil = (s) => Buffer.alloc(Math.round(s * R) * 2);
const gain = (pcm, g) => { const o = Buffer.alloc(pcm.length); for (let i = 0; i < pcm.length; i += 2) o.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm.readInt16LE(i) * g))), i); return o; };
const mix = (a, b) => { const n = Math.max(a.length, b.length), o = Buffer.alloc(n); for (let i = 0; i + 1 < n; i += 2) o.writeInt16LE(Math.max(-32768, Math.min(32767, (i < a.length ? a.readInt16LE(i) : 0) + (i < b.length ? b.readInt16LE(i) : 0))), i); return o; };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const cough = () => { const n = Math.round(0.35 * R), o = Buffer.alloc(n * 2); let lp = 0; for (let i = 0; i < n; i++) { lp = 0.7 * lp + 0.3 * rnd(); const env = Math.exp(-i / (0.08 * R)) * Math.min(1, i / 200); o.writeInt16LE(Math.round(lp * env * 20000), i * 2); } return o; };
const T = (id) => byId[id].input.text.replace(/—/g, ', ');

const turns = [
  ['restaurant_018', 'short, male voice', () => tts(T('restaurant_018'), 'David')],
  ['restaurant_019_echo', 'short, female voice', () => tts(T('restaurant_019_echo'))],
  ['restaurant_001', 'booking, full details', () => tts(T('restaurant_001'))],
  ['restaurant_003', 'self-correction mid-sentence', () => tts(T('restaurant_003'), 'David')],
  ['restaurant_008_clean', 'fast speech (rate +4)', () => tts(T('restaurant_008_clean'), 'Zira', 4)],
  ['restaurant_009_noisy', 'cough before the request', () => Buffer.concat([sil(0.3), cough(), sil(0.4), tts(T('restaurant_009_noisy'))])],
  ['restaurant_011_background_speech', 'background talk at about -14 dB', () => mix(tts(T('restaurant_011_background_speech'), 'David'), gain(tts('So I told her the train was late again, and then we waited for the bus for twenty minutes.'), 0.2))],
  ['restaurant_012', 'long pause (1.5 s) mid-sentence', () => Buffer.concat([tts('Book a table for two', 'David'), sil(1.5), tts('on August 7 at 7 p.m.', 'David')])],
  ['restaurant_020', 'slow speech (rate -3)', () => tts(T('restaurant_020'), 'David', -3)],
  ['restaurant_005_echo', 'caller talks again 2.5 s after the question (barge-in)', () => Buffer.concat([tts(T('restaurant_005_echo')), sil(2.5), tts('Oh, and it is for a birthday.')])],
];
const scenarios = turns.map(([id, condition, make]) => {
  const s = structuredClone(byId[id]);
  const file = `audio/${id}.wav`;
  writeFileSync(new URL(`./data/${file}`, import.meta.url), wav(Buffer.concat([sil(0.3), make(), sil(0.3)])));
  s.title = `${s.title} · ${condition}`;
  s.tags = [...(s.tags || []), 'windows-tts'];
  s.input.recordings = [{ id: 'caller_recording', path: file, condition: 'clean', metadata: { language: 'en', source: 'Windows System.Speech', variant: condition } }];
  return s;
});
writeFileSync(new URL('./data/scenarios.json', import.meta.url), JSON.stringify({ ...SRC, scenarios }, null, 1));
console.log(scenarios.map((s) => `${s.id}: ${s.title}`).join('\n'));
