// #10 runner around the cookbook WALK harness (not a new harness). It adds what the harness does not do here:
// the $12 budget guard and a ledger line per scenario.
// node run.mjs <label> [walk-eval flags…]   e.g.  node run.mjs responses --assistant responses --example restaurant_018
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKey, guard, newRun, finish, RATE_ACTIVE } from '../access-test/live-lib.mjs';
const [label, ...flags] = process.argv.slice(2);
const offline = flags.includes('--offline');
const data = JSON.parse(readFileSync(new URL('./data/scenarios.json', import.meta.url), 'utf8'));
const n = flags.includes('--example') ? 1 : data.scenarios.length;
if (!offline) { loadKey(); guard(n * 60 * RATE_ACTIVE, `p10 ${label}`); }
const resultsRoot = new URL(`./results/${label}/`, import.meta.url);
mkdirSync(resultsRoot, { recursive: true });
const harness = new URL('./cookbook/examples/audio/duplex_voice_agent_evaluation/', import.meta.url);
const res = spawnSync('uv', ['run', 'walk-eval', '--data', fileURLToPath(new URL('./data/scenarios.json', import.meta.url)), '--results-dir', fileURLToPath(resultsRoot), '--model', 'gpt-live-1.1', ...flags], {
  cwd: fileURLToPath(harness), stdio: 'inherit', shell: false,
  env: { ...process.env, GPT_LIVE_EVALS_ENV_FILE: fileURLToPath(new URL('./harness.env', import.meta.url)) },
});
const dirs = readdirSync(resultsRoot).filter((d) => existsSync(new URL(`${d}/results.json`, resultsRoot))).sort();
const latest = dirs.at(-1);
if (!latest) { console.log('no results.json; harness exit', res.status); process.exit(1); }
const out = JSON.parse(readFileSync(new URL(`${latest}/results.json`, resultsRoot), 'utf8'));
console.log('summary', JSON.stringify(out.summary), 'dir', latest);
if (offline) process.exit(0);
const run = newRun(`p10-${label}`);
for (const r of out.results) {
  // Billed seconds: session.closed usage.seconds from the harness event log if present, else the frontend audio duration.
  let billed = null;
  try {
    for (const line of readFileSync(new URL(`${latest}/events/${r.scenario_id}.jsonl`, resultsRoot), 'utf8').split('\n')) {
      const m = line.match(/"type":\s*"session\.closed".*?"seconds":\s*(\d+)/); if (m) billed = +m[1];
    }
  } catch {}
  const fe = r.metrics?.consumption?.frontend?.audio_duration_ms;
  const be = r.metrics?.consumption?.backend ?? {};
  const extra = ((be.input?.total_tokens ?? 0) * 1 + (be.output?.total_tokens ?? 0) * 5) / 1e6; // gpt-5.6-terra rate assumed $1/$5 per 1M (not verified)
  const dir = new URL(`${r.scenario_id}/`, run.dir); mkdirSync(dir, { recursive: true });
  finish({ ...run, dir, name: `${run.name}/${r.scenario_id}` }, {
    session_id: 'see harness events', model: 'gpt-live-1.1', transport: 'websocket (cookbook WALK harness)',
    billed_seconds: billed ?? Math.ceil((fe ?? 60000) / 1000), extra_usd: +extra.toFixed(6), recording: `${latest}/audio/${r.scenario_id}`,
    transcript: '', notes: `p10 ${label}; status ${r.status}; billed ${billed != null ? 'from session.closed' : 'from frontend audio_duration_ms (estimate)'}; judge-model tokens not counted`,
  });
}
console.log('ledger lines written:', out.results.length);
