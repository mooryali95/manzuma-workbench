/**
 * work-merge-model.js (v6_120 «وحّد»): منطق خالص بلا DOM ولا طلبات. سجل واحد لكل عمل.
 * سجل الخطة يبقى دائماً، والقديم يُؤرشف وعليه unified_into = الباقي: قفزة واحدة، لا سلاسل.
 * من أين تأتي المعاينة: الخادم (wb_unify_preview) أو مرآته المحلية (work-merge-local.js). هنا صياغتها بالعربية فقط.
 */
import { count } from './ar.js';
import { inPlan } from './council-board-model.js';
import { addDays } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { isOwnArchived, lifeOf } from './lifecycle-model.js';
import { norm, similarity, tokens } from './plan-pick.js';

const S = (v) => (v == null ? '' : String(v)), same = (a, b) => a != null && b != null && S(a) === S(b);
const TABLES = ['products', 'initiatives', 'projects'], YEAR_ID = 'p27:year', DAYS = 7;
const KIND = { work: 'work', item: 'work', items: 'work', products: 'work', initiatives: 'work', projects: 'work', brand: 'brand', brands: 'brand', concept: 'concept', concepts: 'concept' };
const works = (full) => TABLES.flatMap(t => full?.[t] || []);
const rowsOf = (full, kind) => (kind === 'brand' ? full?.brands || [] : works(full));
const live = (r) => !!r && !r.deleted_at && r.is_active !== false && !isOwnArchived(r);
export const unifyOn = (full) => !!full?.features?.unify;
export const pairKey = (a, b) => [S(a), S(b)].sort().join('|');

/* معرّف السجل الموحد، أو null: لم يُوحَّد، أو الباقي غير ظاهر لهذا المستخدم أو مؤرشف */
export function resolveUnified(full, kind, id) {
  if (!unifyOn(full) || id == null) return null;
  const rows = rowsOf(full, kind), to = rows.find(r => same(r.id, id))?.unified_into;
  return to != null && live(rows.find(r => same(r.id, to))) ? S(to) : null;
}

/* سبب منع الاستعادة أو الحذف، أو null. قاعدة واحدة لكل الشاشات، ومرآة wb_unify_guard */
export function unifiedBlock(full, kind, id, action) {
  const k = KIND[kind];
  if (!k || !unifyOn(full)) return null;
  if (k === 'concept') {
    if (action !== 'delete') return null;
    const all = works(full), into = new Set(all.map(r => r.unified_into).filter(v => v != null).map(S));
    const hit = all.find(r => same(r.parent_id, id) && !r.deleted_at && (r.unified_into != null || into.has(S(r.id))));
    return hit ? `فيه عمل موحّد: «${S(hit.name)}». تراجع عن التوحيد قبل الحذف` : null;
  }
  const rows = rowsOf(full, k), row = rows.find(r => same(r.id, id));
  if (row?.unified_into != null) {
    const to = rows.find(r => same(r.id, row.unified_into));
    return `وُحّد «${S(row.name)}» في ${to ? `«${S(to.name)}»` : 'سجل آخر'}. تراجع عن التوحيد أولاً`;
  }
  if (action !== 'delete') return null;
  const old = rows.find(r => same(r.unified_into, id));
  if (old) return `وُحّد فيه «${S(old.name)}». تراجع عن التوحيد قبل الحذف`;
  /* حذف المنتج يبدأ بأعماله: يُمنع قبل أولها لا في منتصفها */
  const kid = k === 'work' && rows.find(r => same(r.parent_item_id, id) && !r.deleted_at && (r.unified_into != null || rows.some(x => same(x.unified_into, r.id))));
  return kid ? `فيه عمل موحّد: «${S(kid.name)}». تراجع عن التوحيد قبل الحذف` : null;
}

