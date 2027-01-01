/* v6.114: كل جدول wb_* إما يُسجَّل في «سجل المنصة» أو يُستثنى بسبب، وكل جدول مسجَّل له اسم وحقوله معنونة.
 * جدول جديد أو عمود جديد يُفشل هذا الاختبار حتى يُقرَّر أمره. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const MIG = ROOT + 'supabase/migrations/';
const read = (f) => readFileSync(f, 'utf8');
const LOG_SQL = read(MIG + 'v6_114_activity_log.sql');

/* المستثنى: الجدول ← لماذا لا يُسجَّل */
export const EXCLUDED = {
  wb_unify: 'سجل التوحيد نفسه، وأثره مسجّل على صفوف الأعمال',
  wb_asks: 'سجل طلبات التعديل نفسه، بنصه ورده وصاحبيهما', wb_card_updates: 'هو نفسه سجل البطاقات', wb_card_entries: 'أسماء لم تُؤكد لا يراها كل من يرى السجل، وتأكيدها يُسجَّل في المقعد', wb_card_links: 'رموز روابط لا يقرؤها المتصفح', wb_card_gate_memo: 'ذاكرة آلية للموعد الأصلي، وتغيّر البوابة نفسه مسجَّل في wb_project_phases',
  wb_snap: 'تكتبه الآلة وله سجله wb_snap_log', wb_snap_blob: 'متن اللقطة، ثابت بالبصمة', wb_snap_fin: 'متن مالي للقطة',
  wb_snap_fin_seal: 'ختم آلي', wb_snap_health: 'ختم آلي', wb_snap_health_seal: 'ختم آلي', wb_snap_member: 'متن اللقطة',
  wb_snap_queue: 'طابور آلي', wb_snap_log: 'هو نفسه سجل',
  wb_fin_history: 'هو نفسه سجل المالية', wb_fin_snapshot: 'تكتبه مزامنة «رؤية»',
  wb_ruya_change_orders: 'تكتبه مزامنة «رؤية»', wb_ruya_decision_push: 'طابور إرسال آلي', wb_ruya_sync_log: 'سجل المزامنة',
  wb_plan_events: 'سجل المخطِّط', wb_plan_history: 'سجل المخطِّط', wb_plan_sync: 'مزامنة المخطِّط', wb_plans: 'نسخة تكتبها المزامنة',
  wb_push_log: 'سجل تقني', wb_push_prefs: 'تفضيل شخصي', wb_push_subscriptions: 'رموز أجهزة',
  wb_brief_log: 'سجل إرسال', wb_capture_log: 'سجل تقني', wb_sso_tickets: 'تذاكر دخول قصيرة', wb_reports: 'سجل أخطاء',
  wb_work_homes: 'هو نفسه سجل المواطن', wb_grant_log: 'سجل الصلاحيات الملحق', wb_affiliation_log: 'هو نفسه سجل', wb_resource_orgs_prev: 'ذاكرة الانتماء الآلي، يكتبها الخادم وحده',
  wb_audit: 'السجل نفسه', wb_audit_log: 'ملخصات الواجهة',
  wb_roles: 'قديم غير مستعمل', wb_baselines: 'قديم غير مستعمل',
};
/* جداول من لوحة Supabase قبل الترحيلات، بلا CREATE TABLE في الريبو */
const PRE_MIGRATION = ['wb_individuals', 'wb_entities', 'wb_proposals', 'wb_audit_log', 'wb_baselines'];

