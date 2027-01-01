/**
 * outbox-model.js
 * «الكتابة دون اتصال»: الدوال النقية لطابور التعديلات (outbox).
 * كل كتابة تُحفظ مدخلاً في الطابور حين يتعذّر الاتصال، ثم تُعاد بالترتيب (seq) عند عودته.
 * لا اعتماد على المتصفح هنا: مختبرة في tests/outbox-model.test.mjs.
 */

export const ITEM_TABLES = ['products', 'initiatives', 'projects'];

/* المدخل: المعرّف يصلح مفتاحاً لعدم التكرار (idempotency) */
export function entryId(now = Date.now(), rnd = Math.random) {
  let r = '';
  for (let i = 0; i < 6; i++) r += Math.floor(rnd() * 36).toString(36);
  return 'ob_' + now.toString(36) + r;
}

export function makeEntry({ op, table, key, payload = null, base = null, councilId = null, userId = null, summary = '' }, now = Date.now()) {
  return {
    id: entryId(now), seq: 0, op, table, key: key == null ? null : String(key),
    payload, base, userId, councilId, summary: summary || '',
    ts: now, attempts: 0, nextAt: 0, status: 'pending', lastError: null, conflict: null
  };
}

const J = (x) => JSON.stringify(x ?? null);
export const same = (a, b) => J(a) === J(b);
/* الوقت نفسه بصيغتين (…Z من المتصفح و…+00:00 من الخادم) ليس اختلافاً */
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const sameValue = (a, b) => same(a, b) || (ISO.test(a) && ISO.test(b) && Date.parse(a) === Date.parse(b));
const pick = (row, keys) => Object.fromEntries(keys.map(k => [k, row ? (row[k] ?? null) : null]));

/* الأساس: قيمة الحقول المعدَّلة قبل التعديل، ووقت آخر تحديث للصف على الخادم */
export function baseOf(row, patch) {
  if (!row) return null;
  return { updated_at: row.updated_at ?? null, fields: pick(row, Object.keys(patch || {})) };
}

/* ترتيب الطابور: seq ثم الوقت ثم المعرّف */
export const bySeq = (a, b) => (a.seq - b.seq) || (a.ts - b.ts) || String(a.id).localeCompare(String(b.id));

/* ─── الدمج عند الإضافة (coalesce) ───
   يعيد { drop: [ids], put: [entries], add: entry|null }.
   لا يُدمج إلا ما حالته «بانتظار» (pending)؛ الفاشل والمتعارض يبقيان كما هما. */
