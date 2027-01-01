/**
 * data/realtime-tables.js (G «سدّ فجوات الاتساق»)
 * مصدر واحد لجداول v6_98..v6_106: الاسم المنطقي ↔ جدول القاعدة، وعلم الميزة الذي يدل على تطبيق ترحيلها.
 * يستعمله: الاشتراك الحي (supabase-adapter.subscribe)، وتطبيق الحدث (store.applyRemote)، وخريطة المقترحات
 * (store._maybePropose)، واستعادة النسخة الاحتياطية (importSnapshot في المحوّلين).
 * wb_mi_meetings ليس هنا: لا يُحمَّل في full (يُقرأ عند فتح «الوارد من MI») فلا حالة حية تُحدَّث.
 */
export const NEW_TABLES = [
  { table: 'annual_plans', db: 'wb_annual_plans', feature: 'annual' },
  { table: 'annual_targets', db: 'wb_annual_targets', feature: 'annual' },
  { table: 'annual_links', db: 'wb_annual_links', feature: 'annual' },

  { table: 'resource_orgs', db: 'wb_resource_orgs', feature: 'governance' },
  { table: 'council_terms', db: 'wb_council_terms', feature: 'governance' },
  { table: 'council_orgs', db: 'wb_council_orgs', feature: 'governance' },
  { table: 'person_accounts', db: 'wb_person_accounts', feature: 'sharing' },   /* v6_115: حساب الفرد. إن تعذّر تحميله فلا حسابات مرتبطة، ولا تُطفأ ميزة */
  { table: 'workshops',            db: 'wb_workshops',            feature: 'workshops' },      /* W1 (v6_98) */
  { table: 'item_links',           db: 'wb_item_links',           feature: 'itemLinks' },      /* S-2 (v6_99) */
  { table: 'council_seats',        db: 'wb_council_seats',        feature: 'councilSeats' },   /* U3 (v6_100) */
  { table: 'affiliation_log',      db: 'wb_affiliation_log',      feature: 'resources' },      /* U2 (v6_101) */
  { table: 'council_reqs',         db: 'wb_council_reqs',         feature: 'councilReqs' },    /* U4 (v6_102) */
  { table: 'req_templates',        db: 'wb_req_templates',        feature: 'councilReqs' },
  { table: 'brand_orgs',           db: 'wb_brand_orgs',           feature: 'brandJourney' },   /* U5 (v6_103) */
  { table: 'brand_stages',         db: 'wb_brand_stages',         feature: 'brandJourney' },
  { table: 'brand_relation_kinds', db: 'wb_brand_relation_kinds', feature: 'brandJourney' },
  /* v6_118: البطاقات. جدول الروابط ليس هنا عمداً: لا يقرؤه المتصفح ولا يدخل النسخة الاحتياطية */
  { table: 'card_people',  db: 'wb_card_people',  feature: 'cards' },
  { table: 'card_reqs',    db: 'wb_card_reqs',    feature: 'cards' },
  { table: 'card_updates', db: 'wb_card_updates', feature: 'cards' },
  { table: 'card_entries', db: 'wb_card_entries', feature: 'cards' },
  { table: 'card_asks',    db: 'wb_asks',         feature: 'unify' }   /* v6_120: طلبات تعديل الرأس. اسمها في القاعدة بلا wb_card_: تحقق v6_118 وv6_119 يعدّ جداولهما بهذا الاسم */
];
/* wb_* ← الاسم المنطقي */
export const NEW_DB_TABLE = Object.fromEntries(NEW_TABLES.map(t => [t.db, t.table]));
/* الاسم المنطقي ← wb_* */
export const NEW_TBL = Object.fromEntries(NEW_TABLES.map(t => [t.table, t.db]));
/* جداول الاشتراك الحي الجديدة حسب أعلام الميزات (ما لم يُطبَّق ترحيله لا يُشترك فيه) */
export const newRealtimeTables = (features = {}) => NEW_TABLES.filter(t => features?.[t.feature]).map(t => t.db);
/* ترتيب الاستعادة بعد الجداول القديمة: الآباء قبل الأبناء (المجالس والبراندات قبل المقاعد والمتطلبات ومراحل البراند،
   والورش قبل الأعمال التي تشير إليها عبر workshop_id — تُرفع الورش أولاً) */
