/* اختبارات المهام والهيكل والمطابقة (v6.8) — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchText, cleanTitle, normalizeAr } from '../js/tasks-match.js';
import {
  buildHierarchy, chain, pathOf, isUnder, matchNodes, briefOf, groupTasks,
  nearPlanTasks, canNest, taskKey, brandInitiativeName
} from '../js/tasks-model.js';

const COUNCILS = [
  { id: 'council_manzuma', name_ar: 'المجلس التنفيذي لمنظومة' },
  { id: 'c_mohr', name_ar: 'مجلس مهر' }
];
const FULL = {
  portfolios: [{ id: 'p1', name_ar: 'التحول الرقمي', council_id: 'council_manzuma' }, { id: 'p2', name_ar: 'الإطلاق', council_id: 'c_mohr' }],
  concepts: [{ id: 'k1', name: 'التعليم الرقمي', portfolio_id: 'p1' }, { id: 'k2', name: 'التمكين المؤسسي', portfolio_id: 'p2' }],
  products: [{ id: 'm1', name: 'منظومة أكاديمي', parent_id: 'k1' }],
  initiatives: [
    { id: 'i1', name: 'برنامج المدربين', parent_id: 'k1', parent_item_id: 'm1' },
    { id: 'i2', name: 'بناء الأهلية – الأيتام', parent_id: 'k2', brand_id: 'b1', entity_id: 'e1' }
  ],
  projects: [
    { id: 'j1', name: 'منصة التعلم', parent_id: 'k1', parent_item_id: 'i1' },
    { id: 'j2', name: 'الهوية البصرية', parent_id: 'k1' },
    { id: 'j3', name: 'ورشة الحوكمة', parent_id: 'k2', parent_item_id: 'i2' },
    { id: 'jx', name: 'مشروع شاذ', parent_id: 'k1', parent_item_id: 'j2' }
  ],
  brands: [{ id: 'b1', name: 'بناء الأهلية' }]
};
const H = buildHierarchy(FULL, COUNCILS);

test('السلسلة المرنة: مشروع تحت مبادرة تحت منتج، ومشروع تحت المفهوم مباشرة', () => {
  assert.deepEqual(chain(H.nodes, 'item:j1').map(n => n.id), ['cmo', 'council_manzuma', 'p1', 'k1', 'm1', 'i1', 'j1']);
  assert.deepEqual(pathOf(H.nodes, 'item:j2').map(n => n.id), ['council_manzuma', 'p1', 'k1', 'j2']);
});

test('لا يصعد الابن فوق أبيه: مشروع تحت مشروع يُعاد لمفهومه', () => {
  assert.equal(canNest('project', 'project'), false);
  assert.equal(canNest('product', 'initiative'), true);
  assert.equal(H.nodes.get('item:jx').parentKey, 'concept:k1');
});

test('نطاق البراند يشمل ما يحمله وما تحته', () => {
  assert.ok(isUnder(H.nodes, 'item:j3', 'brand:b1'));
  assert.ok(!isUnder(H.nodes, 'item:j1', 'brand:b1'));
  assert.ok(isUnder(H.nodes, 'item:j1', 'council:council_manzuma'));
});

test('المطابقة: الاسم الأطول والأدق يفوز', () => {
  const m = matchNodes('مهمة لبناء الأهلية – الأيتام: حجز القاعة', H);
  assert.deepEqual([m.level, m.id, m.confidence], ['item', 'i2', 'high']);
  const b = matchNodes('مهمة لبناء الأهلية: تحديث الدليل', H);
  assert.deepEqual([b.level, b.id], ['brand', 'b1']);
});

test('المطابقة: اسم المجلس المختصر، ومستوى Value، والصندوق', () => {
  assert.deepEqual([matchNodes('مهمة لمجلس مهر: جدولة الاجتماع', H).id], ['c_mohr']);
  assert.equal(matchNodes('مهمة لمنظومة: مراجعة الربع', H).id, 'council_manzuma');
  assert.equal(matchNodes('مهمة لـ Value: الميزانية', H).level, 'cmo');
  assert.equal(matchNodes('مهمة لمنظومة قيمة: الميزانية', H).level, 'cmo', 'الاسم السابق في نص قديم يُطابق كما كان');
  assert.equal(matchNodes('شراء هدية', H), null);
});

test('«Value» في أول النص عنوان للقمة، وفي وسطه كلمة عادية لا تربط ولا تُقصّ من العنوان', () => {
  const F = { ...FULL, portfolios: [...FULL.portfolios, { id: 'p3', name_ar: 'نمو', council_id: 'c_mohr' }, { id: 'p4', name_ar: 'تأسيس', council_id: 'c_mohr' }],
    brands: [...FULL.brands, { id: 'b2', name: 'Luxe' }, { id: 'b3', name: 'Value Hub' }] };
  const H2 = buildHierarchy(F, COUNCILS);
  const cap = (t) => { const m = matchNodes(t, H2); return [m?.level || 'inbox', m?.id ?? null, m?.confidence ?? null, cleanTitle(t, m?.said)]; };
  const inbox = (t, title = t) => assert.deepEqual(cap(t), ['inbox', null, null, title], t);
  const top = (t, title) => assert.deepEqual(cap(t), ['cmo', 'cmo', 'high', title], t);
  inbox('Value proposition for the new brand'); inbox('Value proposition: صياغة العرض'); inbox('undervalued assets review'); inbox('ورشة values الفريق');
  inbox('مهمة لـ value proposition جديد', 'لـ value proposition جديد');
  assert.deepEqual(cap('مهمة نمو: مراجعة value proposition'), ['portfolio', 'p3', 'high', 'مراجعة value proposition']);
  assert.deepEqual(cap('Luxe: value chain'), ['brand', 'b2', 'high', 'value chain']);
  assert.deepEqual(cap('تأسيس: تقرير earned value'), ['portfolio', 'p4', 'high', 'تقرير earned value']);
  assert.deepEqual(cap('Value Hub: فتح حساب'), ['brand', 'b3', 'high', 'فتح حساب']);
  /* الشرطة تكمل الكلمة الإنجليزية كما يكملها الفراغ */
  inbox('لـ Value-based pricing دراسة'); inbox('لـ value-add review'); inbox('لـ Value–based care');
  top('لـ Value - الميزانية', 'الميزانية'); top('لـ Value: budget', 'budget');
  /* «مهمة:» والبادئة المنطوقة */
  top('مهمة: لـ Value الميزانية', 'الميزانية'); top('مهمة، لـ Value: الميزانية', 'الميزانية');
  top('يا سيري مهمة لـ Value: الميزانية', 'الميزانية'); top('سيري، لـ Value الميزانية', 'الميزانية');
  /* كيان أو براند يبدأ اسمه بـ«Value» أخصّ من القمة، ولا يكفي أن يبدأ به لفظ أطول منه */
  {
    const H2 = buildHierarchy({ ...FULL, features: { ...(FULL.features || {}), orgTasks: true }, orgs: [{ id: 'o9', name_ar: 'Value القابضة' }],
      brands: [...FULL.brands, { id: 'b9', name: 'Value العقارية' }] }, FULL.councils || []);
    const cap2 = (t) => { const m = matchNodes(t, H2); return m && [m.level, m.id, cleanTitle(t, m.said)]; };
    assert.deepEqual(cap2('لـ Value العقارية: توقيع العقد'), ['brand', 'b9', 'توقيع العقد']);
    assert.deepEqual(cap2('مهمة لـ Value القابضة: توقيع العقد'), ['org', 'o9', 'توقيع العقد']);
    assert.deepEqual(cap2('لـ Value العقاريةالجديدة الميزانية'), ['cmo', 'cmo', 'العقاريةالجديدة الميزانية']);
    assert.deepEqual(cap2('لـ Value الميزانية'), ['cmo', 'cmo', 'الميزانية']);
  }
  top('لـ Value الميزانية', 'الميزانية'); top('لValue: الميزانية', 'الميزانية'); top('Value: الميزانية', 'الميزانية');
  top('value: الميزانية', 'الميزانية'); top('Value، الميزانية', 'الميزانية'); top('مهمة لـ value: الميزانية', 'الميزانية');
  top('مهمة لمنظومة قيمة: الميزانية', 'الميزانية');
  /* العنوان الصريح يغلب اسماً أطول يرد بعده */
  top('مهمة لـ Value: مراجعة خطة منظومة', 'مراجعة خطة منظومة'); top('مهمة لـ Value: تأسيس الشركة', 'تأسيس الشركة');
});

