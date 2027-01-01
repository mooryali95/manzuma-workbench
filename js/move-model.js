/**
 * move-model.js (T4 «الشجرة»)
 * خطة النقل الواحدة: عمل إلى مفهوم، وعمل إلى محفظة، ومفهوم إلى محفظة (أو «غير مصنف»). نموذج نقي بلا DOM ولا كتابة.
 *  القاعدة: بعد النقل يكون الشيء حيث قالت المعاينة ومعه ما تحته، و«تراجع» واحد يعيد كل سجل تغيّر.
 *  • موطن العمل من resolveHome، وتجاوز المحفظة (portfolio_override_id) يسبق المفهوم؛ وكل عمل من نموذج الإضافة يحمله.
 *    فتبديل parent_id وحده لا ينقله. لذلك تُحاكى الخطة على نسخة من البيانات، ويُصحَّح تجاوز كل عمل لم يصل.
 *  • ما كان في محفظة أخرى بتجاوزه يبقى حيث هو (staying)، ولو كان موروثاً من أب انتقل فيُثبَّت.
 *  • كتابة العمل في الخادم تتبع مجلس مفهومه (wb_concept_council)، فالمنقول يأخذ مفهوماً في محفظته، والمفهوم يأخذ مجلسها.
 * التنفيذ والتراجع: move-actions.js.
 */
import { resolveHome } from './hierarchy-model.js';
import { defaultLineOf, flatWorkPlan } from './portfolio-model.js';
import { lifeOf } from './lifecycle-model.js';
import { nameText as nm, stripOrgSuffix, fixCouncilName } from './terms.js';
import { count } from './ar.js';

const S = (v) => (v == null ? '' : String(v));
const N = (v) => (v == null || v === '' ? null : v);
const TABLES = ['products', 'initiatives', 'projects'];
const TYPE = { products: 'product', initiatives: 'initiative', projects: 'project' };
const isArch = (r) => !!r && (!!r.archived_at || r.status === 'archived');
const find = (rows, id) => (rows || []).find(r => S(r.id) === S(id)) || null;
const nameOf = (r) => nm(r?.name_ar || r?.name || '');

export const UNCAT = 'uncat';

/* موطن كل عمل قبل الخطة أو بعدها؛ المؤرشف بموطنه لو استُعيد، فيلحق بمفهومه ولا يعود إلى المكان القديم */
function homer(full) {
  const raise = (rows) => (rows || []).map(r => (isArch(r) && !r.deleted_at ? { ...r, archived_at: null, status: 'active' } : r));
  let up = null;
  const lifted = () => (up ||= { ...full, ...Object.fromEntries(['portfolios', 'concepts', ...TABLES].map(t => [t, raise(full[t])])) });
  return (w) => resolveHome(w, isArch(w) ? lifted() : full);
}
const works = (full) => TABLES.flatMap(t => (full[t] || []).filter(r => !r.deleted_at && r.is_active !== false).map(r => ({ t, r })));

/* ترتيب دفعة [{ kind, id }] للنقل: المفاهيم، ثم كل عمل بعد ما هو تحته؛ فمن سبق أباه انفك عنه */
export function parentsFirst(full, list = []) {
  const byId = new Map(works(full).map(({ r }) => [S(r.id), r]));
  const depth = (x) => {
    if (x.kind === 'concept') return -1;
    let d = 0;
    for (let r = byId.get(S(x.id)), seen = new Set(); r && !seen.has(S(r.id)); d++) { seen.add(S(r.id)); r = byId.get(S(r.parent_item_id)) || byId.get(S(r.parent_id)); }
    return d;
  };
  return list.map((x, i) => ({ x, i, d: depth(x) })).sort((a, b) => a.d - b.d || a.i - b.i).map(o => o.x);
}

/* البيانات بعد الخطوات: نسخة، والأصل كما هو */
export function afterSteps(full, steps = []) {
  const out = { ...full };
  for (const s of steps) {
    out[s.table] = s.op === 'create' ? [...(out[s.table] || []), s.row] : (out[s.table] || []).map(r => (S(r.id) === S(s.id) ? { ...r, ...s.patch } : r));
  }
  return out;
}