/* الحلقة portfolios.council_id → councils.brand_id → brands.portfolio_id: المجالس أولاً بلا brand_id، ثم المحافظ، ثم البراندات،
   ثم يُرقَّع brand_id للمجالس. والكيانات وأنواع المجالس والمحافظ قبل الجميع (org_id/kind، وقوالب المتطلبات) */
export const RESTORE_HEAD = ['orgs', 'council_kinds', 'portfolio_kinds'];
/* أسطر السجل تاريخ لا يُعدَّل: إدراج بلا تحديث (on conflict do nothing) */
export const INSERT_ONLY = new Set(['affiliation_log', 'council_terms', 'person_accounts', 'card_updates', 'card_entries', 'card_asks']);
/* سجلات الدورات السابقة والحالية يحميها الخادم. تسمح الاستعادة بخطط الدورات المقبلة فقط. */
export const restorable = (t, rows) => t === 'council_terms' ? (rows || []).filter(r => r.state === 'planned') : rows;
/* v6_115: ما لا يعود من النسخة الاحتياطية كما هو. follow_prev_id يكتبه الخادم وحده، والمجلس المتابع يعود إن كان حياً.
   غير المالك لا يكتب المجلس المتابع ولا فتح المهام للأعضاء ولا سطور انتماء الكيانات ولا ربط الحسابات، فتبقى على ما هي في القاعدة.
   وقبل الترحيل لا ترسل أعمدته */
