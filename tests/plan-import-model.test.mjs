import test from 'node:test';
import assert from 'node:assert/strict';
import { monthPoint, spanDates, dayOf, matchPlan, summary, buildOps, undoOps, batchesOf } from '../js/plan-import-model.js';
import { PLAN_2027 } from '../js/plan-2027-data.js';

const FULL = () => ({
  councils: [{ id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة' }, { id: 'c_h', name_ar: 'مجلس الحكمة' }],
  portfolios: [{ id: 'pf_foundation', key: 'foundation', name_ar: 'محفظة التأسيس', sort_order: 1 }, { id: 'pf_growth', key: 'growth', name_ar: 'محفظة النمو', sort_order: 2 },
    { id: 'pf_h', name_ar: 'محفظة الحكمة', council_id: 'c_h', sort_order: 1 }],
  concepts: [{ id: 'c_orph', name: 'الأيتام', portfolio_id: 'pf_growth' }, { id: 'c_def', name: 'عام', portfolio_id: 'pf_foundation', is_default_line: true },
    { id: 'c_y', name: 'الشباب', portfolio_id: 'pf_foundation' }, { id: 'c_l', name: 'القادة', portfolio_id: 'pf_foundation' }],
  products: [{ id: 'p_nadwa', parent_id: 'c_orph', name: 'الندوة (5 دول)' }, { id: 'p_mk1', parent_id: 'c_y', name: 'مكين' }, { id: 'p_mk2', parent_id: 'c_l', name: 'مكين' },
    { id: 'p_scale', parent_id: 'c_def', name: 'مقياس الأهلية', planner_project_id: 'X' }, { id: 'p_shar', parent_id: 'c_def', name: 'الشرعي' }],
  initiatives: [], projects: [],
  project_phases: [{ id: 'old', item_id: 'p_shar', name_ar: 'قائمة' }]
});

test('S2: الأشهر العشرية ← تواريخ 2027 شاملة', () => {
  assert.equal(dayOf(2027, 0), '2027-01-01');
  assert.equal(dayOf(2027, 12), '2027-12-31');
  assert.deepEqual(spanDates(2027, 0, 12), { start_date: '2027-01-01', end_date: '2027-12-31' });
  assert.deepEqual(spanDates(2027, 1, 3), { start_date: '2027-02-01', end_date: '2027-03-31' });
  assert.equal(dayOf(2027, 1.5), '2027-02-15');
  const s = spanDates(2027, 4, 4); assert.ok(s.end_date >= s.start_date);
  assert.ok(monthPoint(2027, 99) === monthPoint(2027, 12));
});

test('S2: المطابقة بالاسم المركّب، والتخطّي، والالتباس، والمجالس، والجديد', () => {
  const m = matchPlan(PLAN_2027, FULL());
  const by = (name) => m.find(x => x.row.name === name);
  assert.equal(by('الأيتام · الندوة (5 دول)').status, 'matched');
  assert.equal(by('الأيتام · الندوة (5 دول)').item.id, 'p_nadwa');
  assert.equal(by('الشباب · مكين').status, 'matched', 'الاسم المركّب يميّز «مكين»');
  assert.equal(by('القادة · مكين').item.id, 'p_mk2');
  assert.equal(by('مقياس الأهلية').status, 'skipped');
  assert.match(by('مقياس الأهلية').reason, /Planner/);
  assert.equal(by('الشرعي').status, 'skipped', 'له مراحل من قبل');
  assert.equal(by('مجلس الحكمة').status, 'new');
  assert.equal(by('مجلس الحكمة').portfolioId, 'pf_h');
  assert.equal(by('مجلس الوعي المعرفي').status, 'unmatched', 'لا يُنشأ مجلس');
  assert.equal(by('المنصة الاستراتيجية').status, 'new');
  assert.equal(by('المنصة الاستراتيجية').portfolioId, 'pf_foundation');
  assert.equal(by('الهوية والظهور الرقمي').portfolioId, 'pf_foundation', 'الممكنات في أول محافظ المجلس الافتراضي');
  assert.equal(m.length, 18);
});

test('S2: الالتباس يحتاج قرار المالك', () => {
  const f = FULL(); f.products.push({ id: 'dup', parent_id: 'c_def', name: 'ملكة الباحث' }, { id: 'dup2', parent_id: 'c_y', name: 'ملكة الباحث' });
  assert.equal(matchPlan(PLAN_2027, f).find(x => x.row.name === 'ملكة الباحث').status, 'unmatched');
  assert.equal(matchPlan(PLAN_2027, f, { force: new Set(['ملكة الباحث']) }).find(x => x.row.name === 'ملكة الباحث').status, 'new');
});

test('S2: العمليات بالترتيب، كلها «مقترح» وبدفعة، والمعلم بتاريخ واحد، ولا كتابة فوق موجود', () => {
  const f = FULL(); let i = 0;
  const m = matchPlan(PLAN_2027, f);
  const ops = buildOps(m, f, { batch: 'imp1', makeId: (p) => `${p}${i++}` });
  const ids = new Map(); ops.forEach((o, k) => { if (o.op === 'create') ids.set(o.record.id, k); });
  for (const o of ops) if (o.table === 'project_phases') {
    assert.ok(ids.get(o.record.item_id) === undefined || ids.get(o.record.item_id) < ids.get(o.record.id), 'الأب قبل الابن');
    assert.equal(o.record.plan_state, 'proposed'); assert.equal(o.record.import_batch, 'imp1');
    if (o.record.is_milestone) { assert.equal(o.record.start_date, o.record.end_date); assert.equal(o.record.kind, undefined); }
    else assert.ok(o.record.kind);
  }
  const lineCreates = ops.filter(o => o.table === 'concepts');
  assert.equal(lineCreates.length, 1, 'خط افتراضي واحد لمحفظة النمو (التأسيس لها خط)');
  assert.ok(!ops.some(o => o.op === 'update' && o.patch.name), 'لا تعديل لاسم أو بيانات موجودة');
  assert.ok(!ops.some(o => o.record?.item_id === 'p_scale' || o.record?.item_id === 'p_shar'), 'المتخطّى بلا مراحل');
  const s = summary(m);
  assert.equal(s.matched + s.new + s.unmatched + s.skipped, 18);
  assert.equal(ops.filter(o => o.table === 'project_phases').length, s.phases + s.milestones);
  assert.throws(() => buildOps(m, f, {}), /دفعة/);
});

test('S2: التكرار آمن والتراجع يعكس الدفعة', () => {
  const f = FULL(); let i = 0;
  const ops = buildOps(matchPlan(PLAN_2027, f), f, { batch: 'imp1', makeId: (p) => `${p}${i++}` });
  for (const o of ops) {   /* تطبيق محاكى */
    if (o.op === 'create') (f[o.table] ??= []).push({ ...o.record });
    else Object.assign(f[o.table].find(r => r.id === o.id), o.patch);
  }
  const again = matchPlan(PLAN_2027, f);
  assert.equal(again.filter(x => x.status === 'new' || x.status === 'matched').length, 0, 'المرة الثانية لا تُنشئ شيئاً');
  assert.deepEqual(batchesOf(f).map(b => b.batch), ['imp1']);
  const u = undoOps(f, 'imp1');
  assert.ok(u.filter(o => o.table === 'project_phases').every(o => o.op === 'remove'));
  assert.ok(u.some(o => o.op === 'remove' && o.table === 'products'), 'الأعمال المنشأة تُحذف');
  assert.ok(u.some(o => o.op === 'update' && o.id === 'p_nadwa' && o.patch.plan_lane === null), 'المطابَق يعود بلا مسار');
  assert.ok(!u.some(o => o.id === 'p_nadwa' && o.op === 'remove'), 'المطابَق لا يُحذف');
  const ph = u.findIndex(o => o.table === 'project_phases'), it = u.findIndex(o => o.table === 'products' && o.op === 'remove');
  assert.ok(ph < it, 'المراحل قبل أعمالها');
  assert.deepEqual(undoOps(f, null), []);
});

test('S2: التراجع يزيل الخط الافتراضي المنشأ ويرفع علمه، ويبقيه إن أُضيف تحته عمل', async () => {
  const { matchPlan, buildOps, undoOps } = await import('../js/plan-import-model.js');
  const { PLAN_2027 } = await import('../js/plan-2027-data.js');
  const full = { councils: [{ id: 'council_manzuma', name_ar: 'م', is_active: true }],
    portfolios: [{ id: 'pf_g', key: 'growth', name_ar: 'محفظة النمو', council_id: 'council_manzuma' }],
    concepts: [], products: [], initiatives: [], projects: [], project_phases: [] };
  let n = 0;
  const ops = buildOps(matchPlan(PLAN_2027, full), full, { year: 2027, batch: 'b1', makeId: (p) => `${p}${++n}` });
  const after = structuredClone(full);
  for (const o of ops) if (o.op === 'create') (after[o.table] ||= []).push({ ...o.record });
  const line = after.concepts.find(c => c.is_default_line);
  assert.equal(line.import_batch, 'b1');
  const u = undoOps(after, 'b1');
  const i = u.findIndex(o => o.table === 'concepts' && o.op === 'update');
  assert.deepEqual(u[i].patch, { is_default_line: false });
  assert.equal(u[i + 1].op, 'remove');
  after.products.push({ id: 'mine', parent_id: line.id, is_active: true });
  assert.ok(!undoOps(after, 'b1').some(o => o.table === 'concepts'));
});

test('S2 مراجعة: التراجع لا يمحو مساراً سابقاً، ويزيل المؤرشف، والدفعة بلا مراحل تُسرد', async () => {
  const full = { councils: [{ id: 'council_manzuma', name_ar: 'م', is_active: true }],
    portfolios: [{ id: 'pf_g', key: 'growth', name_ar: 'محفظة النمو', council_id: 'council_manzuma' }],
    concepts: [{ id: 'c1', name: 'الأيتام', portfolio_id: 'pf_g', council_id: 'council_manzuma', is_active: true }],
    products: [{ id: 'p1', name: 'الندوة (5 دول)', parent_id: 'c1', is_active: true, plan_lane: 'growth' }],
    initiatives: [], projects: [], project_phases: [] };
  let n = 0;
  const ops = buildOps(matchPlan(PLAN_2027, full), full, { year: 2027, batch: 'b1', makeId: (p) => `${p}${++n}` });
  assert.ok(!ops.some(o => o.op === 'update' && o.id === 'p1'), 'لا يكتب فوق مسار قائم');
  const after = structuredClone(full);
  for (const o of ops) if (o.op === 'create') (after[o.table] ||= []).push({ ...o.record });
  const u = undoOps(after, 'b1');
  assert.ok(!u.some(o => o.id === 'p1'), 'لا يمحو المسار السابق');
  const created = after.products.find(r => r.import_batch === 'b1');
  created.archived_at = '2027-01-01'; created.is_active = false;
  assert.ok(undoOps(after, 'b1').some(o => o.op === 'remove' && o.id === created.id), 'المؤرشف يُزال');
  after.project_phases = [];
  assert.ok(batchesOf(after).some(b => b.batch === 'b1'), 'الدفعة بلا مراحل تُسرد');
});