test('الالتباس: تساوي الطول يعيد الأعمق مع البدائل وثقة منخفضة', () => {
  const m = matchText('اجتماع سين', [
    { id: 'a', level: 'council', name: 'سين', depth: 2 },
    { id: 'b', level: 'item', name: 'سين', depth: 6 }
  ]);
  assert.equal(m.id, 'b');
  assert.equal(m.confidence, 'low');
  assert.deepEqual(m.alts.map(a => a.id), ['b', 'a']);
});

test('تنظيف العنوان والتطبيع العربي', () => {
  assert.equal(cleanTitle('يا سيري مهمة لمجلس مهر: جدولة الاجتماع', 'مجلس مهر'), 'جدولة الاجتماع');
  assert.equal(cleanTitle('شراء هدية', null), 'شراء هدية');
  assert.equal(normalizeAr('الأهليّة'), normalizeAr('الاهليه'));
});

test('الموجز والمجموعات', () => {
  const now = Date.parse('2026-10-09T09:00:00Z');
  const T = [
    { id: 1, is_new: true, link_level: 'item', link_id: 'j1', confidence: 'high' },
    { id: 2, is_new: true, link_level: 'brand', link_id: 'b1', confidence: 'low' },
    { id: 3, is_new: true, link_level: null },
    { id: 4, link_level: 'item', link_id: 'j1', due_date: '2026-10-01' },
    { id: 5, link_level: 'item', link_id: 'j1', due_date: '2026-10-09' },
    { id: 6, link_level: 'cmo', link_id: 'cmo' }
  ];
  const b = briefOf(T);
  assert.deepEqual([b.sure.length, b.low.length, b.inbox.length], [1, 1, 1]);
  const g = groupTasks(T.filter(t => !t.is_new), now);
  assert.deepEqual([g.overdue.length, g.today.length, g.undated.length], [1, 1, 1]);
  assert.equal(taskKey(T[5]), 'cmo:cmo');
});