export function coalesce(queue, entry) {
  const ops = { drop: [], put: [], add: entry };
  const mine = (e) => e.status === 'pending' && e.table === entry.table && e.key === entry.key;
  const live = queue.filter(mine).sort(bySeq);

  if (entry.op === 'reorder') {
    /* الترتيب: آخر كتابة لكل مفتاح تغلب؛ يُحذف المفتاح من الطلبات المعلّقة السابقة */
    const keys = new Set((entry.payload?.rows || []).map(rowKeyOf(entry.table)));
    for (const e of queue.filter(x => x.status === 'pending' && x.op === 'reorder' && x.table === entry.table)) {
      const rows = (e.payload?.rows || []).filter(r => !keys.has(rowKeyOf(entry.table)(r)));
      if (!rows.length) ops.drop.push(e.id);
      else if (rows.length !== e.payload.rows.length) ops.put.push({ ...e, payload: { ...e.payload, rows } });
    }
    return ops;
  }
  if (entry.op === 'update') {
    const create = live.find(e => e.op === 'create'), prev = live.filter(e => e.op === 'update').pop(), into = prev || create;
    /* تعديل يشير إلى سجل أُنشئ في الطابور بعد المدخل السابق لا يُدمج فيه: يُضاف بعده، وإلا وصل الخادم قبل ما يشير إليه.
       ومتى وُجد تعديل لاحق للإنشاء فالدمج فيه هو، فلا تغلب قيمته الأقدم */
    const refs = FK_FIELDS.map(f => entry.payload?.[f]).filter(v => v != null && v !== '').map(String);
    if (into && queue.some(e => e.op === 'create' && e.seq > into.seq && refs.includes(e.key))) {
      if (create) ops.add = { ...entry, base: entry.base && { ...entry.base, own: true } };   /* الصف لم يصل الخادم بعد: لا أحد غيرنا عدّله */
      return ops;
    }
    if (create && !prev) {
      ops.put.push({ ...create, payload: { ...create.payload, ...entry.payload } });
      ops.add = null;
      return ops;
    }
    if (prev) {
      const payload = { ...prev.payload, ...entry.payload };
      const fields = { ...entry.base?.fields, ...prev.base?.fields };   /* الأقدم يغلب */
      const base = prev.base || entry.base ? { ...(prev.base || entry.base), fields } : null;
      ops.add = null;
      /* التراجع إلى الأساس: لا شيء يُرسل */
      if (base && Object.keys(payload).every(k => k in base.fields && same(payload[k], base.fields[k]))) ops.drop.push(prev.id);
      else ops.put.push({ ...prev, payload, base, summary: prev.summary || entry.summary });
      return ops;
    }
    return ops;
  }
  if (entry.op === 'upsert') {   /* v6.70: المالية — التعديلات المتتالية تُدمج في مدخل واحد، والأساس الأقدم يغلب */
    const prev = live.filter(e => e.op === 'upsert').pop();
    if (prev) {
      ops.add = null;
      const fields = { ...entry.base?.fields, ...prev.base?.fields };
      const base = prev.base || entry.base ? { updated_at: prev.base ? prev.base.updated_at : entry.base.updated_at, fields } : null;
      ops.put.push({ ...prev, payload: { ...prev.payload, ...entry.payload }, base });
    }
    return ops;
  }
  if (entry.op === 'remove') {
    const create = live.find(e => e.op === 'create');
    if (create) {   /* أُنشئ وحُذف قبل الإرسال: لا شيء يصل الخادم. وحذفٌ أسبق (حُذف ثم تُراجع عنه) لصف الخادم نفسه يبقى */
      ops.drop.push(...live.filter(e => e.op !== 'remove').map(e => e.id));
      ops.add = null;
      return ops;
    }
    const ups = live.filter(e => e.op === 'update');
    if (ups.length) {
      ops.drop.push(...ups.map(e => e.id));
      ops.add = { ...entry, base: ups[0].base || entry.base };
    }
    return ops;
  }
  /* الربط والفك (member/fent): الإضافة ثم الفك قبل الإرسال تلغيان معاً */
  const PAIR = { member_remove: 'member_add', member_add: 'member_remove', fent_remove: 'fent_add', fent_add: 'fent_remove' };
  if (PAIR[entry.op]) {
    const opp = live.filter(e => e.op === PAIR[entry.op]).pop();
    if (opp) { ops.drop.push(opp.id); ops.add = null; }
  }
  return ops;
}

/* تطبيق نتيجة coalesce على مصفوفة (للاختبار وللذاكرة) */
export function applyOps(queue, ops, seq = null) {
  const drop = new Set(ops.drop);
  const put = new Map(ops.put.map(e => [e.id, e]));
  const out = queue.filter(e => !drop.has(e.id)).map(e => put.get(e.id) || e);
  if (ops.add) out.push({ ...ops.add, seq: seq ?? (Math.max(0, ...queue.map(e => e.seq || 0)) + 1) });
  return out.sort(bySeq);
}

const LINK_KEY = { formation_members: 'individual_id', formation_entities: 'entity_id' };
export const rowKeyOf = (table) => (r) => LINK_KEY[table] ? `${r.formation_id}|${r[LINK_KEY[table]]}` : String(r.id);

/* ─── التعارض: فحص ثلاثي على مستوى الحقل ───
   null حين لا أساس أو لا صف، وإلا قائمة { field, mine, base, theirs } (فارغة = لا تعارض). */
export function detectConflict(entry, serverRow) {
  if (!entry?.base || !serverRow) return null;
  const b = entry.base;
  if (b.own) return [];   /* إنشاؤه كان في الطابور قبله: ما أضافه الخادم (قيم افتراضية) ليس تعديل غيرنا */
  if (b.updated_at != null && serverRow.updated_at === b.updated_at) return [];
  const out = [];
  for (const f of Object.keys(entry.payload || {})) {
    if (!(f in (b.fields || {}))) continue;
    if (f === 'done_at' && entry.table === 'tasks' && 'done' in entry.payload && !!serverRow.done === !!entry.payload.done) continue;   /* أنجزها اثنان: الوقت وحده ليس تعارضاً */
    const theirs = serverRow[f] ?? null;
    if (!sameValue(theirs, b.fields[f]) && !sameValue(theirs, entry.payload[f])) out.push({ field: f, mine: entry.payload[f], base: b.fields[f], theirs });
  }
  return out;
}

