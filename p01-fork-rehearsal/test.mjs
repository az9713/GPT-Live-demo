// #1 automatic test: one base rehearsal + 2 forks that try different lines. Adds the 3 sessions to tree.json
// (label "auto-test …") so the page shows them, and checks that each fork remembers the base talk.
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE, noBackend, NO_BACKEND } from '../access-test/live-lib.mjs';
import { addNode } from './tree.mjs';
loadKey();
const CAP = 50;
guard(3 * (CAP + 10) * RATE_ACTIVE, 'p01 test');
const run = newRun('p01-test');
const instructions = 'You play Dana, a landlord. The tenant wants to talk about the rent increase from 1,800 to 2,100 dollars a month. Be firm but fair. Answer in one or two short sentences. Stay in role. ' + NO_BACKEND;
const done = async (h, label, parent) => {
  const r = await endSession(run, h, { notes: `p01 test ${label}` });
  return addNode({ id: h.id, parent, label: `auto-test: ${label}`, wav: new URL(`${h.tag}/recording.wav`, run.dir), transcript: r.transcript, billed_seconds: r.billed_seconds, cost_usd: r.cost_usd });
};

const base = liveWS({ run, tag: 'base', capS: CAP, session: { model: 'gpt-live-1.1', store: true, instructions } });
noBackend(base);
await base.say(tts('Hi Dana. I got your letter. Twenty one hundred is a big jump for me.'));
await base.waitReply();
await base.say(tts('Well, the heating broke twice this winter.', 'Zira'));
await base.waitReply();
base.close('base done');
const nb = await done(base, 'base: complaint about heating', null);

const branches = [
  ['fork A: offer a longer lease', 'Here is my offer. Nineteen fifty a month, and I sign for two years. Does that work?'],
  ['fork B: ask for repairs first', 'Before we talk about money, can you fix the heating this month? Then I accept the new rent.'],
];
const out = [];
for (const [label, line] of branches) {
  await sleep(2000);
  const f = liveWS({ run, tag: label.slice(0, 6).replace(/\W/g, ''), capS: CAP, fork: base.id, session: { store: true } });
  noBackend(f);
  while (!f.id && !f.closed) await sleep(100);
  await f.say(tts(line));
  await f.waitReply();
  await f.say(tts('And what was the problem I mentioned a moment ago?'));
  await f.waitReply();
  f.close('fork done');
  out.push(await done(f, label, base.id));
}
const nodes = [nb, ...out];
for (const n of nodes) console.log(`${n.label}\n  ${n.billed_seconds} s $${n.cost_usd}  ${JSON.stringify(n.metrics)}\n  ${n.transcript}`);
const remembers = out.map((n) => /heat/i.test(n.transcript.split('MODEL:')[1] ?? ''));
console.log('forks remember "heating":', remembers);
console.log(remembers.every(Boolean) && nodes.every((n) => n.metrics) ? 'PASS' : 'FAIL');
process.exit(0);
