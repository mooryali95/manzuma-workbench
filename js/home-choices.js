/**
 * home-choices.js (P1b): أين يُحفظ ما يُعتمد من ورشة أو اجتماع؟
 * الموطن المقترح من كيان الورشة أو الاجتماع (ومجلسه إن عُرف)، لا أول محفظة في القائمة:
 * محفظة واحدة تصلح تُختار وحدها، وإن صلح أكثر من واحدة فالاختيار للمستخدم («اختر المحفظة…»، إلزامي).
 * وخيارات المجلس والعمل من الكيان المختار وحده. دوال نقية بلا DOM.
 */
import { resolveHome } from './hierarchy-model.js';

const S = (v) => (v == null ? '' : String(v));
export const PICK_PF = 'اختر المحفظة…';

/* خيارات المحفظة { value, label }: ما يصلح أولاً ثم بقية المنصة؛ value = '' حين يلزم الاختيار */
export function homeChoices(full = {}, opts = [], { orgId = null, councilId = null } = {}) {
  const pf = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const orgOf = new Map((full.councils || []).map(c => [S(c.id), S(c.org_id)]));
  const cOf = (o) => S(pf.get(S(o.value))?.council_id);
  const inOrg = orgId ? opts.filter(o => orgOf.get(cOf(o)) === S(orgId)) : [];
  const inCouncil = councilId ? opts.filter(o => cOf(o) === S(councilId)) : [];
  const fits = inCouncil.length ? inCouncil : orgId ? inOrg : opts;
  const first = [...new Set([...inCouncil, ...inOrg])];
  const rest = opts.filter(o => !first.includes(o));
  return { value: fits.length === 1 ? S(fits[0].value) : '', fits,
    options: [{ value: '', label: opts.length ? PICK_PF : '— لا محفظة حية —' }, ...first, ...rest] };
}

/* الأعمال { value, tb } التي موطنها الكيان (أو المجلس داخله)؛ بلا كيان: كلها */
export function worksWithin(full = {}, works = [], { orgId = null, councilId = null } = {}) {
  if (!orgId && !councilId) return works;
  const orgOf = new Map((full.councils || []).map(c => [S(c.id), S(c.org_id)]));
  const rows = new Map();
  for (const tb of ['projects', 'initiatives', 'products']) for (const r of full[tb] || []) rows.set(S(r.id), r);
  return works.filter(w => {
    const r = rows.get(S(w.value));
    const c = r ? S(resolveHome(r, full).councilId) : '';
    return councilId ? c === S(councilId) : !!c && orgOf.get(c) === S(orgId);
  });
}