/* الانتظار بين المحاولات: 2ث × 2^n بحد 60ث، ± 20% */
export function nextDelay(attempts, rnd = Math.random) {
  const d = Math.min(60000, 2000 * 2 ** Math.max(0, attempts));
  return Math.round(d * (0.8 + 0.4 * rnd()));
}

/* تصنيف الخطأ: network | auth | fatal | applied */
export function classifyError(e, op = null, online = true) {
  const code = String(e?.code ?? '');
  const status = Number(e?.status ?? e?.statusCode ?? NaN);
  const msg = String(e?.message ?? e ?? '');
  if (code === 'OFFLINE_SENSITIVE' || code === 'FINANCE_DENIED') return 'fatal';
  if (code === '23505') return ['create', 'member_add', 'fent_add'].includes(op) ? 'applied' : 'fatal';
  if (status === 401 || code === 'PGRST301' || /JWT|jwt expired|invalid.*token/i.test(msg)) return 'auth';
  if (status === 403 || code === '42501' || /row-level security/i.test(msg)) return 'fatal';
  if (!online || e?.name === 'TypeError' || /Failed to fetch|NetworkError|network|ERR_INTERNET|Load failed|FetchError/i.test(msg)) return 'network';
  if (status === 0 || status === 408 || status === 429 || status >= 500) return 'network';
  return 'fatal';
}
/* السجل غاب عن الخادم. ومع v6_115 المهمة قد تكون باقية عند كاتبها وانتهت مشاركتها؛ وبلا الترحيل لا تغيب إلا بحذفها.
   المتجر يخبره بعد كل تحميل (setSharing) */
let sharing = false;
export const setSharing = (on) => { sharing = !!on; };
export const goneText = (table, on = sharing) => (on && table === 'tasks' ? 'لم تعد هذه المهمة متاحة لك.' : 'السجل حُذف على الخادم');
export function errorText(e, table = null) {
  const code = String(e?.code ?? ''), status = Number(e?.status ?? NaN);
  if (status === 403 || code === '42501' || /row-level security/i.test(String(e?.message))) return 'لا تملك صلاحية هذا التعديل الآن';
  if (code === 'PGRST116') return goneText(table);
  return String(e?.message || e || 'خطأ غير معروف').slice(0, 200);
}

