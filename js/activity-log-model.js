/**
 * activity-log-model.js  («سجل المنصة»)
 * كل ما يقوله السجل ولا يرسمه: الفترات، حالة الرابط، الشجرة من عدّادات الخادم، الجمل والعناوين، قيم الحقول، وملف CSV.
 * دوال نقية بلا DOM. المصدر wb_audit_summary وwb_audit_lines وwb_audit_events (v6_114).
 * القاعدة: لا يظهر اسم جدول ولا معرّف خام ولا اسم عمود إنجليزي. ما لا اسم له يقال عنه «حقل آخر» أو «سجل محذوف».
 */
import { count } from './ar.js';
import { gregorian, clockTime, clock24, riyadhDay, riyadhToday, addDays } from './dates.js';
import { fixCouncilName, displayName, TOP_NAME } from './terms.js';
import { FIELD_LABEL, redact, changedKeys } from './audit-model.js';
import { FIELD_AR } from './data/outbox-adapter.js';
import { csvCell } from './exec-model.js';
import { STATUS_LABEL as LIFE } from './lifecycle-model.js';
import { LEVELS, RISK_STATUS } from './finance-model.js';
import { PHASE_STATUSES } from './models.js';
import { ROLE_INFO, PAGES } from './access-model.js';
import { CAP_LABEL, ROLE_LABEL, SCOPE_LABEL, OP_LABEL } from './caps-model.js';
import { SEAT_STATES } from './seats-model.js';
import { REQ_STATES } from './reqs-model.js';
import { LINK_ROLES } from './links-model.js';
import { PLAN_STATE } from './plan-import-model.js';
import { AFFILIATION, ENTITY_ROLES } from './resources-model.js';
import { CLIENT_STATUS } from './hierarchy-model.js';
import { ORG_KIND_LABEL } from './org-model.js';
import { PORTFOLIO_KINDS, COUNCIL_KINDS } from './kind-model.js';
import { PHASE_KINDS } from './phase-kind.js';
import { BL_REASONS } from './baseline-model.js';
import { TARGET_STATES } from './plan-deck-model.js';
import { oversightRoles } from './structure-plan.js';
import { LANES } from './council-board-model.js';
import { RELATION_LABEL } from './graduation-model.js';
import { DEFAULT_RELATION_KINDS } from './brand-journey-model.js';
import { PRIORITY, RECUR } from './tasks-model.js';
import { ORBIT } from './orbit-config.js';
import { DAY_NAMES } from './brief-schedule.js';

/* ═══ خرائط الحقول والجداول الـ48 (يحرس اكتمالها tests/audit-coverage.test.mjs) ═══ */
export const HIDDEN = new Set(['id','sort_order','created_at','created_by','template_id','plan_id','mi_meeting_id',
  'key','auto_kind','close_sync','red_since','score','imported_from','snap_id','self_approved','supersedes_id','superseded_by','superseded_at',
  'ruya_project_id','ruya_risk_id','ruya_company_id','ruya_change_order_id','table_name','target_table','record_id','entity_key',
  'affiliation_at','follow_prev_id','merge_src','moved','by','seq','source_id','name_key','task_ids',
  'status_at','spent_updated_at','imported_at','synced_at','last_used_at','last_ok_at','last_seen','hits','fail_count','is_new','confidence',   /* ضجيج الترحيل: يصل مع الإضافة والحذف */
  'applied','ack_pending','provider','has_summary','summary_preview','suggested_entity','tag']);
