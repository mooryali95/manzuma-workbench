import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templatesFor, templateTier, seedRows, effectiveStatus, reqsOf, reqSummary, progressLine, syncPatches, reqMatrix,
  completionTitle, templateGroups, swapOrder, groupAggregate, DEFAULT_REQ_TEMPLATES } from '../js/reqs-model.js';

const C1 = { id: 'c1', name_ar: 'مجلس أ', org_id: 'o1', kind: 'founding', seat_count: 2 };
const C2 = { id: 'c2', name_ar: 'مجلس ب', org_id: 'o2', kind: 'exec', seat_count: 2 };
const C3 = { id: 'c3', name_ar: 'مجلس ج', org_id: 'o2', kind: 'founding', seat_count: 2 };
const base = () => ({
  req_templates: [...DEFAULT_REQ_TEMPLATES,
    { id: 't_o1', org_id: 'o1', council_kind: null, title: 'سجل الكيان', sort_order: 80 },
    { id: 't_f', org_id: null, council_kind: 'founding', title: 'عقد التأسيس', sort_order: 85 },
    { id: 't_o1f', org_id: 'o1', council_kind: 'founding', title: 'الاجتماع الأول', sort_order: 5 },
    { id: 't_del', org_id: null, council_kind: null, title: 'محذوف', deleted_at: '2026-01-01' }],
  council_seats: [{ council_id: 'c1', seat_no: 1, status: 'confirmed', individual_id: 'p1' }],
  individuals: [{ id: 'p1', name_ar: 'سارة' }],
  tasks: [{ id: 'tk1', done: true }, { id: 'tk2', done: false }],
  council_reqs: []
});

test('درجة القالب والأخص يغلب', () => {
  assert.equal(templateTier({ org_id: 'o1', council_kind: 'founding' }, C1), 3);
  assert.equal(templateTier({ org_id: 'o2' }, C1), -1);
  const ts = templatesFor(base(), C1);
  assert.equal(ts.find(t => t.title === 'الاجتماع الأول').id, 't_o1f');
  assert.ok(ts.some(t => t.id === 't_o1') && ts.some(t => t.id === 't_f'));
  assert.ok(!ts.some(t => t.id === 't_del'));
  assert.ok(!templatesFor(base(), C2).some(t => t.id === 't_f' || t.id === 't_o1'));
  assert.equal(ts[0].id, 't_o1f');
});

test('البذر لا يكرر الموجود', () => {
  const f = base();
  const rows = seedRows(f, C2);
  assert.equal(rows.length, 7);
  f.council_reqs = rows.map((r, i) => ({ ...r, id: 'r' + i }));
  assert.equal(seedRows(f, C2).length, 0);
  assert.equal(rows.find(r => r.template_id === 'rqt_seats').auto_kind, 'seats');
  f.council_reqs[1].deleted_at = '2026-02-01';
  assert.equal(seedRows(f, C2).length, 0, 'المحذوف من قالب لا يُبذر مجدداً');
});

test('الحالة الفعلية: المقاعد والمهمة', () => {
  const f = base();
  assert.equal(effectiveStatus(f, C1, { auto_kind: 'seats', status: 'pending' }), 'doing');
  assert.equal(effectiveStatus(f, C1, { auto_kind: 'seats', status: 'na' }), 'na');
  assert.equal(effectiveStatus(f, C1, { task_id: 'tk1', status: 'doing' }), 'done');
  assert.equal(effectiveStatus(f, C1, { task_id: 'tk2', status: 'done' }), 'doing');
  assert.equal(effectiveStatus(f, C1, { task_id: 'gone', status: 'pending' }), 'pending');
  f.council_reqs = [{ id: 'q', council_id: 'c1', title: 'ق', status: 'doing', task_id: 'tk2' }, { id: 'w', council_id: 'c1', title: 'و', status: 'na', task_id: 'tk2' }];
  assert.deepEqual(reqsOf(f, C1).map(r => r.taskOpen), [true, false]);
});