/* قبل أول كتابة في عملية من خطوات كثيرة: ترفض كلها إن كانت خطوة منها يرفضها wb_unify_guard، فلا تقف في منتصفها.
   ops: [{ table, id, patch }] أو [{ table, id, op: 'remove' }]، بترتيب تنفيذها */
const PLACE = new Set(['entity_id', 'parent_id', 'parent_item_id', 'portfolio_override_id', 'updated_at']);
export function checkUnified(full, ops = []) {
  if (!unifyOn(full)) return;
  const gone = new Set(), moved = new Map(), all = works(full), stop = (why) => { throw Object.assign(new Error(why), { code: 'UNIFIED' }); };
  for (const o of ops) {
    const k = KIND[o.table], rows = k === 'work' || k === 'brand' ? rowsOf(full, k) : [], row = rows.find(r => same(r.id, o.id));
    if (o.op === 'remove' || o.patch?.deleted_at) {
      if (row) { const old = rows.find(r => same(r.unified_into, o.id)); if (row.unified_into != null) stop(unifiedBlock(full, k, o.id, 'restore')); if (old) stop(`وُحّد فيه «${S(old.name)}». تراجع عن التوحيد قبل الحذف`); gone.add(S(o.id)); }
      if (k === 'concept') { const w = all.find(r => !r.deleted_at && !gone.has(S(r.id)) && same(moved.has(S(r.id)) ? moved.get(S(r.id)) : r.parent_id, o.id) && (r.unified_into != null || all.some(x => same(x.unified_into, r.id)))); if (w) stop(`فيه عمل موحّد: «${S(w.name)}». تراجع عن التوحيد قبل الحذف`); }
    } else if (row && o.patch) {
      if (row.unified_into != null && Object.keys(o.patch).some(c => (k !== 'work' || !PLACE.has(c)) && JSON.stringify(o.patch[c] ?? null) !== JSON.stringify(row[c] ?? null))) stop(unifiedBlock(full, k, o.id, 'restore'));
      if (k === 'work' && 'parent_id' in o.patch) moved.set(S(o.id), o.patch.parent_id);
    }
  }
}

/* ─── الاستعادة من نسخة: الأزواج الموحدة نفسها هنا وهناك، وإلا لا يُكتب شيء ─── */
const pairsOf = (full, kind) => new Map(rowsOf(full, kind).filter(r => r.unified_into != null).map(r => [S(r.id), S(r.unified_into)]));
export function unifyClash(now, backup) {
  const out = [];
  for (const kind of ['work', 'brand']) {
    const a = rowsOf(now, kind), b = rowsOf(backup, kind), here = pairsOf(now, kind), there = pairsOf(backup, kind);
    const inA = new Set(a.map(r => S(r.id))), inB = new Set(b.map(r => S(r.id)));
    const name = (id) => S((a.find(r => same(r.id, id)) || b.find(r => same(r.id, id)))?.name) || id;
    for (const [from, into] of here) if ((inB.has(from) || inB.has(into)) && there.get(from) !== into) out.push({ kind, name: name(from), into: name(into), why: 'older' });
    for (const [from, into] of there) if (inA.has(from) && !here.has(from)) out.push({ kind, name: name(from), into: name(into), why: 'undone' });
  }
  return out;
}
export const clashText = (list) => list.map(x => (x.why === 'older' ? `هذه النسخة أقدم من توحيد «${x.name}» في «${x.into}». تراجع عن التوحيد، ثم استعد النسخة`
  : `أُخذت هذه النسخة و«${x.name}» موحّد في «${x.into}». وحّدهما من جديد أو استعمل نسخة أخرى`)).join(' · ');

