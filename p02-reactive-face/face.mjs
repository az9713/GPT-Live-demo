// #2 Decisions trigger on the live input transcript → face values. No delegation needed for a trigger.
import { NO_BACKEND, noBackend } from '../access-test/live-lib.mjs';
export const QUESTIONS = [
  { type: 'predicate', name: 'confused', instructions: 'Is the speaker confused or unsure right now, based on their latest words?' },
  { type: 'choice', name: 'mood', instructions: 'What is the speaker\'s mood right now, based on their latest words?', choices: [
    { value: 'happy', description: 'pleased, glad, cheerful' }, { value: 'sad', description: 'down, disappointed, hurt' },
    { value: 'angry', description: 'annoyed, frustrated, upset' }, { value: 'calm', description: 'neutral, matter-of-fact' }] },
  { type: 'score', name: 'excited', instructions: 'How excited or energetic is the speaker right now?', levels: [
    { label: 'low', description: 'flat, quiet' }, { label: 'medium', description: 'some energy' }, { label: 'high', description: 'very excited' }] },
];
export const SESSION = {
  model: 'gpt-live-1.1', store: true,
  instructions: `You are a warm listener. The user talks about their day. Reply in one short sentence, or a short backchannel. ${NO_BACKEND}`,
  triggers: [{ type: 'decisions', event_type: 'session.input_transcript.delta', decisions: { questions: QUESTIONS } }],
};
// Keep the newest answers + a timestamped log (the judge: word time → face change time).
export function attach(h) {
  noBackend(h);
  h.face = { confused: 0, mood: 'calm', excited: 0, updates: [], decision_input_tokens: 0 };
  const src = new Map();
  h.on((e) => {
    if (e.type === 'session.input_transcript.delta') src.set(e.event_id, { at: Date.now() - h.t0, end_ms: e.end_ms, delta: e.delta });
    if (e.type !== 'decision.event') return;
    const answers = e.event?.decision?.answers ?? [];
    h.face.decision_input_tokens += e.event?.decision?.usage?.input_tokens ?? 0;
    const u = { at: Date.now() - h.t0, source: src.get(e.source_event_id) ?? null };
    for (const a of answers) {
      if (a.name === 'confused' && a.probability != null) h.face.confused = u.confused = a.probability;
      if (a.name === 'mood' && a.choice != null) h.face.mood = u.mood = a.choice;
      if (a.name === 'excited' && a.score != null) h.face.excited = u.excited = a.score;
    }
    h.face.updates.push(u);
  });
}
// gpt-6-luna decisions: $0.10 per 1M uncached input tokens, output not charged (decisions guide).
export const decisionsUsd = (h) => +(h.face.decision_input_tokens * 0.10 / 1e6).toFixed(6);
