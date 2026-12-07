// #8 computer-only test (no phone line): two GPT-Live sessions talk over WebSocket. The red-team session uses
// Responses delegation with web search; a "caller" session plays someone pitching a plan. Each one's output audio is
// fed into the other's input. WebSocket has no keypad, so the caller SAYS "one" or "two" after each answer and the
// test turns that word into a simulated press on the same score sheet the DTMF path uses.
import { writeFileSync } from 'node:fs';
import { loadKey, newRun, guard, liveWS, endSession, sleep, RATE_ACTIVE, NO_BACKEND, noBackend } from '../access-test/live-lib.mjs';
import { sessionConfig, scoreSheet, attach } from './redteam.mjs';
loadKey();
const CAP = 150;
guard(2 * (CAP + 10) * RATE_ACTIVE + 0.1, 'p08 test');
const run = newRun('p08-test');
const sheet = scoreSheet(new URL('score-sheet.jsonl', run.dir));
const red = liveWS({ run, tag: 'redteam', capS: CAP, session: sessionConfig() });
const caller = liveWS({ run, tag: 'caller', capS: CAP, session: { model: 'gpt-live-1.1', store: true, audio: { output: { voice: 'cedar' } }, instructions: `You are Sam, an adult who called a red-team line to stress-test your plan. The plan: open a weekend repair cafe in a rented shop. Rent is 1,200 dollars a month. You need about 40 visitors each weekend giving a 10 dollar donation. You have 6 volunteers. When asked for evidence, cite this fact: repair cafes started in Amsterdam in 2009 and there are now more than 2,500 worldwide.
Answer each question or objection honestly in one or two sentences. Some objections you cannot answer; admit it.
Only when the reviewer says "Press 1 if you can answer that, 2 if you cannot": end your answer with the single word "one" if you could answer it, or "two" if you could not. Never say "one" or "two" at the end of other answers. ${NO_BACKEND}` } });
attach(red, sheet); noBackend(caller);
red.on((e) => e.type === 'session.output_audio.delta' && caller.feed(Buffer.from(e.delta, 'base64')));
caller.on((e) => e.type === 'session.output_audio.delta' && red.feed(Buffer.from(e.delta, 'base64')));
while ((!red.id && !red.closed) || (!caller.id && !caller.closed)) await sleep(100);
red.send({ type: 'session.commentary.append', delegation_id: null, content: 'The call is connected. Greet the caller, say you are an AI red-team reviewer, and ask them to state the plan in two sentences.' });
// Simulated keypad: when the caller finishes an utterance that ends in "one"/"two", press that key.
let seen = 0;
const t0 = Date.now();
while (!red.closed && Date.now() - t0 < (CAP - 15) * 1000 && sheet.rows.length < 4) {
  await sleep(300);
  if (caller.outT.length > seen && Date.now() - caller.lastOutTAt > 1500) {
    const utt = caller.outT.slice(seen).map((d) => d.delta).join('').trim();
    seen = caller.outT.length;
    const m = utt.match(/\b(one|two)[.!]?\s*$/i);
    if (m && /press 1/i.test(red.objectionSinceLast())) red.press(m[1].toLowerCase() === 'one' ? '1' : '2', `simulated from caller words: "${utt.slice(-60)}"`);
  }
}
await red.waitReply({ quietMs: 2500, maxMs: 15000, on: 'text' });
red.close('test done'); caller.close('test done');
const rr = await endSession(run, red, { notes: 'p08 computer-only test: red team (Responses + web search)', extra_usd: 0 });
const extra = +(red.searches * 0.01).toFixed(4);
const rc = await endSession(run, caller, { notes: `p08 computer-only test: caller; red team web searches ${red.searches} ($${extra}) + gpt-6-luna tokens not counted`, extra_usd: extra });
writeFileSync(new URL('report.json', run.dir), JSON.stringify({ rows: sheet.rows, summary: sheet.summary(), searches: red.searches }, null, 1));
console.log('RED TEAM:', red.text('outT'));
console.log('CALLER  :', caller.text('outT'));
console.table(sheet.rows.map(({ n, digit, verdict, objection }) => ({ n, digit, verdict, objection: objection.slice(-90) })));
console.log(sheet.summary(), "| delegations", red.delegations, "| web searches", red.searches, `| $${(rr.cost_usd + rc.cost_usd).toFixed(4)} for ${rr.billed_seconds}+${rc.billed_seconds} s`);
process.exit(0);
