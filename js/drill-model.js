/**
 * drill-model.js (R4 «التفصيل في درج جانبي»)
 * في «القيادة» لا ينتقل النقر على رقم كبير أو خلية أو بطاقة محفظة أو عمل إلى صفحة تشغيل، بل يفتح درجاً
 * جانبياً (يمين الشاشة في RTL، وورقة سفلية على 390px). حالة الدرج في الرابط (dr=…) فيعمل الرجوع والتقدم
 * وإعادة التحميل. نموذج نقي بلا DOM.
 *
 *  dr=n:late|risk|need|ok|noplan|paused  رقم كبير في المستوى (قائمته = pulseRows من قمرة القيادة، العدد = الصفوف)
 *  dr=cell:<نوع>|<مجلس>       خلية شبكة الكيان (cellWorks من entity-grid-model)
 *  dr=k:<نوع>                 بطاقة نوع المحافظ (تأسيس/نمو/رؤية) في المستوى
 *  dr=pf:<محفظة>              بطاقة محفظة
 *  dr=w:<عمل>                 عمل: تفاصيله وشريط رحلته
 *  dr=c:<كائن>:<معرّف>:<قائمة>  C2 «الأرقام تفتح ما وراءها»: عدّاد في صفحة (المفهوم، المنتج، المحفظة، الكيان، المجلس)
 *                             يفتح القائمة التي يتكوّن منها. يعمل في الوضعين (قراءة فقط في «القيادة»).
 *                             العدد المعروض = resolveList(...).rows.length، فالرقم والقائمة من مصدر واحد.
 *  from=<مسار الأصل بدرجه>     C2: صفحة العمل المفتوحة من قائمة درج: رقاقة «‹ الأصل › القائمة (n)» وخطوة السابق/التالي فيها.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض */
import { resolveKind } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { healthBucket, WORK_KIND_LABEL } from './lenses-model.js';
import { pulseHref, PULSE, isPulseKey } from './cockpit-model.js';
import { countedWork, isDone } from './health-model.js';
import { dualDate } from './dates.js';
import { visibleWorks, liveWork } from './visible-works.js';
import { activeFilter, withCtx, hasContextParams, parseContext } from './context-model.js';
import { seatsOf } from './seats-model.js';
import { reqsOf } from './reqs-model.js';
import { membersOf } from './portfolio-home-model.js';
import { worksWithTag, canonicalTag, normTag } from './tags-model.js';   /* C3 */
import { councilCard, councilHref } from './council-card-model.js';   /* T4 */
import { councilTasks } from './council-page-model.js';
import { councilFollowed } from './council-follow-model.js';
import { sharingOn } from './task-core.js';
import { orgHref } from './created-by-model.js';

const S = (v) => (v == null ? '' : String(v));
export const DR_TYPES = ['n', 'cell', 'k', 'pf', 'w', 'c'];
export const DR_TITLE = Object.fromEntries(Object.entries(PULSE).map(([k, v]) => [k, v.title]));
const KIND_LABEL = { founding: 'تأسيس', growth: 'نمو', vision: 'رؤية' };

/* «n:late» ← { type:'n', a:'late', b:'' }؛ قيمة غير صالحة ← null */
export function parseDr(v) {
  const s = S(v);
  const i = s.indexOf(':');
  if (i < 1) return null;
  const type = s.slice(0, i), rest = s.slice(i + 1);
  if (!DR_TYPES.includes(type) || !rest) return null;
  const [a, b = ''] = rest.split('|');
  if (type === 'n' && !isPulseKey(a)) return null;
  if (type === 'cell' && (!a || !b)) return null;
  if (type === 'c') return parseListKey(rest) ? { type, a: rest, b: '' } : null;
  return { type, a, b };
}
export const drValue = (spec) => (spec ? `${spec.type}:${spec.a}${spec.b ? '|' + spec.b : ''}` : '');

