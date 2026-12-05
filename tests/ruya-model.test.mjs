/* المرحلة 2: الربط بـ«رؤية» — المطابق والتوقيع (متجهات عقد v1) والقِدم والتشغيل الموازي */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  normName, similarity, suggestLinks, rankProjects, signFeed, feedHeaders, feedMessage, chunk, isStale, snapshotRow, snapshotChanged,
  workLinkStatus, diffPair, parallelRows, parallelCsv, parallelCsvName, csvCell, unavailableRow, isUnavailable, linkConflict, suggestCompany, unlinkedWorks, needsFinanceLink, STALE_MS
} from '../js/ruya-model.js';

const SECRET = 'test-secret-ruya-feed-v1', TS = '1764936000', NONCE = '9f1c2a7e5b3d4c60';
const T1 = '{"op":"summaries","project_ids":["11111111-1111-4111-8111-111111111111"]}';
const T2 = '{"op":"companies"}';

test('HMAC: متجها العقد T1 و T2', async () => {
  assert.equal(await signFeed(SECRET, TS, NONCE, T1), 'v1=76f27e0f910991364aaeebcca632b048fd7f03e46543e2751a4661d427907186');
  assert.equal(await signFeed(SECRET, TS, NONCE, T2), 'v1=e64a92158f8ad600cb084f8e7170a8c04ee9fba5fafca0889d3def3795fa6693');
});
test('HMAC: T3 مسافة زائدة تغيّر التوقيع، والرسالة v1:ts:nonce:body', async () => {
  const a = await signFeed(SECRET, TS, NONCE, T1);
  assert.notEqual(await signFeed(SECRET, TS, NONCE, T1.replace(':[', ': [')), a);
  assert.equal(feedMessage(TS, NONCE, T2), `v1:${TS}:${NONCE}:${T2}`);
});
test('feedHeaders: ثوانٍ يونكس و nonce صالح وتوقيع للجسم نفسه', async () => {
  const h = await feedHeaders(SECRET, T2, { now: 1764936000500 });
  assert.equal(h['x-ruya-ts'], TS);
  assert.match(h['x-ruya-nonce'], /^[A-Za-z0-9_-]{16,64}$/);
  assert.equal(h['x-ruya-sig'], await signFeed(SECRET, TS, h['x-ruya-nonce'], T2));
  const h2 = await feedHeaders(SECRET, T2);
  assert.notEqual(h2['x-ruya-nonce'], h['x-ruya-nonce'], 'nonce جديد لكل طلب');
});
test('chunk: دفعات 200', () => {
  assert.deepEqual(chunk([...Array(450).keys()]).map(c => c.length), [200, 200, 50]);
});

test('normName: التشكيل والتطويل والهمزات والتاء والياء و«ال»', () => {
  assert.equal(normName('المَـشْرُوعُ  الأوّل'), 'مشروع اول');
  assert.equal(normName('إدارة المرافق'), 'اداره مرافق');
  assert.equal(normName('مستشفى آل'), 'مستشفي ال');
  assert.equal(normName('  '), '');
});
test('similarity: المطابق بعد التطبيع = 1، والمختلف منخفض', () => {
  assert.equal(similarity('منصة الحوكمة', 'منصّة حوكمة'), 1);
  assert.ok(similarity('تطوير منصة الحوكمة', 'منصة الحوكمة') >= 0.6);
  assert.ok(similarity('مشروع المالية', 'برنامج التدريب') < 0.3);
  assert.equal(similarity('', 'x'), 0);
});
test('suggestLinks: ≥0.6، الأعلى أولاً، لا لعمل له قرار ولا لمشروع مربوط، والحصر بشركة الكيان', () => {
  const items = [{ id: 'w1', name: 'مشروع المالية', org_id: 'o1' }, { id: 'w2', name: 'منصة الحوكمة', org_id: 'o1' }, { id: 'w3', name: 'التدريب', org_id: 'o2' }];
  const projects = [
    { id: 'p1', name: 'مشروع الماليه', company_id: 'c1' }, { id: 'p2', name: 'منصة الحوكمة', company_id: 'c1', gov_item_id: 'x' },
    { id: 'p3', name: 'منصة حوكمه', company_id: 'c1' }, { id: 'p4', name: 'تدريب', company_id: 'c9' }];
  const s = suggestLinks({ items, projects, links: [], companyOf: (o) => (o === 'o1' ? 'c1' : o === 'o2' ? 'c2' : null) });
  assert.deepEqual(s.map(x => [x.item_id, x.ruya_project_id]).sort(), [['w1', 'p1'], ['w2', 'p3']]);
  assert.ok(s.every(x => x.score >= 0.6));
  assert.ok(!s.some(x => x.ruya_project_id === 'p2'), 'p2 مربوط في رؤية');
  assert.ok(!s.some(x => x.item_id === 'w3'), 'p4 خارج شركة الكيان');
  const decided = suggestLinks({ items, projects, links: [{ item_id: 'w1', status: 'no_finance', ruya_project_id: null }] });
  assert.ok(!decided.some(x => x.item_id === 'w1'), 'قرار المالك نهائي');
  const taken = suggestLinks({ items, projects, links: [{ item_id: 'w9', status: 'linked', ruya_project_id: 'p1' }] });
  assert.ok(!taken.some(x => x.ruya_project_id === 'p1'), 'مشروع مربوط بعمل آخر');
});
test('rankProjects و suggestCompany', () => {
  assert.equal(rankProjects('منصة الحوكمة', [{ id: 'a', name: 'تدريب' }, { id: 'b', name: 'منصة حوكمة' }])[0].id, 'b');
  const cs = suggestCompany({ id: 'o1', name_ar: 'شركة منظومة', name_en: 'Manzuma' }, [{ id: 'c1', name: 'منظومة' }, { id: 'c2', name: 'شركة منظومة' }]);
  assert.equal(cs.company_id, 'c2');
  assert.equal(suggestCompany({ id: 'o1', name_ar: 'x', ruya_company_id: 'c1' }, [{ id: 'c1', name: 'x' }]), null);
  assert.equal(suggestCompany({ id: 'o1', name_ar: 'منظومة' }, [{ id: 'c1', name: 'منظومة' }], { orgs: [{ id: 'o2', ruya_company_id: 'c1' }] }), null);
});

