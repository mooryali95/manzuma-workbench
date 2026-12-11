/**
 * links-model.js (S-2 «الموطن والروابط»، v6.117)
 * لكل عمل موطن واحد (parent_id / المحفظة)، ويخدم أماكن أخرى بروابط (wb_item_links) لها أدوار.
 * نموذج نقي: يقرأ full (store.full أو بيانات الاختبار) ولا يكتب.
 * المالية لا تمر عبر الرابط: الأماكن المرتبطة تعرض العمل بشارة 🔗 خارج العدّ والمجاميع.
 */

export const LINK_ROLES = {
  founds:  { ar: 'يؤسس لـ',     icon: '🏗' },
  serves:  { ar: 'يخدم',        icon: '🤝' },
  shares:  { ar: 'يشارك في',    icon: '🔀' },
  depends: { ar: 'يعتمد على',   icon: '⛓' }
};
export const ROLE_KEYS = Object.keys(LINK_ROLES);
/* أنواع الهدف المسموحة ومفتاحها في شجرة المنصة (store.hierarchy) */
export const TARGET_KINDS = ['council', 'portfolio', 'concept', 'item'];
const ITEM_TABLES = ['products', 'initiatives', 'projects'];

const live = (r) => r && !r.deleted_at && r.is_active !== false;
const byId = (rows, id) => (rows || []).find(r => String(r.id) === String(id)) || null;

export function findWorkRow(full, id) {
  for (const t of ITEM_TABLES) { const r = byId(full?.[t], id); if (r) return { table: t, row: r }; }
  return null;
}

/* المفتاح في الشجرة (council:ID …) ← {kind, id}؛ غير المسموح (cmo، brand) ← null */
export function parseTargetKey(key) {
  const m = /^(council|portfolio|concept|item):(.+)$/.exec(String(key || ''));
  return m ? { kind: m[1], id: m[2] } : null;
}

/* مجلس الهدف (لسياسة القراءة: target_council_id) */
export function targetCouncil(full, kind, id) {
  if (kind === 'council') return String(id);
  if (kind === 'portfolio') return byId(full?.portfolios, id)?.council_id ?? null;
  if (kind === 'concept') {
    const c = byId(full?.concepts, id);
    return c?.council_id ?? byId(full?.portfolios, c?.portfolio_id)?.council_id ?? null;
  }
  if (kind === 'item') return itemCouncil(full, findWorkRow(full, id)?.row);
  return null;
}

/* محفظة العمل الفعلية (التجاوز أولاً كما في effectivePf) ومجلسه */
export function itemPortfolio(full, item) {
  if (!item) return null;
  const c = byId(full?.concepts, item.parent_id);
  return item.portfolio_override_id || c?.portfolio_id || null;
}
export function itemCouncil(full, item) {
  if (!item) return null;
  const pf = byId(full?.portfolios, itemPortfolio(full, item));
  const c = byId(full?.concepts, item.parent_id);
  return pf?.council_id ?? c?.council_id ?? item.council_id ?? null;
}

/* اسم الهدف للعرض */
export function targetName(full, kind, id) {
  if (kind === 'council') return byId(full?.councils, id)?.name_ar || 'مجلس محذوف';
  if (kind === 'portfolio') return byId(full?.portfolios, id)?.name_ar || 'محفظة محذوفة';
  if (kind === 'concept') { const c = byId(full?.concepts, id); return c?.name || c?.name_ar || 'مفهوم محذوف'; }
  if (kind === 'item') { const r = findWorkRow(full, id)?.row; return r?.name || r?.name_ar || 'عمل محذوف'; }
  return '—';
}
export function targetHref(kind, id) {
  const e = encodeURIComponent(String(id));
  return kind === 'council' ? `#councils?council=${e}` : kind === 'portfolio' ? `#portfolio?pf=${e}`
    : kind === 'concept' ? `#concept?id=${e}` : `#item?id=${e}`;
}

/* سطر «📍 يعيش في»: المحفظة · المجلس (بلا محفظة ← المفهوم أو المجلس) */
export function homeOf(full, item) {
  if (!item) return null;
  const pfId = itemPortfolio(full, item);
  const pf = byId(full?.portfolios, pfId);
  const council = byId(full?.councils, itemCouncil(full, item));
  const concept = byId(full?.concepts, item.parent_id);
  const parts = [pf?.name_ar || (concept && !concept.is_default_line ? concept.name : null), council?.name_ar].filter(Boolean);
  return { label: parts.join(' · ') || 'بلا موطن', portfolioId: pf ? String(pf.id) : null, councilId: council ? String(council.id) : null,
    href: pf ? targetHref('portfolio', pf.id) : council ? targetHref('council', council.id) : null };
}

