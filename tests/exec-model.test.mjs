/* v6.74 (WP12a): العروض التنفيذية بلا مبالغ — شريط الكيانات، سجل المخاطر وتصديره، والموجز بالكيان */
import test from 'node:test';
import { canOpenView } from '../js/view-guard.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.sessionStorage = { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } };
const { orgStrip, orgTone, riskRegister, riskCsv, RISK_CSV_COLS } = await import('../js/exec-model.js');
const { briefFromRows, orgGroups } = await import('../js/brief-source.js');
const { briefText, orgFacts } = await import('../js/brief-model.js');
const { briefEmail } = await import('../js/brief-email.js');

function fakeStore({ risks = [] } = {}) {
  const nodes = new Map();
  const add = (n) => nodes.set(n.key, n);
  add({ key: 'council:c1', level: 'council', id: 'c1', name: 'تنفيذي أ' });
  add({ key: 'council:c2', level: 'council', id: 'c2', name: 'تنفيذي ب' });
  add({ key: 'portfolio:p1', level: 'portfolio', id: 'p1', name: 'نمو أ', parentKey: 'council:c1' });
  add({ key: 'portfolio:p2', level: 'portfolio', id: 'p2', name: 'نمو ب', parentKey: 'council:c2' });
  add({ key: 'item:i1', level: 'item', kind: 'project', id: 'i1', name: 'م1', parentKey: 'portfolio:p1', raw: { id: 'i1', orbit_decision: 'اعتماد' } });
  add({ key: 'item:i2', level: 'item', kind: 'initiative', id: 'i2', name: 'م2', parentKey: 'portfolio:p2', raw: { id: 'i2' } });
  add({ key: 'item:i3', level: 'item', kind: 'project', id: 'i3', name: 'مؤرشف', parentKey: 'portfolio:p2', hidden: true, raw: { id: 'i3' } });
  const orgs = [{ id: 'o1', name_ar: 'أ', sort_order: 1 }, { id: 'o2', name_ar: 'ب', sort_order: 2 }];
  const councils = [{ id: 'c1', name_ar: 'تنفيذي أ', org_id: 'o1' }, { id: 'c2', name_ar: 'تنفيذي ب', org_id: 'o2' }];
  return {
    orgsEnabled: true, orgs, councils, brands: [], councilKinds: [], portfolioKinds: [],
    hierarchy: { nodes, list: [...nodes.values()] },
    full: { orgs, councils, portfolios: [{ id: 'p1', council_id: 'c1' }, { id: 'p2', council_id: 'c2' }], risks },
    orgById(id) { return orgs.find(o => o.id === String(id)) || null; },
    orgOf(cid) { const c = councils.find(x => x.id === String(cid)); return c ? this.orgById(c.org_id) : null; }
  };
}
const R = (id, item_id, l, i, extra = {}) => ({ id, item_id, title: 'خطر ' + id, likelihood: l, impact: i, status: 'open', ...extra });

test('orgTone: أحمر للمتأخر أو الخطر الأحمر، كهرماني للقرار أو التعرض، وخافت بلا أعمال', () => {
  assert.equal(orgTone({ works: 0 }), 'muted');
  assert.equal(orgTone({ works: 2, late: 1 }), 'bad');
  assert.equal(orgTone({ works: 2, red: 1 }), 'bad');
  assert.equal(orgTone({ works: 2, decisions: 1 }), 'warn');
  assert.equal(orgTone({ works: 2 }), 'good');
});

test('orgStrip: لكل كيان حي قراراته ومخاطره الحمراء، ولا شريط مع كيان واحد أو بلا كيانات', () => {
  const st = fakeStore({ risks: [R('r1', 'i1', 5, 4), R('r2', 'i2', 2, 2), R('r3', 'i1', 5, 5, { status: 'closed' })] });
  const rows = orgStrip(st, { today: '2026-01-01' });
  assert.deepEqual(rows.map(r => [r.id, r.decisions, r.red, r.councils]), [['o1', 1, 1, 1], ['o2', 0, 0, 1]]);
  assert.equal(rows[0].tone, 'bad');
  assert.ok(rows.every(r => !('budget' in r) && !('spent' in r)));
  const one = fakeStore(); one.orgs = one.orgs.slice(0, 1);
  assert.deepEqual(orgStrip(one), []);
  assert.deepEqual(orgStrip({ ...fakeStore(), orgsEnabled: false }), []);
});

