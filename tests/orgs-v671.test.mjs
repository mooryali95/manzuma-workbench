/* v6.71: طبقة الكيانات — النطاق في الرابط، والصلاحيات بمنحة الكيان، والمالية بلا مبالغ، والمبدّل بأربعة مستويات */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseScoped, serializeFilters, setOrgResolver, setLiveCouncils, clearScope, FIELDS } from '../js/filters.js';
import { effectiveRole, canSeeOrg, grantsFromChoice, orgChoiceFromGrants, accessSummary } from '../js/access-model.js';
import { AMOUNTS_ENABLED, withoutAmounts, financeSource, FINANCE_PLACEHOLDER } from '../js/finance-model.js';
import { SCOPE_KEYS, adminHref } from '../js/admin-tabs-model.js';
import { deriveScope } from '../js/scope-sync.js';

globalThis.sessionStorage = { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } };
const COUNCILS = { o1: ['c1', 'c2'], o2: ['c3'] };

test('f_o: الكيان يشتق مجالسه في الذاكرة دون كتابتها في الرابط، والروابط القديمة تعمل', () => {
  setLiveCouncils(() => ['c1', 'c2', 'c3']);
  setOrgResolver({ live: () => ['o1', 'o2'], councils: (o) => COUNCILS[o] || [] });
  assert.equal(FIELDS.o.param, 'f_o');
  const f = parseScoped({ f_o: 'o1' });
  assert.deepEqual(f.o, ['o1']);
  assert.deepEqual(f.c, ['c1', 'c2']);
  assert.deepEqual(serializeFilters(f), { f_o: 'o1' });
  /* f_c صريح يغلب، والرابط القديم بلا f_o كما هو */
  assert.deepEqual(parseScoped({ f_o: 'o1', f_c: 'c2' }).c, ['c2']);
  assert.deepEqual(serializeFilters(parseScoped({ f_c: 'c3' })), { f_c: 'c3' });
  /* #org?o= */
  assert.deepEqual(parseScoped({ o: 'o2' }).c, ['c3']);
  /* كيان لم يعد حياً يُسقط */
  assert.deepEqual(parseScoped({ f_o: 'gone' }).o, []);
  clearScope();
  setOrgResolver(null);
});

test('منحة الكيان تشمل كل مجالسه (مطابق wb_can_see_council وwb_council_role_for)', () => {
  const orgOf = (cid) => ({ c1: 'o1', c2: 'o1', c3: 'o2' }[cid] ?? null);
  const rows = [{ org_id: 'o1', role: 'viewer' }];
  assert.equal(effectiveRole('editor', rows, 'c1', false, orgOf), 'viewer');
  assert.equal(effectiveRole('editor', rows, 'c2', false, orgOf), 'viewer');
  assert.equal(effectiveRole('editor', rows, 'c3', false, orgOf), null);
  /* صف المجلس يغلب صف الكيان */
  assert.equal(effectiveRole('editor', [...rows, { council_id: 'c2', role: null }], 'c2', false, orgOf), 'editor');
  assert.equal(canSeeOrg('editor', rows, 'o1', false, () => []), true);
  assert.equal(canSeeOrg('editor', rows, 'o2', false, (o) => COUNCILS[o]), false);
  assert.equal(canSeeOrg('editor', [{ council_id: 'c3' }], 'o2', false, (o) => COUNCILS[o]), true);
  const g = grantsFromChoice({ c1: 'inherit', c2: 'inherit', c3: 'none' }, ['c1', 'c2', 'c3'], 'editor',
    { orgChoice: { o1: 'viewer', o2: 'none' }, councilsOfOrg: (o) => COUNCILS[o] });
  assert.deepEqual(g, [{ org_id: 'o1', role: 'viewer' }]);
  assert.deepEqual(orgChoiceFromGrants(g, ['o1', 'o2']), { o1: 'viewer', o2: 'none' });
  assert.match(accessSummary({ role: 'editor', rows: g, allCouncils: false }, [], [{ id: 'o1', name_ar: 'منظومة' }]), /الكيان منظومة/);
});

test('المالية: لا مبالغ في الحوكمة، وحالة الربط ظاهرة', () => {
  assert.equal(AMOUNTS_ENABLED, false);
  const F = withoutAmounts({ budget: 10, spent: 5, valueAmount: 3, pct: 50, tone: 'ok', redRisks: 1, valueLevels: { high: 1 } });
  assert.equal(F.budget, null); assert.equal(F.spent, null); assert.equal(F.valueAmount, null); assert.equal(F.pct, null);
  assert.equal(F.redRisks, 1);
  assert.equal(financeSource({ has_finance: true, ruya_company_id: 'r1' }).badge, '🔗');
  assert.equal(financeSource({ has_finance: true }, { proposal: { id: 'x' } }).badge, '⏳');
  assert.equal(financeSource({ has_finance: false }).badge, '—');
  assert.equal(financeSource({ has_finance: true }).badge, '⚠');
  assert.match(FINANCE_PLACEHOLDER, /رؤية/);
});

test('الإدارة والمبدّل: o/f_o في روابط النطاق، والشارة بالكيان', () => {
  assert.ok(SCOPE_KEYS.includes('o') && SCOPE_KEYS.includes('f_o'));
  assert.match(adminHref('structure', { f_o: 'o1' }), /f_o=o1/);
  const store = { councils: [{ id: 'c1', name_ar: 'تنفيذي', org_id: 'o1' }], orgs: [{ id: 'o1', name_ar: 'منظومة الخبرة' }] };
  const s = deriveScope('board', { f_o: 'o1' }, store);
  assert.equal(s.label.kind, 'org');
  assert.equal(s.orgId, 'o1');
  assert.match(s.label.text, /منظومة الخبرة/);
  assert.equal(deriveScope('board', { f_c: 'c1' }, store).orgId, 'o1');
});

test('الترحيل v6_71: آمن للتكرار ولا يحذف بيانات المالية', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_71_orgs.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.wb_orgs/);
  assert.match(sql, /wb_org_access/);
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
  assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /DROP\s+(TABLE|COLUMN)/i);
  assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /wb_item_finance[^;]*(DELETE|TRUNCATE|DROP)/i);
});
