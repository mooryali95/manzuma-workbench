/* CC-5: تكافؤ المحوّلات — الأسماء العامة لدوال supabase-adapter وlocal-adapter وoutbox-adapter
   يجب أن تتطابق، إلا ما سُجّل صراحةً هنا بسبب من سطر واحد. دالة جديدة في محوّل واحد دون الآخر تُفشل الاختبار
   (حتى لا تعمل ميزة على الخادم وتنكسر في الوضع المحلي أو دون اتصال، أو العكس). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const KEYWORDS = new Set(['constructor', 'if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'super']);

/* أسماء الدوال العامة في جسم الصنف المصدَّر (المسافة البادئة مسافتان)، دون الخاصة `_x`/`#x` */
export function publicMethods(src) {
  const re = /^ {2}(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?\*?([A-Za-z$][\w$]*)\s*\([^)]*\)\s*\{/gm;
  return new Set([...src.matchAll(re)].map(m => m[1]).filter(n => !KEYWORDS.has(n)));
}

const read = f => publicMethods(readFileSync(root + f, 'utf8'));
/* المحوّلان يرثان DataAdapter؛ فما في الأساس متاح لكليهما (افتراضيّه يعيد فارغاً أو يرمي برسالة واضحة) */
const BASE = read('js/data/adapter.js');
const S = new Set([...BASE, ...read('js/data/supabase-adapter.js')]);
const L = new Set([...BASE, ...read('js/data/local-adapter.js')]);
const O = read('js/data/outbox-adapter.js');

/* فروق مقصودة: الاسم → السبب */
export const SUPABASE_ONLY = {
  captureUrl: 'الالتقاط عبر دالة حافة (Edge Function) لا وجود لها محلياً',
  createCaptureToken: 'رموز الالتقاط جدول خادمي (wb_capture_tokens)',
  deleteCaptureToken: 'رموز الالتقاط جدول خادمي',
  listCaptureTokens: 'رموز الالتقاط جدول خادمي',
  getBriefSettings: 'الموجز بالبريد خدمة خادمية (brief-mailer)',
  saveBriefSettings: 'الموجز بالبريد خدمة خادمية',
  invokeBrief: 'الموجز بالبريد خدمة خادمية',
  listBriefLog: 'سجل الموجز جدول خادمي',
  getPlanExtras: 'المخطِّط (Planner) يتطلب الخادم',
  getPlanSync: 'مزامنة المخطِّط (planner-sync) خادمية',
  getPlans: 'المخطِّط يتطلب الخادم',
  listPlanEdits: 'تعديل الخطة (plan-edit) خادمي',
  listPlanEvents: 'أحداث الخطة جدول خادمي',
  loadPlanForEdit: 'تعديل الخطة خادمي',
  planEdit: 'تعديل الخطة خادمي',
  plannerTicket: 'الدخول الموحّد (planner-sso) خادمي',
  savePlanOps: 'تعديل الخطة خادمي',
  setPlanBaseline: 'خط أساس الخطة جدول خادمي',
  subscribePlans: 'اشتراك لحظي (Realtime) بالخادم',
  syncPlans: 'مزامنة المخطِّط خادمية',
  listAuditForRow: 'سجل التدقيق الخادمي (wb_audit)',
  listServerAudit: 'سجل التدقيق الخادمي',
  auditSummary: '«سجل المنصة» يُقرأ من الخادم وحده (wb_audit_summary)',
  auditLines: '«سجل المنصة» خادمي (wb_audit_lines)',
  auditEvents: '«سجل المنصة» خادمي (wb_audit_events)',
  auditAppEvent: 'الدخول والتصدير يُسجَّلان في الخادم وحده (wb_audit_app_event)',
  listCouncilAccess: 'صلاحيات المجالس تُدار بسياسات الخادم (RLS)',
  listOrgAccess: 'صلاحيات الكيانات تُدار بسياسات الخادم',
  setUserCouncilRoles: 'إدارة المستخدمين خادمية',
  setUserCouncils: 'إدارة المستخدمين خادمية',
  setUserRole: 'إدارة المستخدمين خادمية',
  setUserViews: 'إدارة المستخدمين خادمية',
  listInvites: 'الدعوات عبر دالة invite الخادمية',
  revokeInvite: 'الدعوات خادمية',
  saveInvite: 'الدعوات خادمية',
  listReports: 'البلاغات جدول خادمي (wb_reports)',
  reportsOpenCount: 'البلاغات جدول خادمي',
  sendReport: 'البلاغات جدول خادمي',
  setReportStatus: 'البلاغات جدول خادمي',
  mergeCouncils: 'دمج المجالس دالة خادمية ذرّية (RPC)',
  scoped: 'معرّف العملية الواحدة لـ«سجل المنصة»، والسجل خادمي',
  recordDecisionLinked: 'المسؤول المرتبط والتصحيح بنداء القاعدة الذري (wb_record_decision)؛ محلياً recordDecision',
  voidDecision: 'الإبطال بنداء القاعدة (wb_void_decision)؛ محلياً تحديث الصف (decisions-ui.js)',
  saveOrbitStages: 'مراحل المدار تُحفظ بالخادم؛ محلياً من الإعداد',
};
export const LOCAL_ONLY = {
  localUserId: 'هوية المستخدم المحلي (mw-local-access)؛ على الخادم تأتي من الدخول (store.auth)',
  mergeFollow: 'على الخادم داخل wb_merge_councils (v6_115)',
  importLegacyBaselines: 'ترحيل baselines المحلية القديمة؛ wb_baselines أُزيل من الخادم في v6_91 بعد ترحيله',
  localIsOwner: 'محاكاة دور المالك للدورات والروابط في الوضع المحلي فقط',
  localCanWriteCouncil: 'محاكاة سياسة الكتابة على المجلس (RLS) في الوضع المحلي؛ الخادم يفرضها بنفسه',
};
/* outbox يغلّف supabase بـ Proxy: ما لا يعرّفه يُمرَّر إلى remote؛ فكل دالة فيه إمّا تتجاوز دالة في supabase
   أو تخص الطابور وحده (مسجّلة هنا) */
export const OUTBOX_ONLY = {
  attachStore: 'ربط المخزن لإعادة تطبيق الطابور',
  discard: 'تجاهل عنصر معلّق في الطابور',
  entries: 'قائمة عناصر الطابور',
  keepMine: 'حل التعارض بالإبقاء على نسختي',
  takeTheirs: 'حل التعارض بأخذ نسخة الخادم',
  online: 'حالة الاتصال',
  reapply: 'إعادة تطبيق المعلّق على بيانات محمّلة',
  replay: 'إعادة إرسال الطابور بالترتيب',
  retry: 'إعادة محاولة عنصر واحد',
  schedule: 'جدولة الإعادة',
  setNetDown: 'تعليم انقطاع الشبكة',
};

const diff = (a, b) => [...a].filter(x => !b.has(x)).sort();

test('supabase ↔ local: لا دالة في أحدهما دون الآخر إلا بسبب مسجّل', () => {
  assert.deepEqual(diff(S, L).filter(n => !(n in SUPABASE_ONLY)), [], 'دوال في supabase-adapter بلا نظير في local-adapter');
  assert.deepEqual(diff(L, S).filter(n => !(n in LOCAL_ONLY)), [], 'دوال في local-adapter بلا نظير في supabase-adapter');
});

test('outbox: كل دالة تتجاوز دالة في supabase أو مسجّلة للطابور', () => {
  assert.deepEqual(diff(O, S).filter(n => !(n in OUTBOX_ONLY)), [], 'دوال في outbox-adapter لا تقابل supabase-adapter');
});

test('القوائم المسموحة لا تحمل أسماء بائدة', () => {
  for (const n of Object.keys(SUPABASE_ONLY)) assert.ok(S.has(n) && !L.has(n), `SUPABASE_ONLY.${n} بائد`);
  for (const n of Object.keys(LOCAL_ONLY)) assert.ok(L.has(n) && !S.has(n), `LOCAL_ONLY.${n} بائد`);
  for (const n of Object.keys(OUTBOX_ONLY)) assert.ok(O.has(n) && !S.has(n), `OUTBOX_ONLY.${n} بائد`);
  for (const [k, v] of Object.entries({ ...SUPABASE_ONLY, ...LOCAL_ONLY, ...OUTBOX_ONLY })) assert.ok(typeof v === 'string' && v.trim(), `${k} بلا سبب`);
});

test('المستخرج يتجاهل الخاص والكلمات المحجوزة', () => {
  const m = publicMethods('class A {\n  async foo(a) {\n  }\n  _bar() {\n  }\n  get baz() { return 1; }\n  if (x) {\n  }\n}');
  assert.deepEqual([...m].sort(), ['baz', 'foo']);
});

/* v6.87: اسم مكرر في الصنف نفسه يطغى فيه الأخير على الأول بصمت (حدث مع listBaselines القديمة) */
test('لا دالة مكررة الاسم داخل محوّل واحد', () => {
  for (const f of ['js/data/adapter.js', 'js/data/supabase-adapter.js', 'js/data/local-adapter.js', 'js/data/outbox-adapter.js']) {
    const src = readFileSync(root + f, 'utf8');
    const re = /^ {2}(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?\*?([A-Za-z$][\w$]*)\s*\([^)]*\)\s*\{/gm;
    const names = [...src.matchAll(re)].map(m => m[1]).filter(n => !KEYWORDS.has(n));
    const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    assert.deepEqual(dup, [], `${f}: ${dup.join(', ')}`);
  }
});