/* الرابط نفسه بدرج مفتوح (value) أو مغلق (''): يحفظ ترتيب المعاملات الأخرى */
export function withDr(hash = '', value = '') {
  const [v, qs = ''] = S(hash).replace(/^#/, '').split('?');
  const q = new URLSearchParams(qs);
  if (value) q.set('dr', value); else q.delete('dr');
  const s = q.toString();
  return '#' + v + (s ? '?' + s : '');
}

/* وجهة «افتح في التشغيل»: صفحة التشغيل التي تعرض القائمة نفسها بالمستوى نفسه */
export function opsHref(spec, level = {}, { pfIds = [] } = {}) {
  const lv = { f_o: S(level?.orgId || ''), ...(level?.brandId ? { f_b: S(level.brandId) } : {}) };
  const q = (o) => new URLSearchParams(o).toString();
  if (!spec) return '#today';
  if (spec.type === 'n') return pulseHref(spec.a, level || {});
  if (spec.type === 'w') return '#item?id=' + encodeURIComponent(spec.a);
  if (spec.type === 'pf') return '#portfolio?pf=' + encodeURIComponent(spec.a);
  if (spec.type === 'c') return listOpsHref(parseListKey(spec.a));
  if (spec.type === 'cell') return '#board?' + q({ ...lv, f_c: spec.b, ...(pfIds.length ? { f_pf: pfIds.join(',') } : {}) });
  if (spec.type === 'k') return '#board?' + q({ ...lv, ...(pfIds.length ? { f_pf: pfIds.join(',') } : {}) });
  return '#today';
}

/* صف عمل موحّد (شكل صفوف «المنظورات» نفسه، فيُرسم بالمكوّن الواحد work-rows.js) */
export function workRow(full, raw, { table = '', healthOf = () => 'noplan', statusOf = () => 'active', today = '' } = {}) {
  const t = table || ['products', 'initiatives', 'projects'].find(x => (full?.[x] || []).some(r => S(r.id) === S(raw?.id))) || 'projects';
  const ph = (full?.project_phases || []).filter(p => !p.deleted_at && S(p.item_id) === S(raw.id));
  const starts = ph.map(p => S(p.start_date).slice(0, 10)).filter(Boolean).sort();
  const ends = ph.map(p => S(p.end_date).slice(0, 10)).filter(Boolean).sort();
  const health = healthOf(raw);
  return { id: S(raw.id), table: t, name: raw.name || raw.name_ar || '', kindLabel: raw.entity_type || WORK_KIND_LABEL[t],
    health, bucket: healthBucket(health), status: statusOf(raw, t), start: starts[0] || '', end: ends[ends.length - 1] || '',
    overdue: health === 'late' ? 1 : 0,   /* P1a: الحكم لا عدد المراحل */
    linked: false, home: '' };
}

/* نوع محفظة موطن العمل */
export function workKind(full, raw, portfolioKinds = []) {
  const h = resolveHome(raw, full);
  const pf = h.portfolioId != null ? (full?.portfolios || []).find(p => S(p.id) === S(h.portfolioId)) : null;
  if (!pf) return { kind: '', pfId: '' };
  const council = (full?.councils || []).find(c => S(c.id) === S(pf.council_id)) || null;
  return { kind: resolveKind('portfolio', pf, { kinds: portfolioKinds, council }), pfId: S(pf.id) };
}

/* أعمال المستوى المعدودة التي في نوع محفظة (بطاقة النوع) أو محفظة بعينها */
export function worksOfKind(full, works = [], kind = '', portfolioKinds = []) {
  return (works || []).filter(w => workKind(full, w, portfolioKinds).kind === S(kind));
}
export function worksOfPortfolio(full, works = [], pfId = '') {
  return (works || []).filter(w => S(resolveHome(w, full).portfolioId) === S(pfId));
}

/* عنوان الدرج */
export function drTitle(spec, { full = {}, grid = null } = {}) {
  if (!spec) return '';
  if (spec.type === 'n') return DR_TITLE[spec.a] || '';
  if (spec.type === 'k') return `محافظ ${KIND_LABEL[spec.a] || spec.a}`;
  if (spec.type === 'cell') {
    const col = grid?.cols?.find(c => c.id === spec.b);
    const cn = fixCouncilName(col?.name || (full?.councils || []).find(c => S(c.id) === spec.b)?.name_ar);
    return `${KIND_LABEL[spec.a] || spec.a} · ${cn}`;
  }
  if (spec.type === 'pf') { const p = (full?.portfolios || []).find(x => S(x.id) === spec.a); return p ? (p.name_ar || p.name || '') : 'محفظة'; }
  if (spec.type === 'w') {
    for (const t of ['products', 'initiatives', 'projects']) { const r = (full?.[t] || []).find(x => S(x.id) === spec.a); if (r) return r.name || r.name_ar || ''; }
    return 'عمل';
  }
  return '';
}

/* ═══ C2 «الأرقام تفتح ما وراءها»: قوائم العدّادات ═══
 * المفتاح «<كائن>:<معرّف>:<قائمة>». لكل كائن محلّل نقي واحد يعيد صفوف الرقم بالمرشحات نفسها
 * (الحي، وcountedWork من C1: المغلق والمنجز خارج العدّ). الصفحة ترسم الرقم من rows.length نفسها. */
export const LIST_LABEL = {
  works: 'الأعمال', initiatives: 'المبادرات', projects: 'المشاريع', products: 'المنتجات',
  active: 'الأعمال النشطة', tasks: 'المهام المفتوحة', 'seats-vacant': 'المقاعد الشاغرة', 'reqs-open': 'المتطلبات غير المنجزة'
};
/* المفرد للعدّ في الرقاقة (aria-label) */
export const LIST_UNIT = { active: 'عمل نشط', works: 'عمل', initiatives: 'مبادرة', projects: 'مشروع', products: 'منتج', tasks: 'مهمة', 'seats-vacant': 'مقعد شاغر', 'reqs-open': 'متطلب' };
export const LIST_OWNERS = {
  concept: ['works', 'initiatives', 'projects', 'products'],
  product: ['works', 'initiatives', 'projects'],
  portfolio: ['works', 'initiatives', 'projects', 'products', 'active'],
  org: ['works', 'initiatives', 'projects', 'products'],
  council: ['works', 'tasks', 'seats-vacant', 'reqs-open'],
  tag: ['works']   /* C3: c:tag:<وسم>:works — الأعمال المعدودة بوسم حر */
};

export function parseListKey(v) {
  const m = /^([a-z]+):([^:|]+):([a-z-]+)$/.exec(S(v));
  if (!m || !LIST_OWNERS[m[1]]?.includes(m[3])) return null;
  return { owner: m[1], id: m[2], list: m[3] };
}
export const listKey = (owner, id, list) => `${owner}:${id}:${list}`;
export const listDr = (owner, id, list) => 'c:' + listKey(owner, id, list);

const liveRows = (a) => (a || []).filter(liveWork);
const tagged = (rows, table) => rows.map(raw => ({ kind: 'work', table, raw, id: S(raw.id) }));
/* أعمال (مبادرات ومشاريع) معدودة بشرط موطن */
function countedBy(full, pred) {
  const out = { initiatives: [], projects: [] };
  for (const t of ['initiatives', 'projects']) {
    out[t] = liveRows(full?.[t]).filter(countedWork).filter(r => pred(resolveHome(r, full), r));
  }
  return out;
}
const byName = (a, b) => S(a.raw?.name || a.title).localeCompare(S(b.raw?.name || b.title), 'ar');
function pickWorks(w, list) {
  if (list === 'initiatives') return tagged(w.initiatives, 'initiatives').sort(byName);
  if (list === 'projects') return tagged(w.projects, 'projects').sort(byName);
  /* الأعمال: المشاريع أولاً ثم المبادرات */
  return [...tagged(w.projects, 'projects').sort(byName), ...tagged(w.initiatives, 'initiatives').sort(byName)];
}
const ownerRow = (full, owner, id) => {
  const t = { concept: 'concepts', product: 'products', portfolio: 'portfolios', org: 'orgs', council: 'councils' }[owner];
  return (full?.[t] || []).find(r => S(r.id) === S(id)) || null;
};
const ownerName = (r) => (r ? (r.name_ar || r.name || '') : '');

/**
 * resolveList(full, key, { today, filter, me }) → { key, owner, id, list, title, ownerName, ownerHref, rows, count } | null
 * rows: { kind:'work', table, raw, id } أو { kind:'link', id, title, sub, href }
 */
/* filter: مرشّح سياق القائمة (الفترة والوسوم)؛ الافتراضي سياق الصفحة المعروضة. وصفحة العمل تمرّر سياق القائمة التي فُتح منها (from) */
export function resolveList(full = {}, key = '', { today = '', filter = activeFilter(), me = null } = {}) {
  const k = typeof key === 'string' ? parseListKey(key) : key;
  if (!k) return null;
  const { owner, id, list } = k;
  if (owner === 'tag') {   /* C3: لا صف مالك؛ الوسم نفسه */
    const rows = worksWithTag(full, id);
    const name = canonicalTag(full, id);
    return { key: listKey(owner, normTag(id), list), owner, id: normTag(id), list, title: LIST_LABEL[list], ownerName: '🏷 ' + name,
      ownerHref: '#board?tg=' + encodeURIComponent(name), rows, count: rows.length };
  }
  const o = ownerRow(full, owner, id);
  if (!o || o.deleted_at) return null;
  let rows = [];
  if (owner === 'concept') {
    if (list === 'products') rows = tagged(liveRows(full.products).filter(p => S(p.parent_id) === S(id)), 'products').sort(byName);
    else rows = pickWorks(countedBy(full, (h) => S(h.conceptId) === S(id)), list);
  } else if (owner === 'product') {
    rows = pickWorks(countedBy(full, (h) => S(h.directProductId) === S(id)), list);
  } else if (owner === 'portfolio') {
    if (list === 'products') rows = tagged(liveRows(full.products).filter(p => S(resolveHome(p, full).portfolioId) === S(id)), 'products').sort(byName);
    /* «أعمال نشطة» في بيت المحفظة: أعضاؤها (والمنتجات منها، R1) بلا المنجز والمغلق — تعريف portfolioHome نفسه */
    else if (list === 'active') rows = membersOf(full, id).items.filter(r => !isDone(r) && (!filter || filter(r)))
      .map(r => ({ kind: 'work', table: r._tb, raw: r, id: S(r.id) })).sort(byName);
    else rows = pickWorks(countedBy(full, (h) => S(h.portfolioId) === S(id)), list);
  } else if (owner === 'org') {
    const lv = visibleWorks(full, null, { level: { orgId: S(id), brandId: null }, filter: false });
    const ids = new Set(lv.map(w => S(w.id)));
    if (list === 'products') rows = tagged(liveRows(full.products).filter(p => ids.has(S(p.id))), 'products').sort(byName);
    else rows = pickWorks(countedBy(full, (_h, r) => ids.has(S(r.id))), list);
  } else if (owner === 'council') {
    if (list === 'works') rows = pickWorks(countedBy(full, (h) => S(h.councilId) === S(id)), 'works');
    else if (list === 'tasks' && sharingOn(full)) rows = councilFollowed(full, id, today, { skip: councilCard(full, o, { today }).meeting?.taskId }).groups   /* «يتابعها المجلس» نفسها */
      .flatMap(g => g.rows.map(l => ({ kind: 'link', id: l.id, title: l.task.title || 'مهمة', sub: `${g.name} · ${l.when}`, href: councilHref(id, 'tasks') })));
    else if (list === 'tasks') rows = councilTasks(full, id, { today, card: councilCard(full, o, { today }), me }).own   /* قائمة صفحة المجلس نفسها: بلا مهمة الاجتماع */
      .map(t => ({ kind: 'link', id: t.id, title: t.title, sub: t.due ? 'الاستحقاق ' + dualDate(t.due) : '', href: '#tasks?node=' + encodeURIComponent('council:' + id) }));
    else if (list === 'seats-vacant') rows = seatsOf(full, o).filter(s => !s.over && s.status === 'vacant')
      .map(s => ({ kind: 'link', id: 'seat-' + s.no, title: `المقعد ${s.no}${s.title ? ' · ' + s.title : ''}`, sub: 'شاغر', href: councilHref(id, 'seats') }));
    else if (list === 'reqs-open') rows = reqsOf(full, o, today).filter(r => r.status !== 'done' && r.status !== 'na')
      .map(r => ({ kind: 'link', id: S(r.id), title: r.title, sub: r.state_ar + (r.overdue ? ' · ⚠ متأخر' : ''), href: councilHref(id, 'reqs') }));
  }
  const ownerHref = owner === 'org' ? orgHref(id) : { concept: '#concept?id=', product: '#item?id=', portfolio: '#portfolio?pf=', council: '#council?id=' }[owner] + encodeURIComponent(S(id));
  return { key: listKey(owner, id, list), owner, id: S(id), list, title: LIST_LABEL[list], ownerName: ownerName(o), ownerHref, rows, count: rows.length };
}

/* وجهة «افتح في التشغيل» لقائمة عدّاد: صفحة الكائن نفسها في التشغيل */
export function listOpsHref(k) {
  if (!k) return '#today';
  if (k.owner === 'tag') return '#board?tg=' + encodeURIComponent(k.id);
  if (k.owner === 'council') return councilHref(k.id, k.list === 'reqs-open' ? 'reqs' : 'seats');
  if (k.owner === 'org') return orgHref(k.id);
  return { concept: '#concept?id=', product: '#item?id=', portfolio: '#portfolio?pf=' }[k.owner] + encodeURIComponent(k.id)
    + (k.owner === 'concept' && k.list !== 'products' ? '&tab=works' : k.owner === 'product' ? '&tab=works' : '');
}

/* زر العدّاد: رقم يفتح قائمته (HTML؛ النص كما تعرضه الصفحة، والعدد من القائمة نفسها) */
export function drillAttrs(owner, id, list, n) {
  return `data-dr="${listDr(owner, id, list)}" data-drill-n="${n}" aria-haspopup="dialog" aria-label="${n} ${LIST_UNIT[list] || ''} — اعرض ${LIST_LABEL[list] || ''}"`;
}

/* ─── العودة: from= ─── */
/* قيمة from: مسار الأصل (بلا #) بدرجه مفتوحاً، مثل «concept?id=7&dr=c:concept:7:projects»
   ctx: سياق الصفحة النشط (إن وُجد) يُكتب فيها صراحةً، فالقائمة خارج صفحتها هي نفسها: العدد والسابق والتالي */
export function fromValue(originHash = '', ctx = null) {
  const [v, qs = ''] = S(ctx ? withCtx(originHash, ctx) : originHash).replace(/^#/, '').split('?');
  const q = new URLSearchParams(qs);
  q.delete('from');
  const s = q.toString();
  return v + (s ? '?' + s : '');
}
/* تحليل from: { origin:'#…', view, dr:spec|null, key:parsedListKey|null, ctx:سياق القائمة|null } أو null */
export function parseFrom(v) {
  const s = S(v);
  if (!s || /^[a-z]+:\/\//i.test(s) || s.startsWith('//')) return null;
  const [view, qs = ''] = s.replace(/^#/, '').split('?');
  if (!/^[a-z0-9-]+$/i.test(view)) return null;
  const q = new URLSearchParams(qs);
  const spec = parseDr(q.get('dr'));
  return { origin: '#' + view + (qs ? '?' + qs : ''), view, dr: spec, key: spec?.type === 'c' ? parseListKey(spec.a) : null,
    ctx: hasContextParams(Object.fromEntries(q)) ? parseContext(Object.fromEntries(q)) : null };
}
/* رابط عمل يحمل from */
export const itemHrefFrom = (id, from = '') => '#item?id=' + encodeURIComponent(S(id)) + (from ? '&from=' + encodeURIComponent(from) : '');

/* الخطوة في القائمة التي جاء منها: { prev, next, index, total, label } أو null */
export function stepInList(resolved, itemId) {
  if (!resolved) return null;
  const list = resolved.rows.filter(r => r.kind === 'work');
  const index = list.findIndex(r => r.id === S(itemId));
  if (index < 0) return null;
  return { prev: list[index - 1] || null, next: list[index + 1] || null, index, total: list.length,
    label: `${resolved.ownerName} › ${resolved.title} (${resolved.count})` };
}

/* C2: حارس القائمة بصلاحية صفحتها وميزتها (رابط dr مصنوع لا يكشف ما لا تكشفه الصفحة) */
export function listAllowed(list, { canSee = () => true, tasksEnabled = true, seatsOn = true, reqsOn = true } = {}) {
  if (list === 'tasks') return canSee('tasks') !== false && !!tasksEnabled;
  if (list === 'seats-vacant') return canSee('seats') !== false && !!seatsOn;
  if (list === 'reqs-open') return canSee('reqs') !== false && !!reqsOn;
  return canSee('portfolios') !== false;
}
