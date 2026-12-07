// #7 automatic test: a ~50 s spoken journal (Windows TTS) with short pauses, then one long pause.
// Judge: model talk share from the stored stereo WAV (target < 10 %), notes filed by Claude Code into scratch-mms/,
// and an email body file. Nothing is sent.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadKey, newRun, guard, tts, liveWS, endSession, sleep, RATE_ACTIVE } from '../access-test/live-lib.mjs';
import { INSTRUCTIONS, talkShare, fileNotes, emailBody, NOTES_DIR } from './listener.mjs';
loadKey();
const CAP = 100;
guard((CAP + 10) * RATE_ACTIVE, 'p07 test');
const run = newRun('p07-test');
const h = liveWS({ run, tag: 'walk', capS: CAP, session: { model: 'gpt-live-1.1', store: true, instructions: INSTRUCTIONS } });
const parts = [
  'So, today I walked down to the harbor again.', 'The new ferry schedule started this week, and the eight fifteen boat was full.',
  'I met Tomas from the bakery, and he said they will open a second shop on Hill Street in March.',
  'That made me think about my own plan, the small repair cafe.', 'I keep saying I will start it, but I never pick a date.',
  'Okay. I will pick a date. The first Saturday of February.', 'And I need three volunteers who can fix lamps and bikes.',
];
while (!h.id && !h.closed) await sleep(100);
// Run 3: 3 long utterances (run 1–2 used 7 short ones: about 10 one-word backchannels alone are ~4 s of 26.6 s, ~13 %).
const long = [parts.slice(0, 3).join(' '), parts.slice(3, 5).join(' '), parts.slice(5).join(' ')];
for (const p of long) { await h.say(tts(p, 'David')); await sleep(900 + Math.random() * 600); }
const before = h.outT.length;
await sleep(9000); // long pause: the listener may ask one short question
const afterPause = h.outT.slice(before).map((d) => d.delta).join('').trim();
await h.say(tts('Yes. I think the hard part is asking people for help. That is it for today.', 'David'));
await sleep(4000);
h.close('walk done');
const r = await endSession(run, h, { notes: 'p07 test: listener journal (Claude filing usage not counted)' });
const rec = new URL('walk/recording.wav', run.dir);
const share = existsSync(rec) ? talkShare(readFileSync(rec)) : null;
const transcript = h.text('inT');
const date = new Date().toISOString().slice(0, 10);
const filed = await fileNotes(transcript, date);
const mail = emailBody({ date, transcript, made: filed.made, share });
writeFileSync(new URL('email-body.html', run.dir), mail.html);
writeFileSync(new URL('report.json', run.dir), JSON.stringify({ share, model_said: h.text('outT'), after_long_pause: afterPause, filed, subject: mail.subject }, null, 1));
console.log('MODEL SAID:', h.text('outT'));
console.log('after the long pause:', afterPause || '(nothing)');
console.log('talk share:', JSON.stringify(share));
console.log('filed:', filed.code, Math.round(filed.ms / 1000), 's', filed.made, '\n', filed.result.slice(0, 300));
console.log('email body:', new URL('email-body.html', run.dir).pathname, '(not sent)');
console.log(share && share.model_share < 0.1 && filed.made.length > 0 ? 'PASS' : 'FAIL', r.billed_seconds, 's $' + r.cost_usd, '| notes dir', NOTES_DIR);
process.exit(0);
