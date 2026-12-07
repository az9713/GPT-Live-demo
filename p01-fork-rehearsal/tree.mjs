import { relative } from 'node:path';
// Branch tree + measurements for #1. The judge is the stereo WAV (left = you, right = model), not a model.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { segments } from '../access-test/live-lib.mjs';
const TREE = new URL('./tree.json', import.meta.url);
export const load = () => (existsSync(TREE) ? JSON.parse(readFileSync(TREE, 'utf8')) : []);
export const save = (t) => writeFileSync(TREE, JSON.stringify(t, null, 1));

export function metrics(wavBuf) {
  const s = segments(wavBuf), sum = (a) => a.reduce((t, [x, y]) => t + y - x, 0);
  const u = sum(s.user), m = sum(s.model);
  // "cut off": the model starts speaking while you are more than 200 ms into a stretch of speech.
  const cutOffs = s.model.filter(([ms]) => s.user.some(([a, b]) => ms > a + 200 && ms < b)).length;
  const all = [...s.user, ...s.model].sort((x, y) => x[0] - y[0]);
  let longest = 0, end = all[0]?.[1] ?? 0;
  for (const [a, b] of all.slice(1)) { longest = Math.max(longest, a - end); end = Math.max(end, b); }
  return { you_s: +(u / 1000).toFixed(1), model_s: +(m / 1000).toFixed(1), your_talk_share: u + m ? +(u / (u + m)).toFixed(2) : 0, cut_offs: cutOffs, longest_silence_s: +(longest / 1000).toFixed(1), duration_s: +(s.durationMs / 1000).toFixed(1) };
}

export function addNode({ id, parent = null, label, wav, transcript, billed_seconds, cost_usd }) {
  const t = load();
  const node = { id, parent, label, wav: wav && relative(fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(wav)).split('\\').join('/'), transcript, billed_seconds, cost_usd, created: new Date().toISOString() };
  if (wav && existsSync(wav)) node.metrics = metrics(readFileSync(wav));
  t.push(node); save(t);
  return node;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // self-check on a synthetic stereo signal: user 0–1 s, model 0.5–2 s, silence 2–3 s, user 3–3.5 s
  const rate = 24000, n = rate * 3.5, pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { const t = i / rate; if (t < 1 || (t >= 3 && t < 3.5)) pcm.writeInt16LE(8000 * Math.sin(i / 5) | 0, i * 4); if (t >= 0.5 && t < 2) pcm.writeInt16LE(8000 * Math.sin(i / 7) | 0, i * 4 + 2); }
  const { wav } = await import('../access-test/receipts.mjs');
  const m = metrics(wav(pcm, rate, 2));
  console.log(m);
  console.assert(m.cut_offs === 1 && Math.abs(m.longest_silence_s - 1) < 0.1 && m.you_s === 1.5 && m.model_s === 1.5, 'metrics self-check failed');
}
