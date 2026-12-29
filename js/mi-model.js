/**
 * mi-model.js · نموذج نقي لاجتماعات MI (لا DOM ولا شبكة) — tests/mi-model.test.mjs
 * الحالات: new | imported | ignored (الحالة في اللوحة، وMI يُبلَّغ بـack).
 * الجهة: مفتاح wb_orgs.id، و'general' = «عام».
 */
import { nameText } from './person-names-model.js';

const S = (v) => (v == null ? '' : String(v));
const norm = (t) => S(t).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
export const MI_STATES = { new: 'جديد', imported: 'مستورد', ignored: 'متجاهَل' };
export const GENERAL = 'general';
export const CONF_SUGGEST = 1;     /* أقل منها: «مقترح» */
export const CONF_UNTAGGED = 0.5;  /* أقل منها: «بلا تصنيف» */

const list = (v) => S(v).split(',').map(x => x.trim()).filter(Boolean);
export function miParams(p = {}) {
  const st = MI_STATES[p.ms] ? p.ms : 'new';
  return { q: S(p.mq), entities: list(p.me), state: st, from: S(p.mf), to: S(p.mt), ...(p.mid ? { mid: S(p.mid) } : {}) };
}
export function miQuery({ q = '', entities = [], state = 'new', from = '', to = '', mid = '' } = {}) {
  if (mid) return { mid };   /* اجتماع واحد: لا حالة ولا فلاتر معه */
  const o = {};
  if (q) o.mq = q; if (entities.length) o.me = entities.join(','); if (state !== 'new') o.ms = state; if (from) o.mf = from; if (to) o.mt = to;
  return o;
}

