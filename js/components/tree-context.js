/**
 * components/tree-context.js (T4 «الشجرة»)
 * يجمع مدخلات الشجرة من مصادرها الواحدة: السياق (boardContext) لأعمال الصفحة المعدودة، وvisibleWorks لكل ما يُرى،
 * وcouncilCard للمقاعد، وverdictTally للعدّ، وvisibleLinks لروابط 🔗. النموذج: governance-forest-model.js. بلا DOM.
 */
import { buildForest, NONE } from '../governance-forest-model.js';
import { contextCards, visibleOrg } from './board-context.js';
import { visibleWorks, archivedIn, unarchivedScope } from '../visible-works.js';
import { applyLevel, TOP } from '../level-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { verdictFn, verdictTally, countedWork } from '../health-model.js';
import { visibleLinks, linksOn, targetName, targetCouncil, LINK_ROLES } from '../links-model.js';

const S = (v) => (v == null ? '' : String(v));
const isArch = (r) => !!r && !r.deleted_at && (!!r.archived_at || r.status === 'archived');

/**
 * treeOf(store, B, { access, archived }) → { forest, seats: Map, verdict, orgName(council), dimOf(row), linkText(n) }
 *  B: boardContext الصفحة؛ أعماله هي المعدودة، وما عداها من المرئي يُعرض باهتاً بسببه: 'done' | 'out' | 'archived'
 */
export function treeOf(store, B, { access = null, archived = false } = {}) {
  const full = store.full || {}, { level, seePf, ctx } = B;
  const orgById = new Map((full.orgs || []).map(o => [S(o.id), o])), councilById = new Map((full.councils || []).map(c => [S(c.id), c]));
  const counted = new Set(B.works.map(w => S(w.id)));
  let works = visibleWorks(full, access, { level, filter: false }), councils = B.councils, homeOf = (w) => resolveHome(w, full);
  let rows = store.orgsEnabled && !level.orgId ? ctx.rows : null;
  const dead = new Set();
  if (archived) {
    /* المؤرشف بنفسه أو بأبيه: موطنه من نسخة رُفعت أرشفة آبائه، والحي بموطنه كما هو */
    const raise = (list) => (list || []).map(r => (isArch(r) ? { ...r, archived_at: null, status: 'active' } : r));
    const up = { ...unarchivedScope(full), portfolios: raise(full.portfolios), concepts: raise(full.concepts) };
    const gone = archivedIn(full), seeC = typeof access?.canSeeCouncil === 'function' ? access.canSeeCouncil : () => true;
    const extra = seePf ? applyLevel(up, level).works.filter(w => !w.deleted_at && gone(w) && seeC(S(resolveHome(w, up).councilId))) : [];
    for (const w of extra) dead.add(w);
    works = [...works, ...extra];
    homeOf = (w) => resolveHome(w, dead.has(w) ? up : full);
    const have = new Set(councils.map(c => S(c.id)));
    councils = [...councils, ...applyLevel(up, level).councils.map(c => councilById.get(S(c.id))).filter(c => !have.has(S(c.id)) && (isArch(c) || isArch(orgById.get(S(c.org_id)))))];
    if (rows) {
      const old = (full.orgs || []).filter(o => isArch(o) && visibleOrg(store, o.id, access)).map(o => ({ id: S(o.id), name: o.name_ar || o.name || '', archived: true }));
      rows = [...rows.filter(r => r.id !== NONE), ...old, ...rows.filter(r => r.id === NONE)];
    }
  }
  const inRows = new Set((rows || []).map(r => r.id));
  const orgOf = (c) => (inRows.has(S(c?.org_id)) ? S(c.org_id) : NONE);
  const kindRank = new Map(ctx.ckinds.map((k, i) => [S(k.id), i]));
  /* روابط الأعمال التي يراها المستخدم؛ entries لا يعطي إلا ما كان مجلسه وهدفه وكيانهما ظاهرة حية */
  const links = [];
  if (seePf && linksOn(store)) {
    const see = new Set(visibleWorks(full, access, { level: TOP, filter: false }).filter(w => !level.brandId || S(w.brand_id) === S(level.brandId)).map(w => S(w.id)));
    for (const { link, target, row } of visibleLinks(full).entries()) {
      if (see.has(S(row.id))) links.push({ w: row, role: link.role, target: { kind: link.target_kind, id: S(link.target_id), pfId: target.pfId, councilId: target.councilId } });
    }
  }
  const verdict = verdictFn(store, B.today);
  const forest = buildForest(full, { rows, councils, orgOf, rankOf: (c) => kindRank.get(ctx.ckindOf(c)) ?? 99, works, counted: (w) => counted.has(S(w.id)),
    tallyOf: (list) => verdictTally(store, list, B.today), homeOf, links, archived, seePf, prune: !!level.brandId,
    orgOfLoose: (w) => orgOf(councilById.get(S(homeOf(w).councilId)) || { org_id: (full.brands || []).find(b => S(b.id) === S(w.brand_id))?.org_id }) });
  const seats = new Map(contextCards(store, B).all.map(c => [S(c.id), c.seats]));
  const orgNameOf = (councilId) => { const o = orgById.get(S(councilById.get(S(councilId))?.org_id)); return o && visibleOrg(store, o.id, access) ? o.name_ar || '' : ''; };
  return { forest, seats, verdict, orgNameOf,
    isLate: (w) => verdict(w) === 'late',
    dimOf: (n) => (counted.has(S(n.row.id)) ? '' : dead.has(n.row) ? 'archived' : countedWork(n.row) ? 'out' : 'done'),
    /* «🔗 يخدم: X» عند الموطن: كل هدف مرئي مرة، بدوره ومجلسه وكيانه */
    serves: (n) => { const seen = new Map();
      for (const l of n.serves || []) { const k = l.target.kind + ':' + l.target.id + '|' + l.role;
        if (!seen.has(k)) seen.set(k, { role: LINK_ROLES[l.role]?.ar || l.role, name: targetName(full, l.target.kind, l.target.id), org: orgNameOf(targetCouncil(full, l.target.kind, l.target.id)) }); }
      return [...seen.values()]; },
    /* كيان موطن العمل المرتبط (أو '' إن لم يكن ظاهراً) */
    homeOrg: (w) => orgNameOf(resolveHome(w, full).councilId),
    entityOf: (w) => S(w?.entity_id)
  };
}
