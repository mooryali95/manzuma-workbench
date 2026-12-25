/**
 * governance-forest-model.js (T4 «الشجرة»)
 * منظومة قيمة ← كيان ← مجلس ← محفظة ← مفهوم ← منتج ← عمل، شجرة واحدة لصفحة «الكيانات» وصفحة الكيان.
 * نموذج نقي: فرع كل مجلس من branchOf نفسه (governance-tree-model)، والعدّ من دالة تُمرَّر (verdictTally) فلا تعريف ثانٍ لرقم.
 *  • مجموع أبناء كل عقدة + هي (إن كانت عملاً معدوداً) = رقمها، في كل مستوى.
 *  • كل عمل مرئي في موضع واحد: ما لا مجلس له يُسرد في «بلا مجلس» آخر كيانه (أو آخر «بلا كيان»)، ولا يسقط بصمت.
 *  • المرتبط (🔗) يظهر في مكان خدمته عقدةً بلا عدّ (type 'linked').
 */
import { branchOf, walk } from './governance-tree-model.js';
import { resolveHome } from './hierarchy-model.js';
import { normalizeAr } from './tasks-match.js';

const S = (v) => (v == null ? '' : String(v));
export const NONE = '_none';
export const WORK_TYPES = new Set(['product', 'initiative', 'project']);
export const isWorkNode = (n) => WORK_TYPES.has(n.type);
const TABLE_TYPE = { products: 'product', initiatives: 'initiative', projects: 'project' };
const ZERO = () => ({ n: 0, late: 0, at_risk: 0, on_track: 0, noplan: 0, paused: 0 });
const nameOf = (r) => r?.name_ar || r?.name || '';

/* مفتاح العقدة من «at=<نوع>:<معرّف>» وعكسه؛ وat=none (روابط «بلا كيان» القديمة) */
const PREFIX = { org: 'o', council: 'cn', portfolio: 'pf', concept: 'c', product: 'w', initiative: 'w', project: 'w', item: 'w', work: 'w' };
export function keyOfAt(at = '') {
  const s = S(at);
  if (s === 'none') return 'o:' + NONE;
  const i = s.indexOf(':'), p = PREFIX[s.slice(0, i)];
  return i > 0 && p && s.slice(i + 1) ? `${p}:${s.slice(i + 1)}` : '';
}
const AT_TYPE = { o: 'org', cn: 'council', pf: 'portfolio', c: 'concept', w: 'item' };
export function atOfKey(key = '') {
  const s = S(key), i = s.indexOf(':'), t = AT_TYPE[s.slice(0, i)];
  return s === 'o:' + NONE ? 'none' : t ? `${t}:${s.slice(i + 1)}` : '';
}
/**
 * buildForest(full, o) → { roots, nodes: Map, count, places }
 *  rows: [{ id, name, archived? }] الكيانات بترتيب العرض، و{ id: '_none' } «بلا كيان» آخرها؛ null ← الجذور مجالس (صفحة الكيان، أو منصة بلا كيانات)
 *  councils: مجالس الصفحة · orgOf(c) ← معرّف صفه · rankOf(c) ← ترتيب نوعه
 *  works: صفوف خام لكل عمل يُعرض · counted(w) ← هل يُعدّ · tallyOf(rows) ← verdictTally
 *  homeOf(w) ← موطنه · orgOfLoose(w) ← صف العمل بلا مجلس · links: [{ w, target:{ kind, id, pfId, councilId }, role }]
 *  prune: مستوى البراند يُسقط الأماكن بلا أعمال
 *  under على العقدة: تحت مكان مؤرشف (وهو على العمل المؤرشف من dead) ← للقراءة وحدها
 */
