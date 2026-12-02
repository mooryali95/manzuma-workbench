// admin-model.test.mjs (v6.62) — سجل أفعال الإدارة وأثر الإجراء وخطة الحذف
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_ACTIONS, KINDS, GROUPS, actionsFor, impactOf, impactSummary, runsImmediately, deleteSteps,
  moveTargets, alternativesFor, pathOf, findObject, OWNER_REASON } from '../js/admin-model.js';

const S = () => ({
  councils: [{ id: 'c1', name_ar: 'مجلس أ' }],
  portfolios: [{ id: 'p1', name_ar: 'رواد', council_id: 'c1' }, { id: 'p2', name_ar: 'مجتهد', council_id: 'c1' }, { id: 'p3', name_ar: 'فارغة', council_id: 'c1' }],
  concepts: [{ id: 'l1', name: 'خط 1', portfolio_id: 'p1' }, { id: 'l2', name: 'خط 2', portfolio_id: 'p2' }, { id: 'l3', name: 'خط فارغ', portfolio_id: 'p2' }],
  products: [{ id: 'pr1', name: 'منتج', parent_id: 'l1', brand_id: 'b1', planner_project_id: 'plan1' }],
  initiatives: [{ id: 'i1', name: 'مبادرة', parent_id: 'l1', parent_item_id: 'pr1' }],
  projects: [{ id: 'j1', name: 'مشروع', parent_id: 'l1' }, { id: 'j2', name: 'مشروع ميت', parent_id: 'l1', is_active: false }],
  brands: [{ id: 'b1', name: 'براند' }],
  formations: [{ id: 'f1', name_ar: 'تشكيل', concept_id: 'l1' }],
  formation_members: [{ formation_id: 'f1', individual_id: 'u1' }],
  tasks: [{ id: 't1', link_level: 'item', link_id: 'i1' }, { id: 't2', link_level: 'item', link_id: 'i1', done: true }],
  decisions: [{ id: 'd1', item_id: 'pr1' }]
});
const store = (auth, extra = {}) => ({ full: S(), auth, canWrite: true, isProposer: false, trashEnabled: true, retentionDays: 30, conceptArchiveEnabled: true, ...extra });
const owner = { isOwner: true }, writer = { isOwner: false };

test('كل نوع له أفعال بمجموعات معروفة، والخطر أخيراً', () => {
  for (const k of KINDS) {
    assert.ok(ADMIN_ACTIONS[k].length, k);
    for (const a of ADMIN_ACTIONS[k]) assert.ok(GROUPS.includes(a.group), `${k}:${a.id}`);
    const g = actionsFor(store(owner), k, findObject(S(), k === 'work' ? 'work' : k, { council: 'c1', portfolio: 'p1', line: 'l1', brand: 'b1', work: 'j1', formation: 'f1' }[k]));
    assert.equal(g[g.length - 1].group, 'danger');
    assert.deepEqual(g.map(x => x.group), GROUPS.filter(x => g.some(y => y.group === x)));
  }
  assert.ok(!ADMIN_ACTIONS.line.some(a => /نهائي/.test(a.label)), 'لا حذف نهائي في الورقة');
});

test('حذف المحفظة للمالك وحده، والكاتب يرى السبب', () => {
  const pf = findObject(S(), 'portfolio', 'p1');
  const del = (st) => actionsFor(st, 'portfolio', pf).flatMap(g => g.items).find(a => a.id === 'delete');
  assert.equal(del(store(owner)).ok, true);
  assert.deepEqual([del(store(writer)).ok, del(store(writer)).reason], [false, OWNER_REASON]);
  const line = actionsFor(store(writer), 'line', findObject(S(), 'line', 'l1')).flatMap(g => g.items).find(a => a.id === 'delete');
  assert.equal(line.ok, true);
  const ro = actionsFor(store(writer, { canWrite: false }), 'line', findObject(S(), 'line', 'l1')).flatMap(g => g.items).find(a => a.id === 'delete');
  assert.equal(ro.ok, false);
  const cn = actionsFor(store(owner), 'council', findObject(S(), 'council', 'c1')).flatMap(g => g.items).find(a => a.id === 'delete');
  assert.equal(cn.ok, false);
});

