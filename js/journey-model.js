/**
 * journey-model.js  (N4 «شريط الرحلة»)
 * دالة نقية: خط رحلة واحد لعمل أو منتج أو كيان تخرّج من منتج:
 *   🎙 ورشة «…» · التاريخ ← ⚖ قرار المجلس (n) ← 💡 منتج ← 📋 مهام (منجز/الكل) ← ✅ الإنجاز / 🎓 كيان «…»
 * الخطوة لا تظهر إلا ببياناتها. العمل تحت منتج يرث منشأ المنتج (الورشة أو اجتماع MI) إن لم يكن له منشأ.
 * التاريخ يُرجَع خاماً (ISO) ويُنسّقه العرض عبر dates.js. لا مبالغ مالية هنا.
 *
 * buildJourney(full, { kind: 'item'|'org', id }, opts)
 *   opts.mi: صفوف «الوارد من MI» (miCached) — المستورد إلى العمل يصير منشأً حين لا ورشة.
 *   opts.can(step) → bool: صلاحية قراءة الخطوة (يحذف العرض ما لا يُقرأ). افتراضياً الكل.
 * الناتج: [{ key, icon, label, date?, href, current?, inherited? }]
 * مختبر في tests/journey-model.test.mjs.
 */
import { resolveHome } from './hierarchy-model.js';
import { orgHref } from './created-by-model.js';
import { visibleTasksOn, isMine } from './task-core.js';

const S = (v) => (v == null ? '' : String(v));
const WORK_TABLES = ['products', 'initiatives', 'projects'];
const enc = encodeURIComponent;
const find = (rows, id) => (id == null || id === '' ? null : (rows || []).find(r => S(r.id) === S(id)) || null);
const alive = (r) => r && !r.deleted_at;

export function findItem(full, id) {
  for (const t of WORK_TABLES) { const r = find(full?.[t], id); if (r) return { row: r, table: t }; }
  return null;
}

export const isDone = (w) => !!w && (!!w.done_at || w.orbit_stage === 'handover' || w.status === 'done' || w.status === 'completed');

/* منشأ العمل: ورشته، وإلا اجتماع MI المستورد إليه */
function originOf(full, item, mi) {
  if (!item) return null;
  const ws = find(full.workshops, item.workshop_id);
  if (alive(ws)) return { key: 'workshop', icon: '🎙', label: `ورشة «${S(ws.title) || 'بلا عنوان'}»`, date: ws.held_on || null,
    href: `#workshops?id=${enc(ws.id)}`, ref: S(ws.id) };
  const m = (mi || []).find(r => r.state === 'imported' && S(r.item_id) === S(item.id) && !r.deleted_at);
  if (m) return { key: 'meeting', icon: '🎙', label: `اجتماع «${S(m.title) || 'بلا عنوان'}»`, date: m.started_at || null,
    href: `#workshops?sub=mi&ms=imported&mq=${enc(S(m.title))}`, ref: S(m.id) };
  return null;
}

const decisionsOf = (full, id) => (full.decisions || []).filter(d => S(d.item_id) === S(id) && !d.deleted_at);

function decisionStep(full, it) {
  const ds = decisionsOf(full, it.id);
  if (!ds.length) return null;
  const last = ds.map(d => S(d.decided_at)).sort().pop() || null;
  return { key: 'decisions', icon: '⚖', label: `قرار المجلس (${ds.length})`, count: ds.length, date: last,
    href: `#item?id=${enc(it.id)}&tab=decisions` };
}

export function buildJourney(full, { kind = 'item', id } = {}, opts = {}) {
  const f = full || {};
  const can = typeof opts.can === 'function' ? opts.can : () => true;
  const out = [];
  if (kind === 'org') {
    const org = find(f.orgs, id);
    if (!alive(org) || !org.born_from_item_id) return [];
    const p = find(f.products, org.born_from_item_id);
    if (!alive(p)) return [];   /* المنتج المصدر محذوف: لا خطوات قبله، و🎓 وحده لا يُرسم */
    const o = originOf(f, p, opts.mi);
    if (o) out.push(o);
    const d = decisionStep(f, p); if (d) out.push(d);
    out.push({ key: 'product', icon: '💡', label: `منتج «${S(p.name || p.name_ar)}»`, href: `#item?id=${enc(p.id)}` });
    out.push({ key: 'org', icon: '🎓', label: `كيان «${S(org.name_ar || org.name)}»`, date: org.born_at || null,
      href: orgHref(org.id), current: true });
    return out.filter(can);
  }
  const hit = findItem(f, id);
  if (!hit || hit.row.deleted_at) return [];
  const it = hit.row;
  const isProduct = hit.table === 'products';
  const product = isProduct ? it : find(f.products, resolveHome(it, f).productId);
  let o = originOf(f, it, opts.mi);
  if (!o && product && !isProduct) { o = originOf(f, product, opts.mi); if (o) o.inherited = true; }
  if (o) out.push(o);
  const d = decisionStep(f, it); if (d) out.push(d);
  if (product) out.push({ key: 'product', icon: '💡', label: `منتج «${S(product.name || product.name_ar)}»`,
    href: `#item?id=${enc(product.id)}`, ...(isProduct ? { current: true } : {}) });
  const ts = visibleTasksOn(f, it.id, opts.me), all = ts.every(t => isMine(t, opts.me, f));
  if (ts.length) {
    const done = ts.filter(t => !!t.done).length;
    out.push({ key: 'tasks', icon: '📋', label: `مهام (${done}/${ts.length})`, done, total: ts.length,
      href: all ? `#tasks?node=${enc('item:' + it.id)}&scope=self` : `#item?id=${enc(it.id)}&tab=plan` });   /* القائمة التي تعدّها */
  }
  const g = product ? find(f.orgs, product.graduated_to_org_id) : null;
  if (alive(g) && isProduct) {
    out.push({ key: 'org', icon: '🎓', label: `كيان «${S(g.name_ar || g.name)}»`, date: g.born_at || null, href: orgHref(g.id) });
  } else if (isDone(it)) {
    out.push({ key: 'done', icon: '✅', label: 'الإنجاز', date: it.done_at || null, href: `#item?id=${enc(it.id)}` });
  } else if (alive(g)) {
    out.push({ key: 'org', icon: '🎓', label: `كيان «${S(g.name_ar || g.name)}»`, date: g.born_at || null, href: orgHref(g.id) });
  }
  return out.filter(can);
}
