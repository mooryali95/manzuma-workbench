/**
 * entities-board-model.js («الكيانات»: كل كيان بمجالسه ومحافظه)
 * صف لكل كيان: مجالسه بالأنواع (تأسيسي، تنفيذي، أمناء، أخرى) بمقاعدها ومتطلباتها وأعمالها، ومحافظه بالأنواع، و«بلا كيان» آخراً.
 * نموذج نقي فوق lensContext وcouncilCard وentityCardModel: لا حساب ثانٍ لأي رقم، ولا متجر ولا DOM.
 *  • ctx.works أعمال الصفحة المعدودة: خلايا المحافظ + «خارج المحافظ» = عدد أعمال الكيان.
 *  • المرتبط (🔗) من خارج المكان يُذكر ولا يُعدّ.
 */
import { pfLens, OTHER, NO_ORG as LENS_NO_ORG } from './lenses-model.js';
import { NO_ORG, NO_ORG_LABEL } from './entity-group-model.js';
import { COUNCIL_KINDS, PORTFOLIO_KINDS } from './kind-model.js';
import { councilHref } from './council-card-model.js';
import { associatedCouncils } from './structure-plan.js';
import { applyLevel } from './level-model.js';
import { resolveHome } from './hierarchy-model.js';
import { stripOrgSuffix, fixCouncilName, bareName as bare } from './terms.js';
import { orgHref } from './created-by-model.js';

const S = (v) => (v == null ? '' : String(v));
const enc = encodeURIComponent;
export const MAX_DOTS = 12;   /* فوقها النص وحده */

/* رابط صفحة الكيان (وتبويب فيها) */
export { orgHref };

