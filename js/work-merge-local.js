/**
 * work-merge-local.js (v6_120 «وحّد»): مرآة دوال القاعدة في الوضع المحلي (التجربة والفحص): الحال، والمعاينة، والتوحيد، والتراجع، و«ليسا واحداً».
 * دوال على حالة التخزين s بلا قراءة ولا كتابة. القاعدة هي المرجع، وtests/sql/unify.mjs يقارن المرآة بها. الأقفال وحدها لا تُكرر هنا.
 * مفتاح الفحص: localStorage['mw-local-unify'] = '0' كأن v6_120 لم يُطبَّق.
 */
import { followTasks } from './data/local-sharing.js';
import { invalidateHome, resolveHome } from './hierarchy-model.js';
import { inPlan } from './council-board-model.js';
import { STATUS_LABEL, isOwnArchived, ownStatus } from './lifecycle-model.js';
import { FIELD_LABEL as L } from './work-merge-model.js';
import { ORBIT } from './orbit-config.js';
import { responsibleOf } from './responsible.js';
import { localHeadOn } from './cards-local.js';

const S = (v) => (v == null ? '' : String(v)), nn = (v) => (v === undefined || v === '' ? null : v);
const same = (a, b) => a != null && b != null && S(a) === S(b), eq = (a, b) => JSON.stringify(nn(a)) === JSON.stringify(nn(b));
const has = (v) => v != null && S(v).trim() !== '';
export const localUnifyOn = localHeadOn;
const deny = (msg, hint = null, code = 'P0001') => { throw Object.assign(new Error(msg), { code, hint }); };
const BUCKET = { منتج: 'products', مبادرة: 'initiatives', مشروع: 'projects' }, TYPE = { products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' };
const CLIENT = { prospect: 'محتمل', contracted: 'متعاقد' }, TYPE_OF = { prospect: 'مبادرة', contracted: 'مشروع' };
const TABLES = Object.keys(TYPE), works = (s) => TABLES.flatMap(t => s[t] || []), work = (s, id) => works(s).find(r => same(r.id, id)) || null;
const typeOf = (s, r) => TYPE[TABLES.find(t => (s[t] || []).includes(r))] || r.entity_type;
const runs = (s) => (s._unify ??= []), rowsOf = (s, t) => (t === 'items' ? works(s) : (s[t] ??= []));
const q = (v) => `«${S(v)}»`, by = (k) => (a, b) => (S(a[k]) < S(b[k]) ? -1 : 1), dot = (...a) => a.filter(Boolean).join(' · ');
const name = (rows, id, k = 'name_ar') => { const r = (rows || []).find(x => same(x.id, id)); return r ? S(r[k] ?? r.name) : S(id); };
const active = (r) => !!r && !r.deleted_at && r.is_active !== false, live = (r) => active(r) && !isOwnArchived(r);

/* ─── الخطة: واحدة للمعاينة والتوحيد. كل ما يُقارن وكل معرّف سينتقل داخلها، فختمها يكشف أي تغيير ─── */
function planOf(s, from, into, opts, c) {
  const o = { brand: opts?.brand === true, phases: opts?.phases === true }, A = work(s, from), B = work(s, into), stop = [];
  const side = (r, id) => (r ? { id: S(r.id), name: r.name, type: typeOf(s, r), place: place(s, r) } : { id: S(id), name: '', type: '', place: '' });
  const view = { from: side(A, from), into: { ...side(B, into), card: !!B?.card_type }, stop, ask: [], fill: [], stay: [], move: [], phases: { n: 0, names: [], ask: false }, brand: null, warn: [], access: 0 };
  const plan = { view, opts: o, ids: {}, set: {}, vals: [A && { ...A }, B && { ...B }] };
  if (!active(A) || !active(B) || same(from, into)) { stop.push('أحد العملين لم يعد موجوداً. حدّث الصفحة'); return plan; }
  for (const r of [A, B]) if (r.unified_into != null) stop.push(`وُحّد ${q(r.name)} من قبل`);
  if (stop.length) return plan;
  if (isOwnArchived(B)) stop.push(`${q(B.name)} مؤرشف. استرجعه أولاً`);
  if (!planned(B)) stop.push(`${q(B.name)} ليس من أعمال الخطة`);
  if (planned(A)) stop.push(`${q(A.name)} من أعمال الخطة، فلا يُوحَّد في غيره`);
  const was = works(s).find(r => same(r.unified_into, from));
  if (was) stop.push(`وُحّد فيه ${q(was.name)} من قبل. تراجع عن ذلك أولاً`);
  if (A.graduated_to_org_id != null || (s.orgs || []).some(x => same(x.born_from_item_id, from))) stop.push(`تخرّج ${q(A.name)} إلى كيان، فلا يُوحَّد`);
  for (const x of new Set([A, B].map(r => (s.concepts || []).find(k => same(k.id, r.parent_id) && k.deleted_at)))) if (x) stop.push(`مفهوم ${q(x.name)} في المحذوفات. استعده أو انقل العمل أولاً`);
  const fin = (id) => finance(s, id), fA = fin(from), fB = fin(into);
  if (fA.has && fB.has) stop.push('للعملين بيانات مالية. أبقها في واحد منهما، ثم وحّدهما');
  for (const r of [A, B]) if ((s.proposals || []).some(p => p.status === 'pending' && same(p.record_id, r.id))) stop.push(`على ${q(r.name)} مقترح تعديل ينتظر اعتمادك. احسمه أولاً`);

  /* أعمدة العمل: القيمتان مختلفتان ← سؤال · القديم وحده فيه قيمة ← تكمل */
  const set = plan.set, fill = (key, value, cols) => { view.fill.push({ key, label: L[key], value: S(value) }); set[key] = cols; };
  const field = (key, a, b, cols, say = S, note = null) => {
    if (!has(a) || eq(a, b)) return;
    if (!has(b)) return fill(key, say(a), cols);
    view.ask.push({ key, label: L[key], old: say(a), plan: say(b), ...(note ? { note } : {}) }); set[key] = cols;
  };
  const pick = (...ks) => Object.fromEntries(ks.map(k => [k, A[k] ?? null]));
  field('name', A.name, B.name, pick('name')); field('description', A.description, B.description, pick('description'));
  const rA = responsibleOf(s, A), rB = responsibleOf(s, B);
  if (rA && !(rB && (rA.id && rB.id ? rA.id === rB.id : rA.name === rB.name))) {
    const cols = { responsible_id: rA.id, orbit_owner: rA.name, owner: rA.name };
    if (rB) { view.ask.push({ key: 'responsible', label: L.responsible, old: rA.name, plan: rB.name }); set.responsible = cols; } else fill('responsible', rA.name, cols);
  }
  field('entity', A.entity_id, B.entity_id, pick('entity_id'), (v) => name(s.entities, v));
  const cl = (r) => dot(CLIENT[r.client_status] || 'بلا حالة', typeOf(s, r)), prod = [A, B].some(r => typeOf(s, r) === 'منتج');
  if (has(A.client_status) && !prod && !eq(A.client_status, B.client_status)) {
    view.ask.push({ key: 'client', label: L.client, old: dot(CLIENT[A.client_status], TYPE_OF[A.client_status]), plan: cl(B), note: 'النوع يتبع الحالة: «متعاقد» مشروع، و«محتمل» مبادرة' }); set.client = pick('client_status', 'contracted_at', 'contracted_by');
  }
  field('stage', A.orbit_stage, B.orbit_stage, pick('orbit_stage', 'orbit_stage_at'), (v) => S((s.orbit_stages || []).find(x => x.key === v)?.label || v));
  field('decision', A.orbit_decision, B.orbit_decision, pick('orbit_decision', 'orbit_decision_at'));
  field('bot', A.linked_bot_entity_id, B.linked_bot_entity_id, pick('linked_bot_entity_id'));
  field('planner', A.planner_project_id, B.planner_project_id, pick('planner_project_id'));
  const follow = has(A.follow_council_id) && !eq(A.follow_council_id, B.follow_council_id) ? `يتابعه ${q(name(s.councils, A.follow_council_id))}، فتظهر مهامه التي تتبع العمل لأعضائه` : null;
  field('follow', A.follow_council_id, B.follow_council_id, { ...pick('follow_council_id'), follow_prev_id: null }, (v) => name(s.councils, v), follow);
  if (follow && !has(B.follow_council_id)) view.warn.push(follow);
  const more = (k) => (A[k] || []).filter(x => !(B[k] || []).some(y => same(x, y)));
  if (more('tags').length) fill('tags', more('tags').join('، '), { tags: [...(B.tags || []), ...more('tags')] });
  const team = more('team_ids').filter(x => !same(x, rB ? B.responsible_id : rA?.id));
  if (team.length) fill('team', team.map(x => name(s.individuals, x)).join('، '), { team_ids: team });
  if (has(A.ref_code) && !has(B.ref_code)) fill('ref_code', A.ref_code, pick('ref_code', 'ref_code_batch'));
  if (has(A.workshop_id) && !has(B.workshop_id)) fill('workshop', name(s.workshops, A.workshop_id, 'title'), pick('workshop_id'));

  /* البراند */
  const Ab = (s.brands || []).find(b => same(b.id, A.brand_id)), Bb = (s.brands || []).find(b => same(b.id, B.brand_id));
  const brandWorks = (id) => works(s).filter(r => same(r.brand_id, id) && !same(r.id, from)).sort(by('id'));
  if (Ab && !has(B.brand_id) && live(Ab)) fill('brand', Ab.name, pick('brand_id'));
  if (Ab && Bb && !same(Ab.id, Bb.id)) {
    const mine = brandWorks(Ab.id), theirs = brandWorks(Bb.id), card = mine.find(r => r.card_type === 'brand' && active(r)), old = (s.brands || []).find(b => same(b.unified_into, Ab.id));
    const clash = mine.filter(r => r.is_active !== false && r.entity_id != null).map(r => [r, theirs.find(x => x.is_active !== false && same(x.entity_id, r.entity_id))]).find(x => x[1]);
    const why = !live(Ab) ? `براند ${q(Ab.name)} غير نشط` : !live(Bb) ? `براند ${q(Bb.name)} غير نشط` : old ? `وُحّد فيه ${q(old.name)} من قبل. تراجع عن ذلك أولاً`
      : card ? `للبراند ${q(Ab.name)} بطاقة أخرى في الخطة` : clash ? `في البراندين عملان للجهة نفسها: ${q(clash[0].name)} و${q(clash[1].name)}. وحّدهما أولاً` : null;
    const b = view.brand = { old: Ab.name, plan: Bb.name, ok: !why, why, works: mine.filter(r => !r.deleted_at).length, ask: [], fill: [] };
    if (o.brand && why) stop.push(why);
    if (o.brand && !why) {
      plan.brand = { a: S(Ab.id), b: S(Bb.id) }; plan.vals.push({ ...Ab }, { ...Bb });
      for (const [key, col, say = S] of [['brand_name', 'name'], ['brand_owner', 'owner_individual_id', (v) => name(s.individuals, v)], ['brand_vision', 'vision'], ['brand_audience', 'audience'], ['brand_promise', 'promise'], ['brand_planner', 'planner_project_id']]) {
        if (!has(Ab[col]) || eq(Ab[col], Bb[col])) continue;
        if (has(Bb[col])) b.ask.push({ key, label: L[key], old: say(Ab[col]), plan: say(Bb[col]) }); else b.fill.push({ key, label: L[key], value: say(Ab[col]) });
        set[key] = { [col]: Ab[col] };
      }
      const rel = (id) => (s.brand_orgs || []).filter(r => same(r.brand_id, id) && !r.deleted_at).sort(by('org_id')), kind = (v) => (v == null ? 'بلا نوع' : S((s.brand_relation_kinds || []).find(k => same(k.id, v))?.label_ar || v));
      plan.rel = {};
      for (const r of rel(Ab.id)) { const t = rel(Bb.id).find(x => same(x.org_id, r.org_id)); if (t && !eq(t.relation_kind, r.relation_kind)) { const key = 'rel:' + S(r.org_id); b.ask.push({ key, label: `علاقة البراند بـ${q(name(s.orgs, r.org_id))}`, old: kind(r.relation_kind), plan: kind(t.relation_kind) }); plan.rel[key] = [S(t.id), r.relation_kind ?? null]; } }
      const ids = (rows) => rows.map(r => S(r.id)).sort();
      plan.ids.works = ids(mine); plan.ids.councils = ids((s.councils || []).filter(r => same(r.brand_id, Ab.id)));
      plan.ids.brand_orgs = ids((s.brand_orgs || []).filter(r => same(r.brand_id, Ab.id) && (r.deleted_at || !rel(Bb.id).some(x => same(x.org_id, r.org_id)))));
      plan.ids.brand_orgs_gone = ids(rel(Ab.id).filter(r => rel(Bb.id).some(x => same(x.org_id, r.org_id))));
      plan.ids.brand_stages = ids((s.brand_stages || []).filter(r => same(r.brand_id, Ab.id)));
      plan.ids.brand_tasks = ids((s.tasks || []).filter(t => t.link_level === 'brand' && same(t.link_id, Ab.id)));
    }
  }
  /* جهة وبراند واحد لعمل ثالث: يُقال قبل الزر حين لا سؤال يغيّر الجواب */
  if (!view.ask.some(a => a.key === 'entity')) { const t = third(s, A, B, B.brand_id ?? (set.brand ? A.brand_id : null), B.entity_id ?? A.entity_id); if (t) stop.push(t); }
  if (set.brand && B.card_type === 'brand' && works(s).some(r => r.card_type === 'brand' && !r.deleted_at && !same(r.id, into) && same(r.brand_id, A.brand_id))) stop.push(`للبراند ${q(Ab.name)} بطاقة أخرى في الخطة`);

  /* ما ينتقل: بمعرّفاته مرتبة */
  const I = plan.ids, ids = (rows) => rows.map(r => S(r.id)).sort(), of = (t, f = () => true) => (s[t] || []).filter(r => same(r.item_id, from) && f(r));
  const phases = of('project_phases'), kids = works(s).filter(r => !same(r.id, into) && (same(r.parent_item_id, from) || same(r.parent_id, from)));
  I.children = ids(kids);
  I.tasks = ids((s.tasks || []).filter(t => t.link_level === 'item' && same(t.link_id, from)));
  I.decisions = ids(of('decisions')); I.risks = ids(of('risks')); I.targets = ids(of('annual_targets')); I.meetings = ids(of('mi_meetings')); I.phases = o.phases ? ids(phases) : [];
  /* الروابط: ما يصير مكرراً أو يصل العمل بنفسه يُحذف ناعماً، والمحذوف من قبل بين العملين يبقى */
  const links = s.item_links || [], over = (x, y) => S(x.valid_from) < (S(y.valid_until) || '9') && S(y.valid_from) < (S(x.valid_until) || '9');
  I.links = []; I.links_gone = [];
  for (const r of links) {
    const out = same(r.item_id, from), inn = r.target_kind === 'item' && same(r.target_id, from);
    if (!out && !inn) continue;
    const to = { item: out ? S(into) : S(r.item_id), kind: r.target_kind, target: inn ? S(into) : S(r.target_id) };
    if (to.kind === 'item' && to.item === to.target) { if (!r.deleted_at) I.links_gone.push(S(r.id)); continue; }
    if (!r.deleted_at && links.some(x => x !== r && !x.deleted_at && same(x.item_id, to.item) && x.target_kind === to.kind && same(x.target_id, to.target) && x.role === r.role && over(x, r))) I.links_gone.push(S(r.id)); else I.links.push(S(r.id));
  }
  I.links.sort(); I.links_gone.sort();
  const mem = (id) => (s.item_members || []).filter(r => same(r.item_id, id)), onB = (r) => mem(into).find(x => same(x.user_id, r.user_id));
  I.members = mem(from).filter(r => !onB(r)).map(r => S(r.user_id)).sort(); I.members_up = mem(from).filter(r => r.role === 'pm' && onB(r)?.role === 'member').map(r => S(r.user_id)).sort();
  const gr = (id) => (s.grants || []).filter(r => r.scope_type === 'project' && same(r.scope_id, id));
  const grants = gr(from).filter(r => !gr(into).some(x => same(x.user_id, r.user_id) && eq(x.role, r.role) && eq(x.cap, r.cap) && x.effect === r.effect));
  I.grants = ids(grants); I.finance = fA.has && !fB.has ? fA.tables : [];
  view.access = new Set([...I.members, ...I.members_up, ...grants.filter(r => r.effect !== 'deny').map(r => S(r.user_id))]).size;
  const n = (t, list) => (s[t] || []).filter(r => list.includes(S(r.id)) && !r.deleted_at).length, mineTasks = (s.tasks || []).filter(t => I.tasks.includes(S(t.id)) && (t.owner_id == null || same(t.owner_id, c.me))).length;
  const put = (key, k, x = {}) => { if (k) view.move.push({ key, n: k, ...x }); };
  put('children', kids.filter(r => !r.deleted_at).length); put('tasks', I.tasks.length, { own: mineTasks }); put('decisions', I.decisions.length); put('risks', n('risks', I.risks)); put('links', n('item_links', I.links));
  put('members', I.members.length); put('grants', I.grants.length); put('targets', n('annual_targets', I.targets)); put('meetings', n('mi_meetings', I.meetings)); put('finance', I.finance.length ? 1 : 0); put('phases', I.phases.length);
  const sorted = [...phases].sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0) || (S(x.id) < S(y.id) ? -1 : 1));
  view.phases = { n: phases.length, names: sorted.map(p => p.name_ar), ask: phases.length > 0 };
  if (I.finance.length && fA.linked) view.warn.push('تبقى أرقام «رؤية» غير ظاهرة حتى يُحدَّث الربط فيها أيضاً');

  /* الأبناء: تحت الباقي إن كان منتجاً، وإلا تحت منتجه، وإلا بلا أب وعلى مفهومهم */
  const under = same(B.parent_item_id, from) || same(B.parent_id, from), top = under ? A.parent_item_id : B.parent_item_id, P0 = top == null ? null : work(s, top);
  plan.parent = typeOf(s, B) === 'منتج' ? S(into) : P0 && live(P0) && typeOf(s, P0) === 'منتج' ? S(P0.id) : null;
  if (under) plan.up = { parent_item_id: same(B.parent_item_id, from) ? nn(A.parent_item_id) : nn(B.parent_item_id), parent_id: same(B.parent_id, from) || B.parent_id == null ? nn(A.parent_id) : B.parent_id };
  const lost = (r, parent, concept) => parent == null && !has(concept) && !has(r.portfolio_override_id) && home(s, r).portfolioId != null;
  if (kids.some(r => !r.deleted_at && lost(r, same(plan.parent, r.id) ? null : plan.parent, same(r.parent_id, from) ? null : r.parent_id)) || (under && lost(B, plan.up.parent_item_id, plan.up.parent_id))) stop.push(`أعمال تحت ${q(A.name)} ستبقى بلا محفظة. انقلها أولاً`);

  /* ما يختلف ولا يُسأل عنه */
  const stay = (key, label, p, old) => { if (S(p) !== S(old)) view.stay.push({ key, label, plan: S(p), old: S(old) }); };
  stay('type', L.type, view.into.type, view.from.type); stay('place', L.place, view.into.place, view.from.place); stay('state', L.state, STATUS_LABEL[ownStatus(B)], STATUS_LABEL[ownStatus(A)]);
  const imp = (r) => ORBIT.importance[r.orbit_importance ?? 2] || S(r.orbit_importance); stay('importance', L.importance, imp(B), imp(A));
  if (has(A.ref_code) && has(B.ref_code)) stay('ref_code', L.ref_code, B.ref_code, A.ref_code);
  if (has(A.workshop_id) && has(B.workshop_id) && !eq(A.workshop_id, B.workshop_id)) stay('workshop', L.workshop, name(s.workshops, B.workshop_id, 'title'), name(s.workshops, A.workshop_id, 'title'));
  if (has(A.client_status) && prod) stay('client', 'حالة العميل', CLIENT[B.client_status] || 'بلا حالة', CLIENT[A.client_status]);
  plan.vals.push((s.tasks || []).filter(t => I.tasks.includes(S(t.id)) || (I.brand_tasks || []).includes(S(t.id)) || (t.link_level === 'item' && same(t.link_id, into) && t.follow_work)).sort(by('id')).map(t => [S(t.id), nn(t.phase_id), nn(t.follow_council_id), !!t.follow_work]));
  return plan;
}
const planned = (r) => inPlan(r);
const home = (s, r) => { invalidateHome(s); return resolveHome(r, s); };
function place(s, r) {
  const h = home(s, r), c = (s.councils || []).find(x => same(x.id, h.councilId));
  return dot(c?.org_id != null && name(s.orgs, c.org_id), c && S(c.name_ar), h.portfolioId != null && name(s.portfolios, h.portfolioId));
}
const third = (s, A, B, brand, entity) => {
  const t = brand == null || entity == null ? null : works(s).find(r => r.is_active !== false && !same(r.id, A.id) && !same(r.id, B.id) && same(r.brand_id, brand) && same(r.entity_id, entity));
  return t ? `للبراند ${q(name(s.brands, brand, 'name'))} عمل آخر لهذه الجهة: ${q(t.name)}` : null;
};
const FIN = ['budget', 'spent', 'value_kind', 'value_amount', 'value_level', 'kpi_name', 'kpi_target', 'kpi_actual', 'kpi_unit'], FIN_TABLES = ['fin_links', 'finance', 'fin_snapshot'];
function finance(s, id) {
  const row = (t) => (s[t] || []).find(r => same(r.item_id, id)), linked = row('fin_links')?.status === 'linked';
  return { linked, has: linked || FIN.some(k => has(row('finance')?.[k])), tables: FIN_TABLES.filter(row) };
}
const sealOf = (plan) => { const t = JSON.stringify(plan); let h = 5381, g = 52711; for (let i = 0; i < t.length; i++) { const x = t.charCodeAt(i); h = (h * 33) ^ x; g = (g * 31) ^ x; h |= 0; g |= 0; } return (h >>> 0).toString(16) + (g >>> 0).toString(16); };