/* ─── الأفعال الحساسة: تحتاج اتصالاً ولا تُطابَر ─── */
export const SENSITIVE_REASON = {
  purge:    'الحذف النهائي يحتاج اتصالاً — لا يمكن التراجع عنه',
  merge:    'دمج المجالس يحتاج اتصالاً',
  access:   'الصلاحيات والدعوات تحتاج اتصالاً',
  void:     'إبطال القرار يحتاج اتصالاً',
  decision: 'تصحيح القرار أو ربطه بمستخدم يحتاج اتصالاً',
  propose:  'المقترحات تحتاج اتصالاً',
  settings: 'الإعدادات العامة تحتاج اتصالاً',
  ruya:     'قرار أمر التغيير يحتاج اتصالاً (يُرسَل إلى «رؤية»)',
  cards:    'التأكيد يحتاج اتصالاً',   /* v6_118 */
  unify:    'التوحيد يحتاج اتصالاً',   /* v6_120 */
  fresh:    'البداية الجديدة تحتاج اتصالاً',   /* H0 */
  setup:    'ترتيب البيانات (الكيانات والأنواع وشكل الأعمال) يحتاج اتصالاً',   /* S4 */
  baseline: 'اقتراح خط الأساس واعتماده ورفضه تحتاج اتصالاً',   /* v6.90 (م6) */
  bulk:     'الأفعال الجماعية في «الطابور» تحتاج اتصالاً — أعد المحاولة حين يعود الاتصال',   /* L6 */
  archive:  'الأرشفة من جدول الأعمال تحتاج اتصالاً — أعد المحاولة حين يعود الاتصال',   /* R5 */
  contact:  'بيانات التواصل تحتاج اتصالاً، ولا تُحفظ على هذا الجهاز',   /* v6_115 */
  person:   'إضافة فرد داخل كيان تحتاج الاتصال.',
  names:    'ربط الأسماء يحتاج اتصالاً، ولا يُحفظ على هذا الجهاز',   /* v6_116 */
  other:    'هذا الإجراء يحتاج اتصالاً'
};
export const isSensitive = (kind) => Object.prototype.hasOwnProperty.call(SENSITIVE_REASON, kind);
export function offlineError(kind = 'other') {
  return Object.assign(new Error(SENSITIVE_REASON[kind] || SENSITIVE_REASON.other), { code: 'OFFLINE_SENSITIVE', kind });
}
/* جداول تُكتب مباشرة ولا تدخل الطابور: من يحدّث البطاقة ومجلس قائمتها. الإعادة لاحقاً قد تسقط صامتة على فهرس «أساس واحد» */
export const DIRECT_TABLES = { card_people: 'cards', card_reqs: 'cards' };
/* دوال المحوّل التي لا تُطابَر (تُرفض دون اتصال) ونوع سببها */
export const SENSITIVE_METHODS = {
  startTerm: 'other', cardCall: 'cards', unifyCall: 'unify',
  purge: 'purge', mergeCouncils: 'merge', importSnapshot: 'other',
  setUserRole: 'access', setUserViews: 'access', setUserCouncilRoles: 'access', setUserCouncils: 'access',
  setItemMember: 'access',   /* v6.74: منح مدير المشروع */
  grantSet: 'access',        /* v6.80: منح الظل (wb_grant_set) */
  setCapsEnforce: 'access',  /* v6.83: مفتاح التحويل (wb_caps_set_enforce) */
  saveInvite: 'access', revokeInvite: 'access', setUserFinance: 'access', setInviteFinance: 'access', setFinanceLink: 'access', ruyaSync: 'other',
  setSetting: 'settings', saveOrbitStages: 'settings',
  syncPlans: 'other', planEdit: 'other', setPlanBaseline: 'other', linkPlan: 'other',
  createCaptureToken: 'other', deleteCaptureToken: 'other', saveBriefSettings: 'settings', sendReport: 'other',
  setReportStatus: 'other', invokeBrief: 'other', createProposal: 'propose', approveProposal: 'propose', rejectProposal: 'propose',
  createAssessment: 'other', recordChangeDecision: 'ruya',
  /* v6.90 (م6): خطوط الأساس أفعال حساسة؛ الالتقاط وحده يُطابَر (op: snap_capture) */
  proposeBaseline: 'baseline', approveBaseline: 'baseline', rejectBaseline: 'baseline',
  setVarianceTolerance: 'settings', importLegacyBaselines: 'other', backfillSnapFin: 'other',
  savePersonContact: 'contact', linkAccount: 'access', unlinkAccount: 'access', addPersonIn: 'person', seatUndo: 'other', savePersonNames: 'names', removePersonNames: 'names',   /* v6_115: لا يُحفظ رقم ولا بريد على الجهاز */
  sealSnapHealth: 'other'   /* v6.105 (م7): الحكم يمثّل لحظة حسابه؛ لا يُؤجَّل */
};

/* v6.70: كتابة المالية بلا صلاحية «المالية» تُرفض قبل الطابور (لا تُحفظ المبالغ لمن لا يملكها) */
export const FINANCE_DENIED = 'لا تملك صلاحية المالية';
export function financeError() {
  return Object.assign(new Error(FINANCE_DENIED), { code: 'FINANCE_DENIED' });
}
export function guardFinance(canFinance) { if (!canFinance) throw financeError(); }

/* v6.74 (SSOT): المبالغ (budget · spent · value_amount) يملكها «رؤية» للبنود المربوطة؛
   لا تُكتب يدوياً ولا تدخل الطابور. الحقول النوعية (value_kind · value_level · kpi_*) مسموحة. */
export const AMOUNT_FIELDS = ['budget', 'spent', 'value_amount'];
export function isLinkedItem(links, itemId) {
  return (links || []).some(l => String(l.item_id) === String(itemId) && l.status === 'linked');
}
export function guardLinkedAmounts(links, itemId, patch) {
  if (!isLinkedItem(links, itemId)) return;
  const touched = AMOUNT_FIELDS.filter(k => patch && Object.prototype.hasOwnProperty.call(patch, k));
  if (touched.length) {
    const e = new Error('هذا البند مربوط بـ«رؤية»: المبالغ تُقرأ من اللقطة ولا تُعدَّل يدوياً');
    e.code = 'ruya_owned'; throw e;
  }
}