export const isHidden = (k) => k !== 'contracted_by' && (HIDDEN.has(k) || /_(batch|by|prev_status)$/.test(k));
/* إضافات فوق FIELD_LABEL (audit-model) ثم FIELD_AR (outbox-adapter) ثم FIELD (app.js) */
export const FIELD_MORE = {
  parent_id:'المفهوم', portfolio_override_id:'المحفظة', deleted_at:'النقل إلى المحذوفات', archived_at:'الأرشفة',
  tags:'الوسوم', close_note:'ملاحظة الإغلاق', closed_at:'تاريخ الإغلاق', plan_state:'حالة الخطة', plan_lane:'المسار', ref_code:'الرمز',
  heard:'الاسم المسموع', done:'الإنجاز', done_at:'وقت الإنجاز', recur:'التكرار', source:'المصدر', link_id:'مرتبطة بـ', link_level:'مستوى الارتباط', assignee_individual_id:'المكلَّف', assignee:'المكلَّف (نص)',
  alts:'الصيغ البديلة', history:'سجل المهمة', promoted:'مرفوعة إلى الأعمال', seat_gap_id:'المقعد الشاغر', pf_kind:'محفظة المهمة',
  is_milestone:'معلم', depends_on_phase_id:'تعتمد على', all_councils:'كل المجالس', allowed_views:'الصفحات المسموحة', can_finance:'المالية',
  cap:'الصلاحية', effect:'الأثر', scope_type:'النطاق', scope_id:'مكان النطاق', scope:'النطاق', expires_at:'تنتهي في', reason:'السبب',
  enabled:'مفعّل', target_id:'الهدف', target_type:'نوع الهدف', target_kind:'نوع الهدف', target_council_id:'مجلس الهدف', year:'السنة', purpose:'الغرض', goal:'الهدف السنوي',
  item_id:'العمل', note:'ملاحظة', q1:'الربع الأول', q2:'الربع الثاني', q3:'الربع الثالث', q4:'الربع الرابع', state:'الحالة', unit:'الوحدة',
  comp_score:'درجة الكفاءة', overall_score:'الدرجة الكلية', maturity_label:'مستوى النضج',
  approved_at:'تاريخ الاعتماد', proposed_at:'تاريخ الاقتراح', rejected_at:'تاريخ الرفض', decision_id:'القرار', reason_code:'سبب الاعتماد', reject_reason:'سبب الرفض',
  relation_kind:'نوع العلاقة', born_relation:'علاقة المنشأ', label:'الاسم', label_ar:'الاسم', label_en:'الاسم (English)', started_on:'تاريخ البدء', started_at:'وقت البدء',
  audience:'الجمهور', promise:'الوعد', vision:'الرؤية', owner_individual_id:'المسؤول',
  manual_daily_cap:'حد الإرسال اليدوي في اليوم', max_per_week:'حد الإرسال في الأسبوع', max_recipients:'أقصى عدد للمستلمين', recipients:'المستلمون', send_days:'أيام الإرسال',
  send_hour:'ساعة الإرسال', skip_if_empty:'تخطَّ الفارغ', subject_prefix:'بداية العنوان',
  is_default_line:'المفهوم الافتراضي', due_on:'الموعد', task_id:'المهمة', individual_id:'الشخص', seat_no:'رقم المقعد', seat_count:'عدد المقاعد',
  delegation:'التفويض', ends_on:'تاريخ النهاية', starts_on:'تاريخ البداية', roster:'الأعضاء',
  action_owner_id:'مسؤول الإجراء', change_verdict:'حكم التغيير', decided_at:'تاريخ القرار', question:'السؤال', void_reason:'سبب الإبطال', voided_at:'تاريخ الإبطال',
  affiliation:'التبعية', contact:'جهة التواصل', roles:'الأدوار', capacity:'السعة', concept_id:'المفهوم',
  accepted_at:'تاريخ القبول', accepted_user:'من قبل الدعوة', finance:'المالية', grants:'صلاحيات المجالس', views:'الصفحات المسموحة',
  currency:'العملة', kpi_unit:'وحدة المؤشر', graduated_to_org_id:'الكيان الذي صار إليه', workshop_id:'الورشة', held_on:'تاريخ الورشة', ignored_at:'التجاهل',
  born_at:'تاريخ التأسيس', born_from_item_id:'العمل الذي نشأ منه', created_by_org_id:'أنشأه كيان', paired_council_kind:'نوع المجلس المقابل', council_kind:'نوع المجلس',
  dimensions:'الأبعاد', competencies:'الكفاءات', assessor_email:'المقيِّم',
  body:'النص', summary:'الملخص', cards:'البطاقات', files:'الملفات', transcript:'النص المفرَّغ', decisions:'القرارات', actions:'التكليفات', participants:'الحضور', duration_min:'المدة (دقيقة)',
  op:'العملية', value:'القيمة', green:'حد الأخضر', red:'حد الأحمر', level:'المستوى', slip_days:'أيام الانزياح', slip_pct:'نسبة الانزياح',
  card_type:'نوع البطاقة', card_partner:'الشريك أو الجهة', card_return_on:'تُعاد في', offer_on:'اليوم المقترح', weight:'الوزن', done_on:'يوم الإغلاق', reported_on:'أُبلغ بإغلاقها', needed:'العدد المطلوب',
  phone:'الهاتف', job_title:'المسمى', responsible_id:'المسؤول', team_ids:'الفريق', follow_council_id:'المجلس المتابع',
  members_see_tasks:'كل الأعضاء يرون مهام المجلس', phase_id:'المرحلة', follow_work:'تتبع مجلس عملها', share_person_id:'أُرسلت إلى',
  valid_from:'سارٍ من', valid_until:'سارٍ حتى', contracted_by:'تعاقد عن طريق', merged_into:'دُمج في', unified_into:'وُحّد في', ask:'طلب التعديل', withdrawn_reason:'سبب السحب', what:'ماذا', format:'الصيغة', rows:'عدد السجلات',
};
/* الجدول: [صيغ العدد لـ count()، بديل الاسم حين يغيب name (n = اسم العمل أو المكان من place)] */
export const TABLE_NOUN = {
  wb_items:[['عمل','عملان','أعمال','عملاً']], wb_concepts:[['مفهوم','مفهومان','مفاهيم','مفهوماً']], wb_portfolios:[['محفظة','محفظتان','محافظ','محفظة']],
  wb_brands:[['براند','براندان','براندات','براندًا']], wb_councils:[['مجلس','مجلسان','مجالس','مجلساً']], wb_orgs:[['كيان','كيانان','كيانات','كياناً']],
  wb_decisions:[['قرار','قراران','قرارات','قراراً'],'قرار في «{n}»'], wb_tasks:[['مهمة','مهمتان','مهام','مهمة']],
  wb_project_phases:[['مرحلة','مرحلتان','مراحل','مرحلة'],'مرحلة في «{n}»'], wb_risks:[['خطر','خطران','مخاطر','خطراً'],'خطر في «{n}»'],
  wb_item_finance:[['سجل مالي','سجلان ماليان','سجلات مالية','سجلاً مالياً'],'مالية «{n}»'],
  wb_finance_links:[['ربط مالي','ربطان ماليان','روابط مالية','ربطاً مالياً'],'ربط «{n}» بـ«رؤية»'],
  wb_item_links:[['ارتباط','ارتباطان','ارتباطات','ارتباطاً'],'ارتباط «{n}»'],
  wb_item_members:[['عضوية عمل','عضويتا عمل','عضويات أعمال','عضوية عمل'],'فريق «{n}»'],
  wb_user_roles:[['دور مستخدم','دورا مستخدمين','أدوار مستخدمين','دور مستخدم'],'دور مستخدم'],
  wb_council_access:[['صلاحية مجلس','صلاحيتا مجلس','صلاحيات مجالس','صلاحية مجلس'],'صلاحية في «{n}»'],
  wb_org_access:[['صلاحية كيان','صلاحيتا كيان','صلاحيات كيانات','صلاحية كيان'],'صلاحية في «{n}»'],
  wb_grants:[['منحة صلاحية','منحتا صلاحية','منح صلاحيات','منحة صلاحية'],'منحة صلاحية'],
  wb_invites:[['دعوة','دعوتان','دعوات','دعوة'],'دعوة'], wb_capture_tokens:[['رمز التقاط','رمزا التقاط','رموز التقاط','رمز التقاط'],'رمز التقاط'],
  wb_baseline:[['خط أساس','خطا أساس','خطوط أساس','خط أساس'],'خط أساس «{n}»'],
  wb_individuals:[['شخص','شخصان','أشخاص','شخصاً'],'شخص'], wb_entities:[['جهة','جهتان','جهات','جهة'],'جهة'],
  wb_person_names:[['ربط اسم','ربطا اسم','روابط أسماء','ربط اسم'],'ربط اسم'], wb_person_accounts:[['ربط حساب','ربطا حساب','روابط حسابات','ربط حساب'],'ربط حساب'], wb_person_contacts:[['بيانات تواصل','بيانات تواصل','بيانات تواصل','بيانات تواصل'],'بيانات تواصل'],
  wb_resource_orgs:[['تبعية مورد','تبعيتا مورد','تبعيات موارد','تبعية مورد'],'تبعية مورد'], wb_assessments:[['تقييم','تقييمان','تقييمات','تقييماً'],'تقييم'],
  wb_council_orgs:[['ربط مجلس بكيان','ربطا مجلس بكيان','روابط مجالس بكيانات','ربط مجلس بكيان'],'ربط كيان بـ«{n}»'],
  wb_council_seats:[['مقعد','مقعدان','مقاعد','مقعداً'],'مقعد في «{n}»'], wb_council_terms:[['دورة مجلس','دورتا مجلس','دورات مجالس','دورة مجلس'],'دورة «{n}»'],
  wb_council_reqs:[['متطلب','متطلبان','متطلبات','متطلباً'],'متطلب في «{n}»'], wb_req_templates:[['قالب متطلب','قالبا متطلب','قوالب متطلبات','قالب متطلب'],'قالب متطلب'],
  wb_card_people:[['مسؤول بطاقة','مسؤولا بطاقة','مسؤولو بطاقات','مسؤول بطاقة'],'مسؤول بطاقة «{n}»'], wb_card_reqs:[['مطلوب في بطاقة','مطلوبان في بطاقات','مطلوبات في بطاقات','مطلوباً في بطاقة'],'مطلوب في بطاقة «{n}»'],
  wb_brand_orgs:[['ربط براند بكيان','ربطا براند بكيان','روابط براندات بكيانات','ربط براند بكيان'],'ربط براند بكيان'],
  wb_brand_stages:[['محطة براند','محطتا براند','محطات براندات','محطة براند'],'محطة براند'],
  wb_brand_relation_kinds:[['نوع علاقة','نوعا علاقة','أنواع علاقات','نوع علاقة'],'نوع علاقة'],
  wb_formations:[['تشكيل','تشكيلان','تشكيلات','تشكيلاً'],'تشكيل'], wb_formation_members:[['عضوية تشكيل','عضويتا تشكيل','عضويات تشكيلات','عضوية تشكيل'],'عضو في تشكيل'],
  wb_formation_entities:[['جهة في تشكيل','جهتان في تشكيل','جهات في تشكيلات','جهة في تشكيل'],'جهة في تشكيل'],
  wb_annual_plans:[['خطة سنوية','خطتان سنويتان','خطط سنوية','خطة سنوية'],'خطة «{n}» السنوية'],
  wb_annual_targets:[['مستهدف','مستهدفان','مستهدفات','مستهدفاً'],'مستهدف في «{n}»'], wb_annual_links:[['ربط مستهدف','ربطا مستهدف','روابط مستهدفات','ربط مستهدف'],'ربط مستهدف في «{n}»'],
  wb_workshops:[['ورشة','ورشتان','ورش','ورشة'],'ورشة'], wb_mi_meetings:[['اجتماع','اجتماعان','اجتماعات','اجتماعاً'],'اجتماع'],
  wb_settings:[['إعداد','إعدادان','إعدادات','إعداداً'],'إعداد في المنصة'], wb_orbit_stages:[['محطة مدار','محطتا مدار','محطات مدار','محطة مدار'],'محطة مدار'],
  wb_variance_tolerance:[['حد تسامح','حدا تسامح','حدود تسامح','حد تسامح'],'حد التسامح'],
  wb_council_kinds:[['نوع مجلس','نوعا مجلس','أنواع مجالس','نوع مجلس'],'نوع مجلس'], wb_portfolio_kinds:[['نوع محفظة','نوعا محفظة','أنواع محافظ','نوع محفظة'],'نوع محفظة'],
  wb_brief_settings:[['إعداد موجز','إعدادا موجز','إعدادات موجز','إعداد موجز'],'إعدادات الموجز البريدي'],
  wb_proposals:[['مقترح','مقترحان','مقترحات','مقترحاً'],'مقترح تعديل'],
};
export const SETTING_NAME = { trash_retention_days:'مدة الاحتفاظ بالمحذوفات (يوم)', flat_portfolio:'المحفظة المسطّحة', caps_enforce:'تفعيل مركز الصلاحيات' };

