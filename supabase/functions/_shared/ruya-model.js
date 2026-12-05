/**
 * ruya-model.js  (المرحلة 2: الربط بـ«رؤية»)
 * دوال نقية بلا DOM ولا شبكة (مختبرة في tests/ruya-model.test.mjs):
 *  • تطبيع الأسماء العربية والتشابه (Jaccard للكلمات + ثلاثيات الحروف) واقتراح الربط.
 *  • توقيع طلب «finance-feed» (HMAC-SHA256، عقد التكامل v1).
 *  • قِدم اللقطة (أكثر من ساعة) وشارة حالة الربط وتقرير الفروقات للتشغيل الموازي.
 * نسخة مطابقة حرفياً في supabase/functions/_shared/ruya-model.js تستعملها ruya-sync (يحرس التطابق اختبار).
 * القاعدة: الحوكمة تملك الهوية، و«رؤية» تملك الأرقام فقط؛ القراءة باتجاه واحد (رؤية ← الحوكمة).
 */

export const SUGGEST_MIN = 0.6;
export const STALE_MS = 60 * 60 * 1000;
export const MAX_IDS = 200;
export const DIFF_PCT = 5;
/* WP3: إصدار عقد التكامل المشترك مع «رؤية» (FEED_CONTRACT في financeFeed.ts؛ متجهه الذهبي tests/contract/contract-v1.json) */
export const CONTRACT_VERSION = 'v1';

/* ─── التطبيع ─── */
export function normName(s) {
  return String(s ?? '')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭ]/g, '')   /* التشكيل */
    .replace(/ـ/g, '')                                             /* التطويل */
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter(Boolean)
    .map(w => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w))
    .join(' ');
}
const tokens = (s) => new Set(normName(s).split(' ').filter(Boolean));
function trigrams(s) {
  const t = ` ${normName(s).replace(/\s+/g, ' ')} `;
  const out = new Set();
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3));
  return out;
}
const jaccard = (a, b) => {
  if (!a.size && !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
};
/* التشابه 0..1: متوسط Jaccard الكلمات وJaccard الثلاثيات، مقرّباً لثلاث خانات */
export function similarity(a, b) {
  const na = normName(a), nb = normName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  return Math.round(((jaccard(tokens(a), tokens(b)) + jaccard(trigrams(a), trigrams(b))) / 2) * 1000) / 1000;
}

/**
 * suggestLinks({ items, projects, links, companyOf }) → [{ item_id, ruya_project_id, score }]
 *  items: [{ id, name, org_id? }] أعمال الحوكمة؛ projects: [{ id, name, company_id, gov_item_id? }] مشاريع رؤية.
 *  links: صفوف wb_finance_links الحالية (أي حالة) — العمل الذي له صف لا يُقترح له (قرار المالك نهائي).
 *  companyOf(org_id) → company_id المربوط للكيان؛ إن وُجد يُحصر الاقتراح بمشاريع تلك الشركة.
 *  مشروع مربوط بعمل آخر (في links أو gov_item_id) لا يُقترح. الأعلى أولاً، وكل مشروع مرة واحدة.
 */
export function suggestLinks({ items = [], projects = [], links = [], companyOf = () => null, min = SUGGEST_MIN } = {}) {
  const decided = new Set(links.map(l => String(l.item_id)));
  const taken = new Set(links.filter(l => l.ruya_project_id).map(l => String(l.ruya_project_id)));
  for (const p of projects) if (p.gov_item_id) taken.add(String(p.id));
  const pairs = [];
  for (const it of items) {
    if (decided.has(String(it.id))) continue;
    const co = it.org_id != null ? companyOf(it.org_id) : null;
    for (const p of projects) {
      if (taken.has(String(p.id))) continue;
      if (co && String(p.company_id) !== String(co)) continue;
      const score = similarity(it.name, p.name);
      if (score >= min) pairs.push({ item_id: String(it.id), ruya_project_id: String(p.id), score });
    }
  }
  pairs.sort((a, b) => b.score - a.score || a.item_id.localeCompare(b.item_id));
  const usedI = new Set(), usedP = new Set(), out = [];
  for (const x of pairs) {
    if (usedI.has(x.item_id) || usedP.has(x.ruya_project_id)) continue;
    usedI.add(x.item_id); usedP.add(x.ruya_project_id); out.push(x);
  }
  return out;
}
/* أقرب مشاريع رؤية لاسم (للمنتقي اليدوي) */
export function rankProjects(name, projects = [], limit = 50) {
  return projects.map(p => ({ ...p, score: similarity(name, p.name) }))
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name), 'ar')).slice(0, limit);
}

