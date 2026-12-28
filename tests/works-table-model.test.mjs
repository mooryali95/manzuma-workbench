/* R5 «مكتب التشغيل»: صفوف جدول الأعمال وخطة التحرير (معاينة الفرق، والعكس لـ«تراجع» واحد) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { workRows, nextMilestone, editPlan, inverseSteps, groupStatus, tableOf, BULK_ACTIONS, bulkActionsFor, actionFits } from '../js/works-table-model.js';

const full = {
  councils: [{ id: 'c1', name_ar: 'مجلس أ' }, { id: 'c2', name_ar: 'مجلس ب' }],
  portfolios: [{ id: 'p1', name_ar: 'نمو' }, { id: 'p2', name_ar: 'تأسيس' }],
  initiatives: [{ id: 'w1', name: 'مبادرة أولى', owner: 'سارة', status: 'active' }],
  projects: [{ id: 'w2', name: 'مشروع', orbit_owner: 'خالد', status: 'paused', portfolio_override_id: 'p2' }]
};
const home = (w) => (w.id === 'w1' ? { portfolioId: 'p1', councilId: 'c1' } : { portfolioId: 'p2', councilId: 'c2' });
const phases = { w1: [{ id: 'ph1', name_ar: 'التصميم', end_date: '2026-12-01', status: 'completed' }, { id: 'ph2', name_ar: 'الإطلاق', end_date: '2027-02-01', is_milestone: true }, { id: 'ph3', name_ar: 'التنفيذ', end_date: '2027-01-10' }] };
const rows = (canWrite = () => true) => workRows(full, [...full.initiatives, ...full.projects], { home, today: '2026-12-20', verdict: (w) => (w.id === 'w1' ? 'late' : 'on_track'), phasesOf: (id) => phases[id] || [], canWrite });

test('الصفوف: النوع والمحفظة والمجلس والمسؤول والحالة والمعلم والموعد', () => {
  const [a, b] = rows();
  assert.equal(a.id, 'w1'); assert.equal(a.kind, 'مبادرة'); assert.equal(a.portfolio, 'نمو'); assert.equal(a.council, 'مجلس أ');
  assert.equal(a.owner, 'سارة'); assert.equal(a.status, 'active'); assert.equal(a.verdict, 'late');
  assert.equal(a.next, 'الإطلاق'); assert.equal(a.due, '2027-02-01'); assert.equal(a.dueId, 'ph2'); assert.ok(a.nextMilestone, 'المعلم يسبق المرحلة الأقرب');
  assert.equal(b.table, 'projects'); assert.equal(b.owner, 'خالد', 'orbit_owner احتياطاً'); assert.equal(b.ownerField, 'خالد', 'والحقل يعرضه كما في صفحة العمل'); assert.equal(b.status, 'paused'); assert.equal(b.due, '');
  assert.equal(tableOf(full, { id: 'zz', entity_type: 'منتج' }), 'products');
});

test('المعلم التالي: بلا قادم ← آخر مفتوح متأخراً', () => {
  assert.deepEqual(nextMilestone([{ id: 'x', name_ar: 'قديم', end_date: '2026-01-01' }], '2026-12-20'), { id: 'x', name: 'قديم', date: '2026-01-01', milestone: false, late: true });
  assert.equal(nextMilestone([], '2026-12-20'), null);
});

test('خطة الدفعة: معاينة الفرق والخطوات لما يتغيّر، وتخطّي ما لا صلاحية فيه', () => {
  const r = rows((w) => w.id !== 'w2');
  const p = editPlan(r, 'owner', 'نورة');
  assert.equal(p.steps.length, 1);
  assert.deepEqual(p.steps[0], { table: 'initiatives', id: 'w1', field: 'owner', before: 'سارة', after: 'نورة' });
  assert.deepEqual(p.items[0], { head: 'مبادرة أولى', plus: ['المسؤول: نورة'], minus: ['المسؤول: سارة'] });
  assert.match(p.summary, /1 بلا صلاحية/);
  const m = editPlan(rows(), 'pf', 'p2', { names: { pf: { p2: 'تأسيس' } } });
  assert.equal(m.steps.length, 1, 'w2 في p2 أصلاً: بلا تغيير');
  assert.match(m.summary, /1 بلا تغيير/);
  assert.equal(m.items[0].plus[0], 'المحفظة: تأسيس');
  const d = editPlan(rows(), 'due', '2027-03-01');
  assert.deepEqual(d.steps, [{ table: 'project_phases', id: 'w1', field: 'due', before: '2027-02-01', after: '2027-03-01', phaseId: 'ph2' }]);
  assert.ok(editPlan([], 'owner', 'x').empty);
});

test('الأرشفة حساسة، والحالة مجمّعة بالجدول، والعكس يعيد كل شيء', () => {
  const a = editPlan(rows(), 'status', '', { archive: true });
  assert.ok(a.sensitive); assert.equal(a.steps.length, 2);
  assert.deepEqual(groupStatus(a.steps), [{ table: 'initiatives', status: 'archived', ids: ['w1'] }, { table: 'projects', status: 'archived', ids: ['w2'] }]);
  const s = editPlan(rows(), 'status', 'paused');
  assert.equal(s.steps.length, 1);
  const inv = inverseSteps(s.steps);
  assert.deepEqual(inv, [{ table: 'initiatives', id: 'w1', field: 'status', before: 'paused', after: 'active' }]);
  assert.deepEqual(inverseSteps(inverseSteps(a.steps)), a.steps, 'عكس العكس = الأصل');
  assert.deepEqual(BULK_ACTIONS.map(b => b.key), ['move', 'status', 'assign', 'retag', 'archive', 'restore', 'delete']);
});

/* ─── T5: الجماعي في اللوحة وحدها: «تغيير الوسم…» و«حذف…» (للمالك) و«استعادة» للمؤرشفة ─── */
test('T5: الأفعال بالمالك و«يشمل المؤرشف»، والمؤرشف يُستعاد أو يُحذف ولا يُحرَّر', () => {
  const keys = (o) => bulkActionsFor(o).map(a => a.key);
  assert.deepEqual(keys({}), ['move', 'status', 'assign', 'retag', 'archive']);
  assert.deepEqual(keys({ owner: true }), ['move', 'status', 'assign', 'retag', 'archive', 'delete']);
  assert.deepEqual(keys({ owner: true, archived: true }), ['move', 'status', 'assign', 'retag', 'archive', 'restore', 'delete']);
  assert.ok(!keys({ archived: true }).includes('delete'), 'الحذف للمالك وحده');
  const A = (k) => BULK_ACTIONS.find(a => a.key === k);
  const live = { id: 'w1' }, arch = { id: 'w9', archived: true };
  assert.ok(actionFits(A('retag'), live) && !actionFits(A('retag'), arch));
  assert.ok(actionFits(A('restore'), arch) && !actionFits(A('restore'), live));
  assert.ok(actionFits(A('delete'), arch) && actionFits(A('delete'), live));
  /* الخط (parent_id): المعاينة بالاسم، والمؤرشف يُتخطى */
  const r = rows().map(x => ({ ...x, lineId: 'l1' }));
  const t = editPlan([...r, { ...r[0], id: 'w9', archived: true }], 'line', 'l2', { names: { line: { l1: 'أ', l2: 'ب' } } });
  assert.equal(t.steps.length, r.filter(x => x.writable).length);
  assert.deepEqual(t.items[0].plus, ['الخط: ب']); assert.deepEqual(t.items[0].minus, ['الخط: أ']);
  assert.match(t.summary, /بلا صلاحية/);
});