test('مهام الخطة القريبة: ورقية غير مكتملة، المتأخر والحرج أولاً', () => {
  const now = Date.parse('2026-10-09T09:00:00Z');
  const plan = { tasks: [
    { name: 'مرحلة', level: 0, finish: '2026-10-10' },
    { name: 'أ', level: 1, finish: '2026-10-12', percent: 20 },
    { name: 'ب', level: 1, finish: '2026-10-05', percent: 50 },
    { name: 'ج', level: 1, finish: '2026-10-11', critical: true },
    { name: 'د', level: 1, finish: '2026-10-02', percent: 100 },
    { name: 'هـ', level: 1, finish: '2026-12-01' }
  ] };
  assert.deepEqual(nearPlanTasks(plan, now).map(t => t.name), ['ب', 'ج', 'أ']);
});

test('اسم المبادرة المتولدة من البراند والجهة', () => {
  assert.equal(brandInitiativeName('بناء الأهلية', 'الأيتام'), 'بناء الأهلية – الأيتام');
});

test('نسخة المطابقة في دالة الالتقاط مطابقة حرفياً لنسخة التطبيق', () => {
  const a = readFileSync(new URL('../js/tasks-match.js', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../supabase/functions/_shared/tasks-match.js', import.meta.url), 'utf8');
  assert.equal(a, b);
});

test('«لـ Value» و«لمنظومة قيمة» (الاسم السابق) تُطابق وتُحذف من العنوان', () => {
  assert.equal(cleanTitle('مهمة لمنظومة قيمة: مراجعة الميزانية', 'منظومة قيمة'), 'مراجعة الميزانية');
  assert.equal(cleanTitle('مهمة لـ Value: مراجعة الميزانية', 'Value'), 'مراجعة الميزانية');
});

test('نسخة الملف الواحد للوحة Supabase تحمل المطابقة الحالية', () => {
  const m = readFileSync(new URL('../js/tasks-match.js', import.meta.url), 'utf8').replace(/export function/g, 'function');
  const one = readFileSync(new URL('../supabase/functions/capture/dashboard-single-file.ts', import.meta.url), 'utf8');
  assert.ok(one.includes(m), 'شغّل node scripts/gen-capture-single.mjs');
});
