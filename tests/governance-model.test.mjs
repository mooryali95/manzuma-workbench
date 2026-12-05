import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAudit, filterAudit, auditSummary, auditCsv, csvCell, changedKeys, agendaFor, agendaText,
  decisionNotices, decisionsIntegrity } from '../js/governance-model.js';
import { dataHealth } from '../js/data-health-model.js';
import { visibleTabs } from '../js/admin-tabs-model.js';

const A = [
  { id: 1, at: '2026-12-01T09:00:00Z', actor: 'u1', table_name: 'wb_items', row_id: 'i1', action: 'INSERT', new_row: { id: 'i1', name: 'مشروع' } },
  { id: 2, at: '2026-12-03T09:00:00Z', actor: 'u2', table_name: 'wb_items', row_id: 'i1', action: 'UPDATE', old_row: { id: 'i1', name: 'مشروع', updated_at: 'a' }, new_row: { id: 'i1', name: 'مشروع ٢', updated_at: 'b' } },
  { id: 3, at: '2026-12-04T09:00:00Z', actor: 'u1', table_name: 'wb_decisions', row_id: 'd1', action: 'DELETE', old_row: { id: 'd1', outcome: 'نعم' } }
];

test('normalizeAudit و changedKeys بلا حقول الختم', () => {
  const r = normalizeAudit(A[1]);
  assert.equal(r.table, 'wb_items'); assert.equal(r.name, 'مشروع ٢'); assert.deepEqual(r.changed, ['name']);
  assert.deepEqual(changedKeys(null, {}), []);
  const l = normalizeAudit({ id: 9, actor: 'x', action: 'delete_item', entity: 'items', created_at: '2026-01-01' });
  assert.equal(l.action, 'DELETE'); assert.equal(l.table, 'wb_items');
});

test('filterAudit: الجدول والفعل والفاعل والمدى والنص، الأحدث أولاً', () => {
  assert.deepEqual(filterAudit(A).map(r => r.id), ['3', '2', '1']);
  assert.equal(filterAudit(A, { table: 'wb_items' }).length, 2);
  assert.equal(filterAudit(A, { action: 'DELETE' })[0].id, '3');
  assert.equal(filterAudit(A, { actor: 'U2' }).length, 1);
  assert.deepEqual(filterAudit(A, { from: '2026-12-02', to: '2026-12-03' }).map(r => r.id), ['2']);
  assert.equal(filterAudit(A, { q: 'name' }).length, 1);
  const s = auditSummary(filterAudit(A));
  assert.equal(s.total, 3); assert.equal(s.DELETE, 1); assert.deepEqual(s.actors, ['u1', 'u2']);
});

test('auditCsv: BOM وترويسة وحماية من حقن الصيغ', () => {
  const csv = auditCsv(filterAudit(A));
  assert.ok(csv.startsWith('﻿at,actor,table'));
  assert.equal(csv.trim().split('\r\n').length, 4);
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});

const FULL = {
  councils: [{ id: 'c1', name_ar: 'أ' }, { id: 'c2', name_ar: 'ب' }],
  portfolios: [{ id: 'p1', council_id: 'c1' }, { id: 'p2', council_id: 'c2' }],
  concepts: [{ id: 'k1', portfolio_id: 'p1' }, { id: 'k2', portfolio_id: 'p2' }],
  projects: [
    { id: 'i1', name_ar: 'مشروع ١', parent_id: 'k1', orbit_decision: 'هل نبدأ؟' },
    { id: 'i2', name_ar: 'مشروع ٢', parent_id: 'k2', orbit_decision: 'هل نوقف؟' },
    { id: 'i3', name_ar: 'مؤرشف', parent_id: 'k1', orbit_decision: 'سؤال', archived_at: '2026-01-01' }
  ],
  decisions: [{ id: 'd1', item_id: 'i1', council_id: 'c1', outcome: 'نعم', action: 'جهّز', action_due: '2026-12-01', decided_at: '2026-11-01' }]
};