/* ─── R5 (مراجعة): الفشل الجزئي يعكس ما طُبّق، ووجهة النقل بصلاحية ─── */
import { execEdit } from '../js/works-table-actions.js';
import { PF_DENIED } from '../js/works-table-model.js';

function fakeStore({ failAt = -1, failUndo = false } = {}) {
  const log = [];
  let n = 0;
  const step = (what) => { const i = n++; if (i === failAt) throw new Error('فشل الخطوة ' + i); log.push(what); };
  return {
    log, online: true, offlineReason: () => 'offline',
    async setStatus(tb, ids, st) { step(`status:${tb}:${ids}:${st}`); return st === 'archived' ? 'arc_' + tb : null; },
    async restoreArchived(b) { if (failUndo) throw new Error('undo'); log.push('restore:' + b); },
    async actUpdate(tb, id, patch) { if (failUndo && log.some(x => x.startsWith('act:' + tb + ':' + id))) { if (n > 50) throw new Error('undo'); } step(`act:${tb}:${id}:${JSON.stringify(patch)}`); }
  };
}

test('الفشل في الخطوة N يعكس 1..N-1 ثم يرمي الخطأ', async () => {
  const plan = editPlan(rows(), 'owner', 'نورة');   /* خطوتان: w1 وw2 */
  assert.equal(plan.steps.length, 2);
  const s = fakeStore({ failAt: 1 });
  await assert.rejects(() => execEdit(s, plan), /فشل الخطوة 1/);
  assert.deepEqual(s.log, ['act:initiatives:w1:{"owner":"نورة"}', 'act:initiatives:w1:{"owner":"سارة"}'], 'طُبّقت الأولى ثم عُكست');
});

test('أرشفة بدفعتين: فشل الثانية يستعيد دفعة الأولى', async () => {
  const plan = editPlan(rows(), 'status', '', { archive: true });
  const s = fakeStore({ failAt: 1 });
  await assert.rejects(() => execEdit(s, plan));
  assert.deepEqual(s.log, ['status:initiatives:w1:archived', 'restore:arc_initiatives']);
});

test('فشل العكس نفسه: الخطأ يحمل «تراجع» لما بقي مطبّقاً', async () => {
  const plan = editPlan(rows(), 'status', '', { archive: true });
  const s = fakeStore({ failAt: 1, failUndo: true });
  const e = await execEdit(s, plan).catch(x => x);
  assert.equal(typeof e.undo, 'function');
  assert.equal(e.partial, 1);
});

test('النجاح: «تراجع» واحد يعكس الكل بالترتيب المعاكس', async () => {
  const s = fakeStore();
  const undo = await execEdit(s, editPlan(rows(), 'owner', 'نورة'));
  assert.equal(s.log[1], 'act:projects:w2:{"owner":"نورة","orbit_owner":"نورة"}', 'مسؤول المدار يُكتب معه');
  await undo();
  assert.deepEqual(s.log.slice(2), ['act:projects:w2:{"owner":null,"orbit_owner":"خالد"}', 'act:initiatives:w1:{"owner":"سارة"}']);
});

test('وجهة النقل خارج المحافظ المسموحة تُرفض بسبب', () => {
  const p = editPlan(rows(), 'pf', 'p9', { pfAllowed: new Set(['p1', 'p2']) });
  assert.ok(p.empty); assert.equal(p.denied, PF_DENIED); assert.equal(p.steps.length, 0);
  assert.equal(editPlan(rows(), 'pf', 'p1', { pfAllowed: new Set(['p1']) }).steps.length, 2, 'المسموحة تُطبَّق');
});