test('الأرشفة والاستعادة للخط بحسب حالته', () => {
  const ids = (o) => actionsFor(store(owner), 'line', o).flatMap(g => g.items).map(a => a.id);
  assert.ok(ids({ id: 'l1' }).includes('archive') && !ids({ id: 'l1' }).includes('restore'));
  assert.ok(ids({ id: 'l1', archived_at: 'x' }).includes('restore'));
});

test('impactOf للخط: الأعمال الحية والتشكيلات والمهام المفتوحة والقرارات والخطط', () => {
  const im = impactOf(store(owner), 'line', 'l1');
  assert.equal(im.counts.products, 1);
  assert.equal(im.counts.works, 2);
  assert.equal(im.counts.formations, 1);
  assert.equal(im.counts.tasks, 1);
  assert.equal(im.counts.decisions, 1);
  assert.equal(im.counts.plansLinked, 1);
  assert.equal(im.children.length, 3);
  assert.equal(im.restorable, true);
  assert.equal(runsImmediately(im), false);
  assert.match(impactSummary(im), /منتج واحد/);
});

test('impactOf: الفارغ القابل للاستعادة يُنفَّذ فوراً، وبلا محذوفات لا يُستعاد', () => {
  assert.equal(runsImmediately(impactOf(store(owner), 'line', 'l3')), true);
  const im = impactOf(store(owner, { trashEnabled: false }), 'line', 'l3');
  assert.equal(im.restorable, false);
  assert.equal(runsImmediately(im), false);
  /* v6.64: المجلس يدخل المحذوفات (90 يوماً) */
  assert.equal(impactOf(store(owner), 'council', 'c1').restorable, true);
  assert.equal(impactOf(store(owner), 'council', 'c1').retentionDays, 90);
});

test('impactOf للمنتج والمحفظة والمجلس والبراند', () => {
  const pr = impactOf(store(owner), 'work', 'pr1');
  assert.equal(pr.children.length, 1);
  assert.equal(pr.counts.tasks, 1);
  assert.equal(runsImmediately(impactOf(store(owner), 'work', 'j1')), true);
  const pf = impactOf(store(owner), 'portfolio', 'p1');
  assert.equal(pf.counts.lines, 1);
  assert.equal(pf.policyDays, 90);
  assert.equal(impactOf(store(owner), 'council', 'c1').counts.portfolios, 3);
  assert.equal(impactOf(store(owner), 'brand', 'b1').children.length, 1);
});

test('deleteSteps: الخط مع محتواه، وبالنقل، والمحفظة عبر deletionPlan', () => {
  const s = S();
  const all = deleteSteps(s, 'line', 'l1');
  assert.deepEqual(all.removes.map(r => r.id), ['pr1', 'i1', 'j1', 'l1']);
  const mv = deleteSteps(s, 'line', 'l1', { mode: 'move', target: 'l2' });
  assert.equal(mv.removes.length, 1);
  assert.ok(mv.updates.filter(u => u.table !== 'formations').every(u => u.patch.parent_id === 'l2'));
  const pf = deleteSteps(s, 'portfolio', 'p1', { target: 'p2' });
  assert.deepEqual(pf.updates[0], { table: 'concepts', id: 'l1', patch: { portfolio_id: 'p2' } });
  assert.deepEqual(pf.removes, [{ table: 'portfolios', id: 'p1' }]);
  assert.deepEqual(deleteSteps(s, 'work', 'pr1').removes.map(r => r.id), ['i1', 'pr1']);
  assert.throws(() => deleteSteps(s, 'council', 'c1'), /محفظة|محافظ/);
});

