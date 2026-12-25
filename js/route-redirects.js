/**
 * route-redirects.js (S5 «دمج المكرر»)
 * خريطة واحدة للمسارات المكررة ← صفحتها المعتمدة. دوال نقية بلا DOM (مختبرة).
 * لا يُحذف شيء للمستخدم: كل مسار قديم يُحوَّل (replaceState) بكل معاملاته ومستواه (f_o/f_b).
 *
 *  القرار:
 *   • T4 ب «الكيان في الأعلى»: «الكيانات» (#councils) كل الكيانات دائماً بأربعة أزرار (gv)، والكيان الواحد صفحته (#org?o=&tab=).
 *     #councils بكيان مكتوب في الرابط · #entities · #seats · #reqs · #lenses · #brands بلا براند · #governance · #board?v=xmatrix|g=ckind
 *     ← زرّها في «الكيانات»، أو تبويبها في صفحة الكيان حين يسري كيان (levelOrg). و#councils وحده يكتب f_o= فتتفق الصفحة والشريط والذاكرة.
 *   • الملخص #home في القمة ولكل كيان؛ #lenses?lv=org يُحوَّل إليه.
 *   • الشجرة زر في «الكيانات» (#councils?gv=tree) وتبويب في صفحة الكيان (tab=tree)؛ #map?mt=tree و#tree و#tree?mode=big يُحوَّلان إليها بفلاترها (f_*, hb, arch, q)،
 *     و#tree?mode=cards يبقى «كل المحافظ» كما كان (v6.61).
 *   • #matrix (المنتجات × البراندات) ليس مكرراً لمقارنة الكيانات فيبقى في «البراندات».
 *   • Q3 «الخطة صفحة واحدة»: #roadmap?view=board|plan|annual|formation ← #roadmap?pv=… (plan-unify-model.js)،
 *     و#roadmap بمعاملات الجانت ← pv=gantt. الملف التنفيذي ونظرة 2027 صفحتان وثيقتان باقيتان.
 *   • N4: «الوارد من MI» في قسم «الورش»: #admin?tab=archive&sub=mi ← #workshops?sub=mi.
 *   • T4 «صفحة المجلس»: #councils?f_c=ID (مجلس واحد) و#councils?council=ID و#seats?council=ID و#reqs?council=ID ← #council?id=ID[&sec=…].
 *   • T5 «بيت واحد لكل وظيفة»: الخرائط صفحة واحدة #map بثلاثة أوضاع (حول عنصر، mt=rel، mt=graph)؛
 *     #relations ← #map?mt=rel، وmt=net القديم ← «حول عنصر» (#map بلا mt).
 */

import { legacyPlanParams } from './plan-unify-model.js';
import { deskRedirect } from './desk-model.js';   /* R5 */
import { ORG_TAB_OF_GV, GV_OF_ORG_TAB } from './nav-model.js';

/* R5 «مكتب التشغيل»: «الهيكل» و«الوسوم» خرجا من «الإدارة» إلى أدوات التشغيل؛ الروابط العميقة القديمة تُحوَّل بمعاملاتها */
export const ADMIN_TOOL_ROUTES = { structure: 'build', tags: 'tags' };

const S = (x) => String(x ?? '');
const without = (p, ...keys) => { const o = { ...p }; for (const k of keys) delete o[k]; return o; };

/* معاملات صفحات تقاعدت لا معنى لها في الصفحة الجديدة */
const OLD = ['lv', 'lvo', 'lvk', 'lb', 'cg', 'gv', 'v', 'g', 'cell', 'gt'];
/* قائمة من مجلس واحد تبقى قائمة («X,») فلا يقرؤها الموجّه رابطاً إلى صفحة ذلك المجلس */
const listOf = (p) => (S(p.f_c) && !S(p.f_c).includes(',') ? { ...p, f_c: S(p.f_c) + ',' } : p);
/* زر «الكيانات» (gv؛ '' = الزر الأول) في القمة، أو تبويب صفحة الكيان الموافق حين يسري كيان */
function place(org, gv, p, extra = {}) {
  const rest = without(p, ...OLD, 'o', 'tab');
  if (org) return { view: 'org', params: { o: org, ...rest, f_o: org, ...(ORG_TAB_OF_GV[gv] ? { tab: ORG_TAB_OF_GV[gv] } : {}), ...extra } };
  return { view: 'councils', params: { ...(gv ? { gv } : {}), ...listOf(rest), f_o: S(p.f_o).includes(',') ? p.f_o : '', ...extra } };
}