const strip = (s) => s.replace(/--[^\n]*/g, '');
const files = [ROOT + 'supabase/schema.sql', ...readdirSync(MIG).filter(f => f.endsWith('.sql')).map(f => MIG + f)];
/* الجدول ← أعمدته، من CREATE TABLE وADD COLUMN */
export function columnsByTable() {
  const T = {};
  const add = (t, c) => (T[t] ??= new Set()).add(c);
  for (const f of files) {
    const s = strip(read(f));
    for (const m of s.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?(wb_\w+)\s*\(/gi)) {
      let i = m.index + m[0].length, depth = 1, cur = ''; const parts = [];
      for (; depth && i < s.length; i++) {
        const c = s[i];
        if (c === '(') depth++;
        if (c === ')') depth--;
        if (depth === 1 && c === ',') { parts.push(cur); cur = ''; } else if (depth) cur += c;
      }
      parts.push(cur);
      T[m[1]] ??= new Set();
      for (const p of parts) {
        const w = p.trim().split(/\s+/)[0]?.replace(/"/g, '');
        if (w && !/^(CHECK|PRIMARY|UNIQUE|CONSTRAINT|FOREIGN|EXCLUDE|LIKE)\b/i.test(w)) add(m[1], w);
      }
    }
    for (const m of s.matchAll(/ALTER TABLE (?:IF EXISTS )?(?:ONLY )?(?:public\.)?(wb_\w+)([^;]*);/gi)) {
      for (const c of m[2].matchAll(/ADD COLUMN (?:IF NOT EXISTS )?(\w+)/gi)) add(m[1], c[1]);
    }
  }
  return T;
}
/* قائمة المشغّل من ملف الترحيل نفسه */
export const LOGGED_114 = LOG_SQL.match(/FOREACH t IN ARRAY ARRAY\[([\s\S]*?)\] LOOP\s+IF to_regclass/)[1].match(/wb_\w+/g);
/* وما أضافه ترحيل بعده بمشغّله الصريح */
const LATER = readdirSync(MIG).filter(f => f.endsWith('.sql') && f !== 'v6_114_activity_log.sql').map(f => strip(read(MIG + f))).join('\n');
const LATER_TRG = [...LATER.matchAll(/CREATE TRIGGER wb_audit_trg AFTER INSERT OR UPDATE OR DELETE ON public\.(wb_\w+)/g)].map(m => m[1]).filter(t => !LOGGED_114.includes(t));
/* مسجَّل بمشغّله الخاص لأن قيمه لا تدخل السجل، ولا يجوز أن يُربط بـwb_audit_row */
const OWN_TRIGGER = ['wb_person_contacts', 'wb_person_names'];
export const LOGGED = [...LOGGED_114, ...LATER_TRG, ...OWN_TRIGGER];

test('48 جدولاً مسجَّلاً في v6_114 وجدولا v6_115 وجدول v6_116 وجدولا v6_118 بلا تكرار، ولا جدول مسجَّل ومستثنى معاً', () => {
  assert.equal(LOGGED_114.length, 48);
  assert.deepEqual(LATER_TRG, ['wb_person_accounts', 'wb_card_people', 'wb_card_reqs']);
  assert.equal(new Set(LOGGED).size, 53);
  assert.deepEqual(LOGGED.filter(t => EXCLUDED[t]), []);
});

test('كل جدول wb_* في الترحيلات: مسجَّل أو مستثنى بسبب', () => {
  const all = new Set([...Object.keys(columnsByTable()), ...PRE_MIGRATION]);
  const undecided = [...all].filter(t => !LOGGED.includes(t) && !EXCLUDED[t]);
  assert.deepEqual(undecided, [], 'أضف الجدول إلى المشغّل في ترحيله، أو إلى EXCLUDED بسبب');
  for (const [t, why] of Object.entries(EXCLUDED)) assert.ok(String(why).trim(), `${t} بلا سبب`);
});

test('v6_115: بيانات التواصل بمشغّلها الذي يكتب اسم الحقل لا قيمته', () => {
  const s = strip(read(MIG + 'v6_115_people_sharing.sql'));
  assert.ok(!/wb_audit_trg[^;]*ON public\.wb_person_contacts/.test(s));
  assert.match(s, /TRIGGER wb_person_contacts_audit AFTER INSERT OR UPDATE OR DELETE ON public\.wb_person_contacts/);
  const body = s.slice(s.indexOf('FUNCTION public.wb_person_contacts_audit()'), s.indexOf('TRIGGER wb_person_contacts_audit AFTER'));
  assert.match(body, /jsonb_object_agg\(k, '\[لا يُسجَّل نصه\]'\)/);
  assert.ok(!/VALUES \([^;]*\b(o|n)\b/.test(body), 'لا تُكتب صورة الصف');
});

test('v6_116: أسماء الاجتماعات بمشغّلها الذي يكتب الفرد وحده', () => {
  const s = strip(read(MIG + 'v6_116_person_names.sql'));
  assert.ok(!/wb_audit_trg|wb_audit_row/.test(s));
  assert.match(s, /TRIGGER wb_person_names_audit AFTER INSERT OR UPDATE OR DELETE ON public\.wb_person_names/);
  const body = s.slice(s.indexOf('FUNCTION public.wb_person_names_audit()'), s.indexOf('TRIGGER wb_person_names_audit AFTER'));
  assert.ok(!/(OLD|NEW)\.(heard|source_id|name_key|task_ids|source)\b/.test(body), 'لا اسم مسموعاً ولا اجتماعاً');
});

/* أعمدة لا تصل إلى العرض وحدها. وما عداها يصل: أعمدة الآلة مع الإضافة والحذف، والمحجوب نصه باسمه بلا قيمته */
const UNSEEN = new Set([
  'wb_tasks.owner_id',   /* صاحب المهمة: مهامه الخاصة مخفية، والعمود لا يتغيّر */
  'wb_capture_tokens.token_hash',   /* بصمة الرمز: لا تُعدَّل بعد إنشائها */
]);
/* القائمتان في wb_audit_enrich */
const ENRICH = LOG_SQL.slice(LOG_SQL.indexOf('FUNCTION public.wb_audit_enrich('));
const NOISE = ENRICH.match(/noise CONSTANT text\[\] := ARRAY\[([\s\S]*?)\]/)[1].match(/\w+/g);
const ALLOW = Object.fromEntries([...ENRICH.matchAll(/WHEN '(wb_\w+)'\s+THEN '\+([\w,]+)'/g)].map(m => [m[1], m[2].split(',')]));
ALLOW.wb_tasks.push(...ENRICH.match(/rule := rule \|\| ',([\w,]+)'/)[1].split(','));

test('كل جدول مسجَّل له اسم بأربع صيغ، وكل عمود يصل إلى العرض له تسمية أو مخفي', async () => {
  const m = await import('../js/activity-log-model.js');
  const cols = columnsByTable();
  assert.equal(NOISE.length, 14); assert.equal(Object.keys(ALLOW).length, 6);
  assert.deepEqual(LOGGED.filter(t => m.TABLE_NOUN[t]?.[0]?.length !== 4), []);
  assert.deepEqual(Object.keys(m.TABLE_NOUN).filter(t => !LOGGED.includes(t)), [], 'اسم لجدول لا يُسجَّل');
  const bad = [];
  for (const t of LOGGED) for (const c of cols[t] || []) {
    if (UNSEEN.has(`${t}.${c}`) || m.isHidden(c)) continue;
    const l = m.fieldName(c);
    if (l === m.UNKNOWN_FIELD || !/[\u0600-\u06ff]/.test(l)) bad.push(`${t}.${c}`);
  }
  assert.deepEqual(bad, [], 'أضف التسمية إلى FIELD_MORE أو أخفه في HIDDEN');
});
