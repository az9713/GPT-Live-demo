// #3 probe: (1) can this key create prompt voices, (2) do 2 sessions with custom voices run at the same time,
// (3) does a WebSocket session accept idle_timeout_s / wake_policy (standby fields documented for WebRTC)?
import { loadKey, newRun, guard, liveWS, endSession, sleep, RATE_ACTIVE, NO_BACKEND } from '../access-test/live-lib.mjs';
import { ensureVoices, CAST } from './voices.mjs';
loadKey(); guard(2 * 30 * RATE_ACTIVE, 'p03 probe');
const ids = await ensureVoices();
console.log('voices', ids);
const run = newRun('p03-probe');
const mk = (k, extra = {}) => liveWS({ run, tag: k, capS: 20, session: { model: 'gpt-live-1.1', store: true, audio: { output: { voice: { id: ids[k] } } }, instructions: `You are ${CAST[k].name}, a character in a radio drama. Voice: ${CAST[k].prompt} ${NO_BACKEND}`, ...extra } });
// Found 2026-12-06: idle_timeout_s on a WebSocket session is rejected: "idle_timeout_s requires a session with wake policy support." (standby = WebRTC only)
const a = mk('ray');
const b = mk('lena');
while ((!a.id && !a.closed) || (!b.id && !b.closed)) await sleep(100);
console.log('both started:', a.id, b.id, 'closed early?', a.closed, b.closed);
a.send({ type: 'session.commentary.append', delegation_id: null, content: 'Say, in character: "You are listening to the late shift. Lines are open."' });
b.send({ type: 'session.commentary.append', delegation_id: null, content: 'Say, in character: "Hi Ray, it is Lena, I drive the night bus."' });
await Promise.all([a.waitReply({ maxMs: 12000 }), b.waitReply({ maxMs: 12000 })]);
a.close('probe'); b.close('probe');
for (const h of [a, b]) { const r = await endSession(run, h, { notes: 'p03 probe custom voice' }); console.log(h.tag, r.billed_seconds, 's', r.transcript, '| reason', r.close_reason); }
process.exit(0);