/* معاملات الخريطة ← الشجرة: [الباقي، { at }] */
/* f_s=noplan: لا وسم حالة له في شريط السياق، فتنتقل الحالات كما هي إلى vs (شارة تُزال في الشجرة) */
const HEALTH_OF = { plan: ['on_track', 'at_risk'] };
const treeParams = (p) => {
  const s = S(p.f_s).split(',').filter(Boolean), vs = s.includes('noplan') ? s.flatMap(v => HEALTH_OF[v] || [v]).join(',') : '';
  return [without(p, 'mt', 'mode', 'key', ...(vs ? ['f_s'] : [])), { .../^(council|portfolio|concept|item):/.test(S(p.key)) ? { at: p.key } : {}, ...(vs ? { vs } : {}) }];
};

/**
 * redirectRoute(view, params, opts) → { view, params } أو null. كل تحويل قفزة واحدة: وجهته لا تُحوَّل.
 * levelBrand: البراند الساري معه، لرابط شجرة بلا مستوى مكتوب (كان يبقى فيه).
 * levelOrg: الكيان الساري قبل التحويل (الرابط ثم الذاكرة، يحسبه الموجّه)؛ '' في القمة، وnull ← الكيان الواحد المكتوب في الرابط.
 */
export function redirectRoute(view, params = {}, { canSeePortfolios = true, canSeeTree = true, orgsEnabled = true, brandsEnabled = true, levelOrg = null, levelBrand = '' } = {}) {
  const p = params || {};
  /* R5/T2: #tasks · #mine · #queue ← أقسام «اليوم» (#today?dk=…) في الوضعين */
  { const d = deskRedirect(view, p); if (d) return d; }
  /* R5: #admin?tab=structure|tags ← #build | #tags (في الوضعين؛ الأداتان صفحتا تشغيل) */
  if (view === 'admin' && ADMIN_TOOL_ROUTES[S(p.tab)]) return { view: ADMIN_TOOL_ROUTES[S(p.tab)], params: without(p, 'tab') };
  const org = !orgsEnabled ? '' : levelOrg ?? (S(p.f_o).includes(',') ? '' : S(p.f_o));
  const toPortfolios = (o, extra) => place(o, canSeePortfolios ? 'pf' : canSeeTree ? 'tree' : 'councils', p, canSeePortfolios ? extra : {});
  /* T4 «الشجرة»: الروابط القديمة قفزة واحدة إليها، والعنصر المفتوح (key) ← at؛ وبلا صلاحيتها «حول عنصر» */
  if ((view === 'map' && S(p.mt) === 'tree') || (view === 'tree' && p.mode !== 'cards')) return canSeeTree ? place(org, 'tree', ...treeParams(levelBrand && orgsEnabled && !('f_o' in p) && !('f_b' in p) ? { ...p, f_b: levelBrand } : p)) : { view: 'map', params: without(p, 'mt', 'mode') };
  /* «الحوكمة» اسم مستعار قديم: محافظها «الأعمال» ومجالسها «كل المجالس» */
  if (view === 'governance') {
    return ['pf', 'portfolios'].includes(S(p.gt)) && canSeePortfolios ? { view: 'board', params: { ...without(p, 'gt'), ...(org ? { f_o: org } : {}) } } : place(org, 'councils', p);
  }
  if (view === 'entities') return org && S(p.dr).startsWith('cell:') ? place(org, 'pf', p, { by: 'council' }) : place(org, '', p);
  /* وحّد رابط الجانت قبل اشتقاق المستوى. f_pf الصريح يسبق pf القديم حتى عند المسح. */
  if ((view === 'roadmap' || view === 'structure') && ('pf' in p || 'council' in p)) {
    const next = without(p, 'pf', 'council');
    if ('pf' in p) next.f_pf ??= p.pf;
    if ('council' in p) next.f_c ??= p.council;
    /* Q3: #roadmap?pf= رابط الجانت القديم: يبقى جانتاً في الصفحة الموحدة */
    if (view === 'roadmap' && !('pv' in p) && !('view' in p)) return { view, params: { pv: 'gantt', ...next } };
    return { view, params: next };
  }
  /* Q3: صفحات الخطة السبع صارت صفحة واحدة بمبدّل عرض (بعد توحيد النطاق أعلاه) */
  if (view === 'roadmap') { const next = legacyPlanParams(p); if (next) return { view, params: next }; }
  /* T5: «خريطة العلاقات» وضع داخل الخريطة: #relations?… ← #map?mt=rel&… بكل معاملاتها */
  if (view === 'relations') return { view: 'map', params: { mt: 'rel', ...without(p, 'mt') } };
  /* T5: معامل الوضع القديم mt=net («🗺 شبكة» = حول عنصر) ← الخريطة بلا mt */
  if (view === 'map' && S(p.mt) === 'net') return { view: 'map', params: without(p, 'mt') };
  if (view === 'tree') {   /* mode=cards */
    const keep = Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('f_')));
    return canSeePortfolios || !canSeeTree ? { view: 'board', params: keep } : place(org, 'tree', keep);
  }
  /* T4: رابط صريح إلى مجلس واحد ← صفحته. القائمة (أكثر من مجلس، أو «X,» بقيت من قائمة) والفلتر الفارغ يبقيان على القائمة؛
     والمجلس المحفوظ في الذاكرة لا يصل إلى هنا: التحويل من معاملات الرابط وحدها قبل استعادة المحفوظ */
  if (['councils', 'seats', 'reqs'].includes(view)) {
    const id = S(p.council) || (view === 'councils' && !S(p.f_c).includes(',') ? S(p.f_c) : '');
    if (id) return { view: 'council', params: { id, ...(view === 'councils' ? {} : { sec: view }), ...without(p, 'council', 'f_c', 'f_pf', 'id', 'sec', 'tpl', 'gv', 'cg') } };
  }
  /* «الكيانات»: الكيان المكتوب في الرابط (أو براند وحده) يفتح صفحته، والمحفوظ لا: الرابط بلا كيان يعني «الكل» */
  if (view === 'councils') {
    const at = S(p.f_o) || (!('f_o' in p) && S(p.f_b)) ? org : '';
    const { cq, cs, ...rest } = p;
    if (S(cq) && !('fq' in p)) rest.fq = S(cq);
    if (S(cs) && !('fs_cs' in p)) rest.fs_cs = S(cs);
    /* فلتر قائمة المجالس بلا زر ← «كل المجالس» */
    const list = !p.gv && (p.cg === 'type' || Object.entries(rest).some(([k, v]) => S(v) && (k === 'fq' || k === 'f_c' || k.startsWith('fs_'))));
    if (at) return place(at, ORG_TAB_OF_GV[p.gv] ? p.gv : 'councils', rest);
    if (list || 'cq' in p || 'cs' in p || 'cg' in p || !('f_o' in p)) return place('', list ? 'councils' : S(p.gv), rest);
    return null;
  }
  if (view === 'seats') return place(org, 'councils', p);
  if (view === 'reqs' && !p.tpl) return place(org, 'councils', { ...p, ...(org || p.ql ? {} : { ql: 'org' }) }, { cv: 'reqs' });
  if (view === 'brands' && brandsEnabled && !p.b && !p.f_b && !p.pick) return place(org, 'brands', without(p, 'b', 'f_b', 'pick'));
  if (view === 'org' && (!p.o || !orgsEnabled)) {
    if (org) return { view, params: { ...p, o: org, f_o: org } };
    return p.look ? { view: 'home', params: { ...without(p, 'o', 'tab'), f_o: '' } } : place('', GV_OF_ORG_TAB[p.tab] || '', p);
  }
  if (view === 'home' && p.look && org) return { view: 'org', params: { o: org, ...without(p, 'o'), f_o: org } };   /* «منظور» الكيان في صفحته */
  /* N4: «الوارد من MI» صار في قسم «الورش»؛ #admin?tab=archive&sub=mi (ومنه #archive?sub=mi) ← #workshops?sub=mi بمعاملاته */
  if (view === 'admin' && S(p.tab) === 'archive' && S(p.sub) === 'mi') return { view: 'workshops', params: { sub: 'mi', ...without(p, 'tab', 'sub') } };
  if (view === 'board' && p.v === 'xmatrix') return toPortfolios(org);
  if (view === 'board' && p.g === 'ckind') return place(org, 'councils', p);
  if (view === 'lenses') {
    if (S(p.lv) === 'org') return { view: 'home', params: { ...without(p, ...OLD), ...(org ? { f_o: org } : {}) } };
    if (S(p.lv) === 'council') return place(org, 'councils', p);
    if (S(p.lvo) === '_none') return place('', '', without(p, 'f_o'), { at: 'none' });
    return toPortfolios(orgsEnabled && S(p.lvo) ? S(p.lvo) : org, S(p.lvk) ? { k: S(p.lvk) } : {});
  }
  return null;
}