/* القيم الافتراضية التي تقرؤها الواجهات للسجل المنشأ قبل وصوله للخادم */
export function defaultsFor(table, now = new Date().toISOString()) {
  const d = { created_at: now, updated_at: null };
  if (['concepts', 'portfolios', 'brands', 'councils', ...ITEM_TABLES].includes(table)) d.is_active = true;
  return d;
}

/* المراجع (FK) في حمولة الإنشاء والتعديل: ما يعتمد على مفتاح فاشل يُحجب معه */
export const FK_FIELDS = ['org_id', 'council_id', 'portfolio_id', 'portfolio_override_id', 'concept_id', 'formation_id', 'parent_id', 'parent_item_id', 'brand_id', 'link_id', 'item_id', 'individual_id', 'entity_id', 'assignee_individual_id', 'depends_on_phase_id',
  'responsible_id', 'follow_council_id', 'phase_id', 'share_person_id'];   /* v6_115 */
export function refsOf(entry) {
  const p = ['create', 'update'].includes(entry.op) ? entry.payload : (entry.op || '').startsWith('member') || (entry.op || '').startsWith('fent') ? entry.payload : null;
  if (!p) return [];
  return FK_FIELDS.map(f => p[f]).filter(v => v != null && v !== '').map(String);
}

/* ─── الإسقاط التفاؤلي على البيانات (بعد إعادة التحميل أو عند الإقلاع) ─── */
export function applyToState(full, entry) {
  if (!full || !entry) return full;
  const arr = (t) => (full[t] ||= []);
  const p = entry.payload || {};
  const find = (t, id) => {
    for (const tb of ITEM_TABLES.includes(t) ? [t, ...ITEM_TABLES] : [t]) {
      const r = (full[tb] || []).find(x => String(x.id) === String(id));
      if (r) return r;
    }
    return null;
  };
  switch (entry.op) {
    case 'create': if (!find(entry.table, p.id)) arr(entry.table).push({ ...defaultsFor(entry.table, new Date(entry.ts).toISOString()), ...p }); break;
    case 'update': { const r = find(entry.table, entry.key); if (r) Object.assign(r, p); break; }
    case 'remove':
      if (['concepts', ...ITEM_TABLES].includes(entry.table)) { const r = find(entry.table, entry.key); if (r) r.is_active = false; }
      else full[entry.table] = arr(entry.table).filter(x => String(x.id) !== String(entry.key));
      break;
    case 'upsert': {
      const r = arr(entry.table).find(x => String(x.item_id) === String(entry.key));
      if (r) Object.assign(r, p); else arr(entry.table).push({ ...p, item_id: String(entry.key) });
      break;
    }
    case 'reorder': {
      const k = rowKeyOf(entry.table);
      const by = new Map(arr(entry.table).map(r => [k(r), r]));
      for (const row of p.rows || []) { const r = by.get(k(row)); if (r) r.sort_order = row.sort_order; }
      break;
    }
    case 'member_add': case 'fent_add': {
      const t = entry.op === 'member_add' ? 'formation_members' : 'formation_entities';
      const k = rowKeyOf(t);
      if (!arr(t).some(r => k(r) === entry.key)) arr(t).push({ ...p });
      break;
    }
    case 'member_remove': case 'fent_remove': {
      const t = entry.op === 'member_remove' ? 'formation_members' : 'formation_entities';
      const k = rowKeyOf(t);
      full[t] = arr(t).filter(r => k(r) !== entry.key);
      break;
    }
    case 'decision': {
      const row = p.row;
      if (row && !arr('decisions').some(d => String(d.id) === String(row.id))) arr('decisions').unshift({ ...row });
      const it = find(p.tb, p.itemId);
      if (it) { it.orbit_decision = null; it.orbit_decision_at = null; }
      break;
    }
  }
  return full;
}

/* هل يُحجب المدخل لأن مفتاحه أو مرجعه فشل قبله؟ */
export function isBlocked(entry, blocked) {
  if (blocked.has(`${entry.table}:${entry.key}`)) return true;
  return refsOf(entry).some(r => blocked.has('*:' + r));
}
export function block(entry, blocked) {
  blocked.add(`${entry.table}:${entry.key}`);
  if (entry.op === 'create' && entry.key != null) blocked.add('*:' + entry.key);
}