/* ─── الكتابة والدفتر: كل خلية تغيّرت بقيمتها قبل وبعد. الأعمدة التي تُكتب معاً قيد واحد ─── */
const KEY = { item_members: ['item_id', 'user_id'], fin_links: ['item_id'], finance: ['item_id'], fin_snapshot: ['item_id'] };
const find = (s, t, k) => rowsOf(s, t).find(r => Object.entries(k).every(([c, v]) => same(r[c], v)));
function bucket(s, r, type) { const to = BUCKET[type], at = TABLES.find(t => (s[t] || []).includes(r)); if (at && to && at !== to) { s[at] = s[at].filter(x => x !== r); (s[to] ??= []).push(r); } if ('entity_type' in r || type) r.entity_type = type; }
function write(s, t, r, set, at) {
  const before = { ...r }; for (const [k, v] of Object.entries(set)) if (k !== 'entity_type') r[k] = structuredClone(v);
  if (t === 'items') {
    const type = 'entity_type' in set ? set.entity_type : 'client_status' in set && !eq(before.client_status, set.client_status) ? TYPE_OF[set.client_status] : null;
    if (type) bucket(s, r, type);
    followTasks(s, r, before);
  }
  if (!KEY[t]) r.updated_at = at;
}
function put(s, J, t, k, set, w, also = []) {
  const r = find(s, t, k); if (!r) return;
  const cols = [...Object.keys(set), ...also], read = () => Object.fromEntries(cols.map(x => [x, x === 'entity_type' ? typeOf(s, r) : structuredClone(nn(r[x]))]));
  const was = read(); if (Object.keys(set).every(x => eq(set[x], r[x]))) return;
  write(s, t, r, set, J.at);
  J.cells.push({ t, k: Object.fromEntries(Object.keys(k).map(x => [x, S(r[x])])), was, now: read(), w });
}

