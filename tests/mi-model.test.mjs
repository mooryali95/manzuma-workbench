import test from 'node:test';
import assert from 'node:assert/strict';
import { miParams, miQuery, miEntities, miBadge, defaultEntity, filterMi, miCounts, pending, withApplied, taskFromAction, meetingEntries, latestForCouncil, GENERAL } from '../js/mi-model.js';
import { TASK_SOURCES, taskSource } from '../js/tasks-model.js';
import { taskPredicate } from '../js/filter-model.js';

const FULL = {
  orgs: [{ id: 'org_m', name_ar: 'منظومة', name_en: 'Manzoma', is_active: true, sort_order: 1 }, { id: 'org_c', name_ar: 'CMO', is_active: true, sort_order: 2 }],
  councils: [{ id: 'c1', org_id: 'org_m' }], portfolios: [{ id: 'p1', council_id: 'c1' }],
  concepts: [{ id: 'cn1', portfolio_id: 'p1' }],
  projects: [{ id: 'w1', name: 'بناء الأهلية', parent_id: 'cn1' }, { id: 'w2', name: 'مؤرشف', parent_id: 'cn1', status: 'archived' }]
};
test('الفلاتر في الرابط ذهاباً وإياباً، والحالة الافتراضية «جديد»', () => {
  const f = miParams({ mq: 'نمو', me: 'org_m,general', ms: 'imported', mf: '2026-12-01' });
  assert.deepEqual(f, { q: 'نمو', entities: ['org_m', 'general'], state: 'imported', from: '2026-12-01', to: '' });
  assert.deepEqual(miParams(miQuery(f)), f);
  assert.equal(miParams({ ms: 'x' }).state, 'new');
  assert.deepEqual(miQuery(miParams({})), {});
});
test('الكيانات المرسلة: المعرّف مفتاحاً، والأسماء البديلة، والأعمال الحية فقط، و«عام» أخيراً', () => {
  const e = miEntities(FULL);
  assert.deepEqual(e.map(x => x.key), ['org_m', 'org_c', GENERAL]);
  assert.deepEqual(e[0].aliases, ['Manzoma']);
  assert.deepEqual(e[0].keywords, ['بناء الأهلية']);
});
test('الشارة بعتبات الثقة', () => {
  assert.equal(miBadge({ suggested_entity: { key: 'org_m', confidence: 1 } }, FULL).label, 'منظومة');
  assert.equal(miBadge({ suggested_entity: { key: 'org_m', confidence: 0.7 } }, FULL).label, 'منظومة · مقترح');
  assert.equal(miBadge({ suggested_entity: { key: 'org_m', confidence: 0.4 } }, FULL).kind, 'untagged');
  assert.equal(miBadge({}, FULL).label, 'بلا تصنيف');
  assert.equal(defaultEntity({ suggested_entity: { key: 'org_x', confidence: 1 } }, FULL), '');
  assert.equal(defaultEntity({ suggested_entity: { key: 'org_c', confidence: 0.6 } }, FULL), 'org_c');
});
test('التصفية والعدّ', () => {
  const rows = [
    { id: 'a', state: 'new', title: 'ورشة النمو', started_at: '2026-12-01', suggested_entity: { key: 'org_m', confidence: 0.9 } },
    { id: 'b', state: 'new', title: 'اجتماع', started_at: '2026-12-05' },
    { id: 'c', state: 'imported', title: 'مجلس', entity_key: 'org_c', started_at: '2026-12-03' },
    { id: 'd', state: 'ignored', title: 'x' }];
  assert.deepEqual(miCounts(rows), { new: 2, imported: 1, ignored: 1 });
  assert.deepEqual(filterMi(rows, { state: 'new', q: 'النمو' }, FULL).map(r => r.id), ['a']);
  assert.deepEqual(filterMi(rows, { state: 'new', entities: ['org_m'] }, FULL).map(r => r.id), ['a']);
  assert.deepEqual(filterMi(rows, { state: 'new', from: '2026-12-02' }, FULL).map(r => r.id), ['b']);
  assert.deepEqual(filterMi(rows, { state: 'imported', entities: ['org_c'] }, FULL).map(r => r.id), ['c']);
});
test('المقترحات والمعتمد منها، والتكليف مهمةً', () => {
  const row = { id: 'm', title: 'ورشة', decisions: [{ text: 'أ' }, { text: 'ب' }], actions: [{ text: 'ت', owner: 'سارة', due: '2026-12-20' }], applied: { d: { 1: 'dc9' } } };
  const p = pending(row);
  assert.equal(p.decisions[0].done, null); assert.equal(p.decisions[1].done, 'dc9');
  assert.deepEqual(withApplied(row.applied, 'a', 0, 't1'), { d: { 1: 'dc9' }, a: { 0: 't1' } });
  assert.deepEqual(withApplied({ a: { 0: 't1' } }, 'a', 0, null), { d: {}, a: {} });
  const t = taskFromAction(row, row.actions[0], 'w1');
  assert.equal(t.link_id, 'w1'); assert.equal(t.assignee, 'سارة'); assert.equal(t.due_date, '2026-12-20');
  assert.equal(taskFromAction(row, { text: 'x', due: 'غداً' }).due_date, null);
  /* قيد v6_10 يقبل manual/siri/photo وحدها؛ والأصل يبقى في السجل فيُقرأ منه */
  assert.ok(TASK_SOURCES.includes(t.source)); assert.equal(taskSource(t), 'mi');
  assert.equal(taskSource({ source: 'mi' }), 'mi', 'الصف الأقدم'); assert.equal(taskSource({ source: 'manual', history: [{ text: 'ورشة', workshop: 'w' }] }), 'workshop');
  assert.equal(taskSource({ source: 'siri', history: [{ text: 'نُقلت' }] }), 'siri'); assert.equal(taskSource({}), 'manual');
  assert.equal(taskPredicate({ q: '', sets: { source: ['mi'] }, flags: {} })(t), true, 'فلتر المصدر');
});
test('المكتبة: المستورد وحده، والشريحة: الأحدث للمجلس', () => {
  const rows = [{ id: 'a', state: 'imported', entity_key: 'org_m', council_id: 'c1', started_at: '2026-12-01', title: 'أ' },
    { id: 'b', state: 'imported', entity_key: GENERAL, council_id: 'c1', started_at: '2026-12-04', title: 'ب' }, { id: 'c', state: 'new', council_id: 'c1' }];
  const e = meetingEntries({ ...FULL, mi_meetings: rows });
  assert.deepEqual(e.map(x => x.id), ['a', 'b']);
  assert.equal(e[0].orgName, 'منظومة'); assert.equal(e[1].orgId, '__none'); assert.ok(e[0].readOnly);
  assert.equal(latestForCouncil(rows, 'c1').id, 'b');
  assert.equal(latestForCouncil(rows, 'c9'), null);
});
