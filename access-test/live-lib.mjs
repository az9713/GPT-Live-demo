// Shared runner for the 10 projects (p01 … p10). One place for: the $12 budget guard, the Windows TTS
// caller voice, a clock-paced WebSocket session (new or fork), and the per-session receipt.
// A project backend is written once as attach(handle); `handle` is the same shape for the WS test
// (liveWS) and for the browser path (sideband in serve.mjs): handle.on(fn), handle.send(e), handle.inT/outT.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { LiveWS } from 'openai/resources/live/ws';
import { ForksWS } from 'openai/resources/live/forks/ws';
import { loadKey, newRun, slim, wav, downloadRecording, finish, RATE_ACTIVE } from './receipts.mjs';
export { loadKey, newRun, slim, wav, downloadRecording, finish, RATE_ACTIVE, OpenAI };

export const CAP_USD = 12.0;
const LEDGER = new URL('../runs/ledger.csv', import.meta.url);

export function csvRow(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === ',') { out.push(cur); cur = ''; } else if (c === '"') q = true; else cur += c;
  }
  out.push(cur);
  return out;
}

// Sum of the cost_usd column. "<=0.0167" counts as 0.0167 (worst case).
export function ledgerTotal() {
  let t = 0;
  for (const l of readFileSync(LEDGER, 'utf8').trim().split(/\r?\n/).slice(1)) {
    const m = csvRow(l)[5]?.match(/[\d.]+/);
    if (m) t += +m[0];
  }
  return +t.toFixed(4);
}

// Refuse a run whose worst case would pass the cap. worst = sessions × cap seconds × rate (+ extras).
export function guard(worstUsd, label) {
  const spent = ledgerTotal();
  if (spent + worstUsd > CAP_USD) throw new Error(`BUDGET: ${label} worst case $${worstUsd.toFixed(4)} + spent $${spent} > cap $${CAP_USD}`);
  console.log(`budget: spent $${spent}, this run worst case $${worstUsd.toFixed(4)}, cap $${CAP_USD}`);
  return spent;
}

// Crash path: a session that started but never reached endSession() still gets a ledger line,
// with its wall-clock seconds as the worst-case bill.
const openSessions = new Map();
process.on('exit', () => {
  for (const [id, o] of openSessions) {
    const secs = Math.ceil((Date.now() - o.t0) / 1000);
    appendFileSync(LEDGER, [`${o.run.stamp}-${o.run.name}`, id, 'gpt-live-1.1', 'websocket', secs, +(secs * RATE_ACTIVE).toFixed(4), 'none', '', 'CRASH: process exited before session.closed; seconds = wall clock'].map((v) => `"${v}"`).join(',') + '\n');
  }
});

// ---------- caller voice: Windows System.Speech, 24 kHz mono PCM16, cached ----------
const TTS_DIR = new URL('./tts-cache/', import.meta.url);
export function pcmFromWav(buf) {
  for (let i = 12; i < buf.length;) {
    const id = buf.toString('ascii', i, i + 4), n = buf.readUInt32LE(i + 4);
    if (id === 'data') return buf.subarray(i + 8, i + 8 + n);
    i += 8 + n + (n & 1);
  }
  throw new Error('no data chunk');
}
export function tts(text, voice = 'Zira', rate = 0) {
  mkdirSync(TTS_DIR, { recursive: true });
  const f = new URL(createHash('sha1').update(`${voice}|${rate}|${text}`).digest('hex').slice(0, 16) + '.wav', TTS_DIR);
  if (!existsSync(f)) {
    // Text goes in through an env var, never into the command string.
    const ps = `Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SelectVoice('Microsoft ${voice === 'David' ? 'David' : 'Zira'} Desktop'); $s.Rate=${+rate | 0}; $f=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile($env:TTS_OUT,$f); $s.Speak($env:TTS_TEXT); $s.Dispose()`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { env: { ...process.env, TTS_OUT: fileURLToPath(f), TTS_TEXT: text } });
  }
  return pcmFromWav(readFileSync(f));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHUNK = 4800; // 100 ms of PCM16 at 24 kHz
const SILENCE = Buffer.alloc(CHUNK);

