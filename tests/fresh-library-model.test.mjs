import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshPlan, freshSummary, freshOps, confirmFresh, freshBatchId, freshBatches, FRESH_WORD } from '../js/fresh-start-model.js';
import { libraryEntries, filterLibrary, groupLibrary, importPlan, importSummary, copyFields, excerpt } from '../js/library-model.js';

const full = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'CMO' }],
  councils: [{ id: 'c1', org_id: 'o1', name: 'مجلس تنفيذي' }, { id: 'c2', org_id: 'o2', name: 'مجلس تأسيسي' }],
  portfolios: [{ id: 'p1', council_id: 'c1', name: 'النمو' }, { id: 'p2', council_id: 'c2', name: 'التأسيس' }],
  concepts: [{ id: 'dl', portfolio_id: 'p1', is_default_line: true, name: 'عام' }, { id: 'k1', portfolio_id: 'p1', name: 'ورشة الأيتام', description: 'محاور الورشة\n\n- الأهلية\n- الشراكات' }],
  products: [],
  initiatives: [{ id: 'i1', parent_id: 'k1', name: 'بناء الأهلية', description: 'مبادرة لبناء أهلية الأيتام', entity_type: 'مبادرة' }],
  projects: [{ id: 'j1', parent_id: 'dl', portfolio_override_id: 'p1', name: 'منصة', parent_item_id: 'i1', plan_state: 'approved', status: 'active' },
    { id: 'j0', parent_id: 'dl', name: 'محذوف', deleted_at: '2026-01-01' }],
  project_phases: [{ id: 'ph1', item_id: 'j1', name_ar: 'تحليل', start_date: '2027-01-01', end_date: '2027-02-01', status: 'completed', progress: 100 },
    { id: 'ph2', item_id: 'j1', name_ar: 'إطلاق', is_milestone: true, start_date: '2027-03-01', status: 'not_started' }],
  tasks: [{ id: 't1', title: 'اتصل', link_level: 'item', link_id: 'j1', done: false }, { id: 't2', title: 'منجزة', link_level: 'item', link_id: 'i1', done: true }],
  risks: [{ id: 'r1', item_id: 'i1' }]
});

test('freshPlan: concepts (not default lines) and live works; summary and ops', () => {
  const p = freshPlan(full());
  assert.deepEqual(p.concepts.map(c => c.id), ['k1']);
  assert.equal(p.counts.works, 2);
  assert.equal(p.counts.phases, 2);
  assert.equal(p.counts.tasks, 1);
  assert.equal(p.counts.risks, 1);
  assert.match(freshSummary(p), /سيُؤرشف مفهوم 1|سيُؤرشف 1 مفهوم/);
  assert.match(freshSummary(p), /لا يُحذف شيء/);
  assert.deepEqual(freshOps(p).map(o => o.table), ['concepts', 'initiatives', 'projects']);
  const f = full(); for (const t of ['concepts', 'initiatives', 'projects']) f[t].forEach(r => { r.status = 'archived'; });
  assert.equal(freshPlan(f).empty, true);
});

test('confirmFresh and batch ids/undo days', () => {
  assert.equal(confirmFresh(FRESH_WORD), true);
  assert.equal(confirmFresh('  ابدأ   من جديد '), true);
  assert.equal(confirmFresh('ابدأ'), false);
  const f = full();
  assert.equal(freshBatchId(f, '2026-12-09'), 'fresh-2026-12-09');
  f.initiatives[0] = { ...f.initiatives[0], status: 'archived', archived_batch: 'fresh-2026-12-09', archived_at: '2026-12-09T08:00:00Z' };
  assert.equal(freshBatchId(f, '2026-12-09'), 'fresh-2026-12-09-2');
  const b = freshBatches(f, '2026-12-19');
  assert.equal(b.length, 1); assert.equal(b[0].n, 1); assert.equal(b[0].daysLeft, 20);
  assert.equal(freshBatches(f, '2027-02-01')[0].daysLeft, 0);
});

