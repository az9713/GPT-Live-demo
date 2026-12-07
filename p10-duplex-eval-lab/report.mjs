// #10 report: one HTML table of p50 / p95 / p99 per setting, from the harness's own results.json files.
// Percentile = nearest rank. With n ≤ 10, p95 and p99 are the maximum; the page says so.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
const root = new URL('./results/', import.meta.url);
const pct = (xs, p) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)] : null; };
const metrics = {
  'Response latency (ms)': (r) => r.metrics?.audio?.response_latency_ms,
  'Silence while the backend works, max (ms)': (r) => r.metrics?.audio?.floor_hold_silence_ms?.maximum,
  'Speaking duration, total (ms)': (r) => r.metrics?.audio?.speaking_duration_ms?.cumulative,
  'Interruption rate': (r) => r.metrics?.audio?.interruption_rate,
};
const rows = [];
for (const label of readdirSync(root)) {
  for (const d of readdirSync(new URL(`${label}/`, root))) {
    const f = new URL(`${label}/${d}/results.json`, root);
    if (!d.startsWith('walk_live') || !existsSync(f)) continue;
    const j = JSON.parse(readFileSync(f, 'utf8'));
    rows.push({ label, dir: d, summary: j.summary, results: j.results });
  }
}
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const cell = (v) => (v == null ? '—' : Number.isInteger(v) ? v : (+v).toFixed(2));
let html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>#10 Duplex evaluation lab — results</title>
<style>body{background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,sans-serif;padding:24px;max-width:1100px}h1{color:#fb923c}h2{color:#2dd4bf}p{color:#cbd5e1}
table{border-collapse:collapse;margin:10px 0 24px;width:100%}td,th{border:1px solid #334155;padding:6px 8px;text-align:right}th{background:#1e293b;color:#e2e8f0}td:first-child,th:first-child{text-align:left}.m{color:#94a3b8}</style></head><body>
<h1>#10 Duplex evaluation lab — results</h1>
<p>Harness: OpenAI cookbook <code>examples/audio/duplex_voice_agent_evaluation</code>, WALK module (recorded single-turn), unchanged. Model gpt-live-1.1. Caller audio: 10 turns made with Windows TTS (see <code>data/scenarios.json</code>). The numbers are measured by the harness from the audio and the event log; the model does not grade itself.</p>
<p class="m">Percentile = nearest rank. n = the number of turns with a value. With n ≤ 10, p95 and p99 equal the maximum, so they are not yet a real tail. "—" = no value (for example, the turn timed out, or no backend work happened).</p>`;
for (const r of rows) {
  html += `<h2>Setting: ${esc(r.label)} <span class="m">(${esc(r.dir)})</span></h2><p>Passed ${r.summary.passed} of ${r.summary.total}; infrastructure errors ${r.summary.infrastructure_errors}.</p><table><tr><th>Metric</th><th>n</th><th>p50</th><th>p95</th><th>p99</th></tr>`;
  for (const [name, f] of Object.entries(metrics)) { const xs = r.results.map(f).filter((x) => x != null); html += `<tr><td>${name}</td><td>${xs.length}</td><td>${cell(pct(xs, 50))}</td><td>${cell(pct(xs, 95))}</td><td>${cell(pct(xs, 99))}</td></tr>`; }
  html += `</table><table><tr><th>Turn</th><th>Status</th><th>Latency ms</th><th>Max backend silence ms</th><th>Speaking ms</th></tr>`;
  for (const x of r.results) html += `<tr><td>${esc(x.scenario_id)}</td><td>${esc(x.status)}${x.error ? ' — ' + esc(x.error.stage) : ''}</td><td>${cell(x.metrics?.audio?.response_latency_ms)}</td><td>${cell(x.metrics?.audio?.floor_hold_silence_ms?.maximum)}</td><td>${cell(x.metrics?.audio?.speaking_duration_ms?.cumulative)}</td></tr>`;
  html += '</table>';
}
html += `<h2>Not done yet</h2><p>Step 6 of the plan (rerun 5 turns on a second day) and the other settings (WebRTC vs WebSocket, standby wake, short vs long instructions, backchannel text) are not run. The commands are in <code>HOW-TO-TEST</code>. The full plan (200 turns) costs about $10 and does not fit the $12 test cap together with the other 9 projects.</p></body></html>`;
writeFileSync(new URL('./report.html', import.meta.url), html);
console.log('report.html written;', rows.map((r) => `${r.label}: ${r.summary.passed}/${r.summary.total}`).join(', '));