// ---------- one WebSocket session (new, or a fork of a stored session) ----------
// Audio is paced by the wall clock: chunk n goes out at t0 + n × 100 ms, so input time = real time.
export function liveWS({ run, session, fork, capS = 60, tag = 'main' }) {
  const client = new OpenAI({ maxRetries: 0 });
  const rt = fork ? new ForksWS(client, { session_id: fork }) : new LiveWS(client);
  rt.on('error', (err) => run.log({ tag, local: 'ws error', detail: err.message }));
  const listeners = [];
  const h = {
    id: '', tag, billed: null, reason: '', inT: [], outT: [], out: [], sent: [], t0: 0, lastOutAt: 0, outStartedAt: 0,
    on: (fn) => listeners.push(fn),
    send: (e) => { try { rt.send(e); run.log({ ms: Date.now() - h.t0, tag, sent: slim(e) }); } catch (err) { run.log({ tag, local: 'send failed', err: err.message }); } },
    text: (side) => h[side].map((d) => d.delta).join('').trim(),
  };
  const speak = [];
  let sentChunks = 0, pump = null, closing = false, feedBuf = Buffer.alloc(0);
  h.feed = (pcm) => { feedBuf = Buffer.concat([feedBuf, pcm]); };
  h.say = (pcm, label = '') => new Promise((resolve) => { run.log({ ms: Date.now() - h.t0, tag, local: 'caller says', label }); speak.push({ buf: pcm, pos: 0, resolve }); });
  // Wait until the model has spoken after now and then stayed quiet for quietMs (or maxMs passes).
  // on: 'text' uses the output transcript instead of output audio (#9: audio deltas kept arriving after speech ended).
  h.waitReply = async ({ quietMs = 1500, maxMs = 20000, on = 'audio' } = {}) => {
    const start = Date.now();
    while (Date.now() - start < maxMs && !h.closed) {
      const last = on === 'text' ? h.lastOutTAt : h.lastOutAt;
      if (last > start && Date.now() - last > quietMs) return true;
      await sleep(100);
    }
    return false;
  };
  h.close = (why) => {
    if (closing) return; closing = true;
    run.log({ ms: Date.now() - h.t0, tag, local: 'closing', why });
    try { rt.send({ type: 'session.close' }); } catch {}
    setTimeout(() => rt.close({ code: 1000, reason: 'done' }), 6000);
  };
  const cap = setTimeout(() => h.close(`${capS} s cap`), capS * 1000 + 3000);

  h.done = (async () => {
    for await (const m of rt.stream()) {
      if (m.type === 'open') {
        rt.send({ type: 'session.start', session });
        run.log({ tag, local: 'session.start sent', fork: fork ?? null, session: fork ? session : { ...session, instructions: (session.instructions ?? '').slice(0, 200) } });
      } else if (m.type === 'message') {
        const e = m.message;
        if (e.type === 'session.output_audio.delta') {
          h.out.push(Buffer.from(e.delta, 'base64'));
          if (!h.outStartedAt) h.outStartedAt = Date.now();
          h.lastOutAt = Date.now();
        } else run.log({ ms: h.t0 ? Date.now() - h.t0 : 0, tag, event: slim(e) });
        if (e.type === 'session.started') {
          h.id = e.session.id; h.t0 = Date.now();
          openSessions.set(h.id, { run, t0: h.t0 });
          pump = setInterval(() => {
            const due = Math.floor((Date.now() - h.t0) / 100);
            while (!closing && sentChunks < due) {
              let chunk = SILENCE;
              if (speak.length) {
                const sp = speak[0];
                chunk = sp.buf.subarray(sp.pos, sp.pos + CHUNK); sp.pos += CHUNK;
                if (chunk.length < CHUNK) chunk = Buffer.concat([chunk, Buffer.alloc(CHUNK - chunk.length)]);
                if (sp.pos >= sp.buf.length) { speak.shift(); sp.resolve(); }
              }
              if (feedBuf.length) { // audio from another session (#3, #8): mixed in at real time
                const f = feedBuf.subarray(0, CHUNK); feedBuf = feedBuf.subarray(f.length);
                const m = Buffer.from(chunk);
                for (let i = 0; i + 1 < f.length; i += 2) m.writeInt16LE(Math.max(-32768, Math.min(32767, m.readInt16LE(i) + f.readInt16LE(i))), i);
                chunk = m;
              }
              h.sent.push(chunk); sentChunks++;
              try { rt.send({ type: 'session.input_audio.append', audio: chunk.toString('base64') }); } catch {}
            }
          }, 20);
        }
        if (e.type === 'session.input_transcript.delta') h.inT.push({ ...e, at: Date.now() - h.t0 });
        if (e.type === 'session.output_transcript.delta') { h.outT.push({ ...e, at: Date.now() - h.t0 }); h.lastOutTAt = Date.now(); }
        for (const fn of listeners) { try { await fn(e, h); } catch (err) { run.log({ tag, local: 'handler error', err: err.stack }); } }
        if (e.type === 'session.closed') { h.billed = e.usage?.seconds ?? null; h.reason = e.reason; break; }
      } else if (m.type === 'error' || m.type === 'close') {
        run.log({ tag, local: m.type, detail: m.error?.message ?? `${m.code} ${m.reason}` });
        if (m.type === 'close' || !h.id) break;
      }
    }
    h.closed = true; closing = true;
    clearInterval(pump); clearTimeout(cap);
    for (const sp of speak.splice(0)) sp.resolve(); // a script waiting on say() goes on after a cap close
    try { rt.close({ code: 1000, reason: 'done' }); } catch {}
    return h;
  })();
  return h;
}

