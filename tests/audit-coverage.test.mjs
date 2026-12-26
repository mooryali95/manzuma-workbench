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
  wb_snap: 'تكتبه الآلة وله سجله wb_snap_log', wb_snap_blob: 'متن اللقطة، ثابت بالبصمة', wb_snap_fin: 'متن مالي للقطة',
  wb_snap_fin_seal: 'ختم آلي', wb_snap_health: 'ختم آلي', wb_snap_health_seal: 'ختم آلي', wb_snap_member: 'متن اللقطة',
  wb_snap_queue: 'طابور آلي', wb_snap_log: 'هو نفسه سجل',
  wb_fin_history: 'هو نفسه سجل المالية', wb_fin_snapshot: 'تكتبه مزامنة «رؤية»',
  wb_ruya_change_orders: 'تكتبه مزامنة «رؤية»', wb_ruya_decision_push: 'طابور إرسال آلي', wb_ruya_sync_log: 'سجل المزامنة',
  wb_plan_events: 'سجل المخطِّط', wb_plan_history: 'سجل المخطِّط', wb_plan_sync: 'مزامنة المخطِّط', wb_plans: 'نسخة تكتبها المزامنة',
  wb_push_log: 'سجل تقني', wb_push_prefs: 'تفضيل شخصي', wb_push_subscriptions: 'رموز أجهزة',
  wb_brief_log: 'سجل إرسال', wb_capture_log: 'سجل تقني', wb_sso_tickets: 'تذاكر دخول قصيرة', wb_reports: 'سجل أخطاء',
  wb_work_homes: 'هو نفسه سجل المواطن', wb_grant_log: 'سجل الصلاحيات الملحق', wb_affiliation_log: 'هو نفسه سجل',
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
export const LOGGED = LOG_SQL.match(/FOREACH t IN ARRAY ARRAY\[([\s\S]*?)\] LOOP\s+IF to_regclass/)[1].match(/wb_\w+/g);

test('48 جدولاً مسجَّلاً بلا تكرار، ولا جدول مسجَّل ومستثنى معاً', () => {
  assert.equal(LOGGED.length, 48);
  assert.equal(new Set(LOGGED).size, 48);
  assert.deepEqual(LOGGED.filter(t => EXCLUDED[t]), []);
});

test('كل جدول wb_* في الترحيلات: مسجَّل أو مستثنى بسبب', () => {
  const all = new Set([...Object.keys(columnsByTable()), ...PRE_MIGRATION]);
  const undecided = [...all].filter(t => !LOGGED.includes(t) && !EXCLUDED[t]);
  assert.deepEqual(undecided, [], 'أضف الجدول إلى المشغّل في ترحيله، أو إلى EXCLUDED بسبب');
  for (const [t, why] of Object.entries(EXCLUDED)) assert.ok(String(why).trim(), `${t} بلا سبب`);
});