/* المكان بأسمائه: { portfolioId, councilId, conceptId, label } */
export function placeOf(full, { portfolioId = null, councilId = null, conceptId = null } = {}) {
  const pf = find(full.portfolios, portfolioId), line = find(full.concepts, conceptId);
  const c = find(full.councils, pf?.council_id ?? councilId ?? line?.council_id), org = find(full.orgs, c?.org_id);
  const oName = org ? nameOf(org) : '', short = (r) => (r ? stripOrgSuffix(fixCouncilName(nameOf(r)), oName) : '');
  const concept = line && !line.is_default_line ? short(line) : '';
  return { portfolioId: pf ? S(pf.id) : null, councilId: c ? S(c.id) : null, conceptId: concept ? S(line.id) : null, pfName: pf ? nameOf(pf) : '',
    label: [oName, short(c), pf ? short(pf) : 'بلا محفظة', concept].filter(Boolean).join(' · ') };
}

/**
 * destinations(full, { kind: 'work'|'concept', id, to: 'portfolio'|'concept' }, canWrite) → [{ value, label }]
 *  الحي وحده في مجالس يكتب فيها المستخدم، بلا المكان الحالي ولا الخط الافتراضي المخفي. الأقرب أولاً: المجلس نفسه ثم الكيان.
 */
export function destinations(full, { kind, id, to = 'portfolio' }, canWrite = () => true) {
  const src = sourceOf(full, kind, id), life = lifeOf(full);
  if (!src) return [];
  const orgOf = (cid) => S(find(full.councils, cid)?.org_id), here = S(src.from.councilId);
  const out = [];
  const add = (row, cid, current) => {
    if (cid == null || !find(full.councils, cid) || !canWrite(S(cid)) || current) return;
    out.push({ value: S(row.id), rank: S(cid) === here ? 0 : orgOf(cid) === orgOf(here) ? 1 : 2,
      label: placeOf(full, to === 'portfolio' ? { portfolioId: row.id } : { portfolioId: row.portfolio_id, conceptId: row.id, councilId: row.council_id }).label });
  };
  if (to === 'portfolio') {
    for (const p of full.portfolios || []) if (p.is_active !== false && life.isLive('portfolios', p)) add(p, p.council_id, S(p.id) === S(src.from.portfolioId));
  } else {
    for (const c of full.concepts || []) {
      if (c.is_default_line || c.is_active === false || !life.isLive('concepts', c)) continue;
      const pf = find(full.portfolios, c.portfolio_id);
      add(c, pf?.council_id ?? c.council_id, S(c.id) === S(src.from.conceptId) && S(c.portfolio_id) === S(src.from.portfolioId));
    }
  }
  out.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, 'ar'));
  if (kind === 'concept' && src.row.portfolio_id != null) out.push({ value: UNCAT, label: 'غير مصنف (بلا محفظة، في مجلسه الحالي)' });
  return out.map(({ value, label }) => ({ value, label }));
}

function sourceOf(full, kind, id) {
  if (kind === 'concept') {
    const row = find(full.concepts, id), pf = row && find(full.portfolios, row.portfolio_id);
    return row && { table: 'concepts', row, from: { portfolioId: pf ? S(pf.id) : null, councilId: N(S(pf?.council_id ?? row.council_id)), conceptId: S(row.id) } };
  }
  const x = works(full).find(w => S(w.r.id) === S(id));
  return x && { table: x.t, row: x.r, from: homer(full)(x.r) };
}

/**
 * movePlan(full, { kind, id, to: 'portfolio'|'concept', dest }, { makeId, keep }) →
 *  { steps: [{ op:'update', table, id, patch, before } | { op:'create', table, id, row }], moving: [{ id, type, name }], staying: [{ id, name, pfName }], from, dest, same }
 *  keep: معرّفات أعمال طلب المستخدم بقاءها: لا تتبع أباها، فتُثبَّت في محفظتها ومعها ما تحتها (staying)
 *  moving: ما ينتقل مع الشيء (بلا الشيء نفسه) · staying: ما يبقى لأن محفظته غير محفظة الشيء · dest: UNCAT ← بلا محفظة
 */
