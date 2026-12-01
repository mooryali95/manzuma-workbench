/* v6.62 (RC-04): ثبات سجل القرار — دوال نقية + فحص نص الترحيل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveCouncil, supersedeChain, decisionStatus, clearsPendingDecision, openActions, minutesText } from '../js/decisions-model.js';

const data = {
  portfolios: [{ id: 'p1', council_id: 'c_a' }, { id: 'p2', council_id: 'c_b' }],
  concepts: [{ id: 'k1', council_id: 'c_k' }, { id: 'k2', portfolio_id: 'p2' }, { id: 'k3' }],
  items: [
    { id: 'i1', portfolio_override_id: 'p1', parent_id: 'k1' },
    { id: 'i2', parent_id: 'k1' },
    { id: 'i3', parent_id: 'k2' },
    { id: 'i4', parent_id: 'k3', parent_item_id: 'i3' },
    { id: 'i5' },
    { id: 'l1', parent_item_id: 'l2' }, { id: 'l2', parent_item_id: 'l1' }
  ]
};

test('اشتقاق المجلس: التجاوز ثم المفهوم ثم محفظة المفهوم ثم الأب، ولا افتراضي', () => {
  assert.equal(deriveCouncil('i1', data), 'c_a');
  assert.equal(deriveCouncil('i2', data), 'c_k');
  assert.equal(deriveCouncil('i3', data), 'c_b');
  assert.equal(deriveCouncil('i4', data), 'c_b');
  assert.equal(deriveCouncil('i5', data), null);
  assert.equal(deriveCouncil('missing', data), null);
  assert.equal(deriveCouncil('l1', data), null);   // حلقة آمنة
});

const ds = [
  { id: 'a', item_id: 'x', outcome: 'أ', decided_at: '2026-10-01' },
  { id: 'b', item_id: 'x', outcome: 'ب', decided_at: '2026-10-05', supersedes_id: 'a' },
  { id: 'c', item_id: 'x', outcome: 'ج', decided_at: '2026-10-09', supersedes_id: 'b' },
  { id: 'v', item_id: 'x', outcome: 'د', decided_at: '2026-10-10', voided_at: '2026-10-11', void_reason: 'خطأ إدخال', action: 'س' }
];

test('سلسلة التصحيح من الأقدم إلى الأحدث من أي حلقة فيها', () => {
  assert.deepEqual(supersedeChain(ds, 'b').map(d => d.id), ['a', 'b', 'c']);
  assert.deepEqual(supersedeChain(ds, 'a').map(d => d.id), ['a', 'b', 'c']);
  assert.deepEqual(supersedeChain(ds, 'zz'), []);
  const loop = [{ id: 'm', supersedes_id: 'n' }, { id: 'n', supersedes_id: 'm' }];
  assert.ok(supersedeChain(loop, 'm').length <= 2);
});

test('حالة العرض: مُبطَل بسببه، مصحَّح، حالي', () => {
  assert.equal(decisionStatus(ds[3], ds).state, 'voided');
  assert.match(decisionStatus(ds[3], ds).label, /خطأ إدخال/);
  assert.equal(decisionStatus(ds[0], ds).state, 'superseded');
  assert.equal(decisionStatus(ds[2], ds).state, 'current');
});

test('المُبطَل خارج المتابعة والمحضر', () => {
  assert.equal(openActions(ds).length, 0);
  assert.match(minutesText({ title: 'ت', date: '2026-10-11', decisions: [ds[3]] }), /لم تُتخذ قرارات/);
});

test('نموذج المدار لا يمسح قراراً منتظراً', () => {
  assert.equal(clearsPendingDecision('هل نطلق؟', null), true);
  assert.equal(clearsPendingDecision('هل نطلق؟', '  '), true);
  assert.equal(clearsPendingDecision('هل نطلق؟', 'صيغة أخرى'), false);
  assert.equal(clearsPendingDecision(null, null), false);
  assert.equal(clearsPendingDecision('', 'جديد'), false);
});

test('ترحيل v6_62: لا رجوع إلى council_manzuma، ولا حذف، والدوال آمنة', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_62_decision_integrity.sql', import.meta.url), 'utf8');
  const code = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(code, /'council_manzuma'/);
  assert.doesNotMatch(code, /DELETE\s+FROM/i);
  assert.match(code, /REVOKE DELETE ON public\.wb_decisions FROM authenticated/);
  assert.match(code, /set_config\('wb\.decision_ctx', '1', true\)/);
  assert.match(code, /NEW\.outcome\s+:= OLD\.outcome/);
  assert.match(code, /NEW\.question\s+:= OLD\.question/);
  for (const fn of ['wb_void_decision', 'wb_complete_action', 'wb_decision_council']) assert.match(code, new RegExp(`FUNCTION public\\.${fn}\\(`));
  assert.match(code, /wb_void_decision[\s\S]*?SECURITY DEFINER SET search_path = public/);
});

test('النسخة المشتركة مطابقة', () => {
  const a = readFileSync(new URL('../js/decisions-model.js', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../supabase/functions/_shared/decisions-model.js', import.meta.url), 'utf8');
  assert.equal(a, b);
});

test('v6.62: openActions تستبعد التكليف على قرار مُصحَّح فلا يُعدّ مرتين', async () => {
  const { openActions } = await import('../js/decisions-model.js');
  const ds = [
    { id: 'a', item_id: 'i', action: 'خطوة', decided_at: '2026-01-01' },
    { id: 'b', item_id: 'i', action: 'خطوة مصحّحة', supersedes_id: 'a', decided_at: '2026-01-02' }
  ];
  assert.deepEqual(openActions(ds).map(d => d.id), ['b']);
});

test('v6.62: ترحيل القرار — التصحيح لا يمسح السؤال المنتظر، والإدراج المسبق في v6_62c مرة واحدة', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync(new URL('../supabase/migrations/v6_62_decision_integrity.sql', import.meta.url), 'utf8');
  assert.match(sql, /IF p_supersedes IS NULL THEN\s+PERFORM set_config\('wb.decision_ctx'/);
  assert.match(sql, /wb_withdraw_pending/);
  const c = readFileSync(new URL('../supabase/migrations/v6_62c_council_access_closed.sql', import.meta.url), 'utf8');
  assert.match(c, /information_schema\.columns[\s\S]*ADD COLUMN all_councils[\s\S]*UPDATE public\.wb_user_roles/);
  assert.doesNotMatch(c, /r\.role = 'owner'\s*\n?\s*OR/);
});