test('library: entries, filter, group by org then kind', () => {
  const f = full();
  f.concepts[1].status = 'archived'; f.initiatives[0].status = 'archived'; f.projects[0].status = 'archived';
  const e = libraryEntries(f);
  assert.deepEqual(e.map(x => x.key).sort(), ['concepts:k1', 'initiatives:i1', 'projects:j1']);
  const k1 = e.find(x => x.id === 'k1');
  assert.equal(k1.orgName, 'منظومة'); assert.equal(k1.counts.works, 1);
  assert.equal(e.find(x => x.id === 'j1').counts.milestones, 1);
  assert.equal(filterLibrary(e, { q: 'الاهليه' }).length >= 1, true);   /* تطبيع الهمزة والتاء */
  assert.deepEqual(filterLibrary(e, { kinds: ['project'] }).map(x => x.id), ['j1']);
  const g = groupLibrary(e);
  assert.equal(g[0].orgName, 'منظومة');
  assert.deepEqual(g[0].kinds.map(k => k.kind), ['concept', 'initiative', 'project']);
  assert.equal(excerpt('أ'.repeat(200)).length, 160);
});

test('importPlan: copies text, resets phases and tasks, keeps inner parent link, drops identity', () => {
  const f = full();
  let n = 0; const makeId = (t) => `${t}-${++n}`;
  const e = { tb: 'projects', id: 'j1', name: 'منصة', children: [] };
  const p = importPlan(f, e, { take: { phases: true, tasks: true }, makeId });
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].fields.imported_from, 'projects:j1');
  assert.equal(p.items[0].fields.name, 'منصة');
  for (const k of ['id', 'status', 'plan_state', 'parent_id', 'portfolio_override_id', 'parent_item_id']) assert.equal(k in p.items[0].fields, false, k);
  assert.equal(p.items[0].parentItemId, null);   /* أبوه لم يُستورد معه */
  assert.equal(p.phases.length, 2);
  assert.ok(p.phases.every(ph => ph.fields.status === 'not_started' && ph.fields.item_id === p.items[0].id && !('progress' in ph.fields)));
  assert.deepEqual(p.tasks.map(t => [t.title, t.done, t.link_id]), [['اتصل', false, p.items[0].id]]);
  assert.match(importSummary(p), /سيُنشأ 1 عمل و2 مرحلة و1 مهمة/);
  const c = importPlan(f, { tb: 'concepts', id: 'k1', name: 'ورشة', children: [{ tb: 'initiatives', id: 'i1' }] }, { take: { works: true }, makeId });
  assert.equal(c.concept.fields.imported_from, 'concepts:k1');
  assert.equal(c.items.length, 1);
  assert.equal(importPlan(f, { tb: 'concepts', id: 'k1', children: [{ tb: 'initiatives', id: 'i1' }] }, { take: {}, makeId }).items.length, 0);
  assert.throws(() => importPlan(f, { tb: 'projects', id: 'zz' }), /غير موجود/);
  assert.deepEqual(Object.keys(copyFields({ id: 1, name: 'x', _tb: 'y', archived_batch: 'b' })), ['name']);
});

test('review fixes: children of an archived parent keep their batch; brand/entity not copied', () => {
  const f = full();
  f.concepts[1] = { ...f.concepts[1], status: 'archived', archived_batch: 'arc-1' };   /* المفهوم مؤرشف سابقاً */
  const p = freshPlan(f);
  assert.equal(p.concepts.length, 0);
  assert.ok(!p.items.initiatives.some(r => r.id === 'i1'), 'المبادرة تحت المفهوم المؤرشف لا تُعاد دفعتها');
  assert.deepEqual(Object.keys(copyFields({ name: 'x', brand_id: 'b', entity_id: 'e', client_status: 'contracted' })), ['name']);
});
