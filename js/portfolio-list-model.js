/**
 * portfolio-list-model.js («كل المحافظ» ومحافظ الكيان)
 * المحافظ بالأنواع (تأسيس، نمو، رؤية، أخرى)، ولكل محفظة أعمالها (own) والمرتبط بها من خارجها (links، لا يُعدّ)
 * وما خرج بالفترة أو الفلتر (dimmed، لا يُعدّ). نموذج نقي فوق lensContext.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { sharedInto, directInto, OTHER, NO_ORG as LENS_NO_ORG } from './lenses-model.js';
import { NO_ORG, NO_ORG_LABEL } from './entity-group-model.js';
import { PORTFOLIO_KINDS } from './kind-model.js';
import { outsideWorks, countedRows } from './entities-board-model.js';
import { textMatch } from './filter-model.js';

const S = (v) => (v == null ? '' : String(v));

/**
 * portfolioGroups(ctx, { orgId, q, level }) → { groups, direct, outside, outsideList, total, n (المعروض), all (قبل البحث) }
 *  groups: [{ kind, label, n, works, late, rows }] بترتيب الأنواع؛ الصفوف: الأكثر تأخراً ثم المعرّض ثم ترتيب الكيان ثم الاسم.
 *  pfs، cs: محافظ أو مجالس مختارة في الرابط؛ at: نطاق القائمة لروابطها («الأعمال ←» و«المخاطر ←»).
 *  direct: أعمال مرتبطة بمجالس الكيان بلا محفظة (تُسرد ولا تُعدّ). total: أعمال المحافظ المعروضة + outside.
 */
export function portfolioGroups(ctx, { orgId = null, q = '', level = {}, pfs = null, cs = null } = {}) {
  const org = orgId === NO_ORG ? LENS_NO_ORG : S(orgId);
  const std = new Set(PORTFOLIO_KINDS.map(k => k.id));
  const orgRank = new Map(ctx.rows.map((r, i) => [r.id, i])), orgName = new Map(ctx.rows.map(r => [r.id, r.name]));
  const mine = ctx.portfolios.filter(p => (!org || p.org === org) && (!pfs || pfs.has(p.id)));   /* pfs: محافظ مختارة في الرابط */
  const rows = mine.map(p => {
    const own = ctx.worksByPf.get(p.id) || [], ids = new Set(own.map(w => w.id));
    const links = sharedInto(ctx, p.id).filter(w => !ids.has(w.id));
    const health = { on_track: 0, at_risk: 0, late: 0, other: 0 };
    for (const w of own) health[w.bucket]++;
    const kind = std.has(p.kind) ? p.kind : OTHER;
    return { id: p.id, name: p.name, kind, kindLabel: ctx.pkinds.find(k => S(k.id) === p.kind)?.label_ar || '', orgId: p.org === LENS_NO_ORG ? NO_ORG : p.org,
      org: p.org === LENS_NO_ORG ? NO_ORG_LABEL : orgName.get(p.org) || '', council: p.councilName, councilId: p.councilId,
      works: own.length, late: health.late, atRisk: health.at_risk, health, linked: links.length, own, links, dimmed: ctx.outsideByPf.get(p.id) || [], rank: orgRank.get(p.org) ?? 1e6 };
  }).filter(r => textMatch(q, r.name, r.org, r.council, r.kindLabel))
    .sort((a, b) => b.late - a.late || b.atRisk - a.atRisk || a.rank - b.rank || a.name.localeCompare(b.name, 'ar'));

  const groups = [...PORTFOLIO_KINDS.map(k => k.id), OTHER].map(kind => {
    const list = rows.filter(r => r.kind === kind), sum = (k) => list.reduce((a, r) => a + r[k], 0);
    return { kind, label: kind === OTHER ? 'أخرى' : ctx.pkinds.find(k => S(k.id) === kind)?.label_ar || PORTFOLIO_KINDS.find(k => k.id === kind).label_ar,
      n: list.length, works: sum('works'), late: sum('late'), rows: list };
  }).filter(g => g.n);
  const direct = new Map();
  if (org && !pfs) for (const c of ctx.councils) if (ctx.orgOfCouncil(c) === org) for (const w of directInto(ctx, c.id)) if (!direct.has(w.id)) direct.set(w.id, { ...w, council: fixCouncilName(c.name_ar), councilId: S(c.id) });
  const outsideList = pfs || S(q).trim() ? [] : outsideWorks(ctx, org || null, level);
  return { at: { ...(level.brandId ? { f_b: S(level.brandId) } : {}), ...(pfs ? { f_pf: [...pfs].join(',') } : cs ? { f_c: [...cs].join(',') } : {}) }, groups, direct: [...direct.values()], outside: outsideList.length, outsideList, n: rows.length, all: mine.length,
    total: org || pfs || S(q).trim() ? groups.reduce((a, g) => a + g.works, 0) + outsideList.length : countedRows(ctx).length };
}