/* ─── التوقيع (عقد v1) ─── */
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const feedMessage = (ts, nonce, rawBody) => `v1:${ts}:${nonce}:${rawBody}`;
export async function signFeed(secret, ts, nonce, rawBody) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return 'v1=' + hex(await crypto.subtle.sign('HMAC', key, enc.encode(feedMessage(ts, nonce, rawBody))));
}
export function newNonce() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return hex(b.buffer);
}
/* الترويسات الثلاث لجسم نصّي بعينه (الجسم يُرسل كما هو حرفياً) */
export async function feedHeaders(secret, rawBody, { now = Date.now(), nonce = newNonce() } = {}) {
  const ts = String(Math.floor(now / 1000));
  return { 'content-type': 'application/json', 'x-ruya-ts': ts, 'x-ruya-nonce': nonce, 'x-ruya-sig': await signFeed(secret, ts, nonce, rawBody) };
}
export const chunk = (arr, n = MAX_IDS) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

/* ردّ «رؤية» يُقبل فقط بعقد v1: summaries تحمله إلزاماً، والكتالوج إن حمله فيجب أن يطابق */
export function contractError(op, out) {
  const c = out?.contract;
  if (op === 'summaries' ? c !== CONTRACT_VERSION : c != null && c !== CONTRACT_VERSION)
    return `عقد التكامل غير متطابق: «رؤية» تردّ بـ${c == null ? 'بلا إصدار' : `«${String(c).slice(0, 20)}»`} والحوكمة تنتظر ${CONTRACT_VERSION}`;
  return null;
}

/* ─── RD-2 (v6.75): الحوكمة كاتبة gov_decision_id ───
   عملية record_decision الإضافية في عقد v1 (التوقيع نفسه): { op, change_order_id, gov_item_id, gov_decision_id }.
   «رؤية» تردّ result: recorded · unchanged (نجاح) أو not_found · not_linked · item_mismatch · already_decided · bad_decision. */
export const GOV_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DECISION_OK = ['recorded', 'unchanged'];
export function recordDecisionBody(row) {
  const co = String(row?.change_order_id || '').toLowerCase();
  const item = String(row?.gov_item_id ?? ''), dec = String(row?.gov_decision_id ?? '');
  if (!UUID_RE.test(co) || !GOV_ID_RE.test(item) || !GOV_ID_RE.test(dec)) return null;
  return { op: 'record_decision', change_order_id: co, gov_item_id: item, gov_decision_id: dec };
}


export const SNAP_FIELDS = ['contract_value', 'approved_change_orders', 'effective_contract_value', 'bac', 'counted_expenses',
  'committed', 'invoiced', 'collected', 'outstanding', 'pv', 'ev', 'cpi', 'eac'];
export const SNAP_LABEL = {
  effective_contract_value: 'قيمة العقد الفعلية (Contract)', bac: 'الموازنة المعتمدة (BAC)',
  counted_expenses: 'المصروف (Actual)', committed: 'الملتزم به (Committed)', invoiced: 'مفوتر غير محصّل (Invoiced)',
  collected: 'المحصّل (Collected)', outstanding: 'المتبقي من العقد غير المفوتر (Unbilled contract)', cpi: 'مؤشر أداء التكلفة (CPI)', eac: 'التقدير عند الإنجاز (EAC)'
};
export function isStale(asOf, now = Date.now(), ms = STALE_MS) {
  const t = Date.parse(asOf || '');
  return !Number.isFinite(t) || (Number(now) - t) > ms;
}
/* صف ملخص رؤية ← صف wb_fin_snapshot (null إن لم تكن العملة SAR) */
export function snapshotRow(item_id, s, as_of, now = new Date().toISOString()) {
  if (!s || (s.currency || 'SAR') !== 'SAR') return null;
  const row = { item_id: String(item_id), ruya_project_id: s.project_id, currency: 'SAR',
    data_quality_flags: Array.isArray(s.data_quality_flags) ? s.data_quality_flags : [],
    computed_at: s.computed_at || as_of, as_of, synced_at: now };
  for (const k of SNAP_FIELDS) row[k] = s[k] == null || !Number.isFinite(Number(s[k])) ? null : Number(s[k]);
  return row;
}
/* «غير متاح»: لقطة بلا أرقام صالحة (العملة تغيّرت عن SAR، أو المشروع غاب من «رؤية»، أو «رؤية» تذكر عملاً آخر للمشروع)
   — المبالغ تُفرَّغ ويُوسم السبب. بلا لقطة سابقة يُنشأ الصف من base { item_id, ruya_project_id, as_of } (أول مزامنة، WP1). */
