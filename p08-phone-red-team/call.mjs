// #8 outbound call (Decision 3): Twilio TRIAL calls your verified phone; when you answer (and press a key for the
// trial message), Twilio fetches /twiml, which dials OpenAI over SIP. Needs no Twilio number: From = verified caller ID.
// NOT run by Claude. Reads the SID and token from ../twilio_sid.txt and never prints them.
//   node call.mjs --to +1… --from +1… --twiml "https://….trycloudflare.com/twiml?t=<token>"            (dry run)
//   node call.mjs --to +1… --from +1… --twiml "…" --yes                                                (places the call)
import { readFileSync } from 'node:fs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const to = arg('--to'), from = arg('--from'), twiml = arg('--twiml'), yes = process.argv.includes('--yes');
const lines = readFileSync(new URL('../twilio_sid.txt', import.meta.url), 'utf8').split(/\r?\n/).map((l) => l.trim());
const sid = lines.find((l) => /^AC[0-9a-f]{32}$/.test(l));
const tokenAt = lines.findIndex((l) => /^auth/i.test(l)); // the token is the first 32-hex line after the "Auth…" label
const token = lines.slice(tokenAt + 1).find((l) => /^[0-9a-f]{32}$/.test(l));
const okNum = (n) => /^\+[1-9]\d{7,14}$/.test(n ?? '');
console.log(`account SID found: ${!!sid} | auth token found: ${tokenAt >= 0 && !!token} | to ok: ${okNum(to)} | from ok: ${okNum(from)} | twiml https: ${/^https:\/\/.+\/twiml\?t=\w+/.test(twiml ?? '')}`);
if (!sid || !token || !okNum(to) || !okNum(from) || !/^https:/.test(twiml ?? '')) process.exit(1);
if (!yes) { console.log('Dry run. Add --yes to place the call.'); process.exit(0); }
const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
  method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ To: to, From: from, Url: twiml, Method: 'POST' }),
});
const j = await r.json();
console.log(r.status, r.ok ? `call ${j.sid} status ${j.status}` : `error ${j.code}: ${j.message}`);
