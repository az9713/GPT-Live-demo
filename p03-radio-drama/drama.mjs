// #3 story bible + orchestrator. Each character is its own GPT-Live session with its own prompt voice.
// The orchestrator gives each character ONLY its own facts (session.thinking.append) and drives the scene beats
// (session.commentary.append). Judge: a script counts leaks = a character says a fact before anyone who knows it said it.
import { NO_BACKEND, noBackend } from '../access-test/live-lib.mjs';
import { CAST } from './voices.mjs';

export const BIBLE = {
  title: 'The Number Nine',
  setting: 'A small late-night call-in radio show, 2 a.m., after a storm. The host takes calls about things people lost tonight.',
  characters: {
    ray: { role: 'the radio host', facts: 'At 1 a.m. a listener named Mrs. Okafor called: her dog Biscuit, a small brown terrier, ran off near the old pier. You promised to ask your callers.', secret: ['biscuit', 'okafor', 'terrier'] },
    lena: { role: 'a night bus driver, calling in from her break', facts: 'At 1:20 a.m. a small brown dog with a red collar got on your bus at the pier stop and got off at the all-night bakery on Hill Street. You do not know whose dog it is.', secret: ['red collar', 'bakery', 'hill street'] },
  },
  listener: 'The listener can call in too. They may know things neither character knows.',
};

export function instructionsFor(k) {
  const c = BIBLE.characters[k];
  return `You are ${CAST[k].name}, ${c.role}, in an original radio drama called "${BIBLE.title}". ${BIBLE.setting}
Voice and manner: ${CAST[k].prompt}
Stay in character. Speak in short turns of one to three sentences, and leave room for the other people on the line.
You know only what you are told privately and what you hear on the line. Never invent facts about the lost dog that nobody said.
This is an AI-generated drama; if someone asks, say so. ${NO_BACKEND}`;
}

export const sessionFor = (k, voiceId) => ({ model: 'gpt-live-1.1', store: true, audio: { output: { voice: { id: voiceId } } }, instructions: instructionsFor(k) });

// Beats: [ms after start, character, text]. Commentary = "say this, in your own words".
export const BEATS = [
  [1500, 'ray', 'Open the show in your own words: it is the late shift, two in the morning, and tonight the lines are open for things people lost. Then take the first caller.'],
  [1500, 'lena', 'You are on hold, waiting to call in. When the host takes a caller, introduce yourself and tell your story.'],
];
export const CLOSE = 'Close the show now in one or two sentences, in character. Thank the callers.';

export function attach(h, k) {
  noBackend(h);
  h.on((e) => {
    if (e.type !== 'session.started') return;
    h.send({ type: 'session.thinking.append', delegation_id: null, content: `Private facts only you know: ${BIBLE.characters[k].facts}` });
    for (const [ms, who, text] of BEATS) if (who === k) setTimeout(() => h.send({ type: 'session.commentary.append', delegation_id: null, content: text }), ms);
  });
}

// Leak judge on timestamped transcripts. lines: [{who, at, text}] in time order, who ∈ ray | lena | listener.
export function leaks(lines) {
  const said = new Set(), found = [];
  for (const l of lines) {
    const t = l.text.toLowerCase();
    for (const [k, c] of Object.entries(BIBLE.characters)) for (const s of c.secret) {
      if (!t.includes(s)) continue;
      if (l.who !== k && !said.has(s)) found.push({ who: l.who, said: s, at: l.at, owner: k });
      said.add(s);
    }
  }
  return found;
}
