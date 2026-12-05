/* v6.82 (N3 + X4): سجل العنصر وتصدير CSV — منطق نقي في js/audit-model.js */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldLabel, labeledDiff, scanRowHistory, auditCsv, AUDIT_CSV_COLS } from '../js/audit-model.js';

test('labeledDiff: تسميات عربية للحقول والمفتاح المجهول كما هو', () => {
  const l = labeledDiff({ old_row: { name: 'أ', zzz: 1 }, new_row: { name: 'ب', zzz: 2 } });
  assert.deepEqual(l, [['name', 'الاسم', 'أ', 'ب'], ['zzz', 'zzz', '1', '2']]);
  assert.equal(fieldLabel('orbit_stage'), 'المرحلة');
});

const mk = (i, rid) => ({ id: i, row_id: rid, table_name: 'wb_items', action: 'UPDATE', at: '2026-12-01T10:00:00Z', old_row: { name: 'a' }, new_row: { name: 'b' }, total: 0 });
function fake(all) {
  const calls = [];
  const list = async (q) => { calls.push(q); return all.slice(q.p_offset, q.p_offset + q.p_limit).map(r => ({ ...r, total: all.length })); };
  return { list, calls };
}

test('scanRowHistory: يرشّح بالمعرّف ويتوقف عند 20 ويستأنف من الإزاحة', async () => {
  const all = Array.from({ length: 100 }, (_, i) => mk(i, i % 3 === 0 ? 'X' : 'Y'));   /* 34 لـ X */
  const { list, calls } = fake(all);
  const a = await scanRowHistory(list, { table: 'wb_items', rowId: 'X', chunk: 25 });
  assert.equal(a.rows.length, 20);
  assert.ok(a.rows.every(r => r.row_id === 'X'));
  assert.equal(a.done, false);
  assert.ok(calls.every(q => q.p_table === 'wb_items' && q.p_actor === null));
  const b = await scanRowHistory(list, { table: 'wb_items', rowId: 'X', offset: a.offset, chunk: 25 });
  assert.equal(b.rows.length, 14);
  assert.equal(b.done, true);
  assert.deepEqual([...a.rows, ...b.rows].map(r => r.id), all.filter(r => r.row_id === 'X').map(r => r.id));
});

test('scanRowHistory: جدول غير مغطى أو معرّف فارغ لا يستدعي الخادم، وحدّ المسح يوقفه', async () => {
  const { list, calls } = fake([mk(1, 'X')]);
  assert.deepEqual((await scanRowHistory(list, { table: 'pg_authid', rowId: 'X' })).rows, []);
  assert.deepEqual((await scanRowHistory(list, { table: 'wb_items', rowId: '' })).rows, []);
  assert.equal(calls.length, 0);
  const many = fake(Array.from({ length: 1000 }, (_, i) => mk(i, 'Y')));
  const r = await scanRowHistory(many.list, { table: 'wb_items', rowId: 'X', chunk: 10, maxChunks: 3 });
  assert.equal(many.calls.length, 3);
  assert.equal(r.offset, 30);
  assert.equal(r.done, false);
});

test('auditCsv: BOM وعناوين عربية وصف لكل حقل، والأسرار محجوبة، وحماية من حقن الصيغ', () => {
  const csv = auditCsv([
    { at: '2026-12-01T10:00:00Z', actor_email: 'o@x.y', table_name: 'wb_invites', row_id: 'r1', action: 'UPDATE',
      old_row: { role: 'viewer', token: 'SECRET-1' }, new_row: { role: '=cmd()', token: 'SECRET-2' } },
    { at: '2026-12-01T10:00:00Z', actor: null, table_name: 'wb_items', row_id: 'r2', action: 'DELETE', old_row: null, new_row: null },
  ]);
  assert.ok(csv.startsWith('﻿'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], AUDIT_CSV_COLS.join(','));
  assert.equal(lines.length, 3);
  assert.ok(!csv.includes('SECRET'));
  assert.ok(lines[1].includes('الدور') && lines[1].includes("'=cmd()") && lines[1].includes('الدعوات') && lines[1].includes('تعديل'));
  assert.ok(lines[2].includes('النظام') && lines[2].includes('حذف'));
});
