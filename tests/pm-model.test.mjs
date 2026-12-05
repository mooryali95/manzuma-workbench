/* v6.74 (مسار PM): مدير المشروع على مستوى العمل — النموذج النقي وعقد الترحيل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pm from '../js/pm-model.js';
import { SENSITIVE_METHODS } from '../js/outbox-model.js';

const rows = [
  { item_id: 'a', user_id: 'u1', role: 'pm' },
  { item_id: 'b', user_id: 'u1', role: 'member' },
  { item_id: 'a', user_id: 'u2', role: 'member' },
  { item_id: 'c', user_id: 'u2', role: 'boss' },          /* دور غير معروف يُهمل */
  { item_id: 'b', user_id: 'u1', role: 'pm' }              /* آخر صف للزوج يغلب */
];

test('normMembers: يُهمل الدور غير المعروف ويوحّد التكرار', () => {
  const n = pm.normMembers(rows);
  assert.equal(n.length, 3);
  assert.equal(n.find(r => r.item_id === 'b').role, 'pm');
});

test('isPmOf و pmItemIds', () => {
  assert.deepEqual([...pm.pmItemIds(rows, 'u1')].sort(), ['a', 'b']);
  assert.equal(pm.isPmOf(rows, 'u2', 'a'), false);
  assert.equal(pm.isPmOf(rows, null, 'a'), false);
});

test('canEditItem: الكاتب يعدّل الكل، والمقترِح لا، والمدير عمله فقط', () => {
  assert.equal(pm.canEditItem({ canWrite: true }, 'x'), true);
  assert.equal(pm.canEditItem({ canWrite: true, isProposer: true }, 'x'), false);
  assert.equal(pm.canEditItem({ rows, userId: 'u1' }, 'a'), true);
  assert.equal(pm.canEditItem({ rows, userId: 'u1' }, 'z'), false);
  assert.equal(pm.canEditItem({ rows, userId: 'u2' }, 'a'), false, 'العضو لا يعدّل');
});

test('pmPatchBlocked: الحقول البنيوية المتغيرة فقط', () => {
  const row = { id: 'a', parent_id: 'c1', name: 'x' };
  assert.deepEqual(pm.pmPatchBlocked({ name: 'y', parent_id: 'c1' }, row), []);
  assert.deepEqual(pm.pmPatchBlocked({ parent_id: 'c2' }, row), ['parent_id']);
  assert.deepEqual(pm.pmPatchBlocked({ deleted_at: '2026-01-01' }, row), ['deleted_at']);
});

test('myWorks: الحية فقط، المدارة أولاً ثم بالاسم', () => {
  const items = [{ id: 'a', name: 'ب' }, { id: 'b', name: 'أ' }, { id: 'z', name: 'غيره' }, { id: 'd', name: 'محذوف', deleted_at: 'x' }];
  const r = [...rows, { item_id: 'd', user_id: 'u1', role: 'pm' }, { item_id: 'e', user_id: 'u1', role: 'member' }];
  const items2 = [...items, { id: 'e', name: 'ت' }];
  const w = pm.myWorks(items2, r, 'u1');
  assert.deepEqual(w.map(x => x.item.id), ['b', 'a', 'e']);
  assert.deepEqual(w.map(x => x.role), ['pm', 'pm', 'member']);
});

test('assigneeOptions و resolveAssignee: من القائمة، والنص القديم يبقى للعرض', () => {
  const users = [{ user_id: 'u2', email: 'b@x' }, { user_id: 'u1', email: 'a@x' }, { user_id: 'u3', email: 'a@x' }, { email: 'noid@x' }];
  const { options, legacy } = pm.assigneeOptions(users, 'أحمد');
  assert.deepEqual(options.map(o => o.value), ['u1', 'u2']);
  assert.deepEqual(legacy, { value: '', label: 'أحمد', legacy: true });
  assert.equal(pm.assigneeOptions(users, 'a@x').legacy, null);
  assert.equal(pm.resolveAssignee(users, ' b@x '), 'u2');
  assert.equal(pm.resolveAssignee(users, 'أحمد'), null);
});

test('المنح حساس: يُرفض دون اتصال', () => {
  assert.equal(SENSITIVE_METHODS.setItemMember, 'access');
});

test('عقد الترحيل v6_74: الجدول والقيد والسياسات والحارس والدوال', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_74_pm_item_members.sql', import.meta.url), 'utf8');
  for (const s of ['CREATE TABLE IF NOT EXISTS public.wb_item_members', "CHECK (role IN ('pm', 'member'))",
    'ENABLE ROW LEVEL SECURITY', 'FUNCTION public.wb_is_item_pm(p_item text)', 'FUNCTION public.wb_set_item_member(',
    'FUNCTION public.wb_my_items()', 'FUNCTION public.wb_assignable_users()', 'wb_items_pm_update',
    'wb_phases_pm_write', 'trg_wb_items_pm_guard', "ERRCODE = '42501'"])
    assert.ok(sql.includes(s), s);
  assert.ok(!/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*wb_item_members/.test(sql), 'لا كتابة مباشرة على الجدول');
  for (const k of pm.PM_LOCKED) assert.ok(sql.includes(`'${k}'`), 'الحارس يقفل ' + k);
});
