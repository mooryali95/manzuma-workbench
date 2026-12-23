/**
 * kind-model.js  (S1)
 * مصدر واحد لنوع المحفظة ونوع المجلس: يقبل الأسماء البديلة (aliases) القديمة والإنجليزية،
 * ويستنتج من الاسم حين يغيب النوع، فلا يظهر «أخرى» إلا لنوع مخصص فعلاً.
 *
 * المفاتيح القياسية (wb_portfolio_kinds / wb_council_kinds):
 *   المحفظة: founding (تأسيس) ← growth (نمو) ← vision (رؤية)
 *   المجلس:  founding (تأسيسي) ← exec (تنفيذي) ← trustees (أمناء) ← المخصص
 */

const S = (v) => (v == null ? '' : String(v));
const norm = (v) => S(v).trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[\s_-]+/g, '');

export const PORTFOLIO_KINDS = [
  { id: 'founding', label_ar: 'تأسيس', order: 1 },
  { id: 'growth',   label_ar: 'نمو',   order: 2 },
  { id: 'vision',   label_ar: 'رؤية',  order: 3 }
];
export const COUNCIL_KINDS = [
  { id: 'founding', label_ar: 'تأسيسي', order: 1 },
  { id: 'exec',     label_ar: 'تنفيذي', order: 2 },
  { id: 'trustees', label_ar: 'أمناء',  order: 3 }
];

const ALIASES = {
  portfolio: { founding: 'founding', foundation: 'founding', found: 'founding', تاسيس: 'founding', التاسيس: 'founding',
               growth: 'growth', نمو: 'growth', النمو: 'growth',
               vision: 'vision', رويه: 'vision', الرويه: 'vision', رؤيه: 'vision' },
  council:   { founding: 'founding', foundation: 'founding', تاسيسي: 'founding', تاسيس: 'founding', التاسيس: 'founding',
               exec: 'exec', executive: 'exec', تنفيذي: 'exec', التنفيذي: 'exec',
               trustees: 'trustees', trustee: 'trustees', board: 'trustees', امناء: 'trustees', الامناء: 'trustees' }
};
const NAME_RX = {
  portfolio: [[/تأسيس|تاسيس|foundation|founding/i, 'founding'], [/نمو|growth/i, 'growth'], [/رؤية|رؤيه|رويه|vision/i, 'vision']],
  council:   [[/أمناء|امناء|trustee/i, 'trustees'], [/تأسيس|تاسيس|founding/i, 'founding'], [/تنفيذ|exec/i, 'exec']]
};
const BUILTIN = { portfolio: PORTFOLIO_KINDS, council: COUNCIL_KINDS };

/* اسم بديل ← المفتاح القياسي، أو null */
export function canonicalKind(type, v) {
  if (v == null || v === '') return null;
  return ALIASES[type]?.[norm(v)] || null;
}

/**
 * resolveKind(type, row, { kinds, council }) → معرّف النوع أو null
 * type: 'portfolio' | 'council'. kinds: صفوف جدول الأنواع (قد تكون فارغة).
 * الترتيب: النوع المطابق لصف في الجدول ← اسم بديل قياسي ← المفتاح (key) ← الاسم ← قرين نوع المجلس (للمحفظة).
 */
export function resolveKind(type, row, { kinds = [], council = null } = {}) {
  if (!row) return null;
  const table = (kinds || []).filter(k => k && !k.deleted_at);
  const has = (id) => table.some(k => S(k.id) === S(id));
  const raw = row.kind;
  if (raw != null && raw !== '' && has(raw)) return S(raw);
  const c1 = canonicalKind(type, raw) || (type === 'portfolio' ? canonicalKind(type, row.key) : null);
  if (c1) return c1;
  if (raw != null && raw !== '') return S(raw);              /* نوع مخصص غير معروف: يبقى كما هو */
  const name = S(row.name_ar || row.name);
  for (const [rx, id] of NAME_RX[type] || []) if (rx.test(name)) return id;
  if (type === 'portfolio' && council) {
    const ck = resolveKind('council', council, {});
    const paired = ck ? table.find(k => S(k.paired_council_kind) === ck) : null;
    if (paired) return S(paired.id);
    const def = { founding: 'founding', exec: 'growth', trustees: 'vision' }[ck];
    if (def) return def;
  }
  return null;
}
export const resolvePortfolioKind = (p, opts) => resolveKind('portfolio', p, opts);
export const resolveCouncilKind = (c, opts) => resolveKind('council', c, opts);

/* القائمة المرتبة: القياسية أولاً بترتيبها ثم المخصصة بـsort_order؛ تكمل القياسية من الجدول إن غابت */
export function kindList(type, kinds = []) {
  const table = (kinds || []).filter(k => k && !k.deleted_at);
  const out = BUILTIN[type].map(b => {
    const t = table.find(k => S(k.id) === b.id);
    return { ...b, ...(t || {}), id: b.id, label_ar: t?.label_ar || b.label_ar, order: b.order, sort_order: b.order };
  });
  const custom = table.filter(k => !BUILTIN[type].some(b => b.id === S(k.id)))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((k, i) => ({ ...k, order: 100 + i, sort_order: 100 + i }));
  return [...out, ...custom];
}

export function kindLabel(type, id, kinds = []) {
  if (id == null || id === '') return '';
  return kindList(type, kinds).find(k => S(k.id) === S(id))?.label_ar || '';
}
export function kindOrder(type, id, kinds = []) {
  const k = kindList(type, kinds).find(x => S(x.id) === S(id));
  return k ? k.order : 1e9;
}

/* نوع المجلس «تأسيسي» لا «تأسيس» (اسم نوع المحفظة): البذرة القديمة خزّنت الاسم نفسه للاثنين. ما سمّاه المالك غير ذلك يبقى */
export const councilTypeLabel = (id, label) => (S(id) === 'founding' && S(label).trim() === 'تأسيس' ? 'تأسيسي' : label);
export const councilTypes = (kinds) => (kinds || []).map(k => ({ ...k, label_ar: councilTypeLabel(k.id, k.label_ar) }));