/* ما يمر إلى الاستعادة بعد اتفاق الأزواج: old القديم القائم هنا فلا يُكتب فوقه، وpairs ما يُوسم بعدها، وleft ما لا توحيد في قاعدته بعد */
export function unifyRestore(now, backup) {
  const pairs = ['work', 'brand'].flatMap(kind => { const here = new Set(rowsOf(now, kind).map(r => S(r.id))); return [...pairsOf(backup, kind)].map(([from, into]) => ({ kind, from, into, here: here.has(from), name: S(rowsOf(backup, kind).find(r => same(r.id, from))?.name) })); });
  return { old: pairs.filter(p => p.here).map(p => p.from), pairs: unifyOn(now) ? pairs.filter(p => !p.here) : [], left: unifyOn(now) ? [] : pairs.filter(p => !p.here) };
}

/* ─── «هل هما عمل واحد؟» ─── */
const head = (name) => S(name).split(' · ')[0];
/* 3 الاسم نفسه · 2 كلمات الأقصر كلها في الأطول وهما كلمتان فأكثر · 0 لا */
function nameScore(a, b) {
  const A = tokens(a), B = tokens(b), key = (t, raw) => t.join(' ') || norm(raw);
  if (key(A, a) && key(A, a) === key(B, b)) return 3;
  return Math.min(new Set(A).size, new Set(B).size) >= 2 && similarity(a, b) >= 0.99 ? 2 : 0;
}
/* اقتراحات لا غير: لا شيء يُوحَّد وحده. not: [[a,b]] من الخادم، وlater: { pair: يوم «لاحقاً» } من هذا الجهاز */
export function suggestions(full, { not = [], later = {}, today = '' } = {}) {
  if (!unifyOn(full)) return [];
  const life = lifeOf(full), rows = TABLES.flatMap(t => (full[t] || []).filter(r => live(r) && life.isLive(t, r) && r.unified_into == null && S(r.id) !== YEAR_ID));
  const no = new Set(not.map(([a, b]) => pairKey(a, b))), wait = (k) => !!later?.[k] && today < addDays(S(later[k]).slice(0, 10), DAYS);
  const brands = new Map((full.brands || []).filter(live).map(b => [S(b.id), b]));
  const origin = new Map();   /* أقدم عمل يحمل البراند، ولو مؤرشفاً (كما في store.brandOrigin) */
  for (const r of works(full).filter(r => r.brand_id != null && r.is_active !== false).sort((a, b) => S(a.created_at).localeCompare(S(b.created_at)))) if (!inPlan(r) && !origin.has(S(r.brand_id))) origin.set(S(r.brand_id), S(r.id));
  const isOrigin = (r) => r.brand_id != null && origin.get(S(r.brand_id)) === S(r.id), pf = (r) => S(resolveHome(r, full).portfolioId);
  const names = (r, more) => [...new Set([head(r.name), more ? brands.get(S(r.brand_id))?.name : ''].filter(Boolean))];
  const plan = rows.filter(inPlan).map(r => ({ r, names: names(r, r.card_type === 'brand') }));
  const out = [];
  for (const old of rows.filter(r => !inPlan(r) && r.graduated_to_org_id == null)) {
    const first = isOrigin(old), mine = names(old, false), brand = first ? brands.get(S(old.brand_id))?.name : null;
    const hits = plan.map(({ r, names: theirs }) => {
      const k = pairKey(old.id, r.id);
      if (no.has(k) || wait(k) || (old.entity_id != null && r.entity_id != null && !same(old.entity_id, r.entity_id))) return null;
      const best = (list) => Math.max(0, ...list.flatMap(a => theirs.map(b => nameScore(a, b))));
      const byName = best(mine), byBrand = (first && r.card_type === 'brand' && same(r.brand_id, old.brand_id)) || (brand && best([brand])) ? 1 : 0;
      const score = Math.max(byName, byBrand);
      return score ? { r, score, near: pf(old) && pf(old) === pf(r) ? 1 : 0, same: byName ? 'name' : 'brand' } : null;
    }).filter(Boolean).sort((a, b) => b.score - a.score || b.near - a.near || S(a.r.name).localeCompare(S(b.r.name), 'ar'));
    if (!hits.length) continue;
    const top = hits.filter(h => h.score === hits[0].score && h.near === hits[0].near);
    out.push({ pair: pairKey(old.id, top[0].r.id), old, plan: top[0].r, plans: top.map(h => h.r), same: top[0].same, rank: (first ? 10 : 0) + top[0].score });
  }
  /* أعمال كثيرة للبراند نفسه أمام عمل خطة واحد: سؤال واحد، وأصل البراند أولاً */
  const one = new Map();
  for (const x of out) { const k = x.old.brand_id == null ? x.pair : `${S(x.old.brand_id)}>${S(x.plan.id)}`; if (!one.has(k) || one.get(k).rank < x.rank) one.set(k, x); }
  return [...one.values()].map(({ rank: _rank, ...x }) => x);
}