export const UNAVAILABLE_FLAGS = ['non_sar_currency', 'missing_in_ruya', 'link_conflict'];
export const isUnavailable = (snap) => !!snap && (snap.data_quality_flags || []).some(f => UNAVAILABLE_FLAGS.includes(f));
export function unavailableRow(prev, flag, now = new Date().toISOString(), base = null) {
  if (!prev && !(base?.item_id != null && base?.ruya_project_id)) return null;
  if (!prev) {
    const at = base.as_of || now;
    prev = { item_id: String(base.item_id), ruya_project_id: base.ruya_project_id, currency: 'SAR', data_quality_flags: [], computed_at: at, as_of: at };
  }
  const row = { ...prev, synced_at: now,
    data_quality_flags: [...new Set([...(prev.data_quality_flags || []).filter(f => !UNAVAILABLE_FLAGS.includes(f)), flag])] };
  for (const k of SNAP_FIELDS) row[k] = null;
  return row;
}
/* تعارض الربط: «رؤية» تذكر عملاً آخر للمشروع (الأرقام لا تُكتب إلا حين يتفق الطرفان أو لا تذكر رؤية شيئاً) */
export const linkConflict = (s, itemId) => s?.gov_item_id != null && s.gov_item_id !== '' && String(s.gov_item_id) !== String(itemId);
/* هل تغيّرت الأرقام عن اللقطة السابقة (السجل يُكتب عند التغيّر فقط) */
export function snapshotChanged(prev, next) {
  if (!prev) return true;
  if (SNAP_FIELDS.some(k => (prev[k] == null ? null : Number(prev[k])) !== (next[k] == null ? null : Number(next[k])))) return true;
  return [...(prev.data_quality_flags || [])].sort().join(',') !== [...(next.data_quality_flags || [])].sort().join(',');
}

/* ─── الحالة ─── */
export const LINK_STATUS = {
  linked:     { badge: '🔗', label: 'مرتبط برؤية' },
  suggested:  { badge: '⏳', label: 'اقتراح ربط بانتظار اعتماد المالك' },
  no_finance: { badge: '—',  label: 'بلا مالية' },
  unlinked:   { badge: '⚠',  label: 'متعاقد بلا ربط' },
  gone:       { badge: '⚠',  label: 'غير متاح في رؤية' }
};
/* حالة ربط العمل (صف status_only لغير المالية بلا ruya_project_id يُعدّ مرتبطاً لا «غير متاح»): link صف wb_finance_links أو null؛ projectIds مجموعة مشاريع رؤية المعروفة (اختياري) */
export function workLinkStatus(link, { projectIds = null } = {}) {
  let k = 'unlinked';
  if (link?.status === 'linked') k = !link.status_only && projectIds && !projectIds.has(String(link.ruya_project_id)) ? 'gone' : 'linked';
  else if (link?.status === 'suggested') k = 'suggested';
  else if (link?.status === 'no_finance') k = 'no_finance';
  return { status: k, ...LINK_STATUS[k] };
}