test('riskRegister: الأعمال الحية فقط، بالنطاق والمفاتيح والبحث، والأحمر المفتوح أولاً', () => {
  const st = fakeStore({ risks: [
    R('a', 'i1', 5, 4), R('b', 'i2', 2, 3, { mitigation: 'خطة', review_date: '2025-12-01' }),
    R('c', 'i2', 5, 5, { status: 'closed' }), R('d', 'i3', 5, 5), R('e', 'i1', 1, 1, { deleted_at: '2026-01-01' })
  ] });
  const all = riskRegister(st, null, { today: '2026-01-01' });
  assert.deepEqual(all.rows.map(r => r.id), ['a', 'b', 'c']);
  assert.equal(all.rows[0].org, 'أ');
  assert.equal(all.rows[0].portfolio, 'نمو أ');
  assert.deepEqual(all.counts, { red: 1, nomit: 1, due: 1, open: 2 });
  /* النطاق بالكيان ثم بالمجلس */
  const f = (o) => ({ o: [], c: [], pf: [], b: [], e: [], k: [], s: [], q: '', ...o });
  assert.deepEqual(riskRegister(st, f({ o: ['o2'] })).rows.map(r => r.id), ['b', 'c']);
  assert.deepEqual(riskRegister(st, f({ c: ['c1'] })).rows.map(r => r.id), ['a']);
  assert.deepEqual(riskRegister(st, f({ pf: ['p2'] })).rows.map(r => r.id), ['b', 'c']);
  /* المفاتيح والبحث */
  assert.deepEqual(riskRegister(st, null, { flags: { red: true } }).rows.map(r => r.id), ['a']);
  assert.deepEqual(riskRegister(st, null, { flags: { due: true }, today: '2026-01-01' }).rows.map(r => r.id), ['b']);
  assert.deepEqual(riskRegister(st, null, { q: 'خطر c' }).rows.map(r => r.id), ['c']);
  assert.equal(riskRegister({ hierarchy: st.hierarchy, full: {} }).total, 0);
});

