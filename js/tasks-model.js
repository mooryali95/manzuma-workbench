/**
 * tasks-model.js  (v6.10)
 * طبقة حساب المهام والهيكل — دوال نقية تقرأ بيانات كل المجالس (store.full).
 *
 * السلسلة: Value › مجلس › محفظة › مفهوم › منتج › مبادرة › مشروع
 *   كل حلقة بعد المحفظة اختيارية؛ العنصر يتبع عنصراً أعلى منه رتبةً فقط
 *   (parent_item_id) وإلا يتبع مفهومه (parent_id).
 * البراند وسم عابر للسلسلة (brand_id على العنصر)، والمهمة قد تُربط به مباشرة.
 */

import { fixCouncilName, TOP_NAME, TOP_NAME_WAS } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { lifeOf } from './lifecycle-model.js';
import { matchText, normalizeAr } from './tasks-match.js';
import { riyadhToday } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { openActionRows } from './task-core.js';

export const ITEM_TABLES = ['products', 'initiatives', 'projects'];
export const KIND_OF = { products: 'product', initiatives: 'initiative', projects: 'project' };
export const RANK = { cmo: 0, council: 1, portfolio: 2, concept: 3, product: 4, initiative: 5, project: 6 };
export const LEVEL = {
  cmo:        { icon: '★', label: TOP_NAME },
  council:    { icon: '◼', label: 'مجلس' },
  portfolio:  { icon: '▤', label: 'محفظة' },
  concept:    { icon: '💡', label: 'مفهوم' },   /* v6.35: أيقونات موحّدة في كل الواجهة */
  product:    { icon: '📦', label: 'منتج' },
  initiative: { icon: '🚀', label: 'مبادرة' },
  project:    { icon: '🏗', label: 'مشروع' },
  brand:      { icon: '◆', label: 'براند' },
  org:        { icon: '🏢', label: 'كيان' }   /* N1: مهام الكيان */
};
export const CMO_ID = 'cmo';
const DEFAULT_COUNCIL = 'council_manzuma';

/* الابن يجب أن يكون أدنى رتبة من أبيه (لا منتج تحت مشروع) */
export function canNest(parentKind, childKind) {
  return RANK[parentKind] != null && RANK[childKind] != null && RANK[childKind] > RANK[parentKind];
}

/* اسم مختصر للمجلس يُطابَق في الكلام: «المجلس التنفيذي لمنظومة» ← «منظومة» */
function councilAliases(name) {
  const short = String(name || '').replace(/^(ال)?مجلس\s+(ال)?تنفيذي\s+(ل|لـ)?/, '').replace(/^مجلس\s+/, '').trim();
  return short && short !== name ? [short, 'مجلس ' + short] : [];
}

/**
 * يبني فهرس العقد من البيانات الكاملة.
 * يعيد { nodes: Map(key → node), list: node[] } حيث key = `${level}:${id}`
 * و level للعناصر هو 'item' (ونوعها في kind).
 */
/* v6.56 «التسطيح»: opts.flat — المحفظة تحمل المبادرات والمشاريع مباشرة.
   المفهوم (الخط) والمنتج (البراند) يبقيان عقدتين مخفيتين (hidden:true) كي تعمل المطابقة والمهام والالتقاط،
   وكل عقدة عنصر في الوضعين تحمل lineId/lineName (الخط)، و inheritedBrandId إن ورثت براند منتجها. */
