/**
 * scope-sync.js  (v6.60)
 * اشتقاق النطاق من الرابط في نقطة واحدة: المجلس والمحفظة ونص الشارة.
 * القاعدة الواحدة (v6.61): الرابط هو مصدر النطاق. بلا f_c/pf ⇒ «الكل» = كل المجالس في كل صفحة،
 * و f_c=X ⇒ مجلس X فقط. store.councilId يُزامَن من الرابط للكتابة فقط، ولا يضيّق صفحات البيانات.
 * «كل المحافظ» في المبدّل أو شريحة «الكل» تمسح النطاق المحفوظ (clearScope) فلا يعود مجلس قديم.
 * وحدة نقية بلا DOM (مختبرة). store يكفي فيه: councils, full, councilOfNode, inScope, currentCouncil.
 */

const ITEM_TABLES = ['projects', 'initiatives', 'products'];

/* v6.60: view + params + store ← { councilId|null, pfId|null, label } */
export function deriveScope(view, params = {}, store = null) {
  const p = params || {};
  const councils = store?.councils || [];
  const councilById = (id) => councils.find(c => String(c.id) === String(id)) || null;
  let councilId = null, pfId = null, kind = 'all', portfolio = null;

  /* ?council= صريح في أي مسار يغلب */
  if (p.council) councilId = p.council;
  else if ((view === 'orbit' || view === 'meeting') && p.c) councilId = p.c;
  else if (view === 'portfolio' && p.pf) {
    pfId = String(p.pf);
    portfolio = (store?.full?.portfolios || store?.state?.portfolios || []).find(x => String(x.id) === pfId) || null;
    if (portfolio) councilId = portfolio.council_id || store?.currentCouncil?.id || null;
  } else if ((view === 'item' || view === 'project') && p.id && !store?.inScope?.(ITEM_TABLES, p.id)) {
    councilId = store?.councilOfNode?.('item:' + p.id) ?? null;
  } else if (view === 'concept' && p.id && !store?.inScope?.(['concepts'], p.id)) {
    councilId = store?.councilOfNode?.('concept:' + p.id) ?? null;
  } else if (view === 'board' && p.f_c) {
    const ids = String(p.f_c).split(',').filter(Boolean);
    if (ids.length === 1) councilId = ids[0];
  }

  const council = councilId ? councilById(councilId) : null;
  if (portfolio) kind = 'portfolio';
  else if (view === 'board' && council) kind = 'council';

  const label = { kind, dot: '', council: '', portfolio: '', text: '◎ كل المحافظ', short: 'كل المحافظ', color: '' };
  if (kind === 'portfolio') {
    const cn = council?.short_ar || council?.name_ar || '';
    label.dot = '●';
    label.council = cn;
    label.portfolio = portfolio.name_ar || portfolio.name || '';
    label.color = portfolio.color || council?.color || '';
    label.short = label.portfolio;
    label.text = cn ? `● ${cn} › ${label.portfolio}` : `● ${label.portfolio}`;
  } else if (kind === 'council') {
    label.dot = '●';
    label.council = council.name_ar || '';
    label.color = council.color || '';
    label.short = label.council;
    label.text = `● ${label.council}`;
  }
  return { councilId: council ? council.id : (councilId || null), pfId, label };
}

/* v6.60: هل يُفتح المبدّل بهذا المفتاح؟ يتجاهل الكتابة والنوافذ المفتوحة */
export function isTypingTarget(t) {
  return !!t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName || '') || !!t.isContentEditable);
}

/* v6.60: Ctrl/⌘ + رقم ← فهرس المثبّتة (0..8) أو -1 */
export function pinnedIndexOf(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return -1;
  const m = /^(?:Digit)?([1-9])$/.exec(e.code?.startsWith('Digit') ? e.code : String(e.key || ''));
  return m ? Number(m[1]) - 1 : -1;
}

/* v6.61: بيانات الصفحة حسب النطاق: [] ⇒ كل المجالس (اتحاد إسقاطاتها)، وإلا المجالس المختارة فقط */
export function scopedState(store, councilIds = []) {
  const all = (store?.councils || []).map(c => String(c.id));
  const ids = (councilIds || []).map(String).filter(id => all.includes(id));
  const pick = ids.length ? ids : all;
  if (!store?.scopeFor || !pick.length) return store?.state || {};
  const parts = pick.map(id => store.scopeFor((store.councils.find(c => String(c.id) === id) || {}).id));
  const out = { ...parts[0] };
  for (const k of Object.keys(out)) if (Array.isArray(out[k])) {
    const seen = new Set(); out[k] = [];
    for (const p of parts) for (const r of (p[k] || [])) { const key = r?.id != null ? String(r.id) : null; if (key && seen.has(key)) continue; if (key) seen.add(key); out[k].push(r); }
  }
  return out;
}