test('riskCsv: رأس عربي وBOM، تهريب الفواصل والاقتباس، وحماية من حقن الصيغ، وبلا أعمدة مالية', () => {
  const csv = riskCsv([{ org: 'أ', council: 'م', portfolio: 'ن', item: 'ع، "x"', title: '=HYPERLINK(1)', likelihood: 5, impact: 4, score: 20, statusLabel: 'مفتوح', owner: '', mitigation: 'سطر\nثان', review_date: '' }]);
  assert.ok(csv.startsWith('﻿'));
  const [head, body] = csv.slice(1).split('\r\n');
  assert.equal(head.split(',').length, RISK_CSV_COLS.length);
  assert.ok(!/ميزانية|صرف|budget|spent|SAR|amount/i.test(head));
  assert.match(body, /"ع، ""x"""/);
  assert.match(body, /'=HYPERLINK/);
  assert.match(csv, /"سطر\nثان"/);
});

/* ─── الموجز بالكيان ─── */
const rows = () => ({
  orgs: [{ id: 'o1', name_ar: 'منظومة', sort_order: 1 }, { id: 'o2', name_ar: 'بصيرة', sort_order: 2 }, { id: 'o3', name_ar: 'مؤرشف', status: 'archived' }],
  councils: [{ id: 'c1', name_ar: 'تنفيذي', org_id: 'o1', sort_order: 1 }, { id: 'c2', name_ar: 'بصيرة', org_id: 'o2', sort_order: 2 }, { id: 'c3', name_ar: 'حر', sort_order: 3 }],
  portfolios: [{ id: 'p1', council_id: 'c1', name_ar: 'نمو' }, { id: 'p2', council_id: 'c2', name_ar: 'رؤية' }],
  concepts: [], project_phases: [], decisions: [], orbit_stages: [],
  items: [{ id: 'i1', entity_type: 'مبادرة', name_ar: 'أ', council_id: 'c1', portfolio_override_id: 'p1', orbit_decision: 'اعتماد الميزانية' },
    { id: 'i2', entity_type: 'مبادرة', name_ar: 'ب', council_id: 'c2', portfolio_override_id: 'p2' }],
  risks: [{ id: 'r', item_id: 'i2', title: 'تأخر', likelihood: 5, impact: 4, status: 'open' }]
});

test('orgGroups: بترتيب الكيانات الحية و«بلا كيان» آخراً، وفارغة بلا كيانات', () => {
  const r = rows();
  const g = orgGroups(r, r.councils, { isLive: (tb, o) => o.status !== 'archived' });
  assert.deepEqual(g.map(x => [x.name, x.councils.map(c => c.id)]), [['منظومة', ['c1']], ['بصيرة', ['c2']], ['بلا كيان', ['c3']]]);
  assert.deepEqual(orgGroups({ ...r, orgs: [] }, r.councils), []);
});

test('الموجز بالكيان: byOrg في النص والبريد، ولا يظهر مع مجموعة واحدة، وبلا مبالغ', () => {
  const b = briefFromRows(rows(), { now: Date.parse('2026-01-10T09:00:00Z') });
  assert.deepEqual(b.byOrg.map(x => x.name), ['منظومة', 'بصيرة', 'بلا كيان']);
  assert.equal(b.byOrg[1].counts.redRisks, 1);
  assert.equal(b.byOrg[0].counts.waiting, 1);
  const t = briefText(b);
  assert.match(t, /حسب الكيان \(By entity\)/);
  assert.match(t, /بصيرة: .*خطر أحمر/);
  const mail = briefEmail(b);
  assert.match(mail.html, /حسب الكيان/);
  assert.ok(!/SAR|ريال/.test(mail.html + t));
  assert.equal(orgFacts({}), 'لا شيء متأخر أو معلّق');
  const one = briefFromRows(rows(), { scope: ['c1'] });
  assert.equal(one.byOrg, undefined);
  assert.equal(briefFromRows({ ...rows(), orgs: [] }).byOrg, undefined);
});

test('النسخ المشتركة مطابقة، ودالة البريد تقرأ الكيانات بلا مبالغ', () => {
  for (const f of ['brief-source', 'brief-model', 'brief-email']) {
    assert.equal(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'),
      readFileSync(new URL(`../supabase/functions/_shared/${f}.js`, import.meta.url), 'utf8'), f);
  }
  const ts = readFileSync(new URL('../supabase/functions/brief-mailer/index.ts', import.meta.url), 'utf8');
  assert.match(ts, /from\("wb_orgs"\)\.select\("id,name_ar,sort_order,status,deleted_at"\)/);
  assert.ok(!/wb_item_finance/.test(ts.replace(/\/\*[\s\S]*?\*\//g, '')));
});

test('الصفحة والمسار: #risks محصور بصلاحية المحافظ، وبلا toLocaleDateString ولا ألوان حرفية', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.equal(canOpenView('risks', {}, { canSee: k => k === 'tree' }), false);
  assert.equal(canOpenView('risks', {}, { canSee: k => k === 'portfolios' }), true);
  assert.match(app, /if \(!canOpenView\(view, params, ga, store\)\)/);
  assert.match(app, /case 'risks':/);
  const v = readFileSync(new URL('../js/views/risks.js', import.meta.url), 'utf8');
  assert.match(v, /parseScoped/);
  assert.match(v, /bindFilterBar/);
  assert.ok(!/toLocaleDateString|#[0-9a-f]{6}/i.test(v));
});