/* ─── التشغيل الموازي: اليدوي (wb_item_finance) مقابل رؤية (wb_fin_snapshot) ─── */
const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
export function diffPair(manual, ruya) {
  const m = numOrNull(manual), r = numOrNull(ruya);
  if (m === null || r === null) return { manual: m, ruya: r, diff: null, pct: null, flag: false };
  const diff = Math.round((r - m) * 100) / 100;
  const pct = m === 0 ? (r === 0 ? 0 : null) : Math.round((diff / Math.abs(m)) * 1000) / 10;
  return { manual: m, ruya: r, diff, pct, flag: pct === null ? diff !== 0 : Math.abs(pct) > DIFF_PCT };
}
export function parallelRows({ items = [], manual = [], snapshots = [], now = Date.now() } = {}) {
  const man = new Map(manual.map(r => [String(r.item_id), r]));
  return snapshots.map(s => {
    const it = items.find(i => String(i.id) === String(s.item_id));
    const m = man.get(String(s.item_id)) || {};
    const budget = diffPair(m.budget, s.bac), spent = diffPair(m.spent, s.counted_expenses);
    return { item_id: String(s.item_id), name: it?.name || String(s.item_id), as_of: s.as_of, budget, spent, flag: budget.flag || spent.flag,
      quality: [...(s.data_quality_flags || [])], stale: isStale(s.as_of, now) };
  }).sort((a, b) => Number(b.flag) - Number(a.flag) || a.name.localeCompare(b.name, 'ar'));
}
/* خلية CSV: النص الذي يبدأ بـ = + - @ أو مسافة جدولة يُسبق بفاصلة عليا كي لا ينفّذه Excel صيغةً */
export const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const parallelCsvName = (now = Date.now()) => `ruya-parallel-${new Date(now).toISOString().slice(0, 10)}.csv`;
export function parallelCsv(rows = []) {
  const head = ['item_id', 'name', 'as_of', 'budget_manual', 'bac_ruya', 'budget_diff', 'budget_diff_pct', 'spent_manual', 'spent_ruya', 'spent_diff', 'spent_diff_pct', 'over_5pct', 'flags', 'stale'];
  const body = rows.map(r => [r.item_id, r.name, r.as_of, r.budget.manual, r.budget.ruya, r.budget.diff, r.budget.pct,
    r.spent.manual, r.spent.ruya, r.spent.diff, r.spent.pct, r.flag ? 1 : 0, (r.quality || []).join('|'), r.stale ? 1 : 0].map(csvCell).join(','));
  return '﻿' + [head.join(','), ...body].join('\n');
}

/* ─── الكيانات ↔ شركات رؤية ─── */
/* أقرب شركة لاسم الكيان (عربي أو إنجليزي) بدرجة ≥ الحد، ولم تُربط بكيان آخر */
export function suggestCompany(org, companies = [], { orgs = [], min = SUGGEST_MIN } = {}) {
  if (!org || org.ruya_company_id) return null;
  const taken = new Set(orgs.filter(o => o.ruya_company_id && String(o.id) !== String(org.id)).map(o => String(o.ruya_company_id)));
  let best = null;
  for (const c of companies) {
    if (taken.has(String(c.id)) || (c.gov_org_id && String(c.gov_org_id) !== String(org.id))) continue;
    const score = Math.max(similarity(org.name_ar, c.name), similarity(org.name_en, c.name));
    if (score >= min && (!best || score > best.score)) best = { company_id: String(c.id), name: c.name, score };
  }
  return best;
}

/* ─── صحة البيانات: «متعاقد بلا ربط» = عمل متعاقد (client_status) أو في كيان له مالية، بلا قرار ربط (مرتبط أو بلا مالية) ─── */
export const needsFinanceLink = (it, org) => !!it && (it.client_status === 'contracted' || !!org?.has_finance);
export function unlinkedWorks({ items = [], links = [], orgOfItem = () => null } = {}) {
  const decided = new Set(links.filter(l => l.status === 'linked' || l.status === 'no_finance').map(l => String(l.item_id)));
  return items.filter(it => {
    if (decided.has(String(it.id))) return false;
    return needsFinanceLink(it, orgOfItem(it));
  }).map(it => ({ id: String(it.id), name: it.name_ar || it.name || String(it.id), org_id: orgOfItem(it)?.id ?? null }));
}

/* ─── RD-2 (v6.76): نتائج الإرسال النهائية — لا يُعاد إرسالها (العرض wb_gov_change_decisions_due يستبعدها) ─── */
export const DECISION_TERMINAL = ['already_decided', 'item_mismatch', 'not_linked', 'bad_decision', 'not_found'];
export const DECISION_RESULT_LABEL = {
  recorded: 'سُجّل في «رؤية»', unchanged: 'مسجّل في «رؤية» مسبقاً', already_decided: 'رفضته «رؤية»: الأمر يحمل قراراً آخر',
  item_mismatch: 'رفضته «رؤية»: الأمر لعمل آخر', not_linked: 'رفضته «رؤية»: المشروع غير مربوط', bad_decision: 'رفضته «رؤية»: معرّف قرار غير صالح',
  not_found: 'رفضته «رؤية»: الأمر غير موجود'
};

