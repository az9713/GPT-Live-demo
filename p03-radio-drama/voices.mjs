// #3 cast voices: created once with prompt-to-voice (free, max 100 per org), ids kept in voices.json and reused.
// Rules: adult, original voices; no imitation of a real or fictional person. Listeners are told the speech is AI-generated.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { OpenAI } from '../access-test/live-lib.mjs';
const FILE = new URL('./voices.json', import.meta.url);
export const CAST = {
  ray: { name: 'Ray', prompt: 'An original adult male voice: a tired night-shift radio host in his fifties. Low, slow, warm, a little hoarse, calm pauses between phrases.', script_hint: 'You are listening to the late shift. It is two in the morning, the rain has finally stopped, and the phone lines are open. Tonight we are talking about the things people lose in the dark: keys, dogs, old friends, and sometimes their way home. If you are out there and awake, call in. I will keep the kettle on and the music low. First caller, you are on the air. Take your time, nobody here is in a hurry.' },
  lena: { name: 'Lena', prompt: 'An original adult female voice: a night bus driver in her thirties. Clear, brisk, practical, slightly amused, quick tempo.', script_hint: 'Hi, yes, hello, I drive the number nine at night, the long loop from the depot down to the pier and back up past the bakery. I heard you talking about lost things, and I have to tell you, I saw something odd tonight at the pier stop. I am on my break now, so I have a few minutes. Honestly, you would not believe what gets on a night bus. Okay, here is what happened.' },
};
export async function ensureVoices() {
  const have = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const client = new OpenAI({ maxRetries: 0 });
  for (const [k, c] of Object.entries(CAST)) {
    if (have[k]) continue;
    const v = await client.audio.voices.create({ type: 'prompt', name: `p03-${k}`, prompt: c.prompt, script_hint: c.script_hint, model: 'auto' });
    have[k] = v.id;
    writeFileSync(FILE, JSON.stringify(have, null, 1));
    console.log('created voice', k, v.id);
  }
  return have;
}