test('البدائل والوجهات والمسار', () => {
  const st = store(owner);
  const im = impactOf(st, 'line', 'l1');
  /* v6.64: ترتيب ثابت: أوقف ← أرشف ← انقل ← احذف الكل */
  assert.deepEqual(alternativesFor(st, 'line', { id: 'l1' }, im).map(a => a.id), ['pause', 'archive', 'move', 'all']);
  assert.deepEqual(alternativesFor(st, 'portfolio', { id: 'p1' }, impactOf(st, 'portfolio', 'p1')).map(a => a.id), ['pause', 'archive', 'move']);
  const t = moveTargets(S(), 'portfolio', 'p1');
  assert.equal(t[t.length - 1].id, null);
  assert.ok(!t.some(x => x.id === 'p1'));
  assert.deepEqual(pathOf(S(), 'work', findObject(S(), 'work', 'j1')), ['مجلس أ', 'رواد', 'خط 1']);
});

/* ─── v6.64: دورة الحياة والدمج وحذف المجلس ─── */
const withStatus = (mut) => { const f = S(); mut(f); return f; };
const st2 = (auth, full, extra = {}) => ({ ...store(auth, extra), full });

test('v6.64: الإيقاف والاستئناف يظهران بحسب الحالة المخزّنة، لكل الأنواع', () => {
  for (const [k, id] of [['council', 'c1'], ['portfolio', 'p1'], ['line', 'l1'], ['brand', 'b1'], ['work', 'j1'], ['formation', 'f1']]) {
    const ids = (o) => actionsFor(store(owner), k, o).flatMap(g => g.items).map(a => a.id);
    const o = findObject(S(), k, id);
    assert.ok(ids(o).includes('pause') && !ids(o).includes('resume'), k);
    assert.ok(ids({ ...o, status: 'paused' }).includes('resume') && !ids({ ...o, status: 'paused' }).includes('pause'), k);
    assert.ok(ids({ ...o, status: 'archived' }).includes('restore') && !ids({ ...o, status: 'archived' }).includes('archive'), k);
  }
});

test('v6.64: الأرشفة الموروثة معطّلة بسببها', () => {
  const full = withStatus(f => { f.portfolios[0].status = 'archived'; });
  const a = actionsFor(st2(owner, full), 'line', findObject(full, 'line', 'l1')).flatMap(g => g.items).find(x => x.id === 'archive');
  assert.equal(a.ok, false);
  assert.equal(a.reason, 'مؤرشف تبعاً لـ«رواد»');
});

test('v6.64: حذف المجلس ممنوع ما دامت فيه محافظ حية، بسبب بصيغة ar.js', () => {
  const del = (st, full) => actionsFor(st, 'council', findObject(full, 'council', 'c1')).flatMap(g => g.items).find(a => a.id === 'delete');
  const d = del(store(owner), S());
  assert.equal(d.ok, false);
  assert.equal(d.reason, 'فيه 3 محافظ نشطة — انقلها أو ادمج المجلس');
  const one = withStatus(f => { f.portfolios[1].status = 'archived'; f.portfolios[2].status = 'archived'; });
  assert.equal(del(st2(owner, one), one).reason, 'فيه محفظة واحدة نشطة — انقلها أو ادمج المجلس');
  const none = withStatus(f => { f.portfolios.forEach(p => { p.status = 'archived'; }); });
  assert.equal(del(st2(owner, none), none).ok, true);
  assert.deepEqual(deleteSteps(none, 'council', 'c1').removes, [{ table: 'councils', id: 'c1' }]);
  const im = impactOf(st2(owner, none), 'council', 'c1');
  assert.equal(im.counts.archivedPortfolios, 3);
  assert.equal(im.retentionDays, 90);
  assert.ok(im.purgeDate);
});

test('v6.64: الدمج والحذف للمالك وحده، والكاتب يراهما معطّلين بسبب OWNER_REASON', () => {
  const full = withStatus(f => { f.councils.push({ id: 'c2', name_ar: 'مجلس ب' }); f.portfolios.forEach(p => { p.status = 'archived'; }); });
  const items = (auth) => actionsFor(st2(auth, full), 'council', findObject(full, 'council', 'c1')).flatMap(g => g.items);
  const w = items(writer);
  assert.deepEqual([w.find(a => a.id === 'merge').ok, w.find(a => a.id === 'merge').reason], [false, OWNER_REASON]);
  assert.deepEqual([w.find(a => a.id === 'delete').ok, w.find(a => a.id === 'delete').reason], [false, OWNER_REASON]);
  const o = items(owner);
  assert.equal(o.find(a => a.id === 'merge').ok, true);
  assert.equal(o.find(a => a.id === 'delete').ok, true);
});