/* ─── المعاينة بالعربية ─── */
/* مفاتيح ما ينتقل وما يبقى بعد «تراجع»: من الخادم ومن المرآة */
const NOUN = { children: ['عمل تحته', 'عملان تحته', 'أعمال تحته', 'عملاً تحته'], works: 'work', tasks: 'task', decisions: 'decision', risks: 'risk', phases: 'phase', links: ['رابط', 'رابطان', 'روابط', 'رابطاً'],
  members: ['عضو في الفريق', 'عضوان في الفريق', 'أعضاء في الفريق', 'عضواً في الفريق'], grants: ['صلاحية', 'صلاحيتان', 'صلاحيات', 'صلاحية'], targets: ['مستهدف', 'مستهدفان', 'مستهدفات', 'مستهدفاً'],
  meetings: ['اجتماع', 'اجتماعان', 'اجتماعات', 'اجتماعاً'], councils: 'council', task_phases: ['مهمة بلا مرحلتها', 'مهمتان بلا مرحلتيهما', 'مهام بلا مراحلها', 'مهمة بلا مرحلتها'], brand_orgs: ['علاقة بكيان', 'علاقتان بكيانات', 'علاقات بكيانات', 'علاقة بكيان'], brand_stages: ['مرحلة في رحلة البراند', 'مرحلتان في رحلة البراند', 'مراحل في رحلة البراند', 'مرحلة في رحلة البراند'] };
export const FIELD_LABEL = { name: 'الاسم', description: 'الوصف', responsible: 'المسؤول', team: 'الفريق المساند', entity: 'الجهة', client: 'حالة العميل والنوع', stage: 'المرحلة في المدار', decision: 'القرار المطلوب', bot: 'ربط ClickUp', planner: 'خطة المخطِّط',
  follow: 'المجلس المتابع', tags: 'الوسوم', ref_code: 'الرمز', workshop: 'الورشة', brand: 'البراند', place: 'المكان', finance: 'المالية', state: 'الحالة', type: 'النوع', importance: 'الأهمية',
  brand_name: 'اسم البراند', brand_owner: 'مالك البراند', brand_vision: 'رؤية البراند', brand_audience: 'جمهور البراند', brand_promise: 'وعد البراند', brand_planner: 'خطة البراند' };
const many = (k, n) => (NOUN[k] ? count(n, NOUN[k], { oneLabel: !Array.isArray(NOUN[k]) }) : FIELD_LABEL[k] || `${n}`);
const asksOf = (p) => [...(p?.ask || []), ...(p?.brand?.ask || [])];
const people = (n) => (n === 1 ? 'شخص واحد' : n === 2 ? 'اثنان' : count(n, ['شخص', 'شخصان', 'أشخاص', 'شخصاً']));
const nameOf = (x) => S(x && typeof x === 'object' ? x.name : x);

/* الخطوة 2 تظهر لسؤال أو لخيار البراند أو لخيار المراحل، ولو كان وحده */
export const needsAnswers = (p) => !!(asksOf(p).length || p?.brand || p?.phases?.ask);
export const answersReady = (p, pick) => asksOf(p).find(a => !['old', 'plan'].includes(pick?.[a.key]))?.key ?? null;