// Write the session's local audio, fetch the stored stereo recording, and write the receipt + ledger line.
export async function endSession(run, h, { notes = '', extra_usd = 0, store = true } = {}) {
  await h.done;
  const dir = new URL(`${h.tag}/`, run.dir);
  mkdirSync(dir, { recursive: true });
  if (h.out.length) writeFileSync(new URL('output.wav', dir), wav(Buffer.concat(h.out)));
  if (h.sent.length) writeFileSync(new URL('input.wav', dir), wav(Buffer.concat(h.sent)));
  const recording = h.id && store ? await downloadRecording(h.id, dir) : 'none (store false or no session)';
  writeFileSync(new URL('transcript.json', dir), JSON.stringify({ in: h.inT.map(({ delta, start_ms, end_ms, at }) => ({ delta, start_ms, end_ms, at })), out: h.outT.map(({ delta, start_ms, end_ms, at }) => ({ delta, start_ms, end_ms, at })) }, null, 1));
  const billed = h.billed ?? Math.ceil(((h.closedAt ?? Date.now()) - h.t0) / 1000);
  const r = finish({ ...run, dir, name: `${run.name}/${h.tag}` }, {
    session_id: h.id, model: 'gpt-live-1.1', transport: 'websocket', billed_seconds: billed, extra_usd,
    close_reason: h.reason || 'no session.closed (billed = wall clock, worst case)', recording,
    transcript: `USER: ${h.text('inT')} || MODEL: ${h.text('outT')}`, notes,
  });
  openSessions.delete(h.id);
  return r;
}

// Stereo WAV (left = user, right = model) → per-channel speech segments (20 ms frames, RMS gate).
export function segments(stereoWav, { gate = 500, minGapMs = 300 } = {}) {
  const pcm = pcmFromWav(stereoWav), frames = 480, res = [[], []];
  for (let ch = 0; ch < 2; ch++) {
    let on = null, lastOn = -1;
    for (let f = 0; f * frames * 4 < pcm.length; f++) {
      let s = 0, n = 0;
      for (let i = f * frames; i < (f + 1) * frames && i * 4 + ch * 2 + 2 <= pcm.length; i++) { const v = pcm.readInt16LE(i * 4 + ch * 2); s += v * v; n++; }
      const loud = n && Math.sqrt(s / n) > gate, t = f * 20;
      if (loud) { if (on === null) on = t; lastOn = t + 20; }
      else if (on !== null && t - lastOn >= minGapMs) { res[ch].push([on, lastOn]); on = null; }
    }
    if (on !== null) res[ch].push([on, lastOn]);
  }
  return { user: res[0], model: res[1], durationMs: Math.round(pcm.length / 4 / 24) };
}

// Delegation defaults to client mode, so a session with no backend can delegate and then wait in silence
// (seen in the p01 test: "Let me think about that" followed by 18 s of silence). This answers every delegation.
export const NO_BACKEND = 'You have no backend, tools or helpers. Never delegate. Decide yourself and answer at once.';
export function noBackend(h) {
  h.on((e) => {
    if (e.type === 'session.delegation.created') h.send({ type: 'session.thinking.append', delegation_id: e.delegation.id, content: 'No backend is connected. Decide yourself and answer the user now, in your role.' });
  });
}