export function buildHierarchy(full, councils = [], opts = {}) {
  const f = full || {};
  const flat = !!opts.flat;
  const nodes = new Map();
  const add = (n) => { nodes.set(n.key, n); return n; };
  add({ key: 'cmo:' + CMO_ID, level: 'cmo', kind: 'cmo', id: CMO_ID, name: TOP_NAME,
        aliases: [TOP_NAME_WAS, 'المكتب الام', 'المكتب', 'cmo'], parentKey: null });

  const cList = councils.length ? councils : (f.councils || []);
  for (const c of cList) {
    add({ key: 'council:' + c.id, level: 'council', kind: 'council', id: c.id, name: fixCouncilName(c.name_ar),
          aliases: councilAliases(c.name_ar), icon: c.icon, color: c.color, parentKey: 'cmo:' + CMO_ID });
  }
  const councilKey = (cid) => {
    const k = 'council:' + (cid || DEFAULT_COUNCIL);
    return nodes.has(k) ? k : 'cmo:' + CMO_ID;
  };
  /* v6.64: مصفاة واحدة (isLive): المؤرشف بنفسه أو تبعاً لأبيه، والمحذوف، خارج الهيكل */
  /* opts.includeArchived («يشمل المؤرشف»): المؤرشف يبقى وتُعلَّم عقدته archived فيُعرض خافتاً */
  const L0 = lifeOf(f);
  const all = !!opts.includeArchived;
  const L = all ? { isLive: (tb, r) => !!r && !r.deleted_at } : L0;
  const dim = (tb, r) => all && !L0.isLive(tb, r);
  for (const c of cList) { const n = nodes.get('council:' + c.id); if (n && dim('councils', c)) n.archived = true; }
  for (const p of (f.portfolios || []).filter(x => L.isLive('portfolios', x))) {
    add({ key: 'portfolio:' + p.id, level: 'portfolio', kind: 'portfolio', id: p.id, name: p.name_ar, archived: dim('portfolios', p),
          color: p.color, parentKey: councilKey(p.council_id) });
  }
  for (const c of (f.concepts || []).filter(x => x.is_active !== false && L.isLive('concepts', x))) {
    const pk = c.portfolio_id && nodes.has('portfolio:' + c.portfolio_id) ? 'portfolio:' + c.portfolio_id : councilKey(c.council_id);
    const cn = add({ key: 'concept:' + c.id, level: 'concept', kind: 'concept', id: c.id, name: c.name || c.name_ar || '', parentKey: pk, archived: dim('concepts', c) });
    if (flat) cn.hidden = true;
    if (c.is_default_line) cn.defaultLine = true;
  }
  const items = [];
  /* v6.41: البراند الملغى (غير نشط) لا يُحسب وسماً على عناصره */
  const liveBrands = new Set((f.brands || []).filter(x => x.is_active !== false).map(x => String(x.id)));
  for (const tb of ITEM_TABLES) {
    for (const i of (f[tb] || []).filter(x => x.is_active !== false && L.isLive(tb, x))) {
      items.push(add({ key: 'item:' + i.id, level: 'item', kind: KIND_OF[tb], table: tb, id: i.id, name: i.name || i.name_ar || '',
        brandId: i.brand_id && liveBrands.has(String(i.brand_id)) ? i.brand_id : null, entityId: i.entity_id || null, planId: i.planner_project_id || null,
        raw: i, parentKey: null, archived: dim(tb, i) }));
    }
  }
  /* الأب: عنصر أعلى رتبة إن وُجد، وإلا المفهوم، وإلا المجلس الافتراضي */
  /* S1: الموطن من resolveHome (يتسامح مع parent_id المشير إلى منتج، وportfolio_id/council_id المباشرين) */
  const pfKey = (id) => (id && nodes.has('portfolio:' + id) ? 'portfolio:' + id : null);
  for (const n of items) {
    const h = n.home = resolveHome(n.raw, f);
    const pi = (n.raw.parent_item_id && nodes.get('item:' + n.raw.parent_item_id)) || (h.productId && nodes.get('item:' + h.productId)) || null;
    const cNode = h.conceptId ? nodes.get('concept:' + h.conceptId) : null;
    const fallback = () => pfKey(h.portfolioId) || councilKey(h.councilId && nodes.has('council:' + h.councilId) ? h.councilId : null);
    if (flat && n.kind === 'product') n.hidden = true;
    const parentHome = pi && (pi.home || resolveHome(pi.raw, f));
    const sameParent = parentHome && parentHome.councilId === h.councilId && parentHome.portfolioId === h.portfolioId;
    const differentLine = cNode && pfKey(h.portfolioId) && cNode.parentKey !== pfKey(h.portfolioId);
    if (flat && n.kind !== 'product') {
      /* v6.56: عنصر أعلى غير منتج ← محفظة التجاوز ← محفظة المفهوم ← المجلس */
      if (sameParent && pi.kind !== 'product' && canNest(pi.kind, n.kind)) n.parentKey = pi.key;
      else if (pfKey(h.portfolioId)) n.parentKey = pfKey(h.portfolioId);   /* S1: أسبقية resolveHome وحدها */
      else if (cNode) n.parentKey = cNode.parentKey;
      else n.parentKey = fallback();
    }
    else if (sameParent && canNest(pi.kind, n.kind)) n.parentKey = pi.key;
    else if (differentLine) n.parentKey = fallback();
    else if (cNode) n.parentKey = cNode.key;
    else n.parentKey = fallback();
  }
  /* v6.56: الخط (المفهوم) لكل عنصر من موطنه، والبراند الموروث من المنتج الأب */
  const conceptRows = new Map((f.concepts || []).map(c => [String(c.id), c]));
  const rawOf = new Map(items.map(n => [String(n.id), n.raw]));
  for (const n of items) {
    const c = n.home.conceptId != null ? conceptRows.get(String(n.home.conceptId)) : null;
    n.lineId = c ? c.id : null;
    n.lineName = c ? (c.name || c.name_ar || '') : '';
    n.lineDefault = !!c?.is_default_line;
    const parId = n.raw.parent_item_id || n.home.productId;
    const par = parId ? rawOf.get(String(parId)) : null;
    n.inheritedBrandId = !n.brandId && par && (par.entity_type === 'منتج' || nodes.get('item:' + par.id)?.kind === 'product')
      && par.brand_id && liveBrands.has(String(par.brand_id)) ? par.brand_id : null;
  }
  /* N1: الكيان عقدة ربط للمهام فقط (تحت Value)؛ لا يعيد ترتيب المجالس — شجرته في task-pf-model */
  for (const o of (f.features?.orgTasks ? f.orgs || [] : []).filter(x => !x.deleted_at)) {   /* قبل v6_110: لا عقدة */
    add({ key: 'org:' + o.id, level: 'org', kind: 'org', id: o.id, name: o.name_ar || o.name || '', parentKey: 'cmo:' + CMO_ID });
  }
  for (const b of (f.brands || []).filter(x => x.is_active !== false)) {
    add({ key: 'brand:' + b.id, level: 'brand', kind: 'brand', id: b.id, name: b.name, color: b.color,
          description: b.description, parentKey: null });
  }
  /* العمق (للمطابقة: الأعمق أدق) */
  for (const n of nodes.values()) n.depth = chain(nodes, n.key).length;
  return { nodes, list: [...nodes.values()] };
}

