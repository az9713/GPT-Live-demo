// #6 rules engine. It holds the truth; the voice only performs. The engine, not the model, decides win or lose.
// attach(h) works on a WS test session and on a sideband (browser) session alike.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const CASE = JSON.parse(readFileSync(new URL('./case.json', import.meta.url), 'utf8'));
const S = CASE.suspects;
const words = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
const named = (t) => Object.keys(S).find((k) => words(t).some((w) => S[k].name.toLowerCase().split(' ').includes(w) || w === k));

export function newGame() { return { current: 'marta', said: { marta: [], owen: [], priya: [] }, verdict: null, log: [] }; }

// One player turn (all words since the last delegation) → the engine's answer.
export function turn(g, text) {
  const t = text.toLowerCase();
  if (g.verdict) return { kind: 'over', content: 'The game is over. Tell the player the case is closed.' };
  if (/\b(accuse|arrest|guilty|you did it|it was|did it|thief is|took it)\b/.test(t)) {
    const who = named(text);
    if (!who) return { kind: 'ask', content: 'The player wants to accuse someone but gave no name. Ask them who.' };
    g.verdict = who === CASE.culprit ? 'right' : 'wrong';
    g.log.push({ accuse: who, verdict: g.verdict });
    return { kind: 'verdict', accused: who, content: `Say exactly these words, as the narrator: "${CASE.verdicts[g.verdict]}"` };
  }
  const who = named(text);
  if (who && who !== g.current && /\b(talk|speak|question|bring|switch|next|now|let me|i want)\b/.test(t)) {
    g.current = who;
    const s = S[who];
    return { kind: 'switch', suspect: who, content: `You now play ${s.name}, ${s.role}. Manner: ${s.manner}. Greet the detective in one sentence, in character. You know only the facts the engine gives you.` };
  }
  const s = S[g.current], w = words(text);
  const hits = s.facts.filter((f) => f.keys.some((k) => w.includes(k)));
  g.log.push({ suspect: g.current, asked: text, facts: hits.map((f) => f.text) });
  if (!hits.length) return { kind: 'nothing', suspect: g.current, content: `ENGINE: ${s.name} knows nothing about this. Answer in character, briefly, that you do not know. Do not invent any fact.` };
  for (const f of hits) if (!g.said[g.current].includes(f.text)) g.said[g.current].push(f.text);
  return { kind: 'facts', suspect: g.current, content: `ENGINE FACTS for ${s.name} (the only facts you may use; answer in character, in one or two sentences): ${hits.map((f) => f.text).join(' ')}` };
}

export const INSTRUCTIONS = `You are the voice of an audio mystery game called "${CASE.title}". ${CASE.intro}
You perform the suspects. You start as ${S.marta.name}, ${S.marta.role}. The suspects are ${Object.values(S).map((s) => s.name).join(', ')}.
Delegation policy: for EVERY question about the case, every request to talk to another suspect, and every accusation, delegate to the game engine and wait for its answer. While you wait, stay in character with a short natural filler.
Speak only facts that the engine gives you. Never invent a time, a place, an object, a name or a clue. If the engine says the suspect knows nothing, say so in character.
When the engine gives a verdict, say its exact words as the narrator.
Keep every answer to one or two sentences. All voices are AI-generated; say so if asked.`;

// Backend: on each client delegation, read the player's words since the last delegation and answer.
export function attach(h, game = newGame()) {
  let from = 0;
  h.game = game;
  h.on((e) => {
    if (e.type !== 'session.delegation.created') return;
    const text = h.inT.slice(from).map((d) => d.delta).join('').trim();
    from = h.inT.length;
    const r = turn(game, text);
    game.log.push({ delegation: e.delegation.id, offset_ms: e.offset_ms, heard: text, engine: r.kind });
    const type = r.kind === 'verdict' ? 'session.instructions.append' : 'session.thinking.append';
    h.send({ type, delegation_id: r.kind === 'verdict' ? null : e.delegation.id, content: r.content });
    if (r.kind === 'verdict') h.send({ type: 'session.thinking.append', delegation_id: e.delegation.id, content: 'The engine gave the verdict. Read it now.' });
  });
  return game;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const g = newGame();
  console.assert(turn(g, 'Where were you at nine?').kind === 'facts');
  console.assert(turn(g, 'What is your favourite colour?').kind === 'nothing');
  console.assert(turn(g, 'I want to talk to Priya now').suspect === 'priya' && g.current === 'priya');
  console.assert(/chair/.test(turn(g, 'Did you see the guard?').content));
  const v = turn(g, 'I accuse Owen Hale. He did it.');
  console.assert(v.kind === 'verdict' && v.accused === 'owen' && g.verdict === 'right', JSON.stringify(v));
  console.assert(turn(g, 'hello').kind === 'over');
  const g2 = newGame(); turn(g2, 'It was Marta, I accuse Marta'); console.assert(g2.verdict === 'wrong');
  console.log('engine self-check done', JSON.stringify(g.log.slice(-2)));
}