/* روابط عمل (الحية فقط)، مرتبة بالدور ثم الاسم */
export function linksOf(full, itemId) {
  return (full?.item_links || [])
    .filter(l => !l.deleted_at && String(l.item_id) === String(itemId))
    .map(l => ({ ...l, name: targetName(full, l.target_kind, l.target_id), href: targetHref(l.target_kind, l.target_id), role_ar: LINK_ROLES[l.role]?.ar || l.role }))
    .sort((a, b) => ROLE_KEYS.indexOf(a.role) - ROLE_KEYS.indexOf(b.role) || a.name.localeCompare(b.name, 'ar'));
}

/* الأعمال المرتبطة بمكان (المرتبطة من خارجه فقط: ما موطنه هنا لا يتكرر).
   للمحفظة: الرابط إليها أو إلى أحد مفاهيمها. للمجلس: الرابط إليه أو إلى محافظه ومفاهيمه. */
export function linkedInto(full, kind, id) {
  const sid = String(id);
  const pfsOfCouncil = kind === 'council' ? new Set((full?.portfolios || []).filter(p => String(p.council_id) === sid).map(p => String(p.id))) : null;
  const conceptHit = (cid) => {
    const c = byId(full?.concepts, cid);
    if (!c) return false;
    if (kind === 'portfolio') return String(c.portfolio_id) === sid;
    if (kind === 'council') return String(c.council_id) === sid || pfsOfCouncil.has(String(c.portfolio_id));
    return false;
  };
  const hit = (l) => (l.target_kind === kind && String(l.target_id) === sid)
    || (kind === 'council' && l.target_kind === 'portfolio' && pfsOfCouncil.has(String(l.target_id)))
    || (l.target_kind === 'concept' && conceptHit(l.target_id));
  const out = new Map();
  for (const l of full?.item_links || []) {
    if (l.deleted_at || !hit(l)) continue;
    const w = findWorkRow(full, l.item_id);
    if (!w || !live(w.row)) continue;
    /* موطنه هنا أصلاً ← لا يُعرض كمرتبط */
    if (kind === 'portfolio' && String(itemPortfolio(full, w.row)) === sid) continue;
    if (kind === 'council' && String(itemCouncil(full, w.row)) === sid) continue;
    const prev = out.get(String(w.row.id));
    const role = { role: l.role, role_ar: LINK_ROLES[l.role]?.ar || l.role };
    if (prev) { if (!prev.roles.some(r => r.role === l.role)) prev.roles.push(role); continue; }
    out.set(String(w.row.id), { id: String(w.row.id), table: w.table, row: w.row, name: w.row.name || w.row.name_ar || '',
      home: homeOf(full, w.row), roles: [role] });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

/* هل يُسمح بهذا الرابط؟ يعيد سبب الرفض بالعربية أو null */
export function linkProblem(full, item, kind, id, role) {
  if (!item) return 'العمل غير موجود';
  if (!TARGET_KINDS.includes(kind)) return 'اختر مجلساً أو محفظة أو مفهوماً أو عملاً';
  if (!ROLE_KEYS.includes(role)) return 'اختر دور الرابط';
  if (kind === 'item' && String(id) === String(item.id)) return 'لا يُربط العمل بنفسه';
  const home = homeOf(full, item);
  if (kind === 'portfolio' && home?.portfolioId === String(id)) return 'هذه موطنه أصلاً';
  if (kind === 'concept' && String(item.parent_id) === String(id)) return 'هذا موطنه أصلاً';
  if (kind === 'council' && home?.councilId === String(id)) return 'هذا مجلس موطنه أصلاً';
  if ((full?.item_links || []).some(l => !l.deleted_at && String(l.item_id) === String(item.id)
    && l.target_kind === kind && String(l.target_id) === String(id) && l.role === role)) return 'الرابط موجود بهذا الدور';
  return null;
}

/* صف الرابط الجديد (بلا id: يُولّده المتجر) */
export function linkRecord(full, item, kind, id, role, note = null) {
  return { item_id: String(item.id), target_kind: kind, target_id: String(id),
    target_council_id: targetCouncil(full, kind, id), role, note: note || null };
}

/* الروابط مفعّلة بعد ترحيل v6_99 (features.itemLinks)؛ واجهة المتجر العامة مجمّدة فلا getter عليه */
export const linksOn = (store) => !!store?.full?.features?.itemLinks;