export function chain(nodes, key) {
  const out = [];
  let n = nodes.get(key);
  const seen = new Set();
  while (n && !seen.has(n.key)) { seen.add(n.key); out.unshift(n); n = n.parentKey ? nodes.get(n.parentKey) : null; }
  return out;
}

export const taskKey = (t) => !t?.link_level ? null : t.link_level === 'cmo' ? 'cmo:' + CMO_ID : `${t.link_level}:${t.link_id}`;

export function nodeLabel(n) {
  if (!n) return '';
  return ['product', 'initiative', 'project'].includes(n.kind) ? `${LEVEL[n.kind].label}: ${n.name}` : n.name;
}

/* v6.56: السلسلة بلا العقد المخفية (الخط والمنتج في وضع التسطيح)، والعقدة نفسها تبقى */
export function visibleChain(nodes, key) {
  return chain(nodes, key).filter(n => !n.hidden || n.key === key);
}

/* المسار المعروض: بلا «Value» إلا إن كان هو المستوى المربوط
   v6.56: ويتخطى العقد المخفية؛ chain() يبقى كاملاً لمن يحتاج السلسلة الحقيقية */
export function pathOf(nodes, key) {
  const c = visibleChain(nodes, key);
  return c.length > 1 ? c.filter(n => n.level !== 'cmo') : c;
}

/* v6.56: البراند الفعلي للعقدة (المباشر ثم الموروث من المنتج الأب) */
export const brandOf = (n) => n?.brandId ?? n?.inheritedBrandId ?? null;
/* الوسم الصريح أو الموروث من المنتج أخصّ من مجلس مخصّص بالكامل لبراند. */
export const workBrand = (node, council) => brandOf(node) ?? node?.raw?.brand_id ?? council?.brand_id ?? null;

/* هل العقدة key داخل نطاق العقدة scopeKey؟ (البراند: كل ما يحمله وما تحته) */
export function isUnder(nodes, key, scopeKey) {
  if (!key || !scopeKey) return false;
  if (key === scopeKey) return true;
  const sc = nodes.get(scopeKey);
  const c = chain(nodes, key);
  /* v6.56: البراند يطابق أيضاً البراند الموروث من المنتج الأب (brandOf) */
  if (sc?.level === 'brand') return c.some(n => brandOf(n) != null && String(brandOf(n)) === String(sc.id));
  return c.some(n => n.key === scopeKey);
}