/* ─── أوامر التغيير (op "change_orders"): صف الذاكرة المؤقتة wb_ruya_change_orders ─── */
export const CO_TYPE_LABEL = { scope_addition: 'إضافة نطاق', scope_reduction: 'تقليص نطاق', timeline: 'تعديل مدة', other: 'أخرى' };
export const CO_STATUS_LABEL = { proposed: 'مقترح', approved: 'معتمد', rejected: 'مرفوض' };
/* item_id: العمل المربوط بمشروع الأمر في الحوكمة (لا ما تذكره «رؤية»)؛ null إن لم يصلح الصف */
export function changeOrderRow(c, item_id, as_of, now = new Date().toISOString()) {
  const id = String(c?.id || '').toLowerCase();
  if (!UUID_RE.test(id) || item_id == null) return null;
  const n = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  return { id, item_id: String(item_id), ruya_project_id: String(c.project_id || '').toLowerCase() || null,
    description: String(c.description ?? '').slice(0, 2000), change_type: c.change_type ? String(c.change_type).slice(0, 40) : null,
    duration_impact: n(c.duration_impact) == null ? null : Math.round(n(c.duration_impact)), amount_impact: n(c.amount_impact),
    status: c.status ? String(c.status).slice(0, 40) : null, gov_decision_id: c.gov_decision_id ? String(c.gov_decision_id) : null,
    created_at: c.created_at || null, as_of, synced_at: now };
}
/* حالة الحوكمة لأمر تغيير: آخر قرار غير مُبطَل عليه + نتيجة إرساله */
export function coDecisionState(co, decisions = [], pushes = []) {
  const on = decisions.filter(d => String(d.ruya_change_order_id || '').toLowerCase() === String(co?.id || '').toLowerCase());
  const superseded = new Set(decisions.map(d => d.supersedes_id).filter(Boolean).map(String));
  const live = on.filter(d => !superseded.has(String(d.id)))
    .sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || '')))[0] || null;
  const push = live ? pushes.find(p => String(p.decision_id) === String(live.id)) || null : null;
  const verdict = live?.change_verdict || null;
  const result = push?.result || null;
  const phase = !live ? 'pending' : verdict === 'rejected' ? 'rejected'
    : DECISION_OK.includes(result) ? 'recorded' : DECISION_TERMINAL.includes(result) ? 'refused' : 'sending';
  return { decision: live, verdict, result, phase, canDecide: !live && (co?.status || 'proposed') === 'proposed' };
}

/* ─── RD-1 (v6.76): استيراد مخاطر «رؤية» إلى wb_risks مرة واحدة (op "risks") ───
   المفردات: الاحتمال والأثر low · medium · high · very_high ← 2 · 3 · 4 · 5؛
   الحالة open ← open، mitigating · occurred ← treating، closed ← closed. */
export const RISK_LEVEL = { low: 2, medium: 3, high: 4, very_high: 5 };
export const RISK_STATUS_MAP = { open: 'open', mitigating: 'treating', occurred: 'treating', closed: 'closed' };
/* item_id: العمل الحي المربوط بمشروع الخطر؛ null = لا يُستورد */
export function riskImportRow(r, item_id, now = new Date().toISOString()) {
  const id = String(r?.id || '').toLowerCase();
  const title = String(r?.title ?? '').trim();
  if (!UUID_RE.test(id) || item_id == null || !title) return null;
  const lvl = (v) => RISK_LEVEL[String(v || '').toLowerCase()] ?? 3;
  const desc = String(r.description ?? '').trim();
  const plan = String(r.mitigation_plan ?? '').trim();
  return { item_id: String(item_id), title: title.slice(0, 300), likelihood: lvl(r.probability), impact: lvl(r.impact),
    owner_name: String(r.owner ?? '').trim().slice(0, 200) || null,
    mitigation: [plan, desc && desc !== title ? `الوصف (رؤية): ${desc}` : ''].filter(Boolean).join('\n').slice(0, 4000) || null,
    review_date: null, status: RISK_STATUS_MAP[String(r.status || '').toLowerCase()] || 'open',
    source: 'ruya', ruya_risk_id: id, imported_at: now };
}