/* المسارات القديمة للاختبار والتوثيق: القديم ← الجديد */
export const REDIRECTS = [
  ['#tree', '#councils?gv=tree&f_o='],
  ['#map?mt=tree', '#councils?gv=tree&f_o='],
  ['#map?mt=tree&f_o=o1&hb=b1', '#org?o=o1&f_o=o1&hb=b1&tab=tree'],
  /* T5: الخريطة صفحة واحدة بأوضاع */
  ['#relations', '#map?mt=rel'],
  ['#relations?rl_a=1&rl_v=tree', '#map?mt=rel&rl_a=1&rl_v=tree'],
  ['#map?mt=net&key=council%3Ac1', '#map?key=council%3Ac1'],
  ['#tree?mode=big', '#councils?gv=tree&f_o='],
  ['#tree?mode=cards', '#board'],
  /* T4 ب «الكيان في الأعلى» (في القمة؛ وبكيان سارٍ ← صفحة الكيان) */
  ['#councils', '#councils?f_o='],
  ['#councils?gv=pf', '#councils?gv=pf&f_o='],
  ['#councils?cq=x&cs=late', '#councils?gv=councils&fq=x&fs_cs=late&f_o='],
  ['#councils?cg=type', '#councils?gv=councils&f_o='],
  ['#councils?cg=org', '#councils?f_o='],
  ['#councils?f_c=c1,', '#councils?gv=councils&f_c=c1%2C&f_o='],
  ['#entities', '#councils?f_o='],
  ['#seats', '#councils?gv=councils&f_o='],
  ['#reqs', '#councils?gv=councils&ql=org&f_o=&cv=reqs'],
  ['#lenses', '#councils?gv=pf&f_o='],
  ['#lenses?lv=pf&lvk=growth', '#councils?gv=pf&f_o=&k=growth'],
  ['#lenses?lv=pf&lvo=o1', '#org?o=o1&f_o=o1&tab=portfolios'],
  ['#lenses?lv=pf&lvo=_none', '#councils?f_o=&at=none'],
  ['#lenses?lv=council&lb=1', '#councils?gv=councils&f_o='],
  ['#lenses?lv=org', '#home'],
  ['#board?v=xmatrix', '#councils?gv=pf&f_o='],
  ['#board?g=ckind', '#councils?gv=councils&f_o='],
  ['#brands', '#councils?gv=brands&f_o='],
  ['#org', '#councils?f_o='],
  ['#org?look=orbit', '#home?look=orbit&f_o='],
  /* T4: صفحة المجلس الواحد */
  ['#councils?f_c=c1', '#council?id=c1'],
  ['#councils?council=c1&f_o=o1', '#council?id=c1&f_o=o1'],
  ['#seats?council=c1', '#council?id=c1&sec=seats'],
  ['#reqs?council=c1', '#council?id=c1&sec=reqs'],
  ['#roadmap?view=board', '#roadmap?pv=board'],
  ['#roadmap?view=plan', '#roadmap?pv=year'],
  ['#roadmap?view=annual', '#roadmap?pv=year&ys=annual&tx=1'],
  ['#roadmap?view=formation', '#roadmap?pv=year&ys=formation'],
  ['#roadmap?zoom=quarter', '#roadmap?pv=gantt&zoom=quarter'],
  /* R4 (القيادة) */
  ['#governance', '#councils?gv=councils&f_o='],
  ['#governance?gt=pf', '#board'],
  /* R5/T2: المكتب والأدوات (في الوضعين) */
  ['#tasks', '#today?dk=tasks'],
  ['#mine', '#today?dk=projects'],
  ['#queue?qk=reqs', '#today?dk=queue&qk=reqs'],
  ['#admin?tab=structure&at=setup', '#build?at=setup'],
  ['#admin?tab=tags', '#tags']
];