export function movePlan(full, { kind, id, to = 'portfolio', dest }, { makeId = () => 'cn_' + Date.now().toString(36), keep = [] } = {}) {
  const src = sourceOf(full, kind, id);
  if (!src) throw new Error('العنصر غير موجود. أعد تحميل الصفحة');
  const home0 = homer(full), all = works(full), homes = new Map(all.map(x => [S(x.r.id), home0(x.r)])), byId = new Map(all.map(x => [S(x.r.id), x]));
  const oldPf = S(src.from.portfolioId);

  /* الوجهة */
  const toLine = to === 'concept' ? find(full.concepts, dest) : null;
  if (to === 'concept' && !toLine) throw new Error('المفهوم المختار لم يعد موجوداً');
  const pf = to === 'concept' ? find(full.portfolios, toLine.portfolio_id) : dest === UNCAT ? null : find(full.portfolios, dest);
  if (to === 'portfolio' && dest !== UNCAT && !pf) throw new Error('المحفظة المختارة لم تعد موجودة');
  const newPf = pf ? S(pf.id) : '', council = pf?.council_id ?? toLine?.council_id ?? src.from.councilId;

  const patches = new Map(), create = [];   /* `${table}|${id}` ← الحقول الجديدة */
  const set = (table, row, patch) => { const k = table + '|' + S(row.id), p = { ...patches.get(k)?.patch, ...patch }; patches.set(k, { table, row, patch: p }); };
  const steps = () => [...create, ...[...patches.values()].map(({ table, row, patch }) => {
    const p = Object.fromEntries(Object.entries(patch).filter(([k, v]) => S(row[k]) !== S(v)));
    return { op: 'update', table, id: row.id, patch: p, before: Object.fromEntries(Object.keys(p).map(k => [k, N(row[k])])) };
  }).filter(s => Object.keys(s.patch).length)];

  /* العائلة: ما في المفهوم، وما تحت العمل بأي شكل من الربط */
  const kids = new Map();
  for (const x of all) for (const p of new Set([S(x.r.parent_item_id), S(x.r.parent_id)])) if (p && byId.has(p) && p !== S(x.r.id)) (kids.get(p) || kids.set(p, []).get(p)).push(x);
  const family = new Map(kind === 'concept' ? all.filter(x => S(homes.get(S(x.r.id)).conceptId) === S(id)).map(x => [S(x.r.id), x]) : [[S(id), byId.get(S(id))]]);
  for (const k of family.keys()) for (const x of kids.get(k) || []) if (!family.has(S(x.r.id))) family.set(S(x.r.id), x);   /* الخريطة تنمو أثناء المرور */
  /* ينتقل ما كان مع الشيء في محفظته: في العمل بسلسلة آبائه (ما تحت باقٍ يبقى معه)، وفي المفهوم كل ما فيه */
  const goes = new Set(kind === 'work' ? [S(id)] : []), stays = new Set([...keep].map(S));
  for (const [k, { r }] of family) if (!stays.has(k) && S(homes.get(k).portfolioId) === oldPf && (kind === 'concept' || goes.has(S(r.parent_item_id)) || goes.has(S(r.parent_id)))) goes.add(k);

  let line = kind === 'concept' ? src.row.id : toLine?.id;
  if (kind === 'concept') set('concepts', src.row, { portfolio_id: pf ? pf.id : null, council_id: N(council) });
  else if (!toLine) {
    /* عمل إلى محفظة: مفهومه إن كان فيها، وإلا خطها الافتراضي (يُنشأ إن غاب، كنموذج الإضافة) */
    const cur = find(full.concepts, src.from.conceptId);
    if (cur && S(cur.portfolio_id) === newPf) line = cur.id;
    else {
      const d = defaultLineOf(full, pf.id), fp = d ? null : flatWorkPlan(full, { portfolioId: pf.id, councilId: pf.council_id ?? null }, makeId);
      if (fp?.createLine) create.push({ op: 'create', table: 'concepts', id: fp.createLine.id, row: fp.createLine });
      line = d ? d.id : fp.patch.parent_id;
    }
  }
  for (const k of goes) {
    const { t, r } = family.get(k), patch = {}, h = homes.get(k);
    /* الشكل القديم (parent_id يشير إلى منتج منقول معه) يبقى كما هو */
    if (S(r.parent_id) !== S(line) && !(goes.has(S(r.parent_id)) && k !== S(id)) && (kind === 'work' || S(h.conceptId) !== S(line))) patch.parent_id = line;
    if (N(r.portfolio_override_id) != null && S(r.portfolio_override_id) !== newPf) patch.portfolio_override_id = pf ? pf.id : null;
    /* نُقل وحده: يُفك عن أبيه إلا إن كان الأب في الوجهة نفسها */
    const up = byId.get(S(r.parent_item_id));
    if (up && !goes.has(S(r.parent_item_id)) && k === S(id)) {
      const uh = homes.get(S(up.r.id));
      if (!(S(uh.portfolioId) === newPf && (!toLine || S(uh.conceptId) === S(line)))) patch.parent_item_id = null;
    }
    set(t, r, patch);
  }
  if (kind === 'concept' && S(council) !== S(src.from.councilId)) {
    for (const f of full.formations || []) if (S(f.concept_id) === S(id) && !f.deleted_at && f.council_id != null) set('formations', f, { council_id: council });
  }

  /* المحاكاة: كل منقول وصل، وكل باقٍ في محفظته؛ وما خالف يُصحَّح بتجاوزه */
  for (let pass = 0; pass < 3; pass++) {
    const next = afterSteps(full, steps()), at = homer(next);
    let ok = true;
    for (const [k, { t, r }] of family) {
      const now = S(at(find(next[t], k)).portfolioId), want = goes.has(k) ? newPf : S(homes.get(k).portfolioId);
      if (now === want) continue;
      ok = false;
      set(t, r, want ? { portfolio_override_id: want } : { portfolio_override_id: null, parent_item_id: null, ...(r.portfolio_id != null ? { portfolio_id: null } : {}) });
    }
    if (ok) break;
  }
  const list = (go) => [...family].filter(([k, x]) => k !== S(id) && !isArch(x.r) && goes.has(k) === go).map(([k, x]) => ({ id: k, type: TYPE[x.t], name: nameOf(x.r), pfName: placeOf(full, homes.get(k)).pfName }));
  const st = steps();
  return { steps: st, name: nameOf(src.row), moving: list(true), staying: list(false), from: placeOf(full, src.from),
    dest: { ...placeOf(full, { portfolioId: pf?.id, conceptId: kind === 'concept' ? id : toLine?.id, councilId: council }), councilId: N(S(council)) }, same: !st.length };
}

/** followersOf(full, ids, dest, keep) → [{ id, type, name, with }]: ما يتبع الأعمال المختارة ولم يُختر بنفسه، و with أقرب مختار فوقه. للمعاينة قبل النقل */
export function followersOf(full, ids, dest, keep = []) {
  const seen = new Set(ids.map(S)), out = [];
  for (const { id } of parentsFirst(full, ids.map(id => ({ kind: 'work', id }))).reverse()) {
    for (const x of movePlan(full, { kind: 'work', id, dest }, { keep }).moving) if (!seen.has(x.id)) { seen.add(x.id); out.push({ ...x, with: S(id) }); }
  }
  return out;
}
export const quoted = (list) => list.map(x => `«${x.name}»`).join('، ');

/* «3 مشاريع · منتجان» لما ينتقل معه */
export function movingText(list = []) {
  const n = (t) => list.filter(x => x.type === t).length;
  return ['product', 'initiative', 'project'].filter(t => n(t)).map(t => count(n(t), t)).join(' · ');
}