const SHARE_COLS = { items: ['responsible_id', 'team_ids', 'follow_council_id'], councils: ['members_see_tasks'], individuals: ['job_title'], affiliation_log: ['org_id'] };
const CARD_COLS = { items: ['card_type'], project_phases: ['weight', 'done_on', 'reported_on'] };   /* v6_118: لا تُرسل قبله */
const ANSWER_COLS = { items: ['card_partner', 'card_return_on'], card_reqs: ['offer_on'], card_updates: ['blocker_from'], card_entries: ['org', 'time_text', 'choice', 'offer_seen', 'ok_at'] };   /* v6_119 */
/* ما لا يعرفه v6_118: مطلوب «الوقت والمكان» و«الوثائق» وسطورهما لا تُرسل وتُذكر في التقرير. والمعتذر يعود اسماً بلا جواب، والقرار كلمته نصاً، و«ممن» داخل نص العائق، كما يفعل v6_119_rollback.sql */
const NEW_KINDS = ['place', 'docs'], DECIDED = { accepted: 'اعتُمد', declined: 'لم يُعتمد', waiting: 'لم يُقرَّر بعد' };
function before119(out, drop) {
  const gone = (out.card_reqs || []).filter(r => NEW_KINDS.includes(r.kind)), ids = new Set(gone.map(r => String(r.id)));
  if (gone.length) { out.card_reqs = out.card_reqs.filter(r => !ids.has(String(r.id))); out.card_entries = (out.card_entries || []).filter(e => !ids.has(String(e.req_id)));
    out.card_skipped = [...(out.card_skipped || []), ...gone.map(r => ({ table: 'card_reqs', id: r.id, item_id: r.item_id, why: `«${r.title}» يحتاج ملف v6_119` }))]; }
  if (out.card_entries?.some(e => e.stage === 'declined' || (e.choice && !e.value_text))) out.card_entries = out.card_entries.map(e => ({ ...e, ...(e.stage === 'declined' ? { stage: 'named' } : {}), ...(e.choice && !e.value_text ? { value_text: DECIDED[e.choice] || null } : {}) }));
  if (out.card_updates?.some(u => u.blocker && u.blocker_from)) out.card_updates = out.card_updates.map(u => (u.blocker && u.blocker_from ? { ...u, blocker: [...`${u.blocker} · من ${u.blocker_from}`].slice(0, 300).join('') } : u));
  for (const t of ['products', 'initiatives', 'projects']) drop(t, ANSWER_COLS.items);
  for (const t of ['card_reqs', 'card_updates', 'card_entries']) drop(t, ANSWER_COLS[t]);
}
/* v6_120: وسم التوحيد لا يُكتب من الواجهة أبداً (wb_unify_mark آخر خطوة). والقديم القائم هنا ومراحله تبقى كما هي. وقبل v6_120 لا يُرسل «طلب التعديل» ويُعدّ */
function unifiedOut(out, old, unify, drop) {
  const gone = new Set((old || []).map(String)), UNIFIED = ['products', 'initiatives', 'projects', 'brands'], rest = (rows, k) => rows.filter(r => !gone.has(String(r[k])));
  if (gone.size) { for (const t of UNIFIED) if (out[t]?.some(r => gone.has(String(r.id)))) out[t] = rest(out[t], 'id'); if (out.project_phases) out.project_phases = rest(out.project_phases, 'item_id'); }
  for (const t of UNIFIED) drop(t, ['unified_into']);
  if (unify) return;
  const asks = out.card_asks || []; if (out.card_asks) out.card_asks = [];
  if (asks.length) out.card_skipped = [...(out.card_skipped || []), ...asks.map(u => ({ table: 'card_asks', id: u.id, item_id: u.item_id, why: 'طلب التعديل يحتاج ملف v6_120' }))];
}
export function restoreShape(snap = {}, { sharing = false, owner = true, cards = false, answers = cards, unify = false, unified = [] } = {}) {
  const ITEMS = ['products', 'initiatives', 'projects'], out = { ...snap };
  const has = (rows, k) => (rows || []).some(r => r && k in r);
  const drop = (t, keys) => { if (keys.some(k => has(out[t], k))) out[t] = out[t].map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k)))); };
  const live = new Set((snap.councils || []).filter(c => !c.deleted_at).map(c => String(c.id)));
  for (const t of ITEMS) {
    drop(t, ['follow_prev_id', ...(sharing ? (owner ? [] : ['follow_council_id']) : SHARE_COLS.items)]);
    if (has(out[t], 'follow_council_id')) out[t] = out[t].map(r => (r.follow_council_id != null && !live.has(String(r.follow_council_id)) ? { ...r, follow_council_id: null } : r));
  }
  if (!sharing || !owner) {
    if (has(out.affiliation_log, 'org_id')) out.affiliation_log = out.affiliation_log.filter(r => r.org_id == null);
    drop('councils', SHARE_COLS.councils);
    if (out.person_accounts) out.person_accounts = [];
  }
  if (!cards) { for (const t of ITEMS) drop(t, CARD_COLS.items); drop('project_phases', CARD_COLS.project_phases); }
  unifiedOut(out, unified, unify && answers, drop);
  if (!answers) before119(out, drop);
  if (!sharing) for (const t of ['individuals', 'affiliation_log']) drop(t, SHARE_COLS[t]);
  return out;
}
/* ترتيب الاستعادة الكامل لمجموعة جداول (مساعد للاختبار وللمحوّلين) */
export function restorePlan(snap = {}) {
  const steps = [...RESTORE_HEAD.map(t => ({ table: t }))];
  const needPatch = (snap.councils || []).some(c => c && c.brand_id);
  steps.push({ table: 'councils', strip: needPatch ? ['brand_id'] : [] }, { table: 'portfolios' }, { table: 'brands' });
  if (needPatch) steps.push({ table: 'councils', patch: 'brand_id' });
  steps.push({ table: 'individuals' }, { table: 'entities' }, { table: 'workshops' });
  return steps;
}
/* resource_orgs قبل council_seats: مشغّل المقعد المثبت يكتب انتماءً (v6_115)، فيسبقه المستعاد. وما كان قبل المقعد ليس في النسخة:
   انتماء ضاع صفه ثم استُعيد يُعد مكتوباً بيد المالك، فلا ينتهي مع المقعد. وperson_accounts بعد الأفراد وإدراج وحده */
/* req_templates قبل council_reqs (template_id)، وbrand_relation_kinds قبل brand_orgs (relation_kind) */
export const RESTORE_AFTER = ['person_accounts', 'resource_orgs', 'council_seats', 'council_terms', 'council_orgs', 'req_templates', 'council_reqs', 'brand_relation_kinds', 'brand_orgs', 'brand_stages', 'affiliation_log', 'item_links', 'annual_plans', 'annual_targets', 'annual_links',
  'card_people', 'card_reqs', 'card_updates', 'card_entries', 'card_asks'];   /* البطاقات بعد الأعمال والمراحل والأفراد والمجالس والمقاعد */