function run(s, a, c) {
  const from = S(a.p_from), into = S(a.p_into), A0 = work(s, from);
  if (A0 && same(A0.unified_into, into)) { const r = runs(s).find(x => x.state === 'done' && same(x.a, from)); if (r) return { ok: true, again: true, run: r.id }; }
  const plan = planOf(s, from, into, a.p_opts, c), v = plan.view, asks = [...v.ask, ...(v.brand?.ask || [])], pick = a.p_pick || {};
  if (v.stop.length) deny(v.stop[0]);
  if (sealOf(plan) !== a.p_seal) deny('تغيّر شيء بعد المعاينة. راجعها من جديد', 'stale');
  const miss = asks.find(x => !['old', 'plan'].includes(pick[x.key]));
  if (miss) deny(`اختر قيمة ${q(miss.label)}`);
  if (Object.keys(pick).some(k => !asks.some(x => x.key === k))) deny('في الأجوبة سؤال غير معروف. راجع المعاينة من جديد', 'stale');
  const use = (k) => plan.set[k] && (pick[k] ? pick[k] === 'old' : true), A = A0, B = work(s, into), I = plan.ids, at = new Date().toISOString(), id = globalThis.crypto.randomUUID();
  const J = { at, cells: [] }, item = (x, set, w, also) => put(s, J, 'items', { id: x }, set, w, also), old = { ...A };
  const clash = third(s, A, B, B.brand_id ?? (use('brand') ? A.brand_id : null), use('entity') ? A.entity_id : B.entity_id); if (clash) deny(clash);
  for (const k of I.children) { const r = work(s, k), own = same(plan.parent, k); item(k, { ...(same(r.parent_item_id, from) || same(r.parent_id, from) ? { parent_item_id: own ? nn(old.parent_item_id) : plan.parent } : {}), ...(same(r.parent_id, from) ? { parent_id: null } : {}) }, 'children'); }
  if (plan.up) item(into, plan.up, 'place');
  const shut = (r) => ({ status: 'archived', archived_at: at, archived_by: c.me, archived_batch: 'unify-' + id, archived_prev_status: ownStatus(r) === 'archived' ? nn(r.archived_prev_status) : ownStatus(r) });
  item(from, shut(A), 'state');
  item(from, { brand_id: null }, 'brand'); if (use('ref_code')) item(from, { ref_code: null, ref_code_batch: null }, 'ref_code'); if (use('planner')) item(from, { planner_project_id: null }, 'planner');
  const set = plan.set, resp = use('responsible'), final = resp ? set.responsible.responsible_id : nn(B.responsible_id);
  for (const k of ['name', 'description']) if (use(k)) item(into, set[k], k);
  const union = [...new Set([...(B.team_ids || []), ...(A.team_ids || [])].map(S))].filter(x => !same(x, final)), teamed = !eq(union, (B.team_ids || []).map(S));
  if (resp || teamed) item(into, { ...(resp ? set.responsible : {}), ...(teamed ? { team_ids: union } : {}) }, resp ? 'responsible' : 'team');
  for (const k of ['entity', 'client', 'stage', 'decision', 'bot', 'planner', 'tags', 'ref_code', 'workshop', 'brand']) if (use(k)) item(into, set[k], k, k === 'client' ? ['entity_type'] : []);
  if (use('follow')) {
    const mine = (s.tasks || []).filter(t => t.link_level === 'item' && same(t.link_id, into) && t.follow_work).map(t => [t, nn(t.follow_council_id)]);
    item(into, { ...set.follow }, 'follow');
    for (const [t, was] of mine) { const now = { follow_council_id: nn(t.follow_council_id), follow_work: !!t.follow_work }, b = { follow_council_id: was, follow_work: true }; if (!eq(b, now)) J.cells.push({ t: 'tasks', k: { id: S(t.id) }, was: b, now, w: 'tasks' }); }
  }
  if (I.finance.length) {
    for (const t of FIN_TABLES) { const r = (s[t] || []).find(x => same(x.item_id, into)); if (r) { J.cells.push({ t, gone: { ...r } }); s[t] = s[t].filter(x => x !== r); } }
    for (const t of I.finance) put(s, J, t, { item_id: from }, { item_id: into }, 'finance');
  }
  const each = (t, list, k, w = k) => { for (const x of list) put(s, J, t, { id: x }, { [k]: into }, w); };
  const tasks = (list, to, followed) => { for (const x of list) { const t = find(s, 'tasks', { id: x }), ph = t.phase_id != null && find(s, 'project_phases', { id: t.phase_id });
    put(s, J, 'tasks', { id: x }, { link_id: to, ...(ph && same(ph.item_id, from) ? { phase_id: null } : {}), ...(t.follow_work && !eq(followed, t.follow_council_id) ? { follow_work: false } : {}) }, 'tasks'); } };
  each('project_phases', I.phases, 'item_id', 'phases'); tasks(I.tasks, into, B.follow_council_id); each('risks', I.risks, 'item_id', 'risks');
  for (const x of I.links_gone) put(s, J, 'item_links', { id: x }, { deleted_at: at }, 'links');
  for (const x of I.links) { const r = find(s, 'item_links', { id: x }); put(s, J, 'item_links', { id: x }, { ...(same(r.item_id, from) ? { item_id: into } : {}), ...(r.target_kind === 'item' && same(r.target_id, from) ? { target_id: into } : {}) }, 'links'); }
  for (const u of I.members) put(s, J, 'item_members', { item_id: from, user_id: u }, { item_id: into }, 'members');
  for (const u of I.members_up) put(s, J, 'item_members', { item_id: into, user_id: u }, { role: 'pm' }, 'members');
  each('grants', I.grants, 'scope_id', 'grants'); each('annual_targets', I.targets, 'item_id', 'targets'); each('mi_meetings', I.meetings, 'item_id', 'meetings');
  if (plan.brand) {
    const { a: x, b: y } = plan.brand, Ab = find(s, 'brands', { id: x }), br = (k, st, w) => put(s, J, 'brands', { id: k }, st, w);
    br(x, { ...shut(Ab), ...(use('brand_planner') ? { planner_project_id: null } : {}) }, 'state');
    for (const k of ['brand_name', 'brand_owner', 'brand_vision', 'brand_audience', 'brand_promise', 'brand_planner']) if (use(k)) br(y, set[k], k);
    for (const k of I.works) item(k, { brand_id: y }, 'works');
    for (const k of I.councils) put(s, J, 'councils', { id: k }, { brand_id: y }, 'councils');
    for (const k of I.brand_orgs_gone) put(s, J, 'brand_orgs', { id: k }, { deleted_at: at }, 'brand_orgs');
    for (const [k, [row, kind]] of Object.entries(plan.rel)) if (pick[k] === 'old') put(s, J, 'brand_orgs', { id: row }, { relation_kind: kind }, 'brand_orgs');
    for (const k of I.brand_orgs) put(s, J, 'brand_orgs', { id: k }, { brand_id: y }, 'brand_orgs');
    for (const k of I.brand_stages) put(s, J, 'brand_stages', { id: k }, { brand_id: y }, 'brand_stages');
    for (const k of I.brand_tasks) { const t = find(s, 'tasks', { id: k }); put(s, J, 'tasks', { id: k }, { link_id: y, ...(t.follow_work ? { follow_work: false } : {}) }, 'tasks'); }
  }
  each('decisions', I.decisions, 'item_id', 'decisions');
  item(from, { unified_into: into }, 'state'); if (plan.brand) put(s, J, 'brands', { id: plan.brand.a }, { unified_into: plan.brand.b }, 'state');
  const moved = Object.fromEntries(v.move.map(m => [m.key, m.n]));
  runs(s).push({ id, seq: runs(s).length + 1, a: from, b: into, state: 'done', brand_a: plan.brand?.a ?? null, brand_b: plan.brand?.b ?? null, cells: J.cells, note: moved, by_user: c.me, at, undone_by: null, undone_at: null });
  invalidateHome(s);
  return { ok: true, run: id, into, moved };
}

