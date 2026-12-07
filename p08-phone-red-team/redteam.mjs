// #8 Phone-in red team: the voice grills a plan (grilling + steelman-redteam methods); after each objection the
// caller presses 1 ("I can answer") or 2 ("I cannot"). The score sheet is built from keypad tones, with no model in
// the loop. The same sheet takes simulated presses in the computer-only test (WebSocket has no DTMF).
import { appendFileSync } from 'node:fs';
export const INSTRUCTIONS = `You run a red-team review of the caller's plan, by phone. Method, in this order:
1. Ask the caller to state the plan in two sentences.
2. Steelman it: say in one sentence the strongest version of the plan.
3. Find the one number the plan depends on most. Ask for it. Then ask: "What happens if that number is half?"
4. Raise one objection at a time, like a short seller would. Keep each objection to one or two sentences.
After EVERY objection say exactly: "Press 1 if you can answer that, 2 if you cannot." Then wait for the key press or the answer.
When the caller cites a fact you can check, delegate a web search to check it, and say what you found in one sentence.
After four objections, read back the score sheet the backend gives you, and end politely.
Rules: you are an AI; say so at the start of the call. Be firm and fair, never rude. Never give financial or legal advice.`;

export const sessionConfig = ({ webSearch = true } = {}) => ({
  model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS,
  delegation: { type: 'responses', responses: { model: 'gpt-6-luna', instructions: 'You check facts for a voice red-team review. Answer in at most two sentences with the source name.', tools: webSearch ? [{ type: 'web_search' }] : [], max_output_tokens: 300 } },
});

export function scoreSheet(file) {
  const rows = [];
  return {
    rows,
    press(digit, objection, how) {
      if (digit !== '1' && digit !== '2') return null;
      const row = { n: rows.length + 1, digit, verdict: digit === '1' ? 'can answer' : 'cannot answer', objection: objection.trim().slice(-300), how, at: new Date().toISOString() };
      rows.push(row);
      if (file) appendFileSync(file, JSON.stringify(row) + '\n');
      return row;
    },
    summary() { const c = rows.filter((r) => r.digit === '1').length; return `Score sheet: ${rows.length} objections. You could answer ${c}, you could not answer ${rows.length - c}. ${rows.filter((r) => r.digit === '2').map((r) => `Open: …${r.objection.replace(/ ?Press 1.*$/, '').slice(-140)}`).join(' ')}`; },
  };
}

// Backend wiring on a session handle: DTMF → score sheet; the "objection" is what the voice said since the last press.
// Also counts web searches from the Responses event stream (web search = $0.01 per call).
export function attach(h, sheet) {
  let from = 0;
  h.searches = 0; h.delegations = 0;
  h.objectionSinceLast = () => h.outT.slice(from).map((d) => d.delta).join('');
  h.press = (digit, how) => {
    const row = sheet.press(digit, h.objectionSinceLast(), how);
    if (!row) return; // other keys (# * 0 …) do not close an objection
    from = h.outT.length;
    h.send({ type: 'session.thinking.append', delegation_id: null, content: `Keypad: the caller pressed ${digit} (${row.verdict}) for objection ${row.n}. ${sheet.rows.length >= 4 ? sheet.summary() + ' Read this score sheet back now and end the call.' : 'Go on to the next objection.'}` });
  };
  h.on((e) => {
    if (e.type === 'transport.dtmf.received') h.press(String(e.event), 'keypad');
    if (e.type === 'session.delegation.created') h.delegations++;
    if (e.type === 'response.event' && /web_search_call\.completed/.test(e.event?.type ?? '')) h.searches++;
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  // self-check with synthetic DTMF events (no API): two objections, keys 1 then 2, plus a non-score key (#).
  const sent = [], fns = [];
  const h = { outT: [], on: (f) => fns.push(f), send: (e) => sent.push(e) };
  const sheet = scoreSheet();
  attach(h, sheet);
  const say = (t) => h.outT.push({ delta: t });
  say('What happens if the number of volunteers is half? Press 1 if you can answer that, 2 if you cannot.');
  fns.forEach((f) => f({ type: 'transport.dtmf.received', event: '1' }));
  say('Who pays the rent in month four?');
  fns.forEach((f) => f({ type: 'transport.dtmf.received', event: '#' }));
  fns.forEach((f) => f({ type: 'transport.dtmf.received', event: '2' }));
  console.assert(sheet.rows.length === 2 && sheet.rows[0].digit === '1' && /half/.test(sheet.rows[0].objection) && sheet.rows[1].digit === '2' && /rent/.test(sheet.rows[1].objection), JSON.stringify(sheet.rows));
  console.assert(sent.length === 2 && sent.every((e) => e.type === 'session.thinking.append'));
  console.log('score sheet self-check done:', sheet.summary());
}