/* v6.74 (الأداء): عدد المفاتيح تحت كل عقدة دفعة واحدة — يعادل isUnder(nodes, k, scope) لكل نطاق غير البراند،
   بكلفة O(المفاتيح × العمق) بدل O(العقد × المفاتيح × العمق) */
export function countUnder(nodes, keys) {
  const out = new Map();
  const inc = (k) => out.set(k, (out.get(k) || 0) + 1);
  for (const key of keys) {
    if (!key) continue;
    const c = chain(nodes, key);
    if (!c.length) { inc(key); continue; }
    const seen = new Set();
    for (const n of c) if (!seen.has(n.key)) { seen.add(n.key); inc(n.key); }
    if (!seen.has(key)) inc(key);
  }
  return out;
}

/* القمة تُخاطَب باسمها في أول النص وحده: «لـ Value …»، «مهمة: لـ value: …»، «يا سيري مهمة لـ Value»، «Value: …». الثانية ما كُتب من الاسم، فيُحذف من العنوان بحالته.
   ليست عنواناً: «لـ Value proposition» و«لـ Value-based pricing» (الاسم يكمله حرف لاتيني) */
const TOP_ADDRESS = /^((?:(?:يا\s*)?سيري[،,\s]+)?(?:مهم[ةه][\s:：،,\-–]+)?)(?:((?:لـ|ل|إلى|الى)\s*)(value)(?=[\s:：،,]|[-–](?!\s*[a-z])|$)(?!\s+[a-z])|(value)\s*(?=[:：،]|$))/i;
/* كيان أو براند أو مجلس يبدأ اسمه بـ«Value» («Value العقارية») أخصّ من القمة */
const namesNode = (rest, hierarchy) => { const t = normalizeAr(rest) + ' ';
  return hierarchy.list.some(n => n.level !== 'cmo' && [n.name, ...(n.aliases || [])].some(x => { const k = normalizeAr(x);
    return /^value./.test(k) && t.startsWith(k) && !/[\p{L}\p{N}]/u.test(t[k.length]); })); };
/* مطابقة نص الالتقاط بكل المستويات */
export function matchNodes(text, hierarchy) {
  const s = String(text || '').trim(), at = s.match(TOP_ADDRESS);
  if (at && !namesNode(s.slice(at[1].length + (at[2] || '').length), hierarchy)) return { level: 'cmo', id: CMO_ID, said: at[3] || at[4], confidence: 'high', alts: null };
  /* «Value» كلمة إنجليزية شائعة (value proposition، earned value): لا تدخل المطابقة بالاحتواء */
  const pool = hierarchy.list.map(n => ({ id: n.key, level: n.level, name: n.level === 'cmo' ? TOP_NAME_WAS : n.name, aliases: n.aliases, depth: n.depth }));
  const m = matchText(text, pool);
  if (!m) return null;
  const toLink = (key) => { const n = hierarchy.nodes.get(key); return { level: n.level, id: n.id }; };
  return { ...toLink(m.id), said: m.said, confidence: m.confidence, alts: m.alts ? m.alts.map(a => toLink(a.id)) : null };
}

/* ─── المهام: تصنيف الموجز والقوائم ─────────────────────────────── */
/* v6.58 (D-03): يوم الرياض لا يوم الجهاز — مصدر واحد هو riyadhToday في dates.js */
export function todayISO(now = Date.now()) {
  return riyadhToday(now);
}

export function briefOf(tasks) {
  const fresh = (tasks || []).filter(t => t.is_new && !t.done);
  return {
    fresh,
    low: fresh.filter(t => t.link_level && t.confidence === 'low'),
    inbox: fresh.filter(t => !t.link_level),
    sure: fresh.filter(t => t.link_level && t.confidence !== 'low')
  };
}

/* مجموعات «مهامي»: متأخرة · اليوم · قادمة · بلا موعد · منجزة مؤخراً */
export function groupTasks(tasks, now = Date.now()) {
  const t0 = todayISO(now);
  const open = (tasks || []).filter(t => !t.done && t.link_level);
  const by = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || String(a.created_at).localeCompare(String(b.created_at));
  const weekAgo = new Date(now - 7 * 86400000).toISOString();
  /* v6.22: العاجلة أولاً داخل «متأخرة» و«اليوم» و«بلا موعد»؛ القادمة بالتاريخ ثم الأولوية */
  const pr = (t) => Number(t.priority) || 2;
  const byPrio = (a, b) => pr(b) - pr(a) || by(a, b);
  const byDate = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || pr(b) - pr(a) || by(a, b);
  return {
    overdue:  open.filter(t => t.due_date && t.due_date < t0).sort(byPrio),
    today:    open.filter(t => t.due_date === t0).sort(byPrio),
    upcoming: open.filter(t => t.due_date && t.due_date > t0).sort(byDate),
    undated:  open.filter(t => !t.due_date).sort(byPrio),
    done:     (tasks || []).filter(t => t.done && (t.done_at || '') >= weekAgo)
                .sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)))
  };
}

