/**
 * components/scope-kpis.js (T1 «مصدر واحد لكل رقم»)
 * المحدِّد الواحد للصفحات: kpisOf(cockpitModel(...)) بمستوى الرابط نفسه الذي يبني به الطابور مستواه
 * (كيان واحد في f_o، وبراند واحد في f_b)، فيساوي رقمُ أي صفحة رقمَ #home/#org و#queue للنطاق نفسه.
 */
import { cockpitModel } from './cockpit.js';
import { kpisOf } from '../kpi-model.js';
import { parseScoped } from '../filters.js';

export function scopeLevel(params = {}) {
  const f = parseScoped(params);
  const orgId = f.o.length === 1 ? f.o[0] : null;
  return { orgId, brandId: orgId && f.b.length === 1 ? f.b[0] : null };
}

export function scopeKpis(store, params = {}) {
  try {
    const m = cockpitModel(store, params, scopeLevel(params), { pulseOnly: true });
    return { ...kpisOf(m, m.name), m };
  } catch { return null; }
}
