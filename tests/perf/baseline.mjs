/* تشغيل مستقل لكل عيّنة، بنفس تواريخ البيانات وبلا تسجيل أثر أثناء القياس.
   PERF_DIR=/tmp/manzuma node tests/perf/baseline.mjs */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.PERF_DIR;
if (!dir) throw Error('حدّد PERF_DIR لمجلد تقارير جديد');
mkdirSync(dir);
const script = fileURLToPath(new URL('./perf.smoke.mjs', import.meta.url));
const runs = [];
const time = String(Date.now());
const failed = [];
for (let i = 1; i <= 30; i++) {
  const report = join(dir, 'run-' + i + '.json');
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, PERF_TIME: time, PERF_REPORT: report, PERF_SLACK: '1', PERF_TRACE: '' } });
  if (result.error || result.signal) throw result.error || Error(result.signal);
  if (result.status !== 0) { failed.push(i); console.error(result.stderr); }
  const run = JSON.parse(readFileSync(report, 'utf8'));
  if (run.samples.length !== 6 || !run.samples.every(s => s.ready && Number.isFinite(s.action_ms) && Number.isFinite(s.content_ms))) {
    throw Error('لم تظهر كل الوجهات في التشغيل ' + i);
  }
  runs.push(run);
  console.log(i, run.samples.map(s => s.action_ms).join(' '));
}
const percentile = (values, pct) => values.sort((a, b) => a - b)[Math.ceil(values.length * pct / 100) - 1];
const { rows, browser, viewport, samples } = runs[0];
const routes = samples.map(({ hash, budget_ms }) => {
  const readings = runs.map(run => run.samples.find(s => s.hash === hash));
  const actions = readings.map(s => s.action_ms);
  return { hash, budget_ms, content_p75: percentile(readings.map(s => s.content_ms), 75),
    action_p50: percentile(actions, 50), action_p75: percentile(actions, 75), action_max: Math.max(...actions) };
});
const summary = { time: new Date(+time).toISOString(), rows, browser, viewport, count: runs.length, failed, routes };
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.table(routes);
if (failed.length) process.exitCode = 1;