/* المصدر المقبول في القاعدة (قيد v6_10)، وأصل المهمة للعرض والفلترة:
   ما جاء من اجتماع MI أو ورشة يُحفظ «manual» وأصله في سجل المهمة، والصفوف الأقدم تحمله في source نفسه */
export const TASK_SOURCES = ['manual', 'siri', 'photo'];
/* v6_115 توسّع القيد: الاجتماع والورشة مصدران بذاتهما (wide = المشاركة مفعّلة) */
export const sourcesOf = (wide) => (wide ? [...TASK_SOURCES, 'mi', 'workshop'] : TASK_SOURCES);
export const dbSource = (t, wide = false) => (sourcesOf(wide).includes(t?.source) ? t.source : 'manual');
export function taskSource(t) {
  if (t?.source && t.source !== 'manual') return t.source;
  const h = Array.isArray(t?.history) ? t.history : [];
  return h.some(x => x?.mi_meeting) ? 'mi' : h.some(x => x?.workshop) ? 'workshop' : 'manual';
}

/* مهام الخطة القريبة من خطة المخطِّط: ورقية، غير مكتملة، تنتهي خلال days أو متأخرة */
/* v6.24: تكليفات القرارات المفتوحة بشكل المهمة، لتمرّ بالنطاق والفلاتر نفسها (تعريفها في task-core) */
export const decisionTasks = (decisions) => openActionRows(decisions);

export function nearPlanTasks(plan, now = Date.now(), days = 7) {
  const tasks = plan?.tasks || [];
  const t0 = todayISO(now);
  const until = todayISO(now + days * 86400000);
  const out = [];
  tasks.forEach((t, i) => {
    const isSummary = tasks[i + 1] && (tasks[i + 1].level || 0) > (t.level || 0);
    if (isSummary || t.milestone || (t.percent || 0) >= 100 || !t.finish) return;
    if (t.finish <= until) out.push({ name: t.name, finish: t.finish, percent: t.percent || 0,
      critical: !!t.critical, late: t.finish < t0, resource: t.resource || t.owner || t.assignee || null });
  });
  return out.sort((a, b) => (b.late - a.late) || (b.critical - a.critical) || a.finish.localeCompare(b.finish));
}

/* اسم المبادرة المتولدة: «البراند – الجهة» */
export const brandInitiativeName = (brandName, entityName) => `${brandName} – ${entityName}`;

/* ─── v6.14: فهم الموعد والمسؤول من نص الالتقاط ──────────────────
   «غداً»، «بعد غد»، «بعد ٣ أيام»، «الأحد» (القادم)، «الأسبوع القادم»، «اليوم»
   و«@أحمد» للمسؤول. تعيد النص بعد حذف ما فُهم، فلا يتكرر في العنوان. */
const WEEKDAYS = [
  ['الاحد', 'الأحد'], ['الاثنين', 'الإثنين'], ['الثلاثاء', 'الثلاثا'], ['الاربعاء', 'الأربعاء'],
  ['الخميس'], ['الجمعه', 'الجمعة'], ['السبت']
];
const toLatinDigits = (s) => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