/* أعمال الصفحة المعدودة، صفوفاً خاماً */
export const countedRows = (ctx) => ctx.works || [...ctx.worksByPf.values()].flat().map(w => ctx.items.get(w.id).r);
/* معرّفات أعمال المستوى (الكيان وبرانده)، مرة واحدة لكل رسم */
const memo = new WeakMap();
const levelIds = (ctx, level) => {
  const m = memo.get(ctx) || memo.set(ctx, new Map()).get(ctx), k = S(level.orgId) + '|' + S(level.brandId);
  return m.get(k) || m.set(k, new Set(applyLevel(ctx.full, level).works.map(w => S(w.id)))).get(k);
};
/* أعمال كيان (أو كل الصفحة) ليست في محفظة ظاهرة من محافظه: تُسرد فلا يضيع عمل بين الأعمدة والمجموع */
export function outsideWorks(ctx, orgId = null, level = {}) {
  const org = orgId === NO_ORG ? LENS_NO_ORG : S(orgId);
  const placed = new Set(ctx.portfolios.filter(p => !org || p.org === org).flatMap(p => (ctx.worksByPf.get(p.id) || []).map(w => w.id)));
  let mine = null;
  if (org === LENS_NO_ORG) {   /* ما لا يعود إلى أي كيان ظاهر */
    const taken = ctx.rows.filter(r => r.id !== LENS_NO_ORG).map(r => levelIds(ctx, { ...level, orgId: r.id }));
    mine = (id) => !taken.some(t => t.has(id));
  } else if (org) {
    const ids = levelIds(ctx, { ...level, orgId: org });
    mine = (id) => ids.has(id);
  }
  return countedRows(ctx).filter(w => !placed.has(S(w.id)) && (!mine || mine(S(w.id))))
    .map(w => ctx.workOf(ctx.items.get(S(w.id)).t, w)).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
/* عدد أعمال كل مجلس ومتأخرها، بموطن العمل */
export function worksPerCouncil(ctx) {
  const by = new Map();
  for (const w of countedRows(ctx)) {
    const c = S(resolveHome(w, ctx.full).councilId);
    if (!c) continue;
    const x = by.get(c) || by.set(c, { works: 0, late: 0 }).get(c);
    x.works++;
    if (ctx.healthOf(w) === 'late') x.late++;
  }
  return by;
}

/* اسم المجلس يُذكر حين يزيد على نوعه («المجلس التأسيسي — CMO» لا يزيد على «تأسيس») */
const nameAdds = (name, orgName, label) => {
  const own = bare(orgName), n = bare(stripOrgSuffix(fixCouncilName(name), orgName));
  return ![bare(label), `${bare(label)} ${own}`.trim()].includes(n);
};

export function councilCell(card, { slot, label, orgName, stacked, counts, linked, seePf }) {
  const s = card.seats, r = card.reqs, first = r?.missing?.find(x => x.overdue) || r?.missing?.[0] || null;
  return {
    slot, label, id: card.id, name: card.name, showName: slot === OTHER || stacked || nameAdds(card.name, orgName, label),
    complete: card.status === 'complete',
    seats: s ? { confirmed: s.confirmed, proposed: s.proposed, invited: s.invited, vacant: s.vacant, total: s.total, complete: s.complete,
      dots: s.total <= MAX_DOTS ? s.list.filter(x => !x.over).map(x => x.status) : [] } : null,
    reqs: r ? { seeded: r.seeded, done: r.done, total: r.total, overdue: r.overdue, complete: r.complete, first: first?.title || '', firstLate: !!first?.overdue } : null,
    works: seePf ? counts?.works || 0 : null, late: seePf ? counts?.late || 0 : null, linked: seePf ? linked || 0 : 0,
    href: card.hrefs?.open || councilHref(card.id)
  };
}

/**
 * entitiesBoard({ ctx, cards, entityCards, linkedByCouncil, seePf, seeTree, isOwner, level }) → { rows, elsewhere, elsewhereList }
 *  elsewhere: أعمال معدودة في الصفحة خارج الصفوف المعروضة (براند له أعمال في كيان ليس من كياناته).
 *  cards: بطاقات المجالس (councilCard)، entityCards: بطاقات الكيانات (entityCardModel) بترتيب العرض، linkedByCouncil: incomingCouncilCounts.
 *  level: { brandId } مستوى البراند في القمة. «النوع الناقص» يُذكر للمالك وحده: المجلس المحجوب عن غيره ليس ناقصاً.
 */
export function entitiesBoard({ ctx, cards = [], entityCards = [], linkedByCouncil = new Map(), seePf = true, seeTree = true, isOwner = false, level = {} }) {
  const cardBy = new Map([...cards.values()].map(c => [S(c.id), c]));
  const pf = seePf ? pfLens(ctx.full, { ctx }) : null;
  const counts = seePf ? worksPerCouncil(ctx) : new Map();
  const std = new Set(COUNCIL_KINDS.map(k => k.id)), pstd = new Set(PORTFOLIO_KINDS.map(k => k.id));
  const labelOf = (id) => ctx.ckinds.find(k => S(k.id) === id)?.label_ar || COUNCIL_KINDS.find(k => k.id === id)?.label_ar || 'أخرى';

  const row = (id, name, card) => {
    const noOrg = id === LENS_NO_ORG;
    const mine = ctx.councils.filter(c => ctx.orgOfCouncil(c) === id && cardBy.has(S(c.id)));
    const councils = [];
    for (const slot of [...std, OTHER]) {
      const here = mine.filter(c => (std.has(ctx.ckindOf(c)) ? ctx.ckindOf(c) : OTHER) === slot);
      const alike = here.filter(c => !nameAdds(cardBy.get(S(c.id)).name, noOrg ? '' : name, labelOf(slot))).length;   /* اسمان عامّان في النوع نفسه: يُذكران للتفريق */
      for (const c of here) {
        const cc = cardBy.get(S(c.id));
        councils.push(councilCell(cc, { slot, label: slot === OTHER ? cc.kind?.label || 'أخرى' : labelOf(slot), orgName: noOrg ? '' : name,
          stacked: alike > 1 && !nameAdds(cc.name, noOrg ? '' : name, labelOf(slot)), counts: counts.get(cc.id), linked: linkedByCouncil.get(cc.id), seePf }));
      }
      if (!here.length && slot !== OTHER && isOwner && !noOrg) councils.push({ slot, label: labelOf(slot), missing: true });
    }
    const portfolios = [], at = level.brandId ? { f_b: S(level.brandId) } : {};   /* ببراند: قائمة الكيان به، لا صفحة المحفظة كلها */
    if (pf) for (const kind of [...pstd, OTHER]) {
      const cols = pf.cols.filter(c => (pstd.has(c.id) ? c.id : OTHER) === kind);
      const cells = cols.map(c => pf.cells[id + '|' + c.id]).filter(Boolean);
      const mineP = ctx.portfolios.filter(p => p.org === id && (pstd.has(p.kind) ? p.kind : OTHER) === kind);
      if (!mineP.length && (kind === OTHER || noOrg)) continue;
      const sum = (f) => cells.reduce((a, x) => a + f(x), 0);
      portfolios.push({ kind, label: kind === OTHER ? 'أخرى' : cols[0]?.label || PORTFOLIO_KINDS.find(k => k.id === kind).label_ar,
        n: mineP.length, works: sum(x => x.n), late: sum(x => x.health.late), linked: new Set(cols.flatMap(c => [...(pf.sharedIds[id + '|' + c.id] || [])])).size,
        href: mineP.length === 1 && !level.brandId ? '#portfolio?pf=' + enc(mineP[0].id) : mineP.length ? noOrg ? '#councils?' + new URLSearchParams({ gv: 'pf', f_o: '', ...at, k: kind }) : orgHref(id, { ...at, tab: 'portfolios', k: kind }) : '' });
    }
    const outsideList = seePf ? outsideWorks(ctx, id, level) : [];
    const whole = !noOrg && !level.brandId;   /* البراندات والمشترك والمجالس المرتبطة للكيان كله: لا تُذكر بجوار أرقام براند واحد */
    const brands = whole ? card?.brands || [] : [];
    return { id: noOrg ? NO_ORG : id, name, noOrg, card: card || null, councils, portfolios,
      brands: brands.filter(b => b.own).length, linkedBrands: brands.filter(b => !b.own).length, shared: seePf && whole ? ctx.sharedByOrg.get(id)?.size || 0 : 0,
      associated: !whole || !(seePf || seeTree) ? 0 : associatedCouncils(ctx.full, id).length, outside: outsideList.length, outsideList };
  };

  const rows = entityCards.filter(e => e.id !== LENS_NO_ORG && !e.noOrg).map(e => row(S(e.id), e.name, e));
  if (!level.orgId) {
    const none = row(LENS_NO_ORG, NO_ORG_LABEL, null);
    const has = level.brandId ? none.outside || none.portfolios.some(p => p.works) : none.councils.length || none.portfolios.length || none.outside;   /* ببراند: كياناته وحدها، إلا إن كان له عمل بلا كيان */
    if (has) rows.push(none);
  }
  const seen = new Set(rows.flatMap(r => r.outsideList.map(w => w.id)));
  const shown = new Set(rows.map(r => (r.noOrg ? LENS_NO_ORG : r.id)));
  for (const p of ctx.portfolios) if (shown.has(p.org)) for (const w of ctx.worksByPf.get(p.id) || []) seen.add(w.id);
  const elsewhereList = seePf && !level.orgId ? countedRows(ctx).filter(w => !seen.has(S(w.id))).map(w => ctx.workOf(ctx.items.get(S(w.id)).t, w)) : [];
  return { rows, elsewhere: elsewhereList.length, elsewhereList };
}