const S = (v) => (v == null ? '' : String(v));
const has = (o, k) => !!o && Object.hasOwn(o, k);
const clip = (s, n = 90) => { const t = S(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const q = (s) => `«${s}»`;

export const UNKNOWN_FIELD = 'حقل آخر';
export const LOST_REF = 'سجل محذوف';
export const WITHHELD = '[لا يُسجَّل نصه]';
export const WITHHELD_TEXT = 'تغيّر، ولا يُسجَّل نصه';
const FIELD_APP = { description_ar: 'الوصف', icon: 'الأيقونة', wip_limit: 'حدّ العمل الجاري', notes: 'ملاحظات' };   /* من نافذة المقترحات */
export const LABELS = { ...FIELD_APP, ...FIELD_AR, ...FIELD_LABEL, ...FIELD_MORE };
export const fieldName = (k) => (has(LABELS, k) ? LABELS[k] : UNKNOWN_FIELD);

/* ═══ أنواع الفعل ═══ */
export const EVS = {
  add:      { label: 'إضافة', tone: 'done',   verb: 'أضاف' },
  edit:     { label: 'تعديل', tone: 'edit',   verb: 'عدّل' },
  complete: { label: 'إنجاز', tone: 'done',   verb: 'أنجز' },
  move:     { label: 'نقل',   tone: 'edit',   verb: 'نقل' },
  archive:  { label: 'أرشفة', tone: 'danger', verb: 'أرشف' },
  delete:   { label: 'حذف',   tone: 'danger', verb: 'حذف' },
  restore:  { label: 'استعادة', tone: 'done', verb: 'استعاد' },
  perm:     { label: 'صلاحية', tone: 'access', verb: 'غيّر' },
  signin:   { label: 'دخول',  tone: 'access', verb: 'دخل' },
  export:   { label: 'تصدير', tone: 'access', verb: 'صدّر' }
};
export const evOf = (k) => (has(EVS, k) ? EVS[k] : EVS.edit);
export const SOURCE_MARK = { app: 'أرسله التطبيق', auto: 'تلقائي بعد مدة المحذوفات', capture: 'عبر Siri أو صورة', invite: 'عبر دعوة' };
export const EXPORT_NAME = {
  backup: 'النسخة الاحتياطية', scope_tasks: 'مهام النطاق', risks: 'قائمة المخاطر', compare: 'المقارنة', council_board: 'لوحة المجلس',
  ruya_compare: 'فروقات «رؤية»', activity_log: 'سجل المنصة', brief: 'الموجز', roadmap: 'الخطة', workshop: 'ملف الورشة'
};
const FORMATS = { csv: 'CSV', json: 'JSON', print: 'طباعة' };

/* ═══ الفترات: أيام الرياض، و«إلى» شاملة ═══ */
export const PERIODS = [['today', 'اليوم'], ['7', '7 أيام'], ['30', '30 يوماً'], ['quarter', 'الربع'], ['custom', 'فترة…']];
export const LOG_START = '2020-01-01';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s) => DAY.test(S(s)) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && addDays(s, 0) === s;
const midnight = (day) => `${day}T00:00:00+03:00`;
export function periodDays(st, now = Date.now()) {
  const today = riyadhToday(now);
  switch (st?.per) {
    case 'today': return { from: today, to: today };
    case '30': return { from: addDays(today, -29), to: today };
    case 'quarter': { const m = Number(today.slice(5, 7)); return { from: `${today.slice(0, 4)}-${String(m - ((m - 1) % 3)).padStart(2, '0')}-01`, to: today }; }
    case 'custom': return st.from <= st.to ? { from: st.from, to: st.to } : { from: st.to, to: st.from };
    default: return { from: addDays(today, -6), to: today };
  }
}
export const periodBounds = (st, now = Date.now()) => { const d = periodDays(st, now); return { from: midnight(d.from), to: midnight(addDays(d.to, 1)) }; };

/* ═══ العقدة والرابط ═══
   العقدة {b,o,c,p,w}: مفتاح غائب = كل ما تحت، وnull = على هذا المستوى نفسه. في الرابط: b.o.c.p.w و«~» = null */
const NODE_KEYS = ['b', 'o', 'c', 'p', 'w'];
export const BRANCHES = ['place', 'people', 'access', 'settings', 'tasks', 'none'];
const enc = (s) => encodeURIComponent(s).replace(/[.~!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
export function encodeNode(node) {
  if (!node) return '';
  return NODE_KEYS.map(k => (!has(node, k) || node[k] === undefined ? '' : node[k] === null ? '~' : enc(node[k]))).join('.').replace(/\.+$/, '');
}
export function decodeNode(text) {
  const parts = S(text).split('.');
  if (parts.length > 5 || !BRANCHES.includes(parts[0])) return null;
  const out = {};
  try { parts.forEach((p, i) => { if (p !== '') out[NODE_KEYS[i]] = p === '~' ? null : decodeURIComponent(p); }); } catch { return null; }
  return out;
}
export const VIEWS = [['tree', 'شجرة'], ['time', 'خط زمني'], ['who', 'حسب الشخص']];
const DEFAULT = { view: 'tree', per: '7', from: '', to: '', who: [], ev: [], q: '', node: null, item: '' };
export const LOG_PARAMS = ['jv', 'jp', 'jf', 'jt', 'jw', 'je', 'jq', 'jn', 'ji'];
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
export function parseState(params = {}) {
  const p = params || {};
  const st = { ...DEFAULT, who: [], ev: [] };
  if (VIEWS.some(([k]) => k === p.jv)) st.view = p.jv;
  if (PERIODS.some(([k]) => k === p.jp)) st.per = p.jp;
  if (st.per === 'custom') { if (isDay(p.jf) && isDay(p.jt)) { st.from = p.jf; st.to = p.jt; } else st.per = DEFAULT.per; }
  st.who = [...new Set(S(p.jw).split(','))].filter(x => x === 'system' || UUID.test(x));
  st.ev = [...new Set(S(p.je).split(','))].filter(x => has(EVS, x));
  st.q = S(p.jq).slice(0, 80);
  st.item = S(p.ji).slice(0, 200);
  st.node = st.item ? null : decodeNode(p.jn);
  return st;
}
export function stateParams(st) {
  const out = {};
  if (st.view !== DEFAULT.view) out.jv = st.view;
  if (st.per !== DEFAULT.per) out.jp = st.per;
  if (st.per === 'custom') { out.jf = st.from; out.jt = st.to; }
  if (st.who.length) out.jw = st.who.join(',');
  if (st.ev.length) out.je = st.ev.join(',');
  if (S(st.q).trim()) out.jq = S(st.q).trim();
  if (st.item) out.ji = st.item;
  else if (st.node) out.jn = encodeNode(st.node);
  return out;
}
export const stateKey = (st) => JSON.stringify(stateParams(st));
export const logHash = (st) => '#admin?' + Object.entries({ tab: 'log', ...stateParams({ ...DEFAULT, ...st }) }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
export const workLogHref = (id) => logHash({ per: '30', item: S(id) });
export const queryOf = (st) => { const t = S(st.q).trim(); return t.length >= 2 ? t : ''; };
const searchable = (s) => S(s).replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
export const hasFilters = (st) => !!(st.who.length || st.ev.length || queryOf(st) || st.node || st.item);
/* المرشّح كما تفهمه القاعدة */
export function filterOf(st, now = Date.now()) {
  const f = periodBounds(st, now);
  if (st.who.length) f.who = [...st.who];
  if (st.ev.length) f.ev = [...st.ev];
  const text = queryOf(st);
  if (text) f.q = text;
  if (st.item) f.node = { w: st.item };
  else if (st.node) f.node = { ...st.node };
  return f;
}
/* هل يطابق حدثٌ من عملية المرشّحَ الحالي؟ (العملية تأتي من القاعدة كاملة، فيُقدَّم المطابق منها) */
export function cardMatches(c, st) {
  const node = st.item ? { w: st.item } : st.node;
  if (st.ev.length && !st.ev.includes(c.ev)) return false;
  if (node && c.hidden) return false;
  const at = { b: c.branch, o: c.org, c: c.council, p: c.portfolio, w: c.item };
  if (node && !NODE_KEYS.every(k => !has(node, k) || (at[k] ?? null) === node[k])) return false;
  const text = searchable(queryOf(st));
  return !text || [c.name, c.who, c.person, c.subject, c.subject_person, ...(c.place || [])].some(x => searchable(x).includes(text));
}

/* ═══ الأشخاص ═══ */
/* مختصر داخل الجمل، ومعه البريد في القوائم */
export function personName(c, { multiOwner = false } = {}) {
  if (!c?.actor) return c?.src === 'service' ? 'خدمة المنصة' : 'النظام';
  if (c.owner && !multiOwner) return 'المالك';
  return c.person || c.who || 'حساب محذوف';
}
export function personFull(c, ctx = {}) {
  const n = personName(c, ctx);
  return c?.actor && c.person && c.who && n === c.person ? `${n} (${c.who})` : n;
}
export const personKey = (c) => c?.actor || 'system';
/* councils: [[المعرّف، [الاسم، اسم كيانه]]] من البيانات المحمّلة، فيُعرف تشابه الاسمين ولو لم يكن لأحدهما أحداث في الفترة */
export const contextOf = (summary, councils = []) => {
  const names = summary?.names || {}, seen = new Map(), dup = new Set();
  const all = new Map(councils);
  const orgOf = new Map((summary?.tree || []).filter(r => r[1] && r[2]).map(r => [r[2], names[`wb_orgs:${r[1]}`] || '']));
  for (const [k, v] of Object.entries(names)) if (k.startsWith('wb_councils:') && v) all.set(k.slice(12), [v, orgOf.get(k.slice(12)) || all.get(k.slice(12))?.[1] || '']);
  for (const [id, [v, org]] of all) {
    const n = displayName(v, org);   /* كما يُعرض: بلا اسم الكيان في آخره */
    if (seen.has(n)) { dup.add(id); dup.add(seen.get(n)); } else seen.set(n, id);
  }
  return { multiOwner: (summary?.people || []).filter(p => p.owner && p.actor).length > 1, dup };
};

/* ═══ قيم الحقول ═══ */
const labels = (o, f = (x) => x.label_ar || x.ar || x.label) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : f(v)]));
const byId = (arr, l = 'label_ar') => Object.fromEntries(arr.map(x => [x.id ?? x.key, x[l]]));
const ENTITY_TYPE = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع', individual: 'فرد', organization: 'جهة', formation: 'تشكيل' };
const LINK_LEVEL = { cmo: TOP_NAME, org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', concept: 'المفهوم', item: 'العمل', brand: 'البراند' };
const TARGET_KIND = { ...LINK_LEVEL, individual: 'فرد', entity: 'جهة', formation: 'تشكيل' };
const ROLES = { ...labels(ROLE_INFO), ...ROLE_LABEL };
const PHASE = labels(PHASE_STATUSES), SEAT = labels(SEAT_STATES), REQ = labels(REQ_STATES);
const PROPOSAL = { pending: 'معلّق', approved: 'معتمد', rejected: 'مرفوض', cancelled: 'ملغى' };
const VERDICT = { approved: 'موافقة', rejected: 'رفض' };
/* المفتاح وحده، أو «الجدول.المفتاح» حين يختلف المعنى */
const VALUE = {
  status: LIFE, 'wb_project_phases.status': PHASE, 'wb_risks.status': RISK_STATUS, 'wb_council_reqs.status': REQ, 'wb_council_seats.status': SEAT,
  'wb_workshops.status': { draft: 'مسودة', done: 'مكتملة' }, 'wb_proposals.status': PROPOSAL,
  'wb_finance_links.status': { suggested: 'مقترح', linked: 'مربوط', no_finance: 'بلا مالية' },
  state: labels(TARGET_STATES), 'wb_council_terms.state': { planned: 'مخطّطة', active: 'سارية', closed: 'منتهية' },
  'wb_mi_meetings.state': { new: 'جديد', imported: 'مستورد', ignored: 'متجاهَل' },
  'wb_baseline.state': { proposed: 'مقترح', approved: 'معتمد', rejected: 'مرفوض', superseded: 'مستبدَل' },
  role: ROLES, 'wb_item_links.role': labels(LINK_ROLES), 'wb_council_orgs.role': oversightRoles, roles: labels(ENTITY_ROLES),
  kind: { ...byId(PORTFOLIO_KINDS), ...byId(COUNCIL_KINDS), ...ORG_KIND_LABEL, ...labels(PHASE_KINDS) },
  'wb_orgs.kind': ORG_KIND_LABEL, 'wb_portfolios.kind': byId(PORTFOLIO_KINDS), 'wb_councils.kind': byId(COUNCIL_KINDS), 'wb_project_phases.kind': labels(PHASE_KINDS),
  pf_kind: byId(PORTFOLIO_KINDS), council_kind: byId(COUNCIL_KINDS), paired_council_kind: byId(COUNCIL_KINDS),
  entity_type: ENTITY_TYPE, client_status: CLIENT_STATUS, plan_state: PLAN_STATE, plan_lane: byId(LANES, 'name'), affiliation: labels(AFFILIATION),
  link_level: LINK_LEVEL, scope_type: { ...SCOPE_LABEL, brand: 'البراند', phase: 'المرحلة' }, target_kind: TARGET_KIND, target_type: TARGET_KIND,
  level: { ...LINK_LEVEL, project: 'العمل' },
  priority: PRIORITY, recur: { ...RECUR, daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري' }, orbit_importance: ORBIT.importance,
  source: { manual: 'يدوي', siri: 'Siri', photo: 'صورة', workshop: 'ورشة', file: 'ملف', mi: 'اجتماعات MI', gov: 'المنصة', ruya: '«رؤية»', legacy: 'سابق', backfill: 'ترحيل' },
  value_kind: { amount: 'مبلغ', level: 'مستوى' }, value_level: LEVELS, cap: CAP_LABEL, effect: { allow: 'سماح', deny: 'منع' },
  op: { ...OP_LABEL, create: 'إضافة', update: 'تعديل', delete: 'حذف' }, reason_code: BL_REASONS, change_verdict: VERDICT,
  born_relation: RELATION_LABEL, relation_kind: byId(DEFAULT_RELATION_KINDS), what: EXPORT_NAME, format: FORMATS,
  allowed_views: Object.fromEntries(PAGES.map(p => [p.key, p.label])), views: Object.fromEntries(PAGES.map(p => [p.key, p.label])),
  send_days: Object.fromEntries(DAY_NAMES.map((d, i) => [i, d]))
};
/* الأنواع التي أضافها المالك أو غيّر اسمها: من بيانات المنصة فوق الثابتة */
export function useKinds({ portfolio = [], council = [], relation = [] } = {}) {
  const put = (rows, ...maps) => { for (const r of rows) if (r?.id && r.label_ar) for (const m of maps) VALUE[m][r.id] = r.label_ar; };
  put(portfolio, 'wb_portfolios.kind', 'pf_kind');
  put(council, 'wb_councils.kind', 'council_kind', 'paired_council_kind');
  put(relation, 'relation_kind');
}
/* معرّفات يعيد الخادم أسماءها في refs؛ بلا اسم = «سجل محذوف» */
const REF_KEYS = new Set(['parent_id', 'parent_item_id', 'item_id', 'born_from_item_id', 'portfolio_id', 'portfolio_override_id', 'council_id', 'target_council_id',
  'merged_into', 'org_id', 'created_by_org_id', 'graduated_to_org_id', 'brand_id', 'entity_id', 'concept_id', 'formation_id', 'individual_id', 'assignee_individual_id',
  'owner_individual_id', 'depends_on_phase_id', 'user_id', 'accepted_user', 'action_owner_id', 'link_id', 'scope_id', 'target_id', 'orbit_stage']);
/* ومعرّفات لا يعيد لها اسماً */
const LINKED = new Set(['seat_gap_id', 'decision_id', 'workshop_id', 'task_id', 'linked_bot_entity_id', 'planner_project_id', 'contracted_by']);
/* أعمدة v6_115: معرّفات لا يعيد الخادم أسماءها، فتُقرأ من بيانات المنصة المحمّلة عند المالك */
const LIVE_REF = { responsible_id: 'individuals', team_ids: 'individuals', share_person_id: 'individuals', follow_council_id: 'councils', phase_id: 'project_phases', unified_into: 'unified' };   /* v6_120: عمل أو براند */
let live = {};
export function useRefs(full = {}) {
  live = Object.fromEntries(['individuals', 'councils', 'project_phases'].map(k => [k, new Map((full[k] || []).map(x => [x.id, x.name_ar || x.name || '']))]));
  live.unified = new Map(['products', 'initiatives', 'projects', 'brands'].flatMap(k => (full[k] || []).map(x => [x.id, x.name || ''])));
}
const liveName = (key, id) => { const n = live[LIVE_REF[key]]?.get(id); return n ? fixCouncilName(n) : LOST_REF; };
const MONEY = new Set(['budget', 'spent', 'value_amount']);
const PLAIN_NUMBER = new Set(['year', 'phone', 'mobile']);
const CODE = /^[a-z][a-z0-9_.-]*$/;
const single = (l) => /^ال\S+$/.test(l);
/* «بلا مسؤول» للكلمة الواحدة، وإلا «فارغ» */
export const emptyText = (label) => (single(label) ? `بلا ${label.slice(2)}` : 'فارغ');
const number = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export function valueText(table, key, raw, ref = null) {
  if (raw === null || raw === undefined || raw === '' || (Array.isArray(raw) && !raw.length)) return emptyText(fieldName(key));
  if (raw === WITHHELD) return WITHHELD_TEXT;
  if (REF_KEYS.has(key)) return ref ? fixCouncilName(ref) : LOST_REF;
  if (has(LIVE_REF, key)) return [].concat(raw).map(id => liveName(key, id)).join('، ');
  if (LINKED.has(key)) return 'سجل مربوط';
  if (typeof raw === 'boolean') return raw ? 'نعم' : 'لا';
  const map = VALUE[`${table}.${key}`] || VALUE[key];
  if (Array.isArray(raw)) {
    if (key === 'scope') return count(raw.length, 'council');   /* معرّفات مجالس الموجز */
    const parts = raw.map(x => (x === null || typeof x === 'object' ? null : map ? (map[x] ?? (CODE.test(S(x)) ? null : S(x))) : S(x))).filter(Boolean);
    return parts.length === raw.length ? parts.join('، ') : count(raw.length, 'item');
  }
  if (typeof raw === 'object') return 'بيانات مفصّلة';
  if (map) return map[raw] ?? (CODE.test(S(raw)) ? 'قيمة أخرى' : S(raw));
  if (typeof raw === 'number') return PLAIN_NUMBER.has(key) ? String(raw) : key === 'progress' ? `${number(raw)}%` : MONEY.has(key) ? `${number(raw)} ر.س` : number(raw);
  const text = S(raw);
  if (UUID.test(text)) return 'سجل آخر';
  if (isDay(text)) return gregorian(text);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return `${gregorian(riyadhDay(text))}، ${clockTime(text)}`;
  if (text.startsWith('{') || text.startsWith('[{')) return 'بيانات مفصّلة';
  return text;
}

/* الأهم أولاً: الاسم، الحالة، المرحلة، المسؤول، التواريخ، المكان، المال، ثم الباقي */
const ORDER = ['name_ar', 'name', 'title', 'question', 'outcome', 'label_ar', 'label', 'entity_type', 'kind', 'status', 'state', 'plan_state', 'done', 'client_status', 'progress', 'role', 'cap', 'effect',
  'orbit_stage', 'orbit_decision', 'owner', 'owner_name', 'orbit_owner', 'owner_individual_id', 'assignee_individual_id', 'assignee', 'action', 'action_owner', 'action_owner_id',
  'start_date', 'end_date', 'due_date', 'due', 'due_on', 'action_due', 'starts_on', 'ends_on', 'started_on', 'held_on', 'closed_at', 'contracted_at',
  'org_id', 'council_id', 'portfolio_id', 'portfolio_override_id', 'parent_id', 'concept_id', 'parent_item_id', 'item_id', 'brand_id', 'entity_id', 'link_level', 'link_id',
  'budget', 'spent', 'value_kind', 'value_amount', 'value_level', 'kpi_name', 'kpi_target', 'kpi_actual', 'description', 'notes', 'note'];
const RANK = new Map(ORDER.map((k, i) => [k, i]));
const LIFE_KEYS = ['deleted_at', 'archived_at', 'status'];
export function visibleKeys(card) {
  const d = card?.d || {}, life = LIFE_KEYS.some(k => has(d, k));
  return Object.keys(d).filter(k => !isHidden(k) && !(k === 'is_active' && life))
    .sort((a, b) => (RANK.get(a) ?? 999) - (RANK.get(b) ?? 999) || fieldName(a).localeCompare(fieldName(b), 'ar'));
}
/* صفوف التفصيل: [{ key, label, before, after, withheld, cut }]. الإضافة والحذف النهائي بلا القيم الافتراضية (لا، نشط) */
export function diffRows(card) {
  const whole = card?.action === 'INSERT' || card?.action === 'DELETE';
  return visibleKeys(card).filter(k => !whole || !(card.d[k].some(v => v === false) || k === 'is_active')).map(k => {
    const [b, a] = card.d[k], [rb, ra] = card.refs?.[k] || [];
    /* نسخة مشاركة وأخرى خاصة (v6_115): يظهر نص المشاركة، ويقال عن الأخرى إنه لم يُحفظ */
    const mixed = (a === WITHHELD) !== (b === WITHHELD) && (a === WITHHELD ? b : a) != null;
    const say = (v, r) => (mixed && v === WITHHELD ? 'نص لم يُحفظ' : valueText(card.table, k, v, r));
    const withheld = !mixed && (a === WITHHELD || b === WITHHELD);
    return { key: k, label: fieldName(k), before: say(b, rb), after: say(a, ra), withheld, cut: (card.cut || []).includes(k) };
  });
}

/* ═══ أسماء السجلات والأماكن ═══ */
/* القاعدة تخزّن النوع بالعربية، والمفاتيح الإنجليزية من سجلات قديمة */
const KIND_NOUN = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع', 'منتج': 'منتج', 'مبادرة': 'مبادرة', 'مشروع': 'مشروع' };
/* أسماء تكفي وحدها في الجملة، وما عداها يُسبق بنوعه: «مرحلة «…»» */
const BARE = new Set(['wb_items', 'wb_concepts', 'wb_councils', 'wb_portfolios', 'wb_orgs', 'wb_brands']);
const PARENTS = new Set(['wb_orgs', 'wb_councils', 'wb_portfolios', 'wb_concepts']);
const itemKind = (c) => { const t = c?.d?.entity_type; return c?.table === 'wb_items' && t ? KIND_NOUN[t[1] ?? t[0]] : null; };
export const nounOf = (c) => itemKind(c) || TABLE_NOUN[c?.table]?.[0][0] || 'سجل';
const feminine = (w) => /[ةى]$/.test(S(w).split(' ')[0]);
const withIt = (c) => (feminine(nounOf(c)) ? 'ومعها' : 'ومعه');
/* «محفظة النمو» كما هو، و«النمو» → «محفظة «النمو»» */
const withNoun = (noun, name) => { const n = fixCouncilName(name); return new RegExp(`^(ال)?${noun}(\\s|$)`).test(n) ? n : `${noun} ${q(n)}`; };
export function placeNames(c) {
  const [o, cn, p, w] = c?.place || [];
  return { org: o || '', council: cn ? displayName(cn, o || '') : '', portfolio: p ? displayName(p, o || '') : '', work: w || '' };
}
export function recordName(c) {
  if (c.table === 'wb_settings') return has(SETTING_NAME, c.row) ? { bare: SETTING_NAME[c.row], ref: `إعداد ${q(SETTING_NAME[c.row])}` } : { bare: 'إعداد في المنصة', ref: 'إعداد في المنصة' };
  const noun = nounOf(c);
  if (S(c.name).trim()) { const bare = clip(fixCouncilName(c.name)); return { bare, ref: BARE.has(c.table) ? q(bare) : `${noun} ${q(bare)}`, full: `${noun} ${q(bare)}` }; }
  const fall = TABLE_NOUN[c.table]?.[1], n = [...(c.place || [])].reverse().find(Boolean);
  const bare = !fall ? noun : fall.includes('{n}') ? (n ? fall.replace('{n}', clip(fixCouncilName(n), 60)) : noun) : fall;
  return { bare, ref: bare, full: bare };
}

/* ═══ الجمل: full كاملة (للقارئ الآلي وCSV)، وtitle بلا الشخص والفعل (السطر الظاهر) ═══ */
const list = (names) => (names.length <= 3 ? names.join(' و') : `${names.slice(0, 2).join(' و')} و${names.length - 2} غيرهما`);
/* الدمج وسحب السؤال ومركز الصلاحيات: حدثان على السجل نفسه، فلا يُعدّ مرافقاً لنفسه */
const selfEvents = (c) => (has(c.d, 'merged_into') || has(c.d, 'withdrawn_reason') || (c.table === 'wb_settings' && c.row === 'caps_enforce') ? 2 : 1);
const kindCounts = (c) => Object.entries(c.kinds || {}).map(([t, n]) => [t, t === c.table ? n - selfEvents(c) : n]).filter(([, n]) => n > 0)
  .sort((a, b) => (a[0] === 'wb_items' ? -1 : b[0] === 'wb_items' ? 1 : b[1] - a[1]));
export function companions(c) {
  const ks = kindCounts(c);
  if (!ks.length) return '';
  const parts = ks.slice(0, 3).map(([t, n]) => count(n, TABLE_NOUN[t]?.[0] || 'record'));
  return `${parts.join(' و')}${ks.length > 3 ? ' وغيرها' : ''}`;
}
const onlyOrder = (c) => { const k = Object.keys(c.d || {}); return k.length === 1 && k[0] === 'sort_order'; };
const SHORT = 40;

function permText(c, P, ctx = {}) {
  const d = c.d || {}, t = c.table, who = c.subject_person || c.subject || 'مستخدم', pl = placeNames(c);
  const roleOf = (v) => (v ? q(ROLES[v] || 'دور آخر') : '');
  const [r0, r1] = d.role || [];
  const scope = t === 'wb_grants' ? S(d.scope_type?.[1] ?? d.scope_type?.[0]) : '';
  const where = t === 'wb_council_access' || scope === 'council' ? (pl.council ? `${withNoun('مجلس', pl.council)}${pl.org && ctx.dup?.has(c.council) ? ` (${pl.org})` : ''}` : 'مجلس محذوف')
    : t === 'wb_org_access' || scope === 'org' ? (pl.org ? q(pl.org) : 'كيان محذوف')
      : t === 'wb_item_members' || scope === 'project' ? (pl.work ? q(clip(pl.work, 60)) : 'عمل محذوف')
        : scope === 'portfolio' ? (pl.portfolio ? withNoun('محفظة', pl.portfolio) : 'محفظة محذوفة') : 'المنصة';
  const two = (full, title) => ({ full, title });
  if (t === 'wb_settings') {
    if (!has(d, 'value')) return two(`أكّد ${P} حالة مركز الصلاحيات دون تغيير`, 'حالة مركز الصلاحيات دون تغيير');
    const on = d.value?.[1] === true;
    return two(`${on ? 'فعّل' : 'أوقف'} ${P} مركز الصلاحيات`, on ? 'تفعيل مركز الصلاحيات' : 'إيقاف مركز الصلاحيات');
  }
  if (t === 'wb_person_accounts') {
    const nm = q(clip(c.name || 'شخص محذوف', 60)), mail = c.subject || 'حساب';
    return c.action === 'DELETE' ? two(`فصل ${P} الحساب ${mail} عن ${nm}`, `فصل الحساب ${mail} عن ${nm}`) : two(`ربط ${P} الحساب ${mail} بـ${nm}`, `ربط الحساب ${mail} بـ${nm}`);
  }
  if (t === 'wb_capture_tokens') {
    const nm = S(c.name).trim() ? ` ${q(clip(c.name, 60))}` : '';
    return c.action === 'DELETE' ? two(`ألغى ${P} رمز الالتقاط${nm}`, `إلغاء رمز الالتقاط${nm}`) : two(`أنشأ ${P} رمز التقاط${nm}`, `رمز التقاط${nm}`);
  }
  if (t === 'wb_invites') {
    if (c.action === 'INSERT') return two(`دعا ${P} ${who} إلى المنصة${r1 ? ` بدور ${roleOf(r1)}` : ''}`, `دعوة ${who}${r1 ? ` بدور ${roleOf(r1)}` : ''}`);
    if (c.action === 'DELETE') return two(`ألغى ${P} دعوة ${who}`, `إلغاء دعوة ${who}`);
    if (d.accepted_at?.[1]) return two(`قَبِل ${who} الدعوة`, `قَبِل ${who} الدعوة`);
    return two(`عدّل ${P} دعوة ${who}`, `دعوة ${who}`);
  }
  if (c.action === 'INSERT') {
    if (t === 'wb_user_roles' && r1 === 'pending') return two(`سجّل ${who} حساباً جديداً، وهو بانتظار التفعيل`, `حساب جديد بانتظار التفعيل: ${who}`);
    const cap = d.cap?.[1];
    if (cap && d.effect?.[1] === 'deny') return two(`منع ${P} ${who} من ${q(CAP_LABEL[cap] || 'صلاحية')} في ${where}`, `مُنع ${who} من ${q(CAP_LABEL[cap] || 'صلاحية')} في ${where}`);
    const what = r1 ? `دور ${roleOf(r1)} في ${where}` : cap ? `صلاحية ${q(CAP_LABEL[cap] || 'صلاحية')} في ${where}` : `الوصول إلى ${where}`;
    return two(`منح ${P} ${who} ${what}`, `مُنح ${who} ${what}`);
  }
  if (c.action === 'DELETE') {
    const what = d.cap ? `صلاحية ${q(CAP_LABEL[d.cap[0]] || 'صلاحية')} من ${who} في ${where}` : `دور ${who} في ${where}`;
    return two(`سحب ${P} ${what}`, `سُحب${d.cap ? 'ت' : ''} ${what}`);
  }
  if (d.role) {
    if (r0 === 'pending') return two(`فعّل ${P} حساب ${who} بدور ${roleOf(r1)}`, `تفعيل حساب ${who} بدور ${roleOf(r1)}`);
    const ch = `دور ${who} في ${where} من ${ROLES[r0] || 'الدور العام'} إلى ${ROLES[r1] || 'الدور العام'}`;
    return two(`غيّر ${P} ${ch}`, `تغيّر ${ch}`);
  }
  if (d.can_finance) {
    return d.can_finance[1] ? two(`منح ${P} ${who} صلاحية المالية`, `مُنح ${who} صلاحية المالية`) : two(`سحب ${P} صلاحية المالية من ${who}`, `سُحبت صلاحية المالية من ${who}`);
  }
  const names = visibleKeys(c).map(fieldName);
  return two(`عدّل ${P} صلاحيات ${who}${names.length ? `: ${list(names)}` : ''}`, `صلاحيات ${who}${names.length ? `: ${list(names)}` : ''}`);
}

const DEST = ['portfolio_override_id', 'portfolio_id', 'council_id', 'parent_id', 'concept_id', 'parent_item_id', 'item_id', 'org_id', 'link_id'];
const DEST_NOUN = { portfolio_override_id: 'محفظة', portfolio_id: 'محفظة', council_id: 'مجلس', parent_id: 'مفهوم', concept_id: 'مفهوم', org_id: 'كيان' };
function moveTarget(c) {
  const k = DEST.find(x => has(c.d, x) && (c.refs?.[x]?.[1] || c.refs?.[x]?.[0]));
  if (!k) return null;
  const [b, a] = c.refs[k], name = a || b;
  const text = DEST_NOUN[k] ? withNoun(DEST_NOUN[k], displayName(name, c.place?.[0] || '')) : q(clip(name, 60));
  return { to: !!a, text };
}
const personAt = (t, ctx) => personName({ actor: 1, ...t }, ctx);

function sentenceOf(c, P, ctx) {
  const d = c.d || {}, ev = evOf(c.ev), two = (full, title) => ({ full, title });
  if (c.hidden) return two(`${ev.verb} ${P} مهمة خاصة`, 'مهمة خاصة');
  if (c.ev === 'signin') return two(`دخل ${P} إلى المنصة`, 'دخول إلى المنصة');
  if (c.ev === 'export') {
    const what = EXPORT_NAME[d.what?.[1]] || 'ملف', f = d.format?.[1];
    return f === 'print' ? two(`طبع ${P} ${what}`, `${what} (طباعة)`) : two(`صدّر ${P} ${what} (${FORMATS[f] || 'CSV'})`, `${what} (${FORMATS[f] || 'CSV'})`);
  }
  if (c.err && !Object.keys(d).length) return two(`${ev.verb} ${P} ${c.ev === 'perm' ? 'صلاحية' : 'سجلاً'}، وتعذّر حفظ التفاصيل`, `${c.ev === 'perm' ? 'صلاحية' : 'سجل'} تعذّر حفظ تفاصيله`);
  if (c.ev === 'perm') return permText(c, P, ctx);
  const r = recordName(c);
  if (onlyOrder(c)) {
    const same = c.n > 1 && Object.keys(c.kinds || {}).length === 1;
    const forms = TABLE_NOUN[c.table]?.[0] || ['سجل', 'سجلان', 'سجلات', 'سجلاً'];
    const what = !same ? r.ref : c.n === 2 ? forms[1].replace(/^(\S+)ا(ن?)(?=\s|$)/, '$1ي$2') : count(c.n, forms);   /* بعد «ترتيب»: عملين، نوعي مجلس */
    return two(`أعاد ${P} ترتيب ${what}`, `ترتيب ${what}`);
  }
  if (has(d, 'merged_into')) {
    const dst = c.refs?.merged_into?.[1]; const to = dst ? q(fixCouncilName(dst)) : LOST_REF;
    return two(`دمج ${P} ${r.ref} في ${to}`, `${r.bare}، دُمج في ${to}`);
  }
  if (has(d, 'withdrawn_reason')) {
    const why = clip(d.withdrawn_reason[1], 120);
    return two(`سحب ${P} سؤال القرار في ${r.ref}، والسبب: ${why}`, `سحب سؤال القرار في ${r.ref}، والسبب: ${why}`);
  }
  const under = PARENTS.has(c.table) ? ' وأخفى ما تحته' : '';
  switch (c.ev) {
    case 'add': return two(`أضاف ${P} ${r.full || r.ref}`, r.bare);
    case 'complete': {
      if (c.table === 'wb_risks') return two(`أغلق ${P} ${r.ref}`, r.bare);
      if (c.table === 'wb_decisions') return two(`أنجز ${P} تكليف ${r.ref}`, r.bare);
      return two(`أنجز ${P} ${r.ref}`, r.bare);
    }
    case 'archive': return two(`أرشف ${P} ${r.ref}${under && `،${under}`}`, `${r.bare}${under && `،${under}`}`);
    case 'restore': return two(`استعاد ${P} ${r.ref}`, r.bare);
    case 'move': {
      const t = moveTarget(c);
      return !t ? two(`نقل ${P} ${r.ref}`, r.bare) : t.to ? two(`نقل ${P} ${r.ref} إلى ${t.text}`, `${r.bare} إلى ${t.text}`) : two(`أخرج ${P} ${r.ref} من ${t.text}`, `${r.bare}، خرج من ${t.text}`);
    }
    case 'delete': {
      if (c.action !== 'DELETE') return two(`نقل ${P} ${r.ref} إلى المحذوفات${under && `،${under}`}`, `${r.bare} إلى المحذوفات${under && `،${under}`}`);
      const tr = c.trashed ? `نقله إلى المحذوفات ${personAt(c.trashed, ctx)} في ${gregorian(riyadhDay(c.trashed.at))}` : '';
      return { full: `حذف ${P} ${r.ref} نهائياً${c.src === 'auto' ? ' بعد مدة المحذوفات' : ''}`, title: `${r.bare}، نهائياً${c.src === 'auto' ? ' بعد مدة المحذوفات' : ''}`, tail: tr };
    }
    default: {
      const ks = visibleKeys(c);
      if (!ks.length) return two(`تغيير تقني في ${r.ref}`, `تغيير تقني في ${r.ref}`);
      if (c.table === 'wb_settings' && has(d, 'value')) {
        const [b, a] = d.value.map(v => valueText(c.table, 'value', v));
        return two(`غيّر ${P} ${r.ref} من ${b} إلى ${a}`, `${r.bare}: من ${b} إلى ${a}`);
      }
      if (ks.length > 1) { const l = list(ks.map(fieldName)); return two(`عدّل ${P} ${r.ref}: ${l}`, `${r.bare}: ${l}`); }
      const [row] = diffRows(c), l = row.label;
      if (d[ks[0]].some(v => typeof v === 'boolean')) return two(`عدّل ${P} ${r.ref}: ${l} من ${row.before} إلى ${row.after}`, `${r.bare}: ${l} من ${row.before} إلى ${row.after}`);
      const of = single(l) ? `${l.slice(2)} ${r.ref}` : `${l} في ${r.ref}`;
      const vals = !row.withheld && row.before.length <= SHORT && row.after.length <= SHORT ? ` من ${row.before} إلى ${row.after}` : '';
      return two(`غيّر ${P} ${of}${vals}`, `${of}${vals && `:${vals}`}`);
    }
  }
}
/* { full, title } للسطر أو الحدث، ومعه ما تبعه في العملية نفسها */
export function describe(c, ctx = {}) {
  const P = personName(c, ctx), s = sentenceOf(c, P, ctx);
  const more = Number(c.n) > 1 && !(onlyOrder(c) && !c.hidden) ? companions(c) : '';
  const add = more ? `، ${c.hidden ? 'ومعها' : withIt(c)} ${more}` : '';
  return { full: `${s.full}${add}${s.tail ? `. ${s.tail}` : ''}`, title: `${s.title}${add}`, tail: s.tail || '' };
}
/* الأب المباشر للمرحلة والمهمة وغيرهما: «مرحلة في …»، «مهمة على …» */
export function kindPhrase(c) {
  if (c.hidden || c.ev === 'perm' || c.table === 'app' || !S(c.name).trim()) return '';
  const w = c.place?.[3];
  if (c.table === 'wb_items') return itemKind(c) || '';
  if (BARE.has(c.table) && c.ev !== 'add') return '';
  const noun = nounOf(c);
  return w ? `${noun} ${c.table === 'wb_tasks' ? 'على' : 'في'} ${clip(w, 60)}` : noun;
}
export function pathOf(c, ctx = {}) {
  if (c.hidden || c.table === 'app' || c.ev === 'perm') return '';
  const p = placeNames(c), t = c.table;
  if (t === 'wb_orgs') return '';
  if (t === 'wb_councils' || !p.council) return [p.org, t === 'wb_portfolios' || t === 'wb_councils' ? '' : p.portfolio].filter(Boolean).join(' › ');
  return [ctx.dup?.has(c.council) ? p.org : '', p.council, t === 'wb_portfolios' ? '' : p.portfolio].filter(Boolean).join(' › ');
}
const DELETIONS = ['حذف', 'حذفان', 'عمليات حذف', 'حذفاً'];
export function opNote(c) {
  const all = Number(c.n_all) || 1, n = Number(c.n) || 1;
  if (all < 2) return '';
  const parts = [n < all ? `${n} من ${count(all, 'record')} هنا · عملية واحدة` : `عملية واحدة · ${count(all, 'record')}`];
  const evs = c.evs || {};
  if (evs.delete && Object.keys(evs).length > 1) parts.push(`ومنها ${count(evs.delete, DELETIONS)}`);
  return parts.join(' · ');
}
/* السطر الثاني: الشخص، النوع، المكان، العملية، المصدر */
export const subParts = (c, ctx = {}) => [kindPhrase(c), pathOf(c, ctx), c.ev === 'export' && c.d?.rows?.[1] ? count(c.d.rows[1], 'record') : '', opNote(c), SOURCE_MARK[c.src] || ''].filter(Boolean);
export const lineLabel = (c, ctx = {}) => [describe(c, ctx).full, ...subParts(c, ctx), clockTime(c.at)].filter(Boolean).join('، ');

/* إلى أين يقود التفصيل: { kind:'open'|'trash'|'gone'|'', table, id } — حيٌّ في البيانات المحمّلة، أو في المحذوفات، أو ذهب نهائياً */
export function endOf(c, look) {
  if (c.hidden || !c.table || c.table === 'app' || c.ev === 'perm') return null;
  const own = { wb_items: 'wb_items', wb_councils: 'wb_councils', wb_portfolios: 'wb_portfolios', wb_orgs: 'wb_orgs' }[c.table];
  const self = own ? look(own, c.row) : null;
  if (c.action === 'DELETE') return { kind: 'gone' };
  if (own && self?.deleted) return { kind: 'trash' };
  if (own && self) return { kind: 'open', table: own, id: c.row };
  if (own) return { kind: 'gone' };
  if (c.ev === 'delete') return { kind: 'trash' };
  for (const [t, id] of [['wb_items', c.item], ['wb_portfolios', c.portfolio], ['wb_councils', c.council], ['wb_orgs', c.org]]) {
    const r = id ? look(t, id) : null;
    if (r && !r.deleted) return { kind: 'open', table: t, id };
  }
  return null;
}
export const OPEN_LABEL = { wb_items: 'افتح العمل', wb_councils: 'افتح المجلس', wb_portfolios: 'افتح المحفظة', wb_orgs: 'افتح الكيان' };

/* ═══ الشجرة من summary.tree: كل أب = مجموع أبنائه، ولا فرع بصفر ═══ */
export const BRANCH_LABEL = { people: 'الموارد', access: 'الصلاحيات والدخول', settings: 'إعدادات المنصة', tasks: 'المهام الشخصية', none: 'غير محدد المكان' };
const LEVEL = [['o', 'wb_orgs', 'على مستوى الكيان'], ['c', 'wb_councils', 'على مستوى المجلس'], ['p', 'wb_portfolios', 'على مستوى المحفظة'], ['w', 'wb_items', '']];
export function buildTree(summary, { isDeleted = () => false } = {}) {
  const names = summary?.names || {}, rows = (summary?.tree || []).filter(r => Number(r[5]) > 0);
  const make = (node, label, rest = {}) => ({ key: encodeNode(node), node, label, n: 0, deleted: false, kids: [], ...rest });
  const root = make(null, 'المنصة كلها', { type: 'root' });
  const sorted = (kids) => kids.sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0) || b.n - a.n || a.label.localeCompare(b.label, 'ar'));
  const nameOf = (t, id, orgId) => {
    const raw = names[`${t}:${id}`];
    return !raw ? LOST_REF : t === 'wb_councils' || t === 'wb_portfolios' ? displayName(raw, names[`wb_orgs:${orgId}`] || '') : fixCouncilName(raw);
  };
  /* levels: مفاتيح المستويات التي تتفرع؛ المباشر «على مستوى …» يظهر حين يجاور أبناء */
  const grow = (parent, set, depth, stop) => {
    if (depth >= stop) return;
    const [key, table] = LEVEL[depth], groups = new Map(), direct = [];
    for (const r of set) { const id = r[depth + 1]; if (id == null) direct.push(r); else (groups.get(id) || groups.set(id, []).get(id)).push(r); }
    for (const [id, rs] of groups) {
      const node = { ...parent.node, [key]: id };
      const k = make(node, nameOf(table, id, node.o), { type: table, id, deleted: isDeleted(table, id) || !names[`${table}:${id}`] });
      k.n = rs.reduce((s, r) => s + Number(r[5]), 0);
      grow(k, rs, depth + 1, stop);
      parent.kids.push(k);
    }
    if (!direct.length) return;
    /* بلا هذا المستوى: قد يحمل ما تحته (محفظة بلا مجلس)، وإلا فهو حدث على مستوى الأب */
    const holder = { node: { ...parent.node, [key]: null }, kids: [] };
    const deep = direct.filter(r => r.slice(depth + 2, stop + 1).some(x => x != null)), flat = direct.filter(r => !deep.includes(r));
    if (deep.length) { grow(holder, deep, depth + 1, stop); parent.kids.push(...holder.kids); }
    if (flat.length && parent.kids.length) {
      const node = { ...parent.node };
      for (let i = depth; i < stop; i++) node[LEVEL[i][0]] = null;
      parent.kids.push({ ...make(node, parent.directLabel || LEVEL[depth - 1]?.[2] || 'أخرى'), type: 'direct', last: true, n: flat.reduce((s, r) => s + Number(r[5]), 0) });
    }
    sorted(parent.kids);
  };
  const sum = (rs) => rs.reduce((s, r) => s + Number(r[5]), 0);
  const place = rows.filter(r => r[0] === 'place'), homeless = place.filter(r => r[1] == null), housed = place.filter(r => r[1] != null);
  const holder = { node: { b: 'place' }, kids: [] };
  grow(holder, housed, 0, 4);
  root.kids.push(...holder.kids);
  if (homeless.length) { const k = make({ b: 'place', o: null }, 'بلا كيان', { type: 'homeless', n: sum(homeless) }); grow(k, homeless, 1, 4); root.kids.push(k); }
  for (const b of ['people', 'access', 'settings', 'tasks', 'none']) {
    const rs = rows.filter(r => r[0] === b);
    if (!rs.length) continue;
    const k = make({ b }, BRANCH_LABEL[b], { type: b, n: sum(rs) });
    if (b === 'access') {
      k.directLabel = 'عامة'; grow(k, rs.filter(r => r[1] != null), 0, 2);
      const orphan = rs.filter(r => r[1] == null && r[2] != null), general = rs.filter(r => r[1] == null && r[2] == null);
      if (orphan.length) { const h = { node: { b, o: null }, kids: [] }; grow(h, orphan, 1, 2); k.kids.push(...h.kids); }
      if (general.length && k.kids.length) k.kids.push(make({ b, o: null, c: null }, 'عامة', { type: 'direct', last: true, n: sum(general) }));
      sorted(k.kids);
    }
    if (b === 'none') {
      const works = rs.filter(r => r[4] != null);
      const by = new Map(); for (const r of works) by.set(r[4], (by.get(r[4]) || 0) + Number(r[5]));
      for (const [id, n] of by) k.kids.push(make({ b, w: id }, nameOf('wb_items', id), { type: 'wb_items', id, n, deleted: isDeleted('wb_items', id) || !names[`wb_items:${id}`] }));
      if (works.length && works.length < rs.length) k.kids.push(make({ b, w: null }, 'أخرى', { type: 'direct', last: true, n: sum(rs) - sum(works) }));
      sorted(k.kids);
    }
    root.kids.push(k);
  }
  root.n = rows.reduce((s, r) => s + Number(r[5]), 0);
  return root;
}
/* مسار العقدة من الجذر (الجذر نفسه أولاً). عقدة من رابط قد ينقصها الكيان: يكفي أن يطابق ما فيها */
export function findPath(root, node) {
  if (!node) return [root];
  const keys = NODE_KEYS.filter(k => has(node, k));
  const deepest = keys[keys.length - 1];
  const hit = (n) => n.node && keys.every(k => has(n.node, k) && n.node[k] === node[k]) && NODE_KEYS.slice(NODE_KEYS.indexOf(deepest) + 1).every(k => !has(n.node, k));
  const walk = (n, path) => { const at = [...path, n]; if (hit(n)) return at; for (const k of n.kids) { const r = walk(k, at); if (r) return r; } return null; };
  return walk(root, []);
}
export const accessCount = (summary, councilId) => (summary?.tree || []).filter(r => r[0] === 'access' && r[2] === councilId).reduce((s, r) => s + Number(r[5]), 0);
const ACCESS_NOUN = ['تغيير صلاحيات', 'تغييرا صلاحيات', 'تغييرات صلاحيات', 'تغيير صلاحيات'];
export const accessNote = (n) => `${count(n, ACCESS_NOUN, { oneLabel: false })} في هذا المجلس`;

/* الأيام: بطاقة لكل يوم، بلا تكرار الرأس حين يكمل اليوم في الصفحة التالية */
export function groupDays(lines) {
  const out = [];
  for (const l of lines || []) {
    const day = riyadhDay(l.at), last = out[out.length - 1];
    if (last?.day === day) last.lines.push(l); else out.push({ day, lines: [l] });
  }
  return out;
}

/* نص البحث يطابق مكاناً: حتى ثلاث شرائح */
export function placeMatches(text, full, max = 3) {
  const norm = searchable;
  const t = norm(text);
  if (t.length < 2) return [];
  const live = (r) => r && !r.deleted_at, orgOf = new Map((full?.councils || []).map(c => [S(c.id), c.org_id || null])), out = [];
  const add = (rows, make) => { for (const r of rows || []) if (live(r) && norm(fixCouncilName(r.name_ar || r.name)).includes(t)) out.push({ label: fixCouncilName(r.name_ar || r.name), node: make(r) }); };
  add(full?.orgs, r => ({ b: 'place', o: S(r.id) }));
  add(full?.councils, r => ({ b: 'place', o: r.org_id ? S(r.org_id) : null, c: S(r.id) }));
  add(full?.portfolios, r => { const o = orgOf.get(S(r.council_id)); return { b: 'place', o: o ? S(o) : null, c: r.council_id ? S(r.council_id) : null, p: S(r.id) }; });
  return out.slice(0, max);
}

/* ═══ التصدير ═══ */
export const EXPORT_CAP = 5000;
export const CAP_MESSAGE = 'صُدّر أحدث 5,000 حدث. ضيّق الفترة لتصدير البقية.';
export const CSV_COLS = ['التاريخ', 'الوقت', 'الشخص', 'الفعل', 'السجل', 'الكيان', 'المجلس', 'المحفظة', 'العمل', 'الحقل', 'قبل', 'بعد', 'المصدر'];
export function csvRows(c, ctx = {}) {
  const head = [riyadhDay(c.at), clock24(c.at), personFull(c, ctx), evOf(c.ev).label];
  if (c.hidden) return [[...head, '', '', '', '', '', '', '', '', '']];
  const p = placeNames(c), who = c.subject_person || c.subject;
  const rec = c.table === 'app' || c.ev === 'perm' ? describe(c, ctx).title : (recordName(c).full || recordName(c).ref);
  const base = [...head, rec, p.org, p.council, p.portfolio, p.work];
  const src = SOURCE_MARK[c.src] || (c.err ? 'حُفظ بلا تفاصيل' : '');
  const rows = c.table === 'app' ? [] : diffRows(c);
  if (!rows.length) return [[...base, '', '', '', src]];
  return rows.map(r => [...base, r.key === 'user_id' && who ? 'المستخدم' : r.label, ...(r.withheld ? ['', WITHHELD_TEXT]
    : [c.action === 'INSERT' ? '' : r.before, c.action === 'DELETE' ? '' : r.after]), src]);
}
export const csvText = (cards, ctx = {}) => '\ufeff' + [CSV_COLS, ...cards.flatMap(c => csvRows(c, ctx))].map(r => r.map(csvCell).join(',')).join('\r\n');

/* ═══ قبل الترحيل: صفوف wb_audit_list تصير بطاقات بالشكل نفسه، بلا مكان ═══ */
const LIST_REF = { parent_id: 'concepts', concept_id: 'concepts', portfolio_id: 'portfolios', portfolio_override_id: 'portfolios', council_id: 'councils', org_id: 'orgs', brand_id: 'brands', entity_id: 'entities' };
const PERM_TABLES = new Set(['wb_user_roles', 'wb_council_access', 'wb_org_access', 'wb_invites']);
export function cardFromList(row, { full = {}, email = () => null } = {}) {
  const o = redact(row.old_row), n = redact(row.new_row), r = n || o || {};
  const nameIn = (tb, id) => { const x = id == null ? null : (full[tb] || []).find(y => S(y.id) === S(id)); return x ? x.name_ar || x.name || null : null; };
  const d = {}, refs = {};
  for (const k of changedKeys(o, n)) {
    if (row.action !== 'UPDATE' && (o?.[k] ?? n?.[k] ?? '') === '') continue;
    d[k] = [o?.[k] ?? null, n?.[k] ?? null];
    if (LIST_REF[k]) refs[k] = d[k].map(v => nameIn(LIST_REF[k], v));
  }
  const up = row.action === 'UPDATE', on = (k) => up && has(d, k);
  const ev = PERM_TABLES.has(row.table_name) ? 'perm' : row.action === 'INSERT' ? 'add' : row.action === 'DELETE' ? 'delete'
    : on('deleted_at') ? (d.deleted_at[1] ? 'delete' : 'restore') : on('status') && d.status[1] === 'archived' ? 'archive'
      : (on('status') && d.status[0] === 'archived') ? 'restore' : 'edit';
  const council = row.table_name === 'wb_council_access' ? nameIn('councils', r.council_id) : null, org = row.table_name === 'wb_org_access' ? nameIn('orgs', r.org_id) : null;
  return { id: row.id, cur_id: row.id, at: row.at, actor: row.actor, who: row.actor_email, person: null, owner: false, ev, table: row.table_name, src: row.actor ? 'user' : 'system', err: null,
    hidden: row.table_name === 'wb_tasks' && !row.row_id, action: row.action, row: row.row_id, name: r.name_ar || r.name || r.title || r.outcome || null, place: [org, council, null, null],
    d, refs, cut: [], subject: PERM_TABLES.has(row.table_name) ? r.email || email(r.user_id) || null : null, subject_person: null, trashed: null, n: 1, n_all: 1, op: `i:${row.id}`, kinds: null, evs: null };
}
/* «غير مُطبَّق»: رمز الخطأ وحده، لا نصه */
export const notApplied = (e) => ['42883', 'PGRST202'].includes(S(e?.code));