/* توحيد أحدث يمنع التراجع عن هذا: مرآة wb_unify_later */
function laterRun(s, r) {
  const touched = new Set(r.cells.filter(e => e.t === 'items' && e.k).map(e => S(e.k.id))), to = (k) => new Set(r.cells.filter(e => e.was?.[k] != null && (k === 'brand_id' || e.t === 'items')).map(e => S(e.was[k])));
  const brands = to('brand_id'), ups = new Set([...to('parent_item_id'), ...to('parent_id')]);
  return runs(s).filter(x => x.state === 'done' && x.seq > r.seq).sort((x, y) => y.seq - x.seq).find(x => same(x.b, r.b) || same(x.brand_b, r.brand_b) || touched.has(S(x.a)) || ups.has(S(x.a)) || (x.brand_a != null && brands.has(S(x.brand_a)))) || null;
}
/* مرآة wb_unify_dead: قيمة قديمة تشير إلى ما حُذف أو دُمج أو وُحّد بعدها لا تُعاد */
const POINTS = { entity_id: 'entities', responsible_id: 'individuals', owner_individual_id: 'individuals', follow_council_id: 'councils', workshop_id: 'workshops', brand_id: 'brands', parent_item_id: 'items', parent_id: 'concepts', portfolio_override_id: 'portfolios' };
const dead = (s, was, now = {}) => Object.entries(POINTS).some(([k, t]) => { if (was[k] == null || eq(was[k], now[k])) return false; const r = rowsOf(s, t).find(x => same(x.id, was[k])) || (k === 'parent_id' && works(s).find(x => same(x.id, was[k]))); return !r || !!r.deleted_at || r.unified_into != null; });

