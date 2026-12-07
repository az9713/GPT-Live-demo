// Receipts for every GPT-Live run: runs/<stamp>-<name>/{events.jsonl, output.wav, recording.wav, receipt.json} + runs/ledger.csv
import { mkdirSync, writeFileSync, appendFileSync, existsSync, readFileSync } from 'node:fs';
import OpenAI from 'openai';

const ROOT = new URL('../runs/', import.meta.url);
export const RATE_ACTIVE = 0.05 / 60; // $ per second, gpt-live-1.1 active (pricing page, 2026-12-06)

export function loadKey() {
  const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  process.env.OPENAI_API_KEY = env.match(/^OPENAI_API_KEY=["']?([^"'\r\n]+)/m)[1];
}

export function newRun(name) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = new URL(`${stamp}-${name}/`, ROOT);
  mkdirSync(dir, { recursive: true });
  const log = (e) => appendFileSync(new URL('events.jsonl', dir), JSON.stringify({ t: new Date().toISOString(), ...e }) + '\n');
  return { dir, stamp, name, log };
}

// Audio payloads are replaced by their byte count so the log stays readable.
export const slim = (e) => {
  const c = { ...e };
  for (const k of ['delta', 'audio']) if (typeof c[k] === 'string' && c[k].length > 200) c[k] = `<${Buffer.from(c[k], 'base64').length} bytes base64 audio>`;
  return c;
};

export function wav(pcm, rate = 24000, channels = 1) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// The stored recording is only ready after the session finalizes, so retry a few times.
export async function downloadRecording(sessionId, dir, tries = 6, file = 'recording.wav') {
  const client = new OpenAI({ maxRetries: 0 });
  for (let i = 0; i < tries; i++) {
    try {
      const res = await client.live.sessions.downloadRecording(sessionId);
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(new URL(file, dir), buf);
      return `${file} (${buf.length} bytes)`;
    } catch (err) {
      if (i === tries - 1) return `not downloaded: ${err.status ?? ''} ${err.message}`.trim();
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

export function finish(run, r) {
  const receipt = {
    run: `${run.stamp}-${run.name}`,
    ...r,
    // extra_usd: backend costs outside Live seconds (Responses tokens, web search, standby). Unknown prices go in notes.
    cost_usd: +(r.billed_seconds * RATE_ACTIVE + (r.extra_usd ?? 0)).toFixed(4),
    rate: '$0.05/min active, billed per second',
  };
  writeFileSync(new URL('receipt.json', run.dir), JSON.stringify(receipt, null, 2));
  const ledger = new URL('ledger.csv', ROOT);
  if (!existsSync(ledger)) writeFileSync(ledger, 'run,session_id,model,transport,billed_seconds,cost_usd,recording,transcript,notes\n');
  const q = (v) => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
  appendFileSync(ledger, [receipt.run, r.session_id, r.model, r.transport, r.billed_seconds, receipt.cost_usd, r.recording, r.transcript, r.notes].map(q).join(',') + '\n');
  return receipt;
}
