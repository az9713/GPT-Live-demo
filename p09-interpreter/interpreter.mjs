// #9 interpreter: one GPT-Live session between an English speaker and a Spanish speaker.
import { NO_BACKEND, segments } from '../access-test/live-lib.mjs';
export const LANGS = { a: 'English', b: 'Spanish' };
export const INSTRUCTIONS = `You are a live interpreter on a family call between an ${LANGS.a} speaker and a ${LANGS.b} speaker who share one device.
When you hear ${LANGS.a}, say it in ${LANGS.b}. When you hear ${LANGS.b}, say it in ${LANGS.a}.
Translate only. Do not answer, comment, add greetings, or explain. Keep the speaker's person: "I" stays "I".
If one of them asks you directly to explain a word or to slow down, do it briefly, then go back to interpreting.
Start translating as soon as the meaning is clear; you do not have to wait for the end of a long sentence.
You are an AI interpreter; say so if asked. ${NO_BACKEND}`;

// Lag from the stereo recording: for each user utterance, end of the user's speech → start and end of the next model speech.
export function lags(stereoWav) {
  const s = segments(stereoWav, { minGapMs: 700 });
  return s.user.map(([a, b]) => {
    const m = s.model.find(([ma, mb]) => mb > b && ma > a);
    return m ? { user_end_ms: b, start_lag_ms: m[0] - b, end_lag_ms: m[1] - b } : { user_end_ms: b, start_lag_ms: null, end_lag_ms: null };
  });
}
// Content-word overlap between an original line and its back-translation (round trip EN → ES → EN).
const STOP = new Set('a an the and or to of in on at for is are was were be i you we it my your our me us this that with will can do so just'.split(' '));
const cw = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
export const overlap = (a, b) => { const A = cw(a), B = cw(b); return A.size ? +([...A].filter((w) => B.has(w)).length / A.size).toFixed(2) : 0; };