export function previewLines(p, opts = {}) {
  const move = (p.move || []).filter(m => m.n > 0), by = (k) => move.find(m => m.key === k)?.n || 0, ph = p.phases?.n || 0;
  const said = move.filter(m => m.key !== 'phases').map(m => {
    const others = m.key === 'tasks' && m.own != null ? m.n - m.own : 0;
    return many(m.key, m.n) + (others > 0 ? (others === m.n ? (m.n === 1 ? ' كتبها غيرك' : ' كتبها غيرك كلها') : ` منها ${others === 1 ? 'واحدة' : others === 2 ? 'اثنتان' : others} كتبها غيرك`) : '');
  });
  const b = p.brand, access = p.access ?? by('members') + by('grants');
  return {
    stay: `يبقى: ${S(p.into?.name)}`,
    move: said.length ? `ينتقل إليه: ${said.join('، ')}` : null,
    fill: [...(p.fill || []), ...(opts.brand ? b?.fill || [] : [])].length ? `يكمل الناقص: ${[...(p.fill || []), ...(opts.brand ? b?.fill || [] : [])].map(f => f.label).join('، ')}` : null,
    archive: `يُؤرشف: «${S(p.from?.name)}». لا يُحذف، ورابطه يفتح السجل الموحد`,
    keep: (p.stay || []).length ? `يبقى كما في الخطة: ${p.stay.map(x => `${x.label}: ${S(x.plan) || 'فارغ'} (كان في القديم: ${S(x.old) || 'فارغ'})`).join('، ')}` : null,
    brand: !b ? null : opts.brand && b.ok ? `براند «${nameOf(b.old)}» يُوحَّد في «${nameOf(b.plan)}»` : `براند «${nameOf(b.old)}» يبقى منفصلاً`,
    phases: !ph ? null : opts.phases ? `تنتقل ${many('phases', ph)}` : `تبقى ${many('phases', ph)} ${ph === 1 ? 'محفوظة' : ph === 2 ? 'محفوظتين' : 'محفوظة'} في القديم`,
    access: access ? `من له صلاحية على القديم (${people(access)}) ${access === 1 ? 'تصير له' : access === 2 ? 'تصير لهما' : 'تصير لهم'} على الموحد` : null,
    warn: [...(p.warn || [])],
  };
}
/* ما بقي بعد «تراجع» لأنه غُيّر بعد التوحيد. '' حين عاد كل شيء */
export function keptText(kept) {
  const list = (kept || []).filter(k => k.n > 0), n = list.reduce((a, k) => a + (NOUN[k.what] ? k.n : 1), 0);
  if (!n) return '';
  const said = list.map(k => many(k.what, k.n)), names = said.length > 1 ? `${said.slice(0, -1).join('، ')} و${said.at(-1)}` : said[0];
  return `رجع العملان كما كانا، إلا ${n === 1 ? 'شيئاً واحداً غُيّر بعد التوحيد فبقي' : n === 2 ? 'شيئين غُيّرا بعد التوحيد فبقيا' : `${count(n, ['شيء', 'شيئان', 'أشياء', 'شيئاً'])} غُيّرت بعد التوحيد فبقيت`}: ${names}`;
}
/* ما وُحّد في هذا العمل، الأحدث أولاً. «تراجع» للأحدث وحده، ولو كان الأحدث في عمل آخر بالبراند نفسه */
export function unifiedInto(full, id, done) {
  const runs = [...(done || [])].sort((a, b) => S(b.at).localeCompare(S(a.at))), all = works(full);
  const later = (d) => runs.slice(0, runs.indexOf(d)).some(x => same(x.into, d.into) || same(x.brand_into, d.brand_into));
  return runs.filter(d => same(d.into, id)).map(d => ({ from: S(d.from), name: S(all.find(r => same(r.id, d.from))?.name), at: d.at, run: d.run, newest: !(d.later ?? later(d)) }));
}