test('isStale: أكثر من ساعة، والتاريخ الفاسد قديم', () => {
  const now = Date.parse('2026-12-05T10:00:00Z');
  assert.equal(isStale('2026-12-05T09:30:00Z', now), false);
  assert.equal(isStale('2026-12-05T09:00:00Z', now), false);
  assert.equal(isStale(new Date(now - STALE_MS - 1).toISOString(), now), true);
  assert.equal(isStale(null, now), true);
});
test('snapshotRow: SAR فقط، والأرقام رقمية أو null؛ snapshotChanged', () => {
  const s = { project_id: 'p1', currency: 'SAR', bac: '800000.00', cpi: 1.125, ev: null, data_quality_flags: ['no_start_date'], computed_at: 'c' };
  const r = snapshotRow('w1', s, '2026-12-05T09:00:00Z', 'n');
  assert.equal(r.bac, 800000); assert.equal(r.cpi, 1.125); assert.equal(r.ev, null); assert.equal(r.as_of, '2026-12-05T09:00:00Z');
  assert.equal(snapshotRow('w1', { ...s, currency: 'USD' }, 'x'), null);
  assert.equal(snapshotChanged(null, r), true);
  assert.equal(snapshotChanged(r, { ...r, as_of: 'later' }), false);
  assert.equal(snapshotChanged(r, { ...r, bac: 1 }), true);
  assert.equal(snapshotChanged(r, { ...r, data_quality_flags: [] }), true);
});
test('workLinkStatus: الشارات الأربع و«غير متاح في رؤية»', () => {
  assert.equal(workLinkStatus({ status: 'linked', ruya_project_id: 'p1' }).badge, '🔗');
  assert.equal(workLinkStatus({ status: 'suggested' }).badge, '⏳');
  assert.equal(workLinkStatus({ status: 'no_finance' }).badge, '—');
  assert.equal(workLinkStatus(null).badge, '⚠');
  assert.equal(workLinkStatus({ status: 'linked', ruya_project_id: 'p1' }, { projectIds: new Set(['p2']) }).status, 'gone');
});
test('unlinkedWorks: متعاقد أو كيان له مالية، بلا قرار', () => {
  const org = { id: 'o1', has_finance: true };
  const items = [{ id: 'a', name: 'أ' }, { id: 'b', name: 'ب' }, { id: 'c', name: 'ج', client_status: 'contracted' }, { id: 'd', name: 'د' }];
  const orgOfItem = (i) => (i.id === 'd' ? null : i.id === 'c' ? null : org);
  const out = unlinkedWorks({ items, links: [{ item_id: 'b', status: 'linked' }, { item_id: 'a', status: 'suggested' }], orgOfItem });
  assert.deepEqual(out.map(x => x.id), ['a', 'c']);
  assert.equal(needsFinanceLink({ id: 'd' }, null), false);
});
test('التشغيل الموازي: الفرق والنسبة والتظليل فوق 5٪ و CSV', () => {
  assert.deepEqual(diffPair(100, 104), { manual: 100, ruya: 104, diff: 4, pct: 4, flag: false });
  assert.equal(diffPair(100, 106).flag, true);
  assert.equal(diffPair(null, 5).diff, null);
  assert.equal(diffPair(0, 5).flag, true);
  const rows = parallelRows({ items: [{ id: 'w1', name: 'عمل' }, { id: 'w2', name: 'ثان' }],
    manual: [{ item_id: 'w1', budget: 100000, spent: 85000 }],
    snapshots: [{ item_id: 'w2', bac: 1, counted_expenses: 1, as_of: 'a' }, { item_id: 'w1', bac: 120000, counted_expenses: 85000, as_of: 'a' }] });
  assert.equal(rows[0].item_id, 'w1'); assert.equal(rows[0].flag, true); assert.equal(rows[0].budget.pct, 20);
  const csv = parallelCsv(rows);
  assert.ok(csv.startsWith('﻿item_id,name'));
  assert.equal(csv.split('\n').length, 3);
});
test('نسخة الدالة _shared مطابقة حرفياً', async () => {
  const root = join(import.meta.dirname, '..');
  assert.equal(await readFile(join(root, 'supabase/functions/_shared/ruya-model.js'), 'utf8'), await readFile(join(root, 'js/ruya-model.js'), 'utf8'));
});
test('ترحيل v6_72: الجداول والسياسات و RPC والعرض، ولا كتابة لـ authenticated', async () => {
  const sql = await readFile(join(import.meta.dirname, '..', 'supabase/migrations/v6_72_ruya_link.sql'), 'utf8');
  for (const t of ['wb_finance_links', 'wb_fin_snapshot', 'wb_fin_history', 'wb_ruya_sync_log']) assert.match(sql, new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`));
  assert.match(sql, /wb_has_finance\(\) AND public\.wb_can_see_council/);
  assert.match(sql, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.wb_finance_links/);
  assert.match(sql, /security_invoker = true/);
  assert.match(sql, /wb_is_admin\(\) AND public\.wb_has_finance\(\)/);
});

test('غير متاح: تفريغ المبالغ ووسم السبب، والتعارض', () => {
  const prev = { item_id: 'w1', bac: 10, cpi: 1.2, data_quality_flags: ['no_active_baseline', 'missing_in_ruya'], as_of: 'x' };
  const r = unavailableRow(prev, 'non_sar_currency', 'n');
  assert.equal(r.bac, null); assert.equal(r.cpi, null); assert.equal(r.as_of, 'x');
  assert.deepEqual(r.data_quality_flags, ['no_active_baseline', 'non_sar_currency']);
  assert.ok(isUnavailable(r)); assert.ok(!isUnavailable({ data_quality_flags: ['no_active_baseline'] }));
  assert.equal(unavailableRow(null, 'missing_in_ruya'), null);
  assert.equal(linkConflict({ gov_item_id: 'w2' }, 'w1'), true);
  assert.equal(linkConflict({ gov_item_id: 'w1' }, 'w1'), false);
  assert.equal(linkConflict({ gov_item_id: null }, 'w1'), false);
  assert.equal(snapshotRow('w1', { project_id: 'p', currency: 'SAR', cpi: 25000 }, 'a').cpi, 25000);
});
test('CSV: لا حقن صيغ، والجودة والقِدم واسم مؤرَّخ', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), "'+1"); assert.equal(csvCell('@a'), "'@a"); assert.equal(csvCell(-5), '-5');
  const rows = parallelRows({ items: [{ id: 'w1', name: '-عمل' }], manual: [{ item_id: 'w1', budget: 1, spent: 1 }],
    snapshots: [{ item_id: 'w1', bac: 1, counted_expenses: 1, as_of: '2020-01-01T00:00:00Z', data_quality_flags: ['a', 'b'] }], now: Date.parse('2020-01-01T03:00:00Z') });
  assert.equal(rows[0].stale, true); assert.deepEqual(rows[0].quality, ['a', 'b']);
  const lines = parallelCsv(rows).split('\n');
  assert.ok(lines[0].endsWith(',flags,stale'));
  assert.ok(lines[1].endsWith(',a|b,1')); assert.ok(lines[1].includes(",'-عمل,"));
  assert.equal(parallelCsvName(Date.parse('2026-12-05T10:00:00Z')), 'ruya-parallel-2026-12-05.csv');
});

/* WP1 (R5): التعارض والمفقود في أول مزامنة — صف «غير متاح» بلا لقطة سابقة */
test('unavailableRow: بلا لقطة سابقة يُنشأ من base، والمبالغ فارغة، و link_conflict وسم «غير متاح»', () => {
  const r = unavailableRow(null, 'link_conflict', 'n', { item_id: 7, ruya_project_id: 'p', as_of: 'a' });
  assert.deepEqual([r.item_id, r.ruya_project_id, r.currency, r.as_of, r.computed_at, r.synced_at], ['7', 'p', 'SAR', 'a', 'a', 'n']);
  assert.deepEqual(r.data_quality_flags, ['link_conflict']);
  assert.equal(r.bac, null);
  assert.ok(isUnavailable(r));
  assert.equal(unavailableRow(null, 'missing_in_ruya', 'n', { item_id: 7 }), null, 'بلا مشروع لا صف');
  assert.equal(unavailableRow(null, 'missing_in_ruya', 'n', { item_id: 7, ruya_project_id: 'p' }).as_of, 'n');
});

/* ─── v6.76 ─── */
import { coDecisionState, changeOrderRow, riskImportRow, DECISION_TERMINAL, RISK_LEVEL } from '../js/ruya-model.js';
const COX = 'c0000000-0000-4000-8000-0000000000aa';
test('v6.76 coDecisionState: بلا قرار ← pending، معتمد بلا إرسال ← sending، مسجّل ← recorded، نهائي ← refused، المُبطَل يُتجاوز', () => {
  const co = { id: COX, status: 'proposed' };
  assert.equal(coDecisionState(co).phase, 'pending');
  assert.equal(coDecisionState(co).canDecide, true);
  assert.equal(coDecisionState({ ...co, status: 'approved' }).canDecide, false);
  const d1 = { id: 'd1', ruya_change_order_id: COX.toUpperCase(), change_verdict: 'approved', decided_at: '2026-12-01' };
  assert.equal(coDecisionState(co, [d1]).phase, 'sending');
  assert.equal(coDecisionState(co, [d1], [{ decision_id: 'd1', result: 'recorded' }]).phase, 'recorded');
  for (const t of DECISION_TERMINAL) assert.equal(coDecisionState(co, [d1], [{ decision_id: 'd1', result: t }]).phase, 'refused');
  const d2 = { id: 'd2', ruya_change_order_id: COX, change_verdict: 'rejected', supersedes_id: 'd1', decided_at: '2026-12-02' };
  const st = coDecisionState(co, [d1, d2]);
  assert.equal(st.phase, 'rejected');
  assert.equal(st.decision.id, 'd2');
  assert.equal(st.canDecide, false);
});
test('v6.76 changeOrderRow: العمل من ربط الحوكمة، والمعرّف صالح، والأرقام أرقام', () => {
  const r = changeOrderRow({ id: COX, project_id: 'P', description: 'x', duration_impact: '7.4', amount_impact: '10', status: 'proposed' }, 'w1', 'A', 'B');
  assert.deepEqual([r.item_id, r.duration_impact, r.amount_impact, r.as_of, r.synced_at], ['w1', 7, 10, 'A', 'B']);
  assert.equal(changeOrderRow({ id: 'bad' }, 'w1', 'A'), null);
  assert.equal(changeOrderRow({ id: COX }, null, 'A'), null);
});
test('v6.76 riskImportRow: مفردات الحوكمة (1–5 والحالة)، وبلا عمل أو عنوان لا يُستورد', () => {
  const base = { id: COX, title: 'خطر', probability: 'very_high', impact: 'low', status: 'occurred', description: 'وصف' };
  const r = riskImportRow(base, 'w1', 'T');
  assert.deepEqual([r.likelihood, r.impact, r.status, r.source, r.ruya_risk_id, r.imported_at], [RISK_LEVEL.very_high, 2, 'treating', 'ruya', COX, 'T']);
  assert.match(r.mitigation, /وصف/);
  assert.equal(riskImportRow({ ...base, probability: '?', status: '?' }, 'w1').likelihood, 3);
  assert.equal(riskImportRow({ ...base, status: 'closed' }, 'w1').status, 'closed');
  assert.equal(riskImportRow(base, null), null);
  assert.equal(riskImportRow({ ...base, title: ' ' }, 'w1'), null);
});
