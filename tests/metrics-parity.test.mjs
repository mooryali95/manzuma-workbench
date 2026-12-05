/* v6.75 (DM-01 / DM-02): تعريف واحد للصحة والتأخر — المجالس والمدار والموجز تعطي العدد نفسه للنطاق نفسه. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { delayBand, delayRollup, scopeHealth, itemHealth, phasesLateOf, DELAY } from '../js/metrics.js';
import { isLate, planBand, toInitiative } from '../js/orbit-model.js';
import { itemHealth as hmItemHealth, phasesLateOf as hmPhasesLateOf } from '../js/health-model.js';
import { buildBrief } from '../js/brief-model.js';
import { finalStage } from '../js/orbit-config.js';

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');
const LAST = finalStage();
const NOW = Date.parse('2026-12-01T09:00:00Z');
const w = (o) => ({ id: o.id, name: o.id, stage: 'execute', days: 1, decision: null, estimated: false, raw: {}, council: { id: 'c1', name_ar: 'م' }, ...o });

/* نطاق يغطي كل الحالات: حرجة متأخرة، المخطِّط أعلن متأخراً، مرحلة يدوية متأخرة بلا خطة، معرّض، موقوف، مؤرشف، مكتمل، بلا خطة */
const ITEMS = [
  w({ id: 'crit', planId: 'p1', criticalLate: 2 }),
  w({ id: 'given', planId: 'p2', planHealth: 'late' }),
  w({ id: 'phase', phasesLate: true }),
  w({ id: 'risk', planId: 'p3', planHealth: 'at_risk' }),
  w({ id: 'paused', planId: 'p4', criticalLate: 1, paused: true }),
  w({ id: 'arch', planId: 'p5', planHealth: 'late', archived: true }),
  w({ id: 'done', planId: 'p6', criticalLate: 1, stage: LAST }),
  w({ id: 'none' })
];
const EXPECTED_LATE = ['crit', 'given', 'phase'];

test('metrics.js نسخة حرفية في _shared (الموجز في الخادم يستعمل الوحدة نفسها)', () => {
  assert.equal(read('js/metrics.js'), read('supabase/functions/_shared/metrics.js'));
  assert.equal(read('js/orbit-model.js'), read('supabase/functions/_shared/orbit-model.js'));
  assert.equal(read('js/brief-model.js'), read('supabase/functions/_shared/brief-model.js'));
});

test('delayBand: جدول الحالات', () => {
  assert.equal(delayBand({}), DELAY.noplan);
  assert.equal(delayBand({ phasesLate: true }), DELAY.late);
  assert.equal(delayBand({ hasPlan: true, criticalLate: 1 }), DELAY.late);
  assert.equal(delayBand({ hasPlan: true, planHealth: 'late' }), DELAY.late);
  assert.equal(delayBand({ hasPlan: true, planHealth: 'at_risk' }), DELAY.at_risk);
  assert.equal(delayBand({ hasPlan: true }), DELAY.on_track);
  assert.equal(delayBand({ hasPlan: true, criticalLate: 3, paused: true }), DELAY.paused);
});

test('التكافؤ: المدار والموجز والمجالس يعدّون المتأخر نفسه', () => {
  const roll = delayRollup(ITEMS, { finalStage: LAST });
  /* المدار: عدّاد المتأخر على المفتوح (isLate) */
  const orbit = ITEMS.filter(i => i.stage !== LAST && !i.archived && isLate(i)).map(i => i.id);
  /* الموجز: «المتأخر عن خطته» */
  const brief = buildBrief({ m: { items: ITEMS, decisions: [] }, now: NOW }).stalled.map(i => i.id).sort();
  /* المجالس: st.late = delayRollup(its) وصحة البطاقة scopeHealth */
  assert.deepEqual(orbit, EXPECTED_LATE);
  assert.deepEqual(brief, [...EXPECTED_LATE].sort());
  assert.equal(roll.late, EXPECTED_LATE.length);
  assert.equal(buildBrief({ m: { items: ITEMS, decisions: [] }, now: NOW }).counts.stalled, roll.late);
  assert.deepEqual(scopeHealth({ late: roll.late, tracked: roll.tracked }), { key: 'warn', label: 'تحت المراقبة' });
  assert.equal(planBand(ITEMS.find(i => i.id === 'paused')), 'normal');
  assert.equal(planBand(ITEMS.find(i => i.id === 'risk')), 'medium');
});

test('المرحلة اليدوية المتأخرة تُحتسب في المدار كما في health-model', () => {
  const phases = [{ status: 'in_progress', end_date: '2026-11-01' }];
  const it = toInitiative({ id: 'x', name: 'x' }, { tb: 'projects', sector: 's', council: {}, phases }, NOW);
  assert.equal(it.phasesLate, true);
  assert.equal(isLate(it), true);
  assert.equal(hmItemHealth({ hasPhases: true, phasesLate: true }), 'late');
  assert.equal(hmPhasesLateOf, phasesLateOf);
});

test('health-model يفوّض إلى metrics.js (لا تعريف ثانٍ)', () => {
  for (const inp of [{}, { hasPlan: true, planned: 60, actual: 40 }, { hasPlan: true, planned: 50, actual: 44 }, { hasPlan: true, lateTasks: 2, criticalLate: 0 }])
    assert.equal(hmItemHealth(inp, {}), itemHealth(inp, {}));
  const src = read('js/health-model.js') + read('js/orbit-model.js') + read('js/views/councils.js');
  assert.doesNotMatch(src, /p\.end_date < t\b|function health\(st\)|it\.planHealth === 'late'/, 'تعريف تأخر محلي عاد خارج metrics.js');
});
