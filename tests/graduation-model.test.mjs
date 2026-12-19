/* N3 «تخرّج المنتج إلى كيان»: الخطة، المجلس التأسيسي، النوع، المهام، التراجع، ومنع التخرّج مرتين */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planGraduation, candidates, foundingCandidate, bornFrom, journeyOf, isGraduated } from '../js/graduation-model.js';
import { resolveHome } from '../js/hierarchy-model.js';

const fixture = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة' }],
  councils: [{ id: 'cE', name_ar: 'التنفيذي', org_id: 'o1', kind: 'exec' }, { id: 'cF', name_ar: 'مجلس التأسيس', org_id: 'o1', kind: 'founding' }],
  portfolios: [{ id: 'pG', council_id: 'cE', kind: 'growth' }, { id: 'pV', council_id: 'cE', kind: 'vision' }, { id: 'pF', council_id: 'cF', kind: 'founding' }],
  portfolio_kinds: [{ id: 'founding', label_ar: 'تأسيس' }, { id: 'growth', label_ar: 'نمو' }, { id: 'vision', label_ar: 'رؤية' }],
  concepts: [], decisions: [{ id: 'd1', item_id: 'P' }], workshops: [{ id: 'w1', title: 'ورشة الإطلاق' }],
  products: [{ id: 'P', name: 'منصة', portfolio_id: 'pG', workshop_id: 'w1' }],
  initiatives: [{ id: 'I1', name: 'نمو', parent_item_id: 'P' }, { id: 'I2', name: 'رؤية', parent_item_id: 'P', portfolio_override_id: 'pV' }],
  projects: [{ id: 'J1', name: 'منجز', parent_item_id: 'P', status: 'archived' }],
  tasks: [{ id: 't1', link_level: 'item', link_id: 'P', title: 'مفتوحة' }, { id: 't2', link_level: 'item', link_id: 'P', title: 'منجزة', done: true }]
});
let n = 0; const uid = (p) => `${p}_${++n}`;

/* يطبّق الخطة على نسخة مع تراجع بأسلوب _applyOps/undoStructure */
function apply(full, ops) {
  const undo = [];
  for (const o of ops) {
    const arr = full[o.table] ||= [];
    if (o.op === 'create') { arr.push({ ...o.record }); undo.push({ op: 'uncreate', table: o.table, id: o.record.id }); }
    else { const r = arr.find(x => x.id === o.id); undo.push({ op: 'update', table: o.table, id: o.id, patch: Object.fromEntries(Object.keys(o.patch).map(k => [k, r[k] ?? null])) }); Object.assign(r, o.patch); }
  }
  return undo.reverse();
}
function revert(full, undo) {
  for (const u of undo) { const arr = full[u.table]; const r = arr.find(x => x.id === u.id);
    if (u.op === 'update') Object.assign(r, u.patch); else r.deleted_at = 'x'; }
}

test('plan without founding council: full template, works by kind, open tasks', () => {
  const f = fixture();
  const p = planGraduation(f, 'P', { name: 'كيان المنصة', uid, foundingCouncilId: null, now: '2026-12-19T00:00:00Z' });
  assert.ok(p.ok);
  assert.deepEqual(p.counts, { councils: 3, portfolios: 3, works: 2, tasks: 1, foundingMoved: 0, councilProducts: 0, councilWorks: 0, productLeaves: false });
  assert.match(p.preview, /3 مجالس/);
  const org = p.ops[0].record;
  assert.equal(org.created_by_org_id, 'o1'); assert.equal(org.born_from_item_id, 'P'); assert.equal(org.born_relation, 'born_from');
  apply(f, p.ops);
  const pfKind = (id) => f.portfolios.find(x => x.id === resolveHome(f.initiatives.find(i => i.id === id), f).portfolioId);
  assert.equal(pfKind('I1').kind, 'growth'); assert.equal(pfKind('I2').kind, 'vision');
  assert.equal(f.councils.find(c => c.id === pfKind('I1').council_id).org_id, p.orgId);
  assert.equal(f.projects[0].portfolio_override_id, undefined, 'done work stays');
  assert.deepEqual([f.tasks[0].link_level, f.tasks[0].link_id, f.tasks[0].pf_kind], ['org', p.orgId, 'founding']);
  assert.equal(f.tasks[1].link_level, 'item');
  assert.equal(f.products[0].graduated_to_org_id, p.orgId);
});

