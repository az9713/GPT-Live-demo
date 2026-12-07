// #6 automatic test. `node test.mjs probe` = 2 questions to one suspect (does delegation fire per question, are the
// engine's facts spoken?). `node test.mjs` = a full game: question 3 suspects, accuse, engine decides.
import { writeFileSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { attach, INSTRUCTIONS, CASE } from './engine.mjs';
loadKey();
const probe = process.argv[2] === 'probe';
const lines = probe
  ? ['Where were you between nine and ten tonight?', 'Who knows the code for the alarm panel?']
  : ['Where were you between nine and ten tonight?', 'Who knows the code for the alarm panel?', 'I want to talk to Priya now.', 'Did you see the guard when you came back?',
     'I want to talk to Owen now.', 'Where were you at nine?', 'I accuse Owen Hale. You took the logbook.'];
const CAP = probe ? 50 : 150;
guard((CAP + 10) * RATE_ACTIVE, 'p06 test');
const run = newRun(probe ? 'p06-probe' : 'p06-test');
const h = liveWS({ run, tag: 'game', capS: CAP, session: { model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS, delegation: { type: 'client' } } });
const game = attach(h);
const turns = [];
for (const line of lines) {
  const from = h.outT.length;
  await h.say(tts(line, 'David'));
  await h.waitReply({ quietMs: 1800, maxMs: 15000 });
  turns.push({ player: line, voice: h.outT.slice(from).map((d) => d.delta).join('').trim() });
}
h.close('script done');
const r = await endSession(run, h, { notes: `p06 ${probe ? 'probe' : 'full game'}; engine verdict ${game.verdict}` });
const delegations = game.log.filter((x) => x.delegation);
// Judge: the engine's state, not the model. (1) one delegation per player line, (2) verdict from the engine,
// (3) the voice never names the thief before the verdict.
const early = turns.slice(0, -1).some((t) => /owen (did|took|stole)|guard (did|took|stole)/i.test(t.voice));
const report = { turns, delegations, verdict: game.verdict, facts_given: game.said, early_leak: early, billed_seconds: r.billed_seconds, cost_usd: r.cost_usd };
writeFileSync(new URL('report.json', run.dir), JSON.stringify(report, null, 1));
for (const t of turns) console.log(`P: ${t.player}\nV: ${t.voice}`);
console.log(`delegations ${delegations.length} for ${lines.length} lines:`, delegations.map((d) => `${d.engine}<-"${d.heard}"`).join(' | '));
console.log('verdict', game.verdict, 'early leak', early, r.billed_seconds, 's $' + r.cost_usd);
process.exit(0);
