// Step 1 access test, with receipts: one gpt-live-1.1 WebSocket session, store: true, one spoken greeting, close.
// ponytail: silence is streamed because a WebSocket session does not advance without input audio (found 2026-12-06).
import OpenAI from 'openai';
import { LiveWS } from 'openai/resources/live/ws';
import { loadKey, newRun, slim, wav, downloadRecording, finish } from './receipts.mjs';
import { writeFileSync } from 'node:fs';

loadKey();
const run = newRun('step1-ws-access');
const rt = new LiveWS(new OpenAI({ maxRetries: 0 }));
const t0 = Date.now();
let said = '', sessionId = '', billed = 0, reason = '', closing = false;
const out = [];
const close = (why) => {
  if (closing) return;
  closing = true;
  run.log({ local: 'closing', why });
  try { rt.send({ type: 'session.close' }); } catch {}
  setTimeout(() => rt.close({ code: 1000, reason: 'done' }), 4000);
};
setTimeout(() => close('25 s cap'), 25000);

for await (const m of rt.stream()) {
  if (m.type === 'open') {
    rt.send({
      type: 'session.start',
      session: {
        model: 'gpt-live-1.1',
        store: true,
        audio: { format: { type: 'audio/pcm', rate: 24000 } },
        instructions: 'You are a test. Say exactly one short greeting sentence, then stop.',
      },
    });
  } else if (m.type === 'message') {
    const e = m.message;
    run.log({ ms: Date.now() - t0, event: slim(e) });
    if (e.type === 'session.started') {
      sessionId = e.session.id;
      const silence = Buffer.alloc(4800).toString('base64'); // 100 ms PCM16 24 kHz
      const iv = setInterval(() => (closing ? clearInterval(iv) : rt.send({ type: 'session.input_audio.append', audio: silence })), 100);
      rt.send({ type: 'session.commentary.append', delegation_id: null, content: 'Tell the user: hello, this is a GPT-Live access test.' });
    }
    if (e.type === 'session.output_audio.delta') out.push(Buffer.from(e.delta, 'base64'));
    if (e.type === 'session.output_transcript.delta') {
      said += e.delta ?? '';
      if (/[.!?]\s*$/.test(said)) setTimeout(() => close('greeting received'), 2500);
    }
    if (e.type === 'session.closed') { billed = e.usage?.seconds ?? 0; reason = e.reason ?? ''; break; }
  } else if (m.type === 'error' || m.type === 'close') {
    run.log({ local: m.type, detail: m.error?.message ?? `${m.code} ${m.reason}` });
    break;
  }
}
rt.close({ code: 1000, reason: 'done' });
if (out.length) writeFileSync(new URL('output.wav', run.dir), wav(Buffer.concat(out)));
const recording = sessionId ? await downloadRecording(sessionId, run.dir) : 'no session';
const r = finish(run, {
  session_id: sessionId, model: 'gpt-live-1.1', transport: 'websocket', billed_seconds: billed,
  close_reason: reason, recording, local_output_audio: out.length ? 'output.wav' : 'none', transcript: said.trim(),
  notes: 'store: true; silence streamed as input; commentary.append asks for the greeting',
});
console.log(JSON.stringify(r, null, 2));
process.exit(0);