test('founding council moves instead of duplicating', () => {
  const f = fixture(); f.products[0].portfolio_id = 'pF';
  assert.equal(foundingCandidate(f, f.products[0]), 'cF');
  const d = planGraduation(f, 'P', { name: 'ك', uid });
  assert.equal(d.counts.foundingMoved, 0, 'default: founding council does not move'); assert.equal(d.counts.councils, 3);
  assert.ok(!d.ops.some(o => o.table === 'councils' && o.op === 'update'));
  const p = planGraduation(f, 'P', { name: 'ك', uid, foundingCouncilId: 'cF' });
  assert.equal(p.counts.foundingMoved, 1); assert.equal(p.counts.councils, 2);
  assert.equal(p.counts.councilProducts, 1); assert.equal(p.counts.councilWorks, 2, 'I1 + J1 inherit pF; I2 overrides to pV');
  assert.equal(p.counts.productLeaves, true);
  assert.match(p.preview, /كاملاً بكل ما فيه: منتج واحد وعملان/); assert.match(p.preview, /يغادر منظومة/);
  assert.ok(!p.ops.some(o => o.op === 'create' && o.table === 'councils' && o.record.kind === 'founding'));
  assert.ok(p.ops.some(o => o.table === 'councils' && o.id === 'cF' && o.patch.org_id === p.orgId));
});

test('unknown kind maps to founding portfolio', () => {
  const f = fixture(); f.portfolios.push({ id: 'pX', council_id: 'cE', kind: 'custom' }); f.initiatives[0].portfolio_override_id = 'pX';
  const p = planGraduation(f, 'P', { name: 'ك', uid, foundingCouncilId: null });
  const m = p.moves.find(x => x.id === 'I1');
  assert.equal(m.kind, 'founding');
  const pf = p.ops.find(o => o.op === 'create' && o.table === 'portfolios' && o.record.id === m.to);
  assert.equal(pf.record.kind, 'founding');
});

test('no template and no founding: warns works will not move', () => {
  const f = fixture();
  const p = planGraduation(f, 'P', { name: 'ك', uid, template: false });
  assert.equal(p.counts.works, 0); assert.match(p.preview, /الأعمال لن تنتقل بلا محافظ/);
});

test('explicit selection and orgTasks off', () => {
  const f = fixture();
  const c = candidates(f, 'P');
  assert.equal(c.works.length, 3); assert.equal(c.tasks.length, 2);
  const p = planGraduation(f, 'P', { name: 'ك', uid, moveWorkIds: ['I1'], moveTaskIds: ['t1', 't2'], orgTasks: false, foundingCouncilId: null });
  assert.equal(p.counts.works, 1); assert.equal(p.counts.tasks, 0);
});

test('undo restores exactly; cannot graduate twice', () => {
  const f = fixture(); const before = JSON.parse(JSON.stringify(f));
  const p = planGraduation(f, 'P', { name: 'ك', uid });
  const undo = apply(f, p.ops);
  assert.ok(isGraduated(f, f.products[0]));
  const again = planGraduation(f, 'P', { name: 'ثانٍ', uid });
  assert.equal(again.ok, false); assert.match(again.error, /من قبل/);
  revert(f, undo);
  const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v === null ? undefined : v)));
  const live = { ...f, orgs: f.orgs.filter(o => !o.deleted_at), councils: f.councils.filter(o => !o.deleted_at), portfolios: f.portfolios.filter(o => !o.deleted_at) };
  assert.deepEqual(strip(live), strip(before));
  assert.ok(planGraduation(f, 'P', { name: 'ك', uid }).ok, 'after undo it may graduate again');
});

test('validation, born-from line and journey', () => {
  const f = fixture();
  assert.equal(planGraduation(f, 'nope', { name: 'ك' }).ok, false);
  assert.equal(planGraduation(f, 'P', { name: ' ' }).ok, false);
  const p = planGraduation(f, 'P', { name: 'ك', uid, relation: 'subsidiary', now: '2026-12-19T00:00:00Z' });
  apply(f, p.ops);
  const org = f.orgs.find(o => o.id === p.orgId);
  const b = bornFrom(f, org);
  assert.equal(b.product.id, 'P'); assert.equal(b.parent.id, 'o1'); assert.equal(b.label, 'تابع لـ');
  assert.deepEqual(journeyOf(f, org).map(x => x.icon), ['🎙', '⚖', '💡', '🏛']);
});
