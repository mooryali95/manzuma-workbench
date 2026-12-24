/**
 * palette-admin-model.js (v6.62)
 * نموذج نقي لوضع «إدارة…» في البحث السريع: فهرسة الكائنات، والبادئات
 * ('محفظة:' 'مجلس:' 'خط:' 'براند:' 'عمل:')، والترتيب والتجميع تحت عناوين الأنواع.
 * لا يحذف ولا يعدّل شيئاً: الاختيار يفتح ورقة الكائن فقط.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { count } from './ar.js';
import { ownStatus, STATUS_LABEL } from './lifecycle-model.js';

const sid = (x) => String(x ?? '');
const nm = (r) => r?.name_ar || r?.name || '';
/* عمداً لا isLive: وضع الإدارة يعرض المؤرشف والموقوف (بشارته) ليُستعاد منه؛ المحذوف وحده يغيب (مكانه المحذوفات) */
const notDeleted = (a) => (a || []).filter(r => r && r.is_active !== false && !r.deleted_at);

/* v6.62: ترتيب العناوين ثابت */
export const ADMIN_ORDER = ['council', 'portfolio', 'line', 'brand', 'work', 'formation'];
export const ADMIN_HEADING = { council: 'المجالس', portfolio: 'المحافظ', line: 'الخطوط', brand: 'البراندات', work: 'الأعمال', formation: 'التشكيلات' };
export const ADMIN_PREFIX = { 'مجلس': 'council', 'محفظة': 'portfolio', 'خط': 'line', 'براند': 'brand', 'عمل': 'work' };
export const ADMIN_WORD = 'إدارة';
/* v6.65: بند «افتح مركز الإدارة» في وضع الإدارة */
export const OPEN_CENTER = { label: 'افتح مركز الإدارة', href: '#admin?tab=works' };   /* R5 */
/* v6.64: معرّفات أفعال الورقة (ADMIN_ACTIONS) — تشمل دورة الحياة والدمج */
export const ADMIN_ACTION_IDS = ['open', 'edit', 'move', 'pause', 'resume', 'archive', 'restore', 'merge', 'copy-link', 'delete'];
const CHILD_FORM = { council: 'portfolio', portfolio: 'line', line: 'work', brand: 'work' };

export const normAr = (s) => String(s ?? '').toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '');

/* v6.62: «إدارة محفظة: نمو» ← { kind:'portfolio', text:'نمو' }؛ بلا بادئة ← kind:null */
export function parseAdminQuery(q) {
  let t = String(q ?? '').trim();
  if (t === ADMIN_WORD || t.startsWith(ADMIN_WORD + ' ')) t = t.slice(ADMIN_WORD.length).trim();
  const m = t.match(/^([^\s:]+)\s*:\s*(.*)$/);
  if (m && ADMIN_PREFIX[m[1]]) return { kind: ADMIN_PREFIX[m[1]], text: m[2].trim() };
  return { kind: null, text: t };
}

/* v6.62: فهرس الكائنات القابلة للإدارة مع المجلس والمسار وعدد الأبناء */
export function buildAdminIndex(state) {
  const s = state || {};
  const councils = notDeleted(s.councils), pfs = notDeleted(s.portfolios), lines = notDeleted(s.concepts);
  const cName = new Map(councils.map(c => [sid(c.id), nm(c)]));
  const pfById = new Map(pfs.map(p => [sid(p.id), p]));
  const lineById = new Map(lines.map(l => [sid(l.id), l]));
  const works = ['products', 'initiatives', 'projects'].flatMap(tb => notDeleted(s[tb]).map(w => ({ ...w, _tb: tb })));
  const tally = (arr, key) => { const m = new Map(); for (const r of arr) { const k = sid(r[key]); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const pfPerCouncil = tally(pfs, 'council_id'), linesPerPf = tally(lines, 'portfolio_id');
  const worksPerLine = tally(works, 'parent_id'), worksPerBrand = tally(works, 'brand_id');
  const lineCouncil = (l) => l ? (pfById.get(sid(l.portfolio_id))?.council_id ?? l.council_id ?? null) : null;
  const out = [];
  const push = (kind, r, council, path, children, extra = {}) => {
    const name = nm(r); if (!name) return;
    const st = ownStatus(r);   /* v6.64: المؤرشف والموقوف يظهران بحالتهما (للاستعادة من الورقة) */
    out.push({ kind, id: r.id, name: fixCouncilName(name), key: normAr(name), council: council == null ? null : sid(council),
      path: path.filter(Boolean), children, status: st, statusLabel: st === 'active' ? '' : STATUS_LABEL[st], ...extra });
  };
  for (const c of councils) push('council', c, c.id, [], pfPerCouncil.get(sid(c.id)) || 0);
  for (const p of pfs) push('portfolio', p, p.council_id, [cName.get(sid(p.council_id))], linesPerPf.get(sid(p.id)) || 0);
  for (const l of lines) {
    const p = pfById.get(sid(l.portfolio_id)), cid = lineCouncil(l);
    push('line', l, cid, [cName.get(sid(cid)), p ? nm(p) : 'غير مصنف'], worksPerLine.get(sid(l.id)) || 0);
  }
  for (const b of notDeleted(s.brands)) push('brand', b, null, [], worksPerBrand.get(sid(b.id)) || 0);
  for (const w of works) {
    const l = lineById.get(sid(w.parent_id)), p = pfById.get(sid(w.portfolio_override_id || l?.portfolio_id));
    const cid = p?.council_id ?? lineCouncil(l) ?? w.council_id ?? null;
    push('work', w, cid, [cName.get(sid(cid)), p ? nm(p) : null, l && !l.is_default_line ? nm(l) : null], 0, { _tb: w._tb });
  }
  for (const f of notDeleted(s.formations)) {
    const l = lineById.get(sid(f.concept_id)), cid = lineCouncil(l) ?? f.council_id ?? null;
    push('formation', f, cid, [cName.get(sid(cid)), l ? nm(l) : null], 0);
  }
  return out;
}

/* نص عدد الأبناء للصف (فارغ للأنواع بلا أبناء) */
export function childrenText(e) {
  const f = CHILD_FORM[e.kind];
  return f ? count(e.children || 0, f) : '';
}

/* v6.62: يرشّح ويرتّب ويجمّع. النطاق: المجلس الحالي ما لم يُطلب «كل المجالس»؛
   البراندات (بلا مجلس) تظهر دائماً. الترتيب: يبدأ بالنص، ثم الأقصر. */
export function rankAdmin(index, { text = '', kind = null, councilId = null, allCouncils = false, perGroup = 8 } = {}) {
  const nq = normAr(String(text).trim());
  const cur = councilId == null ? null : sid(councilId);
  const groups = [];
  for (const k of ADMIN_ORDER) {
    if (kind && k !== kind) continue;
    const items = index
      .filter(e => e.kind === k && (allCouncils || cur == null || e.council == null || e.council === cur))
      .map(e => ({ e, i: nq ? e.key.indexOf(nq) : 0 }))
      .filter(r => r.i > -1)
      .sort((a, b) => (a.i === 0 ? 0 : 1) - (b.i === 0 ? 0 : 1) || a.e.name.length - b.e.name.length || a.e.name.localeCompare(b.e.name, 'ar'))
      .map(r => r.e);
    if (items.length) groups.push({ kind: k, heading: ADMIN_HEADING[k], total: items.length, items: items.slice(0, kind ? perGroup * 4 : perGroup) });
  }
  return groups;
}
