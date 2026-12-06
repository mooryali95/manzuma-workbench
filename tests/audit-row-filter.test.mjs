/* v6.82 (K): صفحات سجل العنصر عبر wb_audit_for_row بالمفتاح، والرجوع إلى المسح قبل الترحيل */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowHistoryQuery, nextRowCursor, isMissingRpc, loadRowHistory } from '../js/audit-model.js';

/* 45 صفاً، كل صفّين بالوقت نفسه (اختبار التساوي) */
const rows = Array.from({ length: 45 }, (_, i) => ({ id: 1000 - i, at: new Date(Date.UTC(2026, 11, 1, 10, 0, 45 - Math.floor(i / 2))).toISOString(), row_id: 'X', table_name: 'wb_items' }));
/* محاكاة الخادم: ترتيب (at, id) تنازلياً وشرط المفتاح كما في الترحيل */
const server = (calls) => async (q) => {
  calls.push(q);
  return rows.filter(r => r.row_id === q.p_row_id && (q.p_before == null || r.at < q.p_before || (q.p_before_id != null && r.at === q.p_before && r.id < q.p_before_id))).slice(0, q.p_limit);
};
const opt = { table: 'wb_items', rowId: 'X' };

test('rowHistoryQuery: تحقق وحدود ومؤشر', () => {
  assert.equal(rowHistoryQuery('pg_authid', 'X'), null);
  assert.equal(rowHistoryQuery('wb_items', ''), null);
  assert.equal(rowHistoryQuery('wb_items', 'x'.repeat(201)), null);
  assert.deepEqual(rowHistoryQuery('wb_items', 'X'), { p_table: 'wb_items', p_row_id: 'X', p_before: null, p_limit: 20, p_before_id: null });
  assert.equal(rowHistoryQuery('wb_items', 'X', null, 999).p_limit, 200);
  assert.equal(rowHistoryQuery('wb_items', 'X', null, -5).p_limit, 1);
  const q = rowHistoryQuery('wb_items', 'X', { at: 'not-a-date', id: 3 });
  assert.equal(q.p_before, null); assert.equal(q.p_before_id, null);
  const k = rowHistoryQuery('wb_items', 7, { at: '2026-12-01T10:00:00Z', id: '12' });
  assert.equal(k.p_row_id, '7'); assert.equal(k.p_before_id, 12);
});

test('nextRowCursor: آخر صف مؤشر، والصفحة القصيرة نهاية', () => {
  assert.deepEqual(nextRowCursor([{ at: 'a', id: 1 }, { at: 'b', id: 2 }], 2), { cursor: { at: 'b', id: 2 }, done: false });
  assert.deepEqual(nextRowCursor([{ at: 'a', id: 1 }], 2), { cursor: null, done: true });
  assert.deepEqual(nextRowCursor([], 20), { cursor: null, done: true });
});

test('isMissingRpc: 42883 وPGRST202 فقط، لا أخطاء الصلاحية', () => {
  assert.ok(isMissingRpc({ code: '42883' }));
  assert.ok(isMissingRpc({ code: 'PGRST202' }));
  assert.ok(!isMissingRpc({ code: '42501', message: 'owner only' }));
  assert.ok(!isMissingRpc(new Error('network')));
});

test('loadRowHistory: صفحات بالمفتاح بلا تكرار ولا فقد مع تساوي الوقت', async () => {
  const calls = [];
  const src = { forRow: server(calls), list: async () => { throw new Error('لا مسح'); } };
  let st = {}, done = false, n = 0;
  const got = [];
  while (!done && n++ < 10) { const r = await loadRowHistory(src, st, opt); got.push(...r.rows); st = r.state; done = r.done; }
  assert.deepEqual(got.map(r => r.id), rows.map(r => r.id));
  assert.equal(calls.length, 3);
  assert.equal(st.mode, 'rpc');
});

test('loadRowHistory: الخطأ لا يقدّم الحالة فتنجح الإعادة', async () => {
  const calls = [];
  const ok = server(calls);
  let fail = false;
  const src = { forRow: async (q) => { if (fail) throw Object.assign(new Error('timeout'), { code: '57014' }); return ok(q); } };
  const a = await loadRowHistory(src, {}, opt);
  fail = true;
  await assert.rejects(loadRowHistory(src, a.state, opt));
  fail = false;
  const b = await loadRowHistory(src, a.state, opt);
  assert.equal(b.rows[0].id, rows[20].id);
});

test('loadRowHistory: الدالة غير موجودة → يرجع إلى المسح ويبقى عليه', async () => {
  let rpc = 0;
  const src = {
    forRow: async () => { rpc++; throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202' }); },
    list: async (q) => rows.slice(q.p_offset, q.p_offset + q.p_limit).map(r => ({ ...r, total: rows.length })),
  };
  const a = await loadRowHistory(src, {}, opt);
  assert.equal(a.rows.length, 20); assert.equal(a.state.mode, 'scan');
  const b = await loadRowHistory(src, a.state, opt);
  assert.equal(rpc, 1);
  assert.deepEqual([...a.rows, ...b.rows].map(r => r.id), rows.slice(0, 40).map(r => r.id));
  /* بلا forRow أصلاً (الوضع المحلي) → مسح مباشرة */
  const c = await loadRowHistory({ list: src.list }, {}, opt);
  assert.equal(c.state.mode, 'scan');
  /* خطأ صلاحية لا يُبتلع بالرجوع */
  await assert.rejects(loadRowHistory({ forRow: async () => { throw Object.assign(new Error('owner only'), { code: '42501' }); }, list: src.list }, {}, opt));
});

test('ترحيل v6_82: مالك فقط، search_path، سحب العام، حدّ 1..200، الحجب، بلا فهرس مكرر، wb_audit_list باقية', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_82_audit_row_filter.sql', import.meta.url), 'utf8');
  assert.match(sql, /wb_audit_for_row[\s\S]*SECURITY DEFINER SET search_path = public/);
  assert.match(sql, /wb_current_role\(\) IS DISTINCT FROM 'owner'/);
  assert.match(sql, /auth\.uid\(\) IS NULL/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.wb_audit_for_row\([^)]*\) FROM PUBLIC, anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.wb_audit_for_row\([^)]*\) TO authenticated;/);
  assert.match(sql, /least\(greatest\(coalesce\(p_limit, 20\), 1\), 200\)/);
  assert.match(sql, /wb_audit_redact\(a\.old_row\)[\s\S]*wb_audit_redact\(a\.new_row\)/);
  assert.doesNotMatch(sql, /CREATE (UNIQUE )?INDEX/i);
  assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /wb_audit_list/);
});