test('agendaFor: المنتظر الحي في المجلس، والتكليفات المفتوحة', () => {
  const a = agendaFor(FULL, 'c1', Date.parse('2026-12-05T08:00:00Z'));
  assert.deepEqual(a.pending.map(p => p.id), ['i1']);
  assert.equal(a.followUp.length, 1); assert.equal(a.followUp[0].state, 'overdue'); assert.equal(a.followUp[0].itemName, 'مشروع ١');
  assert.equal(agendaFor(FULL, 'c2').followUp.length, 0);
  assert.equal(agendaFor(FULL, '').pending.length, 2);
  const t = agendaText({ title: 'مجلس أ', date: 'اليوم', ...a });
  assert.match(t, /أولاً: قرارات مطلوبة \(1\)/); assert.match(t, /هل نبدأ؟/); assert.match(t, /ثانياً: متابعة التكليفات \(1\)/);
});

test('decisionNotices: الإبطال والتصحيح بعد آخر اطلاع، لا ما صنعه المرء', () => {
  const ds = [
    { id: 'a', item_id: 'i1', outcome: 'قديم', decided_at: '2026-11-01' },
    { id: 'b', item_id: 'i1', outcome: 'جديد', supersedes_id: 'a', decided_at: '2026-12-02', decided_by: 'x@y' },
    { id: 'c', item_id: 'i1', outcome: 'مُبطل', voided_at: '2026-12-03', void_reason: 'خطأ', voided_by: 'me@y' },
    { id: 'd', item_id: 'i1', outcome: 'مُبطل قديماً', voided_at: '2026-10-03', void_reason: 'خطأ' }
  ];
  const n = decisionNotices(ds, '2026-12-01');
  assert.deepEqual(n.map(x => x.type), ['voided', 'superseded']);
  assert.match(n[1].text, /قديم.*جديد/);
  assert.deepEqual(decisionNotices(ds, '2026-12-01', 'ME@y').map(x => x.id), ['b']);
});

test('decisionsIntegrity وتكامله في صحة البيانات', () => {
  const ds = [
    { id: 'a', item_id: 'i1', outcome: 'x' },
    { id: 'b', item_id: 'i1', outcome: 'y', supersedes_id: 'a' },
    { id: 'c', item_id: 'i1', outcome: 'z', supersedes_id: 'a' },
    { id: 'd', item_id: 'i2', outcome: 'w', supersedes_id: 'zz' },
    { id: 'e', item_id: 'i2', outcome: '', voided_at: '2026-01-01' },
    { id: 'f', item_id: 'i2', outcome: 'f', supersedes_id: 'g' }, { id: 'g', item_id: 'i2', outcome: 'g', supersedes_id: 'f' }
  ];
  const r = decisionsIntegrity({ decisions: ds }, [{ table_name: 'wb_decisions', action: 'DELETE', row_id: 'q' }]);
  const codes = new Set(r.issues.map(i => i.code));
  for (const c of ['double_superseded', 'missing_supersedes', 'no_outcome', 'void_no_reason', 'cycle', 'purged']) assert.ok(codes.has(c), c);
  assert.equal(r.ok, false);
  assert.equal(decisionsIntegrity({ decisions: [{ id: 'a', item_id: 'i', outcome: 'ok' }] }).ok, true);
  assert.deepEqual(dataHealth({ full: { decisions: [] } }).decisionIssues, []);
  assert.equal(dataHealth({ full: {} }).decisionIssues, null);
});

test('«السجل» تبويب للمالك وحده', () => {
  assert.ok(visibleTabs(null).some(t => t.key === 'audit'));
  assert.ok(!visibleTabs({ isOwner: false, canWrite: true }).some(t => t.key === 'audit'));
});

test('ترحيل v6_74: حارس الحذف وفحص السلامة ومتكرر بأمان', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_74_gov_audit_integrity.sql', import.meta.url), 'utf8');
  assert.match(sql, /BEFORE DELETE ON public\.wb_decisions/);
  assert.match(sql, /BEFORE DELETE ON public\.wb_audit/);
  assert.match(sql, /wb_decisions_integrity\(\)/);
  assert.match(sql, /DROP TRIGGER IF EXISTS wb_decisions_no_delete/);
  assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION public\.wb_decisions_integrity\(\) TO [^;]*anon/);
});