test('v6.64: البدائل بترتيب ثابت، والمحجوب يبقى معطّلاً بسببه، و«أرشف» مستحسن مع الأبناء', () => {
  const alts = alternativesFor(store(writer), 'portfolio', findObject(S(), 'portfolio', 'p1'), impactOf(store(writer), 'portfolio', 'p1'));
  assert.deepEqual(alts.map(a => a.id), ['pause', 'archive', 'move']);
  assert.equal(alts.find(a => a.id === 'move').ok, false, 'حذف المحفظة للمالك');
  assert.equal(alts.find(a => a.id === 'archive').recommended, true);
  const c = alternativesFor(store(owner), 'council', findObject(S(), 'council', 'c1'), impactOf(store(owner), 'council', 'c1'));
  assert.deepEqual(c.map(a => a.id), ['pause', 'archive', 'move', 'all']);
  assert.equal(c.find(a => a.id === 'all').ok, false);
  assert.ok(runsImmediately(impactOf(store(owner), 'line', 'l1'), 'pause'));
  assert.equal(runsImmediately(impactOf(store(owner), 'line', 'l1'), 'archive'), false, 'له أبناء ← معاينة');
  assert.ok(runsImmediately(impactOf(store(owner), 'line', 'l3'), 'archive'));
});

/* v6.65: «أعلى/أسفل» ونوع «عضو التشكيل» */
import { orderSiblings } from '../js/admin-model.js';
test('v6.65: أعلى/أسفل معطّلان عند الطرفين بسببهما', () => {
  const s = { councils: [{ id: 'a', name_ar: 'أ', sort_order: 10 }, { id: 'b', name_ar: 'ب', sort_order: 20 }, { id: 'c', name_ar: 'ج', sort_order: 30 }] };
  const items = (id) => Object.fromEntries(actionsFor(s, 'council', findObject(s, 'council', id)).flatMap(g => g.items).map(i => [i.id, i]));
  assert.equal(items('a').up.ok, false); assert.equal(items('a').up.reason, 'هو الأول في ترتيبه');
  assert.equal(items('a').down.ok, true);
  assert.equal(items('c').down.reason, 'هو الأخير في ترتيبه');
  assert.ok(items('b').up.ok && items('b').down.ok);
  for (const k of ['council', 'portfolio', 'line', 'brand', 'formation', 'member'])
    assert.ok(['up', 'down'].every(id => ADMIN_ACTIONS[k].some(a => a.id === id && a.group === 'edit')), k);
  assert.ok(!ADMIN_ACTIONS.work.some(a => a.id === 'up'), 'الأعمال بلا ترتيب يدوي');
});
test('v6.65: عضو التشكيل بمفتاحه المركّب', () => {
  const s = { formation_members: [{ formation_id: 'f', individual_id: 'x', sort_order: 20 }, { formation_id: 'f', individual_id: 'y', sort_order: 10 }],
    individuals: [{ id: 'x', name_ar: 'سالم' }, { id: 'y', name_ar: 'ياسر' }] };
  assert.ok(KINDS.includes('member'));
  const m = findObject(s, 'member', 'f|x');
  assert.equal(m.name_ar, 'سالم');
  const sib = orderSiblings(s, 'member', m);
  assert.equal(sib.table, 'formation_members');
  assert.deepEqual(sib.keys, ['f|y', 'f|x']);
  const acts = actionsFor(s, 'member', m).flatMap(g => g.items);
  assert.equal(acts.find(a => a.id === 'down').reason, 'هو الأخير في ترتيبه');
  assert.ok(acts.find(a => a.id === 'remove-member').ok);
});