export function parseCapture(text, now = Date.now()) {
  let s = ' ' + toLatinDigits(String(text || '')) + ' ';
  let due = null, assignee = null;
  const at = (days) => todayISO(now + days * 86400000);
  const take = (re, fn) => {
    if (due) return;
    const m = s.match(re);
    if (!m) return;
    due = fn(m);
    s = s.replace(m[0], ' ');
  };
  const pre = '(?:\\s(?:في|يوم|موعدها|قبل)\\s*)?';
  take(new RegExp(pre + '\\sبعد\\s+(\\d{1,3})\\s*(?:يوم|أيام|ايام|يوما|يوماً)(?=\\s)'), m => at(Number(m[1])));
  take(new RegExp(pre + '\\sبعد\\s+يومين(?=\\s)'), () => at(2));
  take(new RegExp(pre + '\\sبعد\\s+(?:غد|غدا|غداً|بكرة|بكره)(?=\\s)'), () => at(2));
  take(new RegExp(pre + '\\s(?:غدا|غداً|بكرة|بكره)(?=[\\s،,.])'), () => at(1));
  take(new RegExp(pre + '\\s(?:الأسبوع|الاسبوع)\\s+(?:القادم|الجاي|المقبل)(?=\\s)'), () => at(7));
  take(new RegExp(pre + '\\sاليوم(?=[\\s،,.])'), () => at(0));
  if (!due) {
    const names = WEEKDAYS.flat().map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    take(new RegExp(pre + '\\s(' + names + ')(?:\\s+(?:القادم|الجاي|المقبل))?(?=[\\s،,.])'), m => {
      const idx = WEEKDAYS.findIndex(ws => ws.includes(m[1]));
      const d = new Date(now).getDay();
      return at(((idx - d + 7) % 7) || 7);
    });
  }
  const a = s.match(/\s@([^\s،,.@]{2,30})/);
  if (a) { assignee = a[1].replace(/_/g, ' '); s = s.replace(a[0], ' '); }
  /* v6.22: «عاجل» أو «!» للأولوية، و«كل أسبوع» أو «أسبوعياً» للتكرار */
  let priority = null, recur = null;
  const u = s.match(/\s(?:عاجل|عاجلة|عاجله|ضروري)(?=[\s،,.!])|!+(?=\s*$)/);
  if (u) { priority = 3; s = s.replace(u[0], ' '); }
  const R = [['daily', /\s(?:كل\s+يوم|يوميا|يومياً)(?=[\s،,.])/], ['weekly', /\s(?:كل\s+(?:أسبوع|اسبوع)|أسبوعيا|أسبوعياً|اسبوعيا|اسبوعياً)(?=[\s،,.])/],
             ['monthly', /\s(?:كل\s+شهر|شهريا|شهرياً)(?=[\s،,.])/]];
  for (const [k, re] of R) { const m = s.match(re); if (m) { recur = k; s = s.replace(m[0], ' '); break; } }
  if (!recur) {   /* «كل أحد» = أسبوعي وموعده الأحد القادم */
    const names = WEEKDAYS.flat().map(w => w.replace(/^ال/, '')).join('|');
    const m = s.match(new RegExp('\\sكل\\s+(' + names + ')(?=[\\s،,.])'));
    if (m) {
      recur = 'weekly'; s = s.replace(m[0], ' ');
      if (!due) {
        const idx = WEEKDAYS.findIndex(ws => ws.some(w => w.replace(/^ال/, '') === m[1]));
        const d = new Date(now).getDay();
        due = at(((idx - d + 7) % 7) || 7);
      }
    }
  }
  if (recur && !due) due = at(0);
  return { text: s.replace(/\s+/g, ' ').replace(/[\s،,]+$/, '').trim(), due, assignee, priority, recur };
}

export const PRIORITY = { 3: 'عاجلة', 2: 'مهمة', 1: 'عادية' };
export const RECUR = { daily: 'يومياً', weekly: 'أسبوعياً', monthly: 'شهرياً' };

/* الموعد التالي لمهمة متكررة: يُبنى على موعدها ويتقدم حتى يتجاوز اليوم،
   فإنجاز مهمة أسبوعية متأخرة ثلاثة أسابيع لا يولّد ثلاث مهام متأخرة. */
export function nextOccurrence(due, recur, now = Date.now()) {
  if (!RECUR[recur]) return null;
  const t0 = todayISO(now);
  const d = new Date((due || t0) + 'T12:00:00Z');
  const step = () => {
    if (recur === 'daily') d.setUTCDate(d.getUTCDate() + 1);
    else if (recur === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
    else {
      const day = d.getUTCDate();
      d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last));   /* ٣١ يناير ← ٢٨ فبراير */
    }
  };
  do step(); while (d.toISOString().slice(0, 10) <= t0);
  return d.toISOString().slice(0, 10);
}

/* تأجيل: غداً · بعد يومين · الأحد القادم (بداية أسبوع العمل) · بعد أسبوع */
export function postponeTo(kind, now = Date.now()) {
  const at = (days) => todayISO(now + days * 86400000);
  if (kind === 'tomorrow') return at(1);
  if (kind === '2d') return at(2);
  if (kind === 'sunday') { const d = new Date(now).getDay(); return at(((0 - d + 7) % 7) || 7); }
  if (kind === 'week') return at(7);
  return null;
}