test('الملخص والتأخر وسطر البطاقة', () => {
  const f = base();
  f.council_reqs = [
    { id: 'a', council_id: 'c2', title: 'أ', status: 'done', sort_order: 1 },
    { id: 'b', council_id: 'c2', title: 'ب', status: 'pending', due_on: '2026-01-01', sort_order: 2 },
    { id: 'c', council_id: 'c2', title: 'ج', status: 'na', due_on: '2026-01-01', sort_order: 3 }];
  const list = reqsOf(f, C2, '2026-06-01');
  const s = reqSummary(list);
  assert.deepEqual([s.done, s.total, s.overdue], [1, 2, 1]);
  assert.equal(progressLine({ confirmed: 4, total: 6 }, s), 'المقاعد 4/6 · المتطلبات 1/2 · ⚠ 1 متأخر');
  assert.match(completionTitle(C2, list), /1 من 2 غير منجزة — ب \(متأخر\)/);
});

test('المزامنة تلتقط المهمة المنجزة', () => {
  const f = base();
  f.council_reqs = [{ id: 'x', council_id: 'c2', title: 'س', status: 'doing', task_id: 'tk1' }, { id: 'y', council_id: 'c2', title: 'ص', status: 'pending' }];
  assert.deepEqual(syncPatches(f, [C2]).map(p => [p.id, p.status]), [['x', 'done']]);
});

test('المصفوفة بعدستيها والفلاتر', () => {
  const f = base();
  f.council_reqs = [
    { id: '1', council_id: 'c1', title: 'الميثاق', status: 'done', sort_order: 1 },
    { id: '2', council_id: 'c1', title: 'الخطة', status: 'pending', due_on: '2026-01-01', sort_order: 2 },
    { id: '3', council_id: 'c2', title: 'الميثاق', status: 'pending', sort_order: 1 },
    { id: '4', council_id: 'c3', title: 'الخطة', status: 'doing', sort_order: 2 }];
  const orgs = [{ id: 'o1', name_ar: 'الأولى' }, { id: 'o2', name_ar: 'الثانية' }];
  const kinds = [{ id: 'exec', label_ar: 'تنفيذي', sort_order: 1 }, { id: 'founding', label_ar: 'تأسيس', sort_order: 2 }];
  const M = reqMatrix(f, [C1, C2, C3], { orgs, kinds, today: '2026-06-01' });
  assert.deepEqual(M.columns.map(c => c.title), ['الميثاق', 'الخطة']);
  assert.deepEqual(M.groups.map(g => g.name_ar), ['الأولى', 'الثانية']);
  const K = reqMatrix(f, [C1, C2, C3], { orgs, kinds, lens: 'kind', today: '2026-06-01' });
  assert.deepEqual(K.groups.map(g => g.name_ar), ['تنفيذي', 'تأسيس']);
  const fnd = K.groups[1];
  assert.deepEqual(fnd.rows.map(r => r.council.id).sort(), ['c1', 'c3']);
  assert.equal(fnd.rows.find(r => r.council.id === 'c1').org_name, 'الأولى');
  assert.deepEqual([fnd.agg.councils, fnd.agg.avg, fnd.agg.overdue], [2, 25, 1]);
  assert.deepEqual(fnd.agg.mostMissing, { title: 'الخطة', count: 2 });
  assert.equal(reqMatrix(f, [C1, C2, C3], { lens: 'kind', kind: 'founding' }).count, 2);
  assert.equal(reqMatrix(f, [C1, C2, C3], { overdue: true, today: '2026-06-01' }).count, 1);
  assert.equal(reqMatrix(f, [C1, C2, C3], { status: 'doing' }).count, 1);
  const noKind = reqMatrix(f, [{ ...C2, kind: null }], { lens: 'kind', kinds });
  assert.equal(noKind.groups[0].name_ar, 'بلا نوع');
  assert.equal(groupAggregate([]).mostMissing, null);
});

test('القوالب مجمّعة بالكيان ثم النوع، والترتيب', () => {
  const G = templateGroups(base(), { orgs: [{ id: 'o1', name_ar: 'الأولى' }], kinds: [{ id: 'founding', label_ar: 'تأسيس' }] });
  assert.equal(G[0].org_id, null);
  assert.deepEqual(G[0].kinds.map(k => k.label_ar), ['كل الأنواع', 'تأسيس']);
  assert.equal(G[1].name_ar, 'الأولى');
  const sw = swapOrder([{ id: 'a', sort_order: 10 }, { id: 'b', sort_order: 20 }], 'b', -1);
  assert.deepEqual(sw.map(x => [x.id, x.to]), [['b', 10], ['a', 20]]);
  assert.equal(swapOrder([{ id: 'a' }], 'a', -1), null);
});