function undo(s, a, c) {
  const r = runs(s).find(x => x.id === a.p_run && same(x.a, a.p_from));
  if (r?.state !== 'done') deny('تراجعت عنه من قبل. حدّث الصفحة', 'stale');
  const later = laterRun(s, r);
  if (later) deny(`وُحّد ${q(work(s, later.a)?.name)} بعد ذلك. تراجع عن الأحدث أولاً`);
  if (!active(work(s, r.b))) deny('لم يعد السجل الموحد موجوداً');
  const at = new Date().toISOString(), kept = new Map(), keep = (w) => w && kept.set(w, (kept.get(w) || 0) + 1);
  /* قرار لاحق يصحّح قراراً منقولاً: سلسلته كلها تبقى */
  const moved = new Set(r.cells.filter(e => e.t === 'decisions').map(e => S(e.k.id))), D = s.decisions || [], held = new Set(D.filter(d => !moved.has(S(d.id)) && moved.has(S(d.supersedes_id))).map(d => S(d.supersedes_id)));
  for (let n = -1; n !== held.size;) { n = held.size; for (const d of D) if (moved.has(S(d.id)) && moved.has(S(d.supersedes_id)) && (held.has(S(d.id)) || held.has(S(d.supersedes_id)))) { held.add(S(d.id)); held.add(S(d.supersedes_id)); } }
  for (const e of [...r.cells].reverse()) {
    if (e.gone) { if (!find(s, e.t, { item_id: e.gone.item_id })) (s[e.t] ??= []).push({ ...e.gone }); else keep('finance'); continue; }
    const row = find(s, e.t, e.k), now = row && Object.fromEntries(Object.keys(e.now).map(k => [k, k === 'entity_type' ? typeOf(s, row) : nn(row[k])]));
    const used = e.t === 'project_phases' && ((s.card_reqs || []).some(x => same(x.phase_id, e.k.id)) || (s.card_updates || []).some(x => same(x.gate_id, e.k.id)));
    if (!row || Object.keys(e.now).some(k => !eq(now[k], e.now[k])) || used || (e.t === 'decisions' && held.has(S(e.k.id))) || dead(s, e.was, e.now)) { keep(e.w); continue; }
    const was = e.was.phase_id != null && !find(s, 'project_phases', { id: e.was.phase_id }) ? { ...e.was, phase_id: null } : e.was;   /* حُذفت مرحلتها: تعود المهمة بلا مرحلة */
    if (e.t === 'items') { const t = (was.entity_id != null || was.brand_id != null) && taken(s, row, was); if (t) deny(`للبراند ${q(name(s.brands, t.brand_id, 'name'))} عمل آخر لهذه الجهة: ${q(t.name)}. غيّر أحدهما ثم أعد`);
      if (was.ref_code != null && works(s).some(x => x !== row && !x.deleted_at && x.is_active !== false && S(x.ref_code).toUpperCase() === S(was.ref_code).toUpperCase())) deny(`استُعمل ${q(was.ref_code)} في عمل آخر بعد التوحيد. غيّره ثم أعد`); }
    write(s, e.t, row, was, at);
  }
  /* مهمة ومرحلتها افترقتا بالتراجع: المهمة على عملها بلا مرحلة ليست له */
  const mine = (t, id) => r.cells.some(e => e.t === t && same(e.k?.id, id));
  for (const t of s.tasks || []) if (t.link_level === 'item' && (same(t.link_id, r.a) || same(t.link_id, r.b)) && t.phase_id != null && !(s.project_phases || []).some(p => same(p.id, t.phase_id) && same(p.item_id, t.link_id)) && (mine('tasks', t.id) || mine('project_phases', t.phase_id))) { t.phase_id = null; keep('task_phases'); }
  /* مكان القديم كما هو الآن. فإن حُذف ما فوقه وهو مخفي أخذ مكان السجل الباقي، ولا يعود إلى محذوف */
  const w = work(s, r.a), up = (x, no = () => false) => Object.fromEntries(['parent_item_id', 'parent_id', 'portfolio_override_id'].map(k => [k, x[k] == null || no(k) || dead(s, { [k]: x[k] }) ? null : x[k]])), to = up(w);
  if (Object.keys(to).some(k => !eq(to[k], w[k]))) {
    const b = work(s, r.b), lost = (x) => home(s, { ...w, ...x }).portfolioId == null; let at_ = to;
    if (lost(at_)) { at_ = up(b, (k) => same(b[k], r.a) || (k === 'parent_item_id' && typeOf(s, w) === 'منتج')); if (lost(at_)) at_.portfolio_override_id = nn(home(s, b).portfolioId); }
    write(s, 'items', w, at_, at); keep('place');
  }
  Object.assign(r, { state: 'undone', undone_by: c.me, undone_at: at });
  invalidateHome(s);
  return { ok: true, kept: [...kept].map(([what, n]) => ({ what, n })).sort(by('what')), ...(r.note?.restored ? { note: `جاء التوحيد من نسخة احتياطية، فلا نعرف ما نُقل. يبقى ${q(work(s, r.a)?.name)} مؤرشفاً وتستطيع استعادته` } : {}) };
}
const taken = (s, row, was) => { const key = (k) => (k in was ? was[k] : row[k]), e = key('entity_id'), b = key('brand_id'); return e != null && b != null && works(s).find(r => r !== row && r.is_active !== false && same(r.entity_id, e) && same(r.brand_id, b)); };

