/* v6.68: فحوص ثابتة لدالة push-send وترحيل v6_68_push */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const src = read('supabase/functions/push-send/index.ts');
const sql = read('supabase/migrations/v6_68_push.sql');

test('مفاتيح VAPID من Deno.env فقط', () => {
  for (const k of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'PUSH_CRON_SECRET']) assert.match(src, new RegExp(`env\\("${k}"\\)`), k);
  assert.match(src, /const env = \(k: string\) => Deno\.env\.get\(k\)/);
});

test('لا مفاتيح حرفية في دوال الخادم ولا في js', () => {
  const walk = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = [...walk(join(ROOT, 'supabase/functions')), ...walk(join(ROOT, 'js')).filter(f => !f.includes('/vendor/')), join(ROOT, 'config.js'), join(ROOT, 'sw.js')];
  for (const f of files) {
    if (!/\.(ts|js)$/.test(f)) continue;
    assert.doesNotMatch(readFileSync(f, 'utf8'), /["'`][A-Za-z0-9_-]{80,}={0,2}["'`]/, f);
  }
});

test('التحقق من المتصل: x-cron-secret بمقارنة ثابتة الزمن أو مفتاح الخدمة، والتجريبي برمز الدخول', () => {
  assert.match(src, /function safeEqual/);
  assert.match(src, /safeEqual\(req\.headers\.get\("x-cron-secret"\)/);
  assert.match(src, /safeEqual\(token, env\("SUPABASE_SERVICE_ROLE_KEY"\)\)/);
  assert.match(src, /if \(!isServer\(req\)\) return json\(\{ ok: false \}, 401\)/);
  assert.match(src, /db\.auth\.getUser\(token\)/);
  assert.match(src, /withCors\(/);
});

test('تنظيف الاشتراكات المنتهية (404/410) وعدّ الإخفاق', () => {
  assert.match(src, /code === 404 \|\| code === 410/);
  assert.match(src, /\.delete\(\)\.eq\("id", s\.id\)/);
  assert.match(src, /fail_count: s\.fail_count \+ 1/);
  assert.doesNotMatch(src, /console\.(log|warn|error)\([^)]*endpoint/);
});

test('القواعد من النموذج المشترك', () => {
  assert.match(src, /from "\.\.\/_shared\/push-model\.js"/);
  assert.match(src, /planSends\(/);
});

test('النشر الآلي يشمل push-send', () => {
  const y = read('.github/workflows/deploy-functions.yml');
  assert.match(y, /supabase functions deploy push-send --no-verify-jwt/);
  assert.match(y, /invite push-send( ruya-sync)?( mi-proxy)?( workshop-analyze)?; do/);
});

test('الترحيل: آمن للتكرار، RLS على الجداول الثلاثة، ودوال الخادم محجوبة عن المستخدم', () => {
  for (const t of ['wb_push_subscriptions', 'wb_push_prefs', 'wb_push_log']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}`), t);
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`), t);
  }
  assert.doesNotMatch(sql, /CREATE POLICY [^;]*wb_push_log/, 'سجل التكرار للخادم وحده');
  assert.equal((sql.match(/CREATE POLICY/g) || []).length, (sql.match(/DROP POLICY IF EXISTS/g) || []).length);
  assert.match(sql, /USING \(user_id = auth\.uid\(\)\) WITH CHECK \(user_id = auth\.uid\(\)\)/);
  for (const f of ['wb_can_see_council_for\\(uuid, text\\)', 'wb_council_role_for\\(uuid, text\\)', 'wb_push_audience\\(\\)', 'wb_push_log_prune\\(int, int\\)']) {
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${f} FROM public, anon, authenticated`), f);
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${f} TO service_role`), f);
  }
  assert.match(sql, /ON CONFLICT \(endpoint\) DO UPDATE/);
  assert.match(sql, /WHERE wb_push_subscriptions\.user_id = auth\.uid\(\)\s+OR \(wb_push_subscriptions\.p256dh = excluded\.p256dh/, 'لا استيلاء على اشتراك غيرك');
  assert.match(sql, /key ~ '\^\(action_due\|task_critical_late\|test\):'/, 'اليومي وحده يُحذف مبكراً');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS action_owner_id/);
  assert.doesNotMatch(sql, /cron\.schedule/, 'الجدولة في docs/PUSH_SETUP.md');
});

test('دليل الإعداد موجود بخطواته', () => {
  const d = read('docs/PUSH_SETUP.md');
  for (const s of ['npx web-push generate-vapid-keys', 'VAPID_PRIVATE_KEY', 'PUSH_CRON_SECRET', 'v6_68_push.sql', 'cron.schedule', 'wb_push_log_prune', 'أضف إلى الشاشة الرئيسية']) assert.ok(d.includes(s), s);
});

test('الخادم: سجل بصفحات بلا نافذة قراءة مخالفة، وخطأ داخلي عام، والتجريبي يفحص الاشتراك قبل الحد', () => {
  assert.match(src, /async function fetchAll/);
  assert.match(src, /\.range\(from, from \+ PAGE - 1\)/);
  assert.doesNotMatch(src, /35 \* 86400000/);
  assert.match(src, /error: "خطأ داخلي" \}, 500/);
  assert.doesNotMatch(src, /error: \(e as Error\)\.message/);
  assert.ok(src.indexOf('loadSubs([user.id])') < src.indexOf('const key = `test:'));
  assert.match(src, /plan\.seedKeys/);
});
