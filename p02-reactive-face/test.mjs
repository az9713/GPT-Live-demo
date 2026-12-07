// #2 automatic test: 4 spoken lines with a known feeling each. Judge: the face state after each line vs the
// label I wrote, and the delay from a word's transcript event to the face update.
import { writeFileSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { SESSION, attach, decisionsUsd } from './face.mjs';
loadKey(); guard(80 * RATE_ACTIVE + 0.01, 'p02 test');
const run = newRun('p02-test');
const h = liveWS({ run, tag: 'face', capS: 70, session: SESSION });
attach(h);
const lines = [
  ['happy', 'We won the final! I am so happy, this is the best day ever!', 'Zira'],
  ['angry', 'The bus left without me again. I am really angry, this is the third time this week!', 'David'],
  ['confused', 'Hmm, I do not get it. Which form am I supposed to fill in? I am lost.', 'Zira'],
  ['calm', 'Then I made some tea and read the news. Nothing special.', 'David'],
];
const results = [];
for (const [label, text, voice] of lines) {
  const n0 = h.face.updates.length;
  await h.say(tts(text, voice));
  await h.waitReply({ quietMs: 1200, maxMs: 8000 });
  const ups = h.face.updates.slice(n0);
  const lag = ups.filter((u) => u.source).map((u) => u.at - u.source.at).sort((a, b) => a - b);
  const got = label === 'confused' ? (h.face.confused >= 0.85 ? 'confused' : `confused=${h.face.confused}`) : h.face.mood;
  results.push({ label, got, ok: got === label, confused: h.face.confused, excited: h.face.excited, updates: ups.length, lag_ms_median: lag[lag.length >> 1] });
}
h.close('test done');
const extra = decisionsUsd(h);
const r = await endSession(run, h, { notes: `p02 test; decisions input tokens ${h.face.decision_input_tokens}`, extra_usd: extra });
writeFileSync(new URL('face-log.json', run.dir), JSON.stringify({ results, updates: h.face.updates }, null, 1));
console.table(results);
console.log(`agreement ${results.filter((x) => x.ok).length}/${results.length}; decisions tokens ${h.face.decision_input_tokens} ($${extra}); ${r.billed_seconds} s; total $${r.cost_usd}`);
process.exit(0);