/* الكيانات المرسلة إلى MI (PUT /api/v1/entities) والمعروضة في الاختيار */
export function miEntities(full = {}) {
  const orgs = (full.orgs || []).filter(o => !o.deleted_at && o.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const liveWorks = (oid) => {
    const councils = new Set((full.councils || []).filter(c => S(c.org_id) === S(oid) && !c.deleted_at).map(c => S(c.id)));
    const pfs = new Set((full.portfolios || []).filter(p => councils.has(S(p.council_id)) && !p.deleted_at).map(p => S(p.id)));
    const concepts = new Set((full.concepts || []).filter(c => !c.deleted_at && (pfs.has(S(c.portfolio_id)) || councils.has(S(c.council_id)))).map(c => S(c.id)));
    const names = [];
    for (const tb of ['products', 'initiatives', 'projects']) for (const r of full[tb] || []) {
      if (r.deleted_at || r.status === 'archived') continue;
      if (concepts.has(S(r.parent_id)) || pfs.has(S(r.portfolio_override_id))) names.push(S(r.name || r.name_ar));
    }
    return [...new Set(names.filter(Boolean))].slice(0, 50);
  };
  return [...orgs.map(o => ({ key: S(o.id), name: S(o.name_ar || o.name), aliases: [o.name_en, o.short_name].filter(Boolean).map(S), keywords: liveWorks(o.id) })),
    { key: GENERAL, name: 'عام', aliases: [], keywords: [] }];
}
export const entityName = (full, key) => key === GENERAL ? 'عام' : S((full.orgs || []).find(o => S(o.id) === S(key))?.name_ar) || (key ? 'جهة غير معروفة' : '');

/* الشارة: الجهة المقترحة بثقتها */
export function miBadge(row = {}, full = {}) {
  const sg = row.suggested_entity || null;
  const conf = Number(sg?.confidence);
  if (!sg?.key || !(conf >= CONF_UNTAGGED)) return { kind: 'untagged', key: null, label: 'بلا تصنيف' };
  const name = entityName(full, sg.key) || S(sg.name) || sg.key;
  const reason = S(sg.reason);
  return conf < CONF_SUGGEST ? { kind: 'suggested', key: S(sg.key), label: `${name} · مقترح`, reason } : { kind: 'sure', key: S(sg.key), label: name, reason };
}
/* الجهة الافتراضية في نموذج الاستيراد: المستوردة سابقاً، ثم المقترحة إن عُرفت */
export function defaultEntity(row = {}, full = {}) {
  if (row.entity_key) return S(row.entity_key);
  const b = miBadge(row, full);
  const known = b.key && (b.key === GENERAL || (full.orgs || []).some(o => S(o.id) === b.key));
  return known ? b.key : '';
}

export function filterMi(rows = [], { q = '', entities = [], state = 'new', from = '', to = '', mid = '' } = {}, full = {}) {
  if (mid) return rows.filter(r => !r.deleted_at && S(r.id) === mid);
  const nq = norm(q);
  return rows.filter(r => !r.deleted_at && (r.state || 'new') === state
    && (!entities.length || entities.includes(r.state === 'imported' ? S(r.entity_key) : (miBadge(r, full).key || '')))
    && (!from || S(r.started_at).slice(0, 10) >= from) && (!to || S(r.started_at).slice(0, 10) <= to)
    && (!nq || norm(r.title).includes(nq) || norm(r.summary_preview).includes(nq) || norm(r.summary).includes(nq)));
}
export function miCounts(rows = []) {
  const c = { new: 0, imported: 0, ignored: 0 };
  for (const r of rows) if (!r.deleted_at && c[r.state || 'new'] != null) c[r.state || 'new']++;
  return c;
}
export const durationAr = (m) => { const n = Number(m) || 0; if (!n) return ''; return n < 60 ? `${n} دقيقة` : `${Math.floor(n / 60)} س ${n % 60 ? `${n % 60} د` : ''}`.trim(); };

/* المقترحات بعد الاستيراد: ما اعتُمد يُحفظ في applied = { d: {idx: decisionId}, a: {idx: taskId} } */
export function pending(row = {}) {
  const ap = row.applied || {};
  return {
    decisions: (row.decisions || []).map((d, i) => ({ ...d, i, done: ap.d?.[i] || null })),
    actions: (row.actions || []).map((a, i) => ({ ...a, i, done: ap.a?.[i] || null }))
  };
}
export function withApplied(applied = {}, kind, i, id) {
  const ap = { d: { ...(applied.d || {}) }, a: { ...(applied.a || {}) } };
  if (id == null) delete ap[kind][i]; else ap[kind][i] = S(id);
  return ap;
}
/* التكليف ← مهمة */
/* opts (v6_115): { wide: المصدر «اجتماع» مقبول في القاعدة، share: ما اختاره المعتمِد في «من يراها؟» } */
export function taskFromAction(row = {}, a = {}, itemId = null, { wide = false, share = {} } = {}) {
  return { title: S(a.text).slice(0, 300), link_level: itemId ? 'item' : null, link_id: itemId ? S(itemId) : null, confidence: 'confirmed',
    due_date: /^\d{4}-\d{2}-\d{2}$/.test(S(a.due)) ? a.due : null, assignee: nameText(a.owner) || null, source: wide ? 'mi' : 'manual', ...share, is_new: true,   /* قيد القاعدة لا يقبل 'mi'؛ الأصل في السجل */
    history: [{ text: `من اجتماع MI: ${S(row.title)}`, mi_meeting: S(row.id) }] };
}

/* «🎙 الاجتماعات» في مكتبة الأرشيف: المستورد فقط */
export function meetingEntries(full = {}) {
  return (full.mi_meetings || []).filter(r => !r.deleted_at && r.state === 'imported').map(r => ({
    key: `mi:${r.id}`, tb: 'mi_meetings', id: S(r.id), kind: 'meeting', name: S(r.title) || 'اجتماع', text: S(r.summary || r.summary_preview),
    excerpt: S(r.summary || r.summary_preview).slice(0, 180), orgId: r.entity_key && r.entity_key !== GENERAL ? S(r.entity_key) : '__none',
    orgName: entityName(full, r.entity_key) || 'بلا كيان', councilName: '', portfolioName: '', date: S(r.started_at).slice(0, 10), batch: null,
    children: [], counts: { phases: 0, milestones: 0, tasks: (r.actions || []).length, decisions: (r.decisions || []).length, works: 0 }, parentTb: null, readOnly: true }));
}

/* شريحة وضع الاجتماع: آخر اجتماع مستورد مرتبط بالمجلس */
export function latestForCouncil(rows = [], councilId) {
  return rows.filter(r => !r.deleted_at && r.state === 'imported' && councilId && S(r.council_id) === S(councilId))
    .sort((a, b) => S(b.started_at).localeCompare(S(a.started_at)))[0] || null;
}