/* تحويل رابط كامل (#view?qs) — للاختبار ولمن يحمل روابط محفوظة */
export function redirectHash(hash = '', opts = {}) {
  const [v, qs = ''] = S(hash).replace(/^#/, '').split('?');
  const params = Object.fromEntries(new URLSearchParams(qs));
  const r = redirectRoute(v, params, opts);
  if (!r) return null;
  const q = new URLSearchParams();
  for (const [k, x] of Object.entries(r.params)) if (x !== undefined && x !== null) q.set(k, x);
  const s = q.toString();
  return '#' + r.view + (s ? '?' + s : '');
}

/* T5 «بيت واحد لكل وظيفة»: الخريطة صفحة واحدة (#map) بأوضاع بأسماء مميزة في mt:
     بلا mt «🌳 شجرة»           — حول عنصر (?key=…: «ينتمي إلى · يتفرع منه»)؛ والشجرة كاملة في «الكيانات» (T4)
     rel   «🔗 خريطة العلاقات»  — الأعمال المشتركة بين الكيانات بخطوطها (كانت #relations)
     graph «🕸 شبكة الكيانات»   — الكيانات ومجالسها ومحافظها وأعمالها (كانت «الشبكة»)
   الروابط تحمل كل المعاملات (والمستوى f_o/f_b)، والحالة في mt */
export const MAP_MODES = [
  { key: 'tree', icon: '🌳', label: 'شجرة', hint: 'الشجرة كاملة، أو حول عنصر: أين يقع وما يتفرع منه' },
  { key: 'rel', icon: '🔗', label: 'خريطة العلاقات', hint: 'الأعمال المشتركة بين الكيانات بخطوطها' },
  { key: 'graph', icon: '🕸', label: 'شبكة الكيانات', hint: 'الكيانات ومجالسها ومحافظها وأعمالها في شبكة واحدة' }
];
export const mapMode = (params = {}) => (S(params.mt) === 'graph' ? 'graph' : S(params.mt) === 'rel' ? 'rel' : 'tree');
export function mapToggleHrefs(params = {}) {
  const base = without(params || {}, 'mt', 'mode');
  const enc = (p) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null) q.set(k, v); const s = q.toString(); return '#map' + (s ? '?' + s : ''); };
  /* الشجرة كاملة خارج الخريطة: كيان واحد ← تبويبه، والعنصر المعروض ← at */
  const [rest, at] = treeParams(base), t = place(S(base.f_o).includes(',') ? '' : S(base.f_o), 'tree', rest, at);
  return { tree: `#${t.view}?${new URLSearchParams(t.params)}`, focus: enc(base), rel: enc({ mt: 'rel', ...base }), graph: enc({ mt: 'graph', ...base }) };
}
const hrefAttr = (h) => h.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
export function mapToggleHtml(params = {}, { canSeeTree = true } = {}) {
  const m = mapMode(params), h = mapToggleHrefs(params);
  /* «شجرة» من وضع آخر تفتح الشجرة كاملة لمن يراها، وإلا «حول عنصر» */
  const href = { tree: canSeeTree && m !== 'tree' ? h.tree : h.focus, rel: h.rel, graph: h.graph };
  const a = (M) => `<a class="tk-seg-btn${m === M.key ? ' on' : ''}" href="${hrefAttr(href[M.key])}" data-mt="${M.key}" title="${M.hint}"${m === M.key ? ' aria-current="true"' : ''}><span aria-hidden="true">${M.icon}</span> ${M.label}</a>`;
  const main = `<div class="tk-seg mp-mt" role="group" aria-label="وضع الخريطة">${MAP_MODES.map(a).join('')}</div>`;
  if (m !== 'tree' || !canSeeTree) return main;
  const b = (k, hr, label) => `<a class="tk-seg-btn${k === 'focus' ? ' on' : ''}" href="${hrefAttr(hr)}" data-tv="${k}"${k === 'focus' ? ' aria-current="true"' : ''}>${label}</a>`;
  return main + `<div class="tk-seg mp-tv" role="group" aria-label="عرض الشجرة">${b('all', h.tree, 'الشجرة كاملة')}${b('focus', h.focus, 'حول عنصر')}</div>`;
}

/* رابط المسار المحوَّل: يُبقي القيم الفارغة (f_o= تعني «القمة» صراحةً فلا يعود مستوى محفوظ) */
export function routeHash({ view, params = {} }) {
  const qs = Object.entries(params).filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
