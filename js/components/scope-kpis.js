/**
 * components/scope-kpis.js (T1 «مصدر واحد لكل رقم»)
 * المحدِّد الواحد للصفحات: kpisOf(cockpitModel(...)) بمستوى الرابط نفسه الذي يبني به الطابور مستواه
 * (كيان واحد في f_o، وبراند واحد في f_b)، فيساوي رقمُ أي صفحة رقمَ #home/#org و#queue للنطاق نفسه.
 */
import { cockpitModel } from './cockpit.js';
import { kpisOf, isPendingDecision } from '../kpi-model.js';
import { activeFilter, isTagged } from '../context-model.js';
import { parseScoped } from '../filters.js';
import { verdictTally, worksInCouncils, withHidden } from '../health-model.js';
import { tallyVerdict } from '../exec-summary-model.js';
import { verdictHtml } from './cockpit.js';
import { nameText as nm } from '../terms.js';
import { escapeText as esc } from '../utils.js';

export function scopeLevel(params = {}) {
  const f = parseScoped(params);
  const orgId = f.o.length === 1 ? f.o[0] : null;
  return { orgId, brandId: orgId && f.b.length === 1 ? f.b[0] : null };
}

export function scopeKpis(store, params = {}) {
  try {
    const m = cockpitModel(store, params, scopeLevel(params), { pulseOnly: true });
    return { ...kpisOf(m, m.top && !m.brandId ? '' : m.name), m };
  } catch { return null; }
}

/* P1a «حكم واحد»: حكم مجلس أو محفظة أو نطاق مجالس من execVerdict وعدّاد الحكم الواحد (أعمال معدودة بموطنها).
   keep: مسند إضافي على الصف الخام (فلتر الصفحة). الاسم يُصحَّح للعرض (terms.js). */
export function scopeVerdict(store, councilIds, { pfId = null, access = null, name = 'المنظومة', need = 0, keep = null, today } = {}) {
  const works = worksInCouncils(store, councilIds, { pfId, access });
  const rows = keep ? works.filter(keep) : works;
  const tally = withHidden(verdictTally(store, rows, today), access);
  return { ...tallyVerdict(tally, filteredName(name), need), tally, decisions: rows.filter(isPendingDecision).length };   /* decisions: بتعريف kpi-model (منها المنتجات) */
}
/* P1a: الحكم المصفّى بوسوم الشريط يقولها في كل صفحة، ومنها نطاق المجلس والمحفظة */
export const filteredName = (name) => nm(name) + (isTagged() ? ' (ضمن الفلتر)' : '');
/* مرشّح السياق لأعمال المدار (buildOrbit يمرّر عنصره أو صفه الخام) */
export const orbitKeep = (more = null) => { const f = activeFilter(); return f || more ? (i) => (!f || f(i.raw || i)) && (!more || more(i.raw || i)) : null; };
/* سطر الحكم: الأيقونة والجملة (نص مُهرَّب)، ثم وصف ثانوي اختياري */
export const verdictLine = (v, flow = '') => `<span class="vd-line tone-${v.tone}" data-verdict="${v.tone}"><span aria-hidden="true">${v.icon}</span> ${verdictHtml(v)}</span>${flow ? `<small class="vd-flow">${esc(flow)}</small>` : ''}`;
/* أسماء قطاعات المدار للعرض («المجلس الأمناء» ← «مجلس الأمناء»): النموذج نسخة رسم لا سجل، فلا يُكتب شيء */
export function namedOrbit(m) {
  for (const s of m?.sectors || []) s.name = nm(s.name);
  return m;
}