/* يعيد جواب الدالة الخادمية نفسها، أو يرمي برسالتها ورمزها. c من localCtx */
export function runUnify(s, fn, a = {}, c) {
  if (!c.owner) deny('التوحيد للمالك وحده', null, '42501');
  if (fn === 'state') return { not: runs(s).filter(r => r.state === 'not').map(r => [r.a, r.b]), done: runs(s).filter(r => r.state === 'done').map(r => ({ from: r.a, into: r.b, at: r.at, run: r.id, brand_from: r.brand_a, brand_into: r.brand_b, later: !!laterRun(s, r) })) };
  if (fn === 'preview') { const plan = planOf(s, a.p_from, a.p_into, a.p_opts, c); return structuredClone({ ...plan.view, seal: sealOf(plan) }); }
  if (fn === 'do') return run(s, a, c);
  if (fn === 'undo') return undo(s, a, c);
  if (fn === 'not') {
    const [x, y] = [S(a.p_a), S(a.p_b)].sort(); if (!x || x === y) deny('اختر عملين مختلفين');
    s._unify = runs(s).filter(r => !(r.state === 'not' && r.a === x && r.b === y));
    if (a.p_on) s._unify.push({ id: globalThis.crypto.randomUUID(), seq: 0, a: x, b: y, state: 'not', at: new Date().toISOString(), by_user: c.me });
    return { ok: true };
  }
  if (fn === 'mark') return mark(s, a.p_pairs || [], c);
  return deny('فعل غير معروف');
}
/* آخر خطوة في الاستعادة إلى قاعدة ليس فيها القديم: الوسم وحده، بدفتر فارغ */
function mark(s, pairs, c) {
  const skipped = []; let marked = 0;
  for (const p of pairs) {
    const t = p.kind === 'brand' ? 'brands' : 'items', r = find(s, t, { id: p.from }), to = find(s, t, { id: p.into });
    if (r && same(r.unified_into, p.into)) continue;
    const host = t === 'brands' ? runs(s).find(x => x.state === 'done' && x.note?.restored && same(work(s, x.b)?.brand_id, p.into) && x.brand_a == null) : null;
    if (!r || r.unified_into != null || !isOwnArchived(r) || r.deleted_at || !live(to) || to.unified_into != null || same(p.from, p.into) || rowsOf(s, t).some(x => same(x.unified_into, p.from)) || (t === 'items' ? !planned(to) || planned(r) : !host)) { skipped.push(S(p.from)); continue; }
    r.unified_into = S(p.into); marked++;
    const cell = { t, k: { id: S(p.from) }, was: { unified_into: null }, now: { unified_into: S(p.into) }, w: 'state' };
    if (host) { Object.assign(host, { brand_a: S(p.from), brand_b: S(p.into) }); host.cells.push(cell); } else runs(s).push({ id: globalThis.crypto.randomUUID(), seq: runs(s).length + 1, a: S(p.from), b: S(p.into), state: 'done', brand_a: null, brand_b: null, cells: [cell], note: { restored: true }, by_user: c.me, at: new Date().toISOString() });
  }
  return { ok: true, marked, skipped };
}
/* مرآة wb_unify_guard وaa_wb_unify_ref في الكتابات المعتادة: تُستدعى من المحوّل المحلي قبل الكتابة، وتعيد الصف بعد التحويل */
const FORWARD = { tasks: ['link_id'], project_phases: ['item_id'], risks: ['item_id'], decisions: ['item_id'], item_links: ['item_id', 'target_id'], mi_meetings: ['item_id'] };
const REFUSE = { products: ['parent_item_id', 'parent_id', 'brand_id'], initiatives: ['parent_item_id', 'parent_id', 'brand_id'], projects: ['parent_item_id', 'parent_id', 'brand_id'], councils: ['brand_id'], brand_orgs: ['brand_id'], brand_stages: ['brand_id'],
  finance: ['item_id'], fin_links: ['item_id'], item_members: ['item_id'], grants: ['scope_id'], annual_targets: ['item_id'] };
