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
  const bad = later.filter(n => re.test(readFileSync(join(dir, n), 'utf8')));
  assert.deepEqual(bad, [], 'أضف مرجعاً (id) لا نسخة اسم');
});

test('مدى المراحل: المرحلة المكتملة = 100 كما في phasesPct', () => {
  const s = phaseSpan([{ start_date: '2026-01-01', end_date: '2026-01-10', progress: 40, status: 'completed' }]);
  assert.equal(s.actual, 100);
});
