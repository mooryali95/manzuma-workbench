/* v6.74: حارس «مصدر الحقيقة الواحد» (SSOT) — يفشل إن عادت كتابة المبالغ خارج الوحدات المسموحة
   أو تكررت تعريفات الهوية/الصلاحية/النماذج المشتركة. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardLinkedAmounts, isLinkedItem, AMOUNT_FIELDS } from '../js/outbox-model.js';
import { canFinance } from '../js/access-model.js';
import { phaseSpan } from '../js/roadmap-model.js';
import { ROLES, CAPTURE_ROLES } from '../supabase/functions/_shared/roles.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => readdirSync(d).flatMap(n => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : (/\.(m?js|ts)$/.test(n) ? [p] : []);
});
const SRC = [...walk(join(ROOT, 'js')), ...walk(join(ROOT, 'supabase/functions'))]
  .map(p => ({ file: relative(ROOT, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));

/* كل استدعاء كتابة على جدول: .from('<t>') ثم upsert/insert/update/delete في السلسلة نفسها */
function writers(table) {
  const re = new RegExp(`from\\(\\s*['"]${table}['"]\\s*\\)\\s*\\.\\s*(upsert|insert|update|delete)\\b`, 'g');
  return [...new Set(SRC.filter(s => re.test(s.text.replace(/\s+/g, ' '))).map(s => s.file))].sort();
}

test('المبالغ اليدوية (wb_item_finance) يكتبها مهايئ Supabase وحده', () => {
  assert.deepEqual(writers('wb_item_finance'), ['js/data/supabase-adapter.js']);
});
test('لقطة «رؤية» (wb_fin_snapshot) تكتبها دالة المزامنة وحدها', () => {
  assert.deepEqual(writers('wb_fin_snapshot'), ['supabase/functions/_shared/ruya-sync-core.js']);
});
test('روابط المالية: كتابة مباشرة فقط لاقتراحات المزامنة (قرار المالك عبر RPC)', () => {
  assert.deepEqual(writers('wb_finance_links'), ['supabase/functions/_shared/ruya-sync-core.js']);
});
test('لا تُحسب مجاميع المبالغ في الواجهة خارج النماذج المعتمدة', () => {
  const allowed = new Set(['js/finance-model.js', 'js/ruya-model.js', 'js/ruya-link.js']);
  const re = /\.(budget|spent|value_amount)\s*\+=|\+=\s*[\w.]*\.(budget|spent|value_amount)\b/;
  const bad = SRC.filter(s => s.file.startsWith('js/') && !allowed.has(s.file) && re.test(s.text)).map(s => s.file);
  assert.deepEqual(bad, []);
});

test('بند مربوط بـ«رؤية»: المبالغ مرفوضة قبل الطابور، والحقول النوعية مسموحة', () => {
  const links = [{ item_id: '7', status: 'linked' }, { item_id: '8', status: 'suggested' }];
  assert.equal(isLinkedItem(links, 7), true);
  for (const k of AMOUNT_FIELDS) assert.throws(() => guardLinkedAmounts(links, '7', { [k]: 1 }), e => e.code === 'ruya_owned');
  assert.doesNotThrow(() => guardLinkedAmounts(links, '7', { value_level: 'high', kpi_name: 'x' }));
  assert.doesNotThrow(() => guardLinkedAmounts(links, '8', { budget: 5 }));
  assert.doesNotThrow(() => guardLinkedAmounts(undefined, '7', { budget: 5 }));
});
test('ترحيل v6_74 يحرس المبالغ للبنود المربوطة', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/v6_74_ssot_linked_amounts.sql'), 'utf8');
  assert.match(sql, /CREATE TRIGGER wb_item_finance_amount_guard/);
  for (const k of AMOUNT_FIELDS) assert.match(sql, new RegExp(`NEW\\.${k}`));
});

test('نموذج «رؤية» نسخة واحدة: js و _shared متطابقان', () => {
  const a = readFileSync(join(ROOT, 'js/ruya-model.js'), 'utf8');
  const b = readFileSync(join(ROOT, 'supabase/functions/_shared/ruya-model.js'), 'utf8');
  assert.equal(a, b, 'js/ruya-model.js و _shared/ruya-model.js تباعدا');
});