export function guardUnified(s, table, row, prev = null) {
  const isWork = TABLES.includes(table), list = isWork ? works(s) : table === 'brands' ? s.brands || [] : null, nameOf = (id, b) => q((b ? s.brands || [] : works(s)).find(r => same(r.id, id))?.name);
  const out = { ...row };
  if (list) {
    if (!prev) { if (out.unified_into != null) out.unified_into = null; }
    else if (prev.unified_into != null) { const ks = Object.keys(out).filter(k => k !== 'updated_at' && !eq(out[k], prev[k])); if (ks.some(k => !isWork || !['entity_id', 'parent_id', 'parent_item_id', 'portfolio_override_id'].includes(k))) deny(`وُحّد ${q(prev.name)} في ${nameOf(prev.unified_into, table === 'brands')}. تراجع عن التوحيد أولاً`, 'unified'); } else if (!eq(out.unified_into, prev.unified_into)) deny('التوحيد من زره وحده', 'unified');
    if (prev && out.deleted_at && !prev.deleted_at) guardDelete(s, table, prev.id);
  }
  if (table === 'concepts' && prev && out.deleted_at && !prev.deleted_at) guardDelete(s, table, prev.id);
  for (const k of [...(FORWARD[table] || []), ...(REFUSE[table] || [])]) {
    if (out[k] == null || (prev && same(out[k], prev[k]))) continue;
    if ((table === 'tasks' && !['item', 'brand'].includes(out.link_level)) || (k === 'target_id' && out.target_kind !== 'item') || (table === 'grants' && out.scope_type !== 'project')) continue;
    const b = k === 'brand_id' || (table === 'tasks' && out.link_level === 'brand'), to = (b ? s.brands || [] : works(s)).find(r => same(r.id, out[k]))?.unified_into;
    if (to == null) continue;
    if (FORWARD[table]) { out[k] = to; if (table === 'tasks' && out.phase_id != null && !(s.project_phases || []).some(p => same(p.id, out.phase_id) && same(p.item_id, to))) out.phase_id = null; } else deny(`وُحّد ${nameOf(out[k], b)} في ${nameOf(to, b)}. افتح السجل الموحد`, 'unified');
  }
  return out;
}
/* حذف سجل موحّد أو باقٍ، أو مفهوم يحمل أحدهما */
export function guardDelete(s, table, id) {
  const all = TABLES.includes(table) ? works(s) : s[table] || [], survives = (x) => all.find(r => same(r.unified_into, x));
  if (TABLES.includes(table) || table === 'brands') {
    const r = all.find(x => same(x.id, id)), old = survives(id);
    if (r?.unified_into != null) deny(`وُحّد ${q(r.name)} في ${q(all.find(x => same(x.id, r.unified_into))?.name)}. تراجع عن التوحيد أولاً`, 'unified');
    if (old) deny(`وُحّد فيه ${q(old.name)}. تراجع عن التوحيد قبل الحذف`, 'unified');
  }
  if (table === 'concepts') { const r = works(s).find(x => same(x.parent_id, id) && (x.unified_into != null || works(s).some(y => same(y.unified_into, x.id)))); if (r) deny(`فيه عمل موحّد: ${q(r.name)}. تراجع عن التوحيد قبل الحذف`, 'unified'); }
}