export function buildForest(full = {}, { rows = null, councils = [], orgOf = () => '', rankOf = () => 0, works = [], counted = () => true, tallyOf,
  homeOf = (w) => resolveHome(w, full), orgOfLoose = () => NONE, links = [], archived = false, dead = new Set(), prune = false } = {}) {
  const homes = new Map(), home = (w) => homes.get(w) || homes.set(w, homeOf(w)).get(w);
  const here = new Set(councils.map(c => S(c.id))), byCouncil = new Map(), loose = [];
  for (const w of works) {
    const c = S(home(w).councilId);
    if (here.has(c)) (byCouncil.get(c) || byCouncil.set(c, []).get(c)).push(w); else loose.push(w);
  }
  const cnode = (c) => {
    const id = S(c.id), dead = !!(c.archived_at || c.status === 'archived');
    const groups = branchOf(full, id, byCouncil.get(id) || [], { homeOf: home, archived }).groups;
    for (const g of groups) if (g.type === 'direct') g.key = 'direct:' + id;
    return { key: 'cn:' + id, type: 'council', id, name: nameOf(c), row: c, ...(dead ? { archived: true } : {}), children: groups };
  };
  const inOrder = councils.map((c, i) => [c, rankOf(c), c.sort_order ?? 0, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map(x => cnode(x[0]));
  const nocouncil = (id, list) => {   /* «بلا مجلس»: كل عمل كما هو بلا أب، فلا يضيع */
    const typeOf = new Map();
    for (const t of Object.keys(TABLE_TYPE)) for (const r of full[t] || []) typeOf.set(r, TABLE_TYPE[t]);
    return { key: 'nc:' + id, type: 'nocouncil', id, name: 'بلا مجلس', row: null,
      children: list.map(w => ({ key: 'w:' + S(w.id), type: typeOf.get(w) || 'project', id: S(w.id), name: nameOf(w), row: w, home: home(w), children: [] })) };
  };
  let roots = inOrder;
  if (rows) {
    const orgRow = new Map((full.orgs || []).map(o => [S(o.id), o]));
    const list = rows.map(r => ({ key: 'o:' + r.id, type: 'org', id: S(r.id), name: r.name, row: orgRow.get(S(r.id)) || null, ...(r.archived ? { archived: true } : {}), children: [] }));
    const byId = new Map(list.map(r => [r.id, r]));
    const none = () => byId.get(NONE) || (() => { const r = { key: 'o:' + NONE, type: 'org', id: NONE, name: 'بلا كيان', row: null, children: [] }; byId.set(NONE, r); list.push(r); return r; })();
    for (const n of inOrder) (byId.get(S(orgOf(n.row))) || none()).children.push(n);
    const per = new Map();
    for (const w of loose) { const at = byId.get(S(orgOfLoose(w))) || none(); (per.get(at) || per.set(at, []).get(at)).push(w); }
    for (const [at, ws] of per) at.children.push(nocouncil(at.id, ws));
    roots = list;
  } else if (loose.length) roots = [...inOrder, nocouncil('', loose)];

  const nodes = new Map();
  const index = (list, parent, level) => { for (const n of list) { n.parent = parent; n.level = level; if (parent?.archived || parent?.under || dead.has(n.row)) n.under = true; nodes.set(n.key, n); index(n.children, n, level + 1); } };
  index(roots, null, 1);

  /* 🔗 في مكان الخدمة: تحت المفهوم المستهدف، وإلا محفظته، وإلا «على المجلس مباشرة»؛ وما موطنه في المكان نفسه لا يُكرَّر */
  const serves = new Map();
  for (const l of links) {
    const id = S(l.w.id), t = l.target;
    (serves.get(id) || serves.set(id, []).get(id)).push(l);
    let at = (t.kind === 'concept' && nodes.get('c:' + S(t.id))) || (t.pfId && nodes.get('pf:' + S(t.pfId))) || null;
    if (!at) {
      const c = nodes.get('cn:' + S(t.councilId));
      if (!c || S(home(l.w).councilId) === c.id) continue;
      at = nodes.get('direct:' + c.id);
      if (!at) { at = { key: 'direct:' + c.id, type: 'direct', id: c.id, name: 'على المجلس مباشرة', row: null, children: [], parent: c, level: c.level + 1 }; c.children.push(at); nodes.set(at.key, at); }
    }
    let up = nodes.get('w:' + id);
    while (up && up !== at) up = up.parent;
    if (up) continue;
    const key = `l:${at.key}:${id}`, prev = nodes.get(key);
    if (prev) { if (!prev.roles.includes(l.role)) prev.roles.push(l.role); continue; }
    const n = { key, type: 'linked', id, name: nameOf(l.w), row: l.w, roles: [l.role], children: [], parent: at, level: at.level + 1 };
    at.children.push(n); nodes.set(key, n);
  }
  for (const [id, list] of serves) { const n = nodes.get('w:' + id); if (n) n.serves = list; }

  /* العدّ من الأوراق إلى الجذر: verdictTally لكل عمل معدود، ثم الجمع */
  const sum = (n) => {
    const t = ZERO();
    n.works = isWorkNode(n) ? 1 : 0;   /* كل ما يُعرض، معدوداً أو باهتاً */
    if (n.works && counted(n.row)) { n.own = tallyOf([n.row]); for (const k in t) t[k] += n.own[k] || 0; }
    for (const c of n.children) { const x = sum(c); n.works += c.works; for (const k in t) t[k] += x[k]; }
    return (n.tally = t);
  };
  const total = ZERO();
  for (const r of roots) { const x = sum(r); for (const k in total) total[k] += x[k]; }
  if (prune) {
    const cut = (list, parent) => list.filter(n => { n.children = cut(n.children); const ok = isWorkNode(n) || n.type === 'linked' || n.works > 0 || n.children.length > 0; if (!ok) nodes.delete(n.key); return ok; });
    roots = cut(roots);
  }
  return { roots, nodes, tally: total };
}

/* آباء عقدة من الأقرب إلى الجذر */
export function* above(n) { for (let p = n?.parent; p; p = p.parent) yield p; }

const SETS = ['c', 'pf', 'e', 'v'];
/* هل في الشجرة تصفية محلية؟ (وليست فترة أو وسماً أو مستوى: تلك تغيّر العدّ نفسه) */
export const isNarrowed = (f = {}) => !!(f.q || f.late || SETS.some(k => f[k]?.length));

/**
 * narrow(forest, f, tests) → { keep: Set|null, hits: Set, open: Set, works }
 *  f: { q, late, c, pf, e, v } (النوع والحالة وسما سياق، لا هنا؛ وv أحكام من رابط قديم فيه «بلا خطة») · tests: { label(n) اسم العقدة المعروض · verdict(row) · entity(row) جهة العمل }
 *  keep: ما يبقى بآبائه (null = الكل) · hits: ما طابق اسمه البحث · open: آباء المطابق (تُفتح) · works: الأعمال المعدودة المطابقة
 */
export function narrow(forest, f = {}, { label = (n) => n.name, verdict = () => '', entity = () => '' } = {}) {
  const hits = new Set(), open = new Set();
  if (!isNarrowed(f)) return { keep: null, hits, open, works: forest.tally.n };
  const q = normalizeAr(f.q), keep = new Set(), has = (k, v) => !f[k]?.length || f[k].map(S).includes(S(v));
  const byWork = !!(f.late || f.e?.length || f.v?.length), wanted = (w) => { const v = verdict(w); return (!f.late || v === 'late') && has('v', v); };
  let works = 0;
  /* الجهة على العمل أو على أي عمل فوقه (منتجه مثلاً)، كمطابقة الفلتر في بقية الصفحات (filters.js: matchItem) */
  const visit = (n, inC, inP, inQ, inE) => {
    inE ||= isWorkNode(n) && has('e', entity(n.row));
    inC ||= n.type === 'council' && has('c', n.id);
    inP ||= n.type === 'portfolio' && has('pf', n.id);
    const hit = !!q && normalizeAr(label(n)).includes(q);
    inQ ||= hit;
    let ok = inC && inP && inQ;
    if (byWork) ok &&= isWorkNode(n) && (!(f.late || f.v?.length) || (!!n.own && wanted(n.row))) && inE;
    if (ok && n.own) works++;
    let kids = false;
    for (const c of n.children) if (visit(c, inC, inP, inQ, inE)) kids = true;
    if (!ok && !kids) return false;
    keep.add(n.key);
    if (hit && (ok || kids)) hits.add(n.key);
    if (ok && (byWork || hit || (!q && (n.type === 'council' || n.type === 'portfolio') && (f.c?.length || f.pf?.length)))) for (const p of above(n)) open.add(p.key);
    return true;
  };
  for (const r of forest.roots) visit(r, !f.c?.length, !f.pf?.length, !q, !f.e?.length);
  return { keep, hits, open, works };
}

/**
 * emptyPlaces(forest, keep, within) → { hide: Set, count }: ما لا عمل معدوداً تحته حين يحصر السياق (مجلس، نوع، حالة…).
 *  count: الأماكن وحدها (كيان ومجلس ومحفظة ومفهوم). keep: مفاتيح تبقى بآبائها (نتيجة بحث، أو صف وصل إليه المستخدم).
 *  within: ما أبقاه narrow (null = الكل)؛ فلا يُعدّ مخفياً ما أسقطه البحث أو الفلتر نفسه.
 */
const PLACE = new Set(['org', 'council', 'portfolio', 'concept']);
export function emptyPlaces(forest, keep = [], within = null) {
  const hide = new Set(), stay = new Set();
  for (const k of keep) { const n = forest.nodes.get(k); if (n) { stay.add(n.key); for (const p of above(n)) stay.add(p.key); } }
  let count = 0;
  const visit = (n, gone) => {
    gone ||= !isWorkNode(n) && n.type !== 'linked' && !n.tally.n;
    if (gone && !stay.has(n.key) && (!within || within.has(n.key))) { hide.add(n.key); if (PLACE.has(n.type)) count++; }
    for (const c of n.children) visit(c, gone);
  };
  for (const r of forest.roots) visit(r, false);
  return { hide, count };
}

/**
 * brandSpread(forest) → Map براند ← { keys, councils }: مواضع كل براند وكم مجلساً تتوزع فيه («◆» وعدد انتشاره).
 */
export function brandSpread(forest) {
  const out = new Map();
  for (const n of walk(forest.roots)) {
    if (!isWorkNode(n) || !n.row?.brand_id) continue;
    const b = S(n.row.brand_id), x = out.get(b) || out.set(b, { keys: new Set(), councils: new Set() }).get(b);
    x.keys.add(n.key);
    for (const p of above(n)) if (p.type === 'council') x.councils.add(p.id);
  }
  return out;
}
