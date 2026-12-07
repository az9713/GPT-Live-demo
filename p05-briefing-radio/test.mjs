// #5 automatic test: the show starts, the listener cuts in twice with "what was that number?" questions, then answers
// "What will you do with this?". Judge: (1) each quote is a whole line of a transcript file (string search),
// (2) the voice then says the key number, (3) sources.txt gets a note: line.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { attach, INSTRUCTIONS, DIR } from './briefing.mjs';
loadKey();
const CAP = 130;
guard((CAP + 10) * RATE_ACTIVE, 'p05 test');
copyFileSync(new URL('sources.original.txt', DIR), new URL('sources.txt', DIR));
const run = newRun('p05-test');
const h = liveWS({ run, tag: 'show', capS: CAP, session: { model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS, delegation: { type: 'client' } } });
attach(h);
while (!h.id && !h.closed) await sleep(100);
h.send({ type: 'session.commentary.append', delegation_id: null, content: 'Start the show now.' });
await sleep(16000);
const asks = [['Sorry, what was the number of buses?', /42|forty[- ]two/i], ['How many volunteers run the seed exchange?', /86|eighty[- ]six/i]];
const spoken = [];
for (const [q, re] of asks) {
  const from = h.outT.length;
  await h.say(tts(q, 'David'));
  await h.waitReply({ quietMs: 2500, maxMs: 15000 });
  const said = h.outT.slice(from).map((d) => d.delta).join('');
  spoken.push({ q, said: said.trim(), has_number: re.test(said) });
  await sleep(6000);
}
h.send({ type: 'session.commentary.append', delegation_id: null, content: 'We are short on time. Skip the rest of the stories. Ask the listener now: "What will you do with this?"' });
await h.waitReply({ quietMs: 1500, maxMs: 15000 });
await h.say(tts('I will ask the council to add charging bays at the pier depot.', 'David'));
await h.waitReply({ quietMs: 1500, maxMs: 10000 });
await sleep(3000);
h.close('test done');
const r = await endSession(run, h, { notes: 'p05 test: briefing radio on 3 synthesized sample articles' });
const quoteOk = h.quotes.map((q) => readFileSync(new URL(q.file, DIR), 'utf8').split(/\r?\n/).includes(q.text));
const sources = readFileSync(new URL('sources.txt', DIR), 'utf8');
writeFileSync(new URL('report.json', run.dir), JSON.stringify({ quotes: h.quotes, spoken, notes: h.notes }, null, 1));
copyFileSync(new URL('sources.txt', DIR), new URL('sources-after-test.txt', run.dir));
for (const q of h.quotes) console.log(`QUOTE ${q.file}:${q.line} <- "${q.asked}"\n  ${q.text}`);
for (const s of spoken) console.log(`ASK ${s.q}\n  VOICE ${s.said}\n  number said: ${s.has_number}`);
console.log('note lines:', sources.split('\n').filter((l) => l.includes('note:')));
const pass = h.quotes.length >= 2 && quoteOk.every(Boolean) && spoken.every((s) => s.has_number) && /note: /.test(sources);
console.log(pass ? 'PASS' : 'FAIL', `quotes exact ${quoteOk.filter(Boolean).length}/${quoteOk.length}`, r.billed_seconds, 's $' + r.cost_usd);
process.exit(0);
