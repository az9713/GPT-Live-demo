// #7 The listener: a session that mostly says "mm-hm", then a filing step (Claude Code splits the walk transcript
// into one-fact notes) and an email body file. Filing goes to scratch-mms/ by default, not to ~/mms.
// Set JOURNAL_DIR to another folder only when the user says so. Nothing is emailed from here: a send needs his approval.
import { spawn, execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NO_BACKEND, segments } from '../access-test/live-lib.mjs';
export const NOTES_DIR = process.env.JOURNAL_DIR || fileURLToPath(new URL('./scratch-mms/', import.meta.url));

export const INSTRUCTIONS = `You are a quiet listener for a spoken journal. The user talks while they walk.
Backchannel policy: very frequent, and very short. While the user talks, and in short pauses between their sentences, say only one word: "mm-hm", "yeah" or "right". A pause of one or two seconds is the user thinking: answer it with "mm-hm" or with silence, never with a question.
Interruption policy: never interrupt. Never take the turn while the user is still thinking.
Speak a full sentence only when the user has been silent for at least five seconds. Then ask one short open question, such as "What happened next?". Ask at most one question per minute.
Never give advice, summaries or opinions unless the user asks for them. ${NO_BACKEND}`;

// Judge 1: the model's share of talk time, from the stored stereo WAV (target: under 10 %).
export function talkShare(stereoWav) {
  const s = segments(stereoWav), sum = (a) => a.reduce((t, [x, y]) => t + y - x, 0);
  const u = sum(s.user), m = sum(s.model);
  return { user_s: +(u / 1000).toFixed(1), model_s: +(m / 1000).toFixed(1), model_share: u + m ? +(m / (u + m)).toFixed(3) : 0, model_turns: s.model.length };
}

const CLAUDE = execFileSync('where', ['claude'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
// Filing: Claude Code with no shell, no web, file tools confined to the notes folder (same flags as #4).
export function fileNotes(transcript, date) {
  mkdirSync(NOTES_DIR, { recursive: true });
  const before = new Set(readdirSync(NOTES_DIR));
  const prompt = `Below is the transcript of a spoken journal entry from ${date}. Split it into one-fact memory notes in the current folder.
Rules: one fact per file; file name = short-kebab-case slug + ".md"; each file starts with front matter (name, description, date: ${date}, source: spoken journal) and then 1-3 sentences in plain language; link related notes with [[their-name]]; keep names, numbers and dates exactly; do not invent anything; skip filler. Do not edit files that already exist. At the end, list the files you made.

TRANSCRIPT:
${transcript}`;
  return new Promise((ok) => {
    const t0 = Date.now();
    const child = spawn(CLAUDE, ['-p', prompt, '--restricted', '--strict-mcp-config', '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--model', 'sonnet', '--output-format', 'json', '--max-turns', '20'], { cwd: NOTES_DIR, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('close', (code) => {
      let result = out; try { result = JSON.parse(out).result; } catch {}
      const made = readdirSync(NOTES_DIR).filter((f) => !before.has(f));
      ok({ code, ms: Date.now() - t0, made, result: String(result).slice(0, 800) });
    });
  });
}

// The email body, as a file. Delivery = Gmail, one approved send at a time; the address is never written here.
export function emailBody({ date, transcript, made, share }) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const notes = made.map((f) => { const t = readFileSync(`${NOTES_DIR}/${f}`, 'utf8'); return `<li><b>${esc(f)}</b><br>${esc(t.split('---').slice(2).join('---').trim().slice(0, 400))}</li>`; }).join('');
  return { subject: `Walk journal — ${date}`, html: `<div style="font-family:system-ui,sans-serif;max-width:640px"><h2>Walk journal — ${esc(date)}</h2><p>You talked for ${share.user_s} s; the listener spoke ${share.model_s} s (${Math.round(share.model_share * 100)} %).</p><h3>Notes filed (${made.length})</h3><ul>${notes}</ul><h3>What you said</h3><p>${esc(transcript)}</p></div>` };
}