test('الأدوار: ROLES يطابق قيد v6_62b، ونسخة capture تطابق CAPTURE_ROLES', () => {
  const sql = readFileSync(join(ROOT, 'supabase/migrations/v6_62b_roles_baseline.sql'), 'utf8');
  const m = sql.match(/CHECK\s*\(\s*role\s+IN\s*\(([^)]*)\)/i);
  assert.ok(m, 'قيد الأدوار غير موجود');
  assert.deepEqual(m[1].match(/'([^']+)'/g).map(x => x.slice(1, -1)), ROLES);
  for (const f of ['supabase/functions/capture/index.ts']) {
    const t = readFileSync(join(ROOT, f), 'utf8');
    const c = t.match(/CAPTURE_ROLES\s*=\s*\[([^\]]*)\]/);
    assert.ok(c, f + ': CAPTURE_ROLES مفقود');
    assert.deepEqual(c[1].match(/['"]([^'"]+)['"]/g).map(x => x.slice(1, -1)), CAPTURE_ROLES, f);
  }
});

test('صلاحية «المالية» تعريف واحد: auth.js يستعمل access-model ويستثني pending', () => {
  const t = readFileSync(join(ROOT, 'js/auth.js'), 'utf8');
  assert.match(t, /get canFinance\(\)\s*\{\s*return canFinanceRule\(/);
  assert.equal(canFinance({ role: 'pending', finance: true }), false);
  assert.equal(canFinance({ role: 'owner' }), true);
});

test('لا حقول هوية مكررة جديدة (نسخ أسماء) في ترحيلات v6_74 فما بعد', () => {
  const dir = join(ROOT, 'supabase/migrations');
  const later = readdirSync(dir).filter(n => /^v(\d+)_(\d+)/.test(n)).filter(n => {
    const [, a, b] = n.match(/^v(\d+)_(\d+)/); return +a > 6 || (+a === 6 && +b >= 74);
  });
  const re = /ADD COLUMN(?: IF NOT EXISTS)?\s+\w*_?(name|name_ar|owner_name|plan_name|title)\s+text/i;
  /* استثناء مقصود: السجل يحفظ اسم الشيء كما كان لحظة الحدث؛ المرجع وحده يضيع بعد إعادة التسمية أو الحذف النهائي */
  const LOG_KEEPS_NAME = new Set(['v6_114_activity_log.sql']);
  /* job_title (v6_115) مسمى الفرد نفسه، لا نسخة اسم سجل آخر: يُستثنى العمود وحده لا الملف */
  const bad = later.filter(n => !LOG_KEEPS_NAME.has(n) && re.test(readFileSync(join(dir, n), 'utf8').replace(/\bjob_title\b/g, '')));
  assert.deepEqual(bad, [], 'أضف مرجعاً (id) لا نسخة اسم');
});

test('مدى المراحل: المرحلة المكتملة = 100 كما في phasesPct', () => {
  const s = phaseSpan([{ start_date: '2026-01-01', end_date: '2026-01-10', progress: 40, status: 'completed' }]);
  assert.equal(s.actual, 100);
});

/* ─── v6.75 (FIN-2): مجاميع المحفظة للمربوط من لقطة «رؤية» لا من الصف اليدوي ─── */
import { financeIndexSSOT, portfolioFinance, AMOUNTS_ENABLED as AMT } from '../js/finance-model.js';

const FIN_P = 'aaaaaaaa-1111-4111-8111-111111111111';
const FIN_MANUAL = [
  { item_id: 'L', budget: 999, spent: 999, value_kind: 'amount', value_amount: 50, kpi_target: 10, kpi_actual: 5 },
  { item_id: 'U', budget: 100, spent: 40, value_kind: 'level', value_level: 'high' },
  { item_id: 'X', budget: 777, spent: 777 }
];
const FIN_LINKS = [{ item_id: 'L', status: 'linked', ruya_project_id: FIN_P }, { item_id: 'X', status: 'linked', ruya_project_id: FIN_P + 'z' }];
const FIN_SNAPS = [{ item_id: 'L', ruya_project_id: FIN_P, bac: 200, counted_expenses: 50, as_of: '2026-12-01', data_quality_flags: [] }];

test('FIN-2: المربوط يأخذ مبالغه من اللقطة، وغير المربوط يدوي، والمربوط بلا لقطة صالحة فارغ', () => {
  const idx = financeIndexSSOT({ finance: FIN_MANUAL, links: FIN_LINKS, snapshots: FIN_SNAPS });
  assert.equal(idx.get('L').budget, 200);
  assert.equal(idx.get('L').spent, 50);
  assert.equal(idx.get('L').value_amount, null);
  assert.equal(idx.get('L').kpi_target, 10, 'الحقول النوعية تبقى للحوكمة');
  assert.equal(idx.get('L')._src, 'ruya');
  assert.equal(idx.get('U').budget, 100);
  assert.equal(idx.get('X').budget, null, 'لقطة لمشروع آخر لا تُقبل، ولا رجوع لليدوي');
  const unav = financeIndexSSOT({ finance: FIN_MANUAL, links: FIN_LINKS, snapshots: [{ ...FIN_SNAPS[0], data_quality_flags: ['missing_in_ruya'] }] });
  assert.equal(unav.get('L').budget, null);
  const pf = portfolioFinance([{ id: 'L' }, { id: 'U' }, { id: 'X' }], idx, new Map(), { canFinance: true });
  assert.equal(pf.budget, 300, 'المجموع = لقطة L + يدوي U (لا 999 ولا 777)');
  assert.equal(pf.spent, 90);
  assert.equal(pf.valueAmount, 0);
});

test('FIN-2: مصادر المجاميع تمر بـ financeIndexSSOT لا indexFinance الخام، والمبالغ ما زالت مطفأة', () => {
  assert.equal(AMT, false, 'AMOUNTS_ENABLED يبقى false حتى اعتماد التشغيل المتوازي');
  const callers = SRC.filter(s => s.file.startsWith('js/') && /portfolioFinance\(|valueCostPoints\(/.test(s.text) && s.file !== 'js/finance-model.js');
  assert.ok(callers.length >= 2);
  for (const s of callers) assert.doesNotMatch(s.text, /\bindexFinance\(/, `${s.file}: استعمل financeIndexSSOT أو store.financeIndex`);
  const store = SRC.find(s => s.file === 'js/store.js').text;
  assert.match(store, /get financeIndex\(\)\s*\{\s*return financeIndexSSOT\(/);
});

/* ─── RD-2 (v6.75, R6): كاتب واحد لقرار أمر التغيير في «رؤية» ─── */
test('RD-2: نتيجة الإرسال (wb_ruya_decision_push) تكتبها دالة المزامنة وحدها', () => {
  assert.deepEqual(writers('wb_ruya_decision_push'), ['supabase/functions/_shared/ruya-sync-core.js']);
});
test('RD-2: record_decision يُبنى في ruya-model ويُرسل من ruya-sync وحدها', () => {
  const builders = SRC.filter(s => /op:\s*'record_decision'/.test(s.text)).map(s => s.file).sort();
  assert.deepEqual(builders, ['js/ruya-model.js', 'supabase/functions/_shared/ruya-model.js']);
  const senders = SRC.filter(s => /recordDecisionBody\(/.test(s.text) && !/ruya-model\.js$/.test(s.file)).map(s => s.file);
  assert.deepEqual(senders, ['supabase/functions/_shared/ruya-sync-core.js']);
});

/* v6.76: أوامر التغيير من «رؤية» ونتائج الإرسال يكتبها ruya-sync وحده؛ والقرار عليها عبر RPC وحدها */
test('ذاكرة أوامر التغيير (wb_ruya_change_orders) ونتائج الإرسال يكتبهما ruya-sync وحده', () => {
  assert.deepEqual(writers('wb_ruya_change_orders'), ['supabase/functions/_shared/ruya-sync-core.js']);
  assert.deepEqual(writers('wb_ruya_decision_push'), ['supabase/functions/_shared/ruya-sync-core.js']);
});
test('قرار أمر التغيير عبر wb_record_change_decision وحدها، ولا كتابة لـ ruya_change_order_id خارجها', () => {
  const rpc = SRC.filter(s => /rpc\(\s*['"]wb_record_change_decision['"]/.test(s.text)).map(s => s.file);
  assert.deepEqual(rpc, ['js/data/supabase-adapter.js']);
  const direct = SRC.filter(s => s.file !== 'js/data/local-adapter.js' && /ruya_change_order_id\s*:/.test(s.text)
    && /from\(\s*['"]wb_decisions['"]\s*\)\s*\.\s*(insert|upsert|update)/.test(s.text.replace(/\s+/g, ' '))).map(s => s.file);
  assert.deepEqual(direct, []);
});
test('استيراد مخاطر «رؤية»: إدراج الجديد فقط (ignoreDuplicates على ruya_risk_id)', () => {
  const core = SRC.find(s => s.file === 'supabase/functions/_shared/ruya-sync-core.js').text.replace(/\s+/g, ' ');
  assert.match(core, /from\('wb_risks'\)\.upsert\(part, \{ onConflict: 'ruya_risk_id', ignoreDuplicates: true \}\)/);
  assert.doesNotMatch(core, /from\('wb_risks'\)\.(update|delete)/);
});
test('أوامر التغيير: المبلغ لا يُقرأ مباشرة (أعمدة صريحة بلا amount_impact)', () => {
  const ad = SRC.find(s => s.file === 'js/data/supabase-adapter.js').text;
  const cols = ad.match(/const CO_COLS = '([^']+)'/)[1];
  assert.doesNotMatch(cols, /amount_impact/);
  assert.doesNotMatch(ad, /from\('wb_ruya_change_orders'\)\.select\('\*'\)/);
});
