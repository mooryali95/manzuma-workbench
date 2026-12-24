/**
 * components/governance-tree.js (T4 «الشجرة»)
 * الشجرة الواحدة: منظومة قيمة ← كيان ← مجلس ← محفظة ← مفهوم ← منتج ← عمل. زر في «الكيانات» (gv=tree) وتبويب في صفحة الكيان (tab=tree).
 *  • الأرقام من مصدرها الواحد (tree-context.js): رقم كل صف مجموع ما تحته، والجذر = رأس الصفحة.
 *  • المغلق لا يُرسم، والفتح والطيّ يضيفان فرعهما وحده ولا يعيدان الصفحة.
 *  • المفتوح والموضع يُحفظان لكل نافذة (sessionPrefs)، والبحث والتصفية في الرابط (q, late, arch, f_c, f_pf, f_e, hb)، و«at=<نوع>:<معرّف>» يفتح الطريق إلى عنصر.
 *  • الكتابة من ⚙ في التشغيل وحده، بنماذجها القائمة (tree-actions.js، يُجلب عند الحاجة).
 *   renderTree(host, store, router, { B, access, lead, again })
 */
import { nameText as nm, stripOrgSuffix, fixCouncilName } from '../terms.js';
import { HEALTH_LABEL, verdictReason } from '../health-model.js';
import { narrow, isNarrowed, brandSpread, above, keyOfAt, atOfKey, worstOf, isWorkNode, NONE } from '../governance-forest-model.js';
import { walk } from '../governance-tree-model.js';
import { treeOf } from './tree-context.js';
import { outsideLabel } from './governance-branch.js';
import { renderFilterPanel } from './filter-panel.js';
import { wireGears } from './gear.js';
import { portfolioKind } from '../badges-model.js';
import { parseFilters } from '../filters.js';
import { parseHash } from '../filter-model.js';
import { routeHash } from '../route-redirects.js';
import { ctxHref } from '../context-model.js';
import { councilLink } from '../council-card-model.js';
import { orgHref, treeHref } from '../created-by-model.js';
import { TOP_NAME } from '../level-model.js';
import { markRanges } from '../link-picker-model.js';
import { canWriteCouncil } from '../queue-actions.js';
import { sessionPrefs, isObject, strings } from '../prefs.js';
import { toastError } from './toast.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const enc = encodeURIComponent;
const TYPE_AR = { org: 'كيان', council: 'مجلس', portfolio: 'محفظة', concept: 'مفهوم', product: 'منتج', initiative: 'مبادرة', project: 'مشروع', linked: 'عمل مرتبط', direct: '', nocouncil: '' };
const AT_KEY = 'mw:tree:at', Y_KEY = 'mw:tree:y';
let actions = null, reloaded = null;

/* ─── حالة النافذة: المفتوح لكل نطاق ─── */
const stateKey = (level) => `mw:tree:${S(level.orgId) || 'top'}${level.brandId ? ':' + level.brandId : ''}`;
function readState(level, roots, fkey) {
  const st = sessionPrefs.getJSON(stateKey(level), null, isObject);
  return { open: new Set(strings(st?.open) || roots.filter(n => n.type === 'org').map(n => n.key)),   /* أول فتح: الكيانات إلى مجالسها، وما تحتها مطويّ */
    shut: new Set(st?.fkey === fkey ? strings(st?.shut) || [] : []), fkey };
}
const writeState = (level, st) => sessionPrefs.setJSON(stateKey(level), { open: [...st.open], shut: [...st.shut], fkey: st.fkey });

/* موضع الصفحة عند إعادة التحميل: الموجّه يحفظ مواضع التنقل في الذاكرة وحدها */
addEventListener('pagehide', () => { if (document.querySelector('[data-tree]')) sessionPrefs.setJSON(Y_KEY, { hash: location.hash, y: scrollY }); });
function reloadY() {
  if (reloaded === null) reloaded = performance.getEntriesByType?.('navigation')[0]?.type === 'reload' ? sessionPrefs.getJSON(Y_KEY, {}, isObject) : {};
  const y = reloaded.hash === location.hash ? reloaded.y : 0;
  reloaded = {};
  return y;
}

/* ─── الصف ─── */
/* الكيان مكتوب فوقه، فلا يُعاد في اسم المجلس والمحفظة والمفهوم */
const PLACES = new Set(['council', 'portfolio', 'concept']);
function labelOf(o, n) {
  let c = PLACES.has(n.type) ? n : null;
  while (c && c.type !== 'council') c = c.parent;
  const org = c ? o.T.orgNameOf(c.id) : '';
  return nm(org ? stripOrgSuffix(fixCouncilName(n.name), org) : n.name);
}
const hrefOf = (o, n) => (n.type === 'org' ? (n.id === NONE || n.archived ? '' : ctxHref(orgHref(n.id, o.level.brandId ? { f_b: o.level.brandId } : {})))
  : n.type === 'council' ? councilLink(o.store.full, n.id, o.level) : n.type === 'portfolio' ? '#portfolio?pf=' + enc(n.id)
    : n.type === 'concept' ? '#concept?id=' + enc(n.id) : isWorkNode(n) || n.type === 'linked' ? '#item?id=' + enc(n.id) : '');
function marked(name, q) {
  const r = q ? markRanges(name, q) : [];
  let out = '', at = 0;
  for (const [a, b] of r) { out += esc(name.slice(at, a)) + '<mark>' + esc(name.slice(a, b)) + '</mark>'; at = b; }
  return out + esc(name.slice(at));
}
const hasKids = (o, n) => (o.N.keep ? n.children.some(c => o.N.keep.has(c.key)) : n.children.length > 0);
const isOpen = (o, n) => !o.st.shut.has(n.key) && (o.st.open.has(n.key) || o.auto.has(n.key));

/* أرقام المكان: أعمال ومتأخر، وللمجلس مقاعده */
function factsOf(o, n) {
  const t = n.tally, s = n.type === 'council' ? o.T.seats.get(n.id) : null, out = [];
  if (s?.total) out.push({ k: 'seats', html: `مقاعد <b>${s.confirmed}/${s.total}</b>`, say: `مقاعد ${s.confirmed} من ${s.total}` });
  if (!o.B.seePf || isWorkNode(n) || n.type === 'linked') return out;
  const links = n.children.filter(c => c.type === 'linked').length;
  if (t.n || n.works || !links) out.push({ k: 'n', html: t.n ? `أعمال <b>${t.n}</b>` : n.works ? 'لا أعمال معدودة' : 'بلا أعمال', say: t.n ? count(t.n, 'work') : 'بلا أعمال معدودة', zero: !t.n });
  if (t.late) out.push({ k: 'late', html: `متأخر <b>${t.late}</b>`, say: `متأخر ${t.late}` });
  return out;
}
/* ⚙ في مسار Tab مع صفّه النشط وحده */
const gearOf = (o, n, name) => (actions && o.canAct ? actions.treeGearHtml(o.store, n, name, { isOwner: o.B.isOwner }).replace('class="gear-btn"', 'class="gear-btn" tabindex="-1"') : '');
function rowHtml(o, n, pos, size) {
  const { store, T, B } = o, name = labelOf(o, n), href = hrefOf(o, n), work = isWorkNode(n), kids = hasKids(o, n), open = kids && isOpen(o, n);
  const dim = work ? T.dimOf(n) : '', v = work ? (dim ? '' : T.verdict(n.row)) : n.type === 'linked' ? '' : worstOf(n.tally);
  const facts = factsOf(o, n), serves = work ? T.serves(n) : [], home = n.type === 'linked' ? T.homeOrg(n.row) : '';
  const brand = work && n.row.brand_id && store.brandsEnabled ? store.brands.find(b => S(b.id) === S(n.row.brand_id)) : null, sp = brand && o.spread.get(S(brand.id));
  const why = work && v === 'late' ? verdictReason(store, n.row, B.today).text : '';
  const kind = n.type === 'portfolio' ? portfolioKind(store.full, n.row) : null;
  const icon = { org: '', council: n.row?.icon || '🏛', portfolio: kind?.icon || '📁', concept: '💡', linked: '🔗' }[n.type] || '';
  const say = [TYPE_AR[n.type], name, n.archived ? 'مؤرشف' : '', v ? (work ? HEALTH_LABEL[v] : 'أسوأ حكم فيه ' + HEALTH_LABEL[v]) : '', ...facts.map(f => f.say)].filter(Boolean).join('، ');
  return `<li class="gt-i t-${work ? 'work' : n.type}${n.archived ? ' dim' : ''}${o.hb && work && S(n.row.brand_id) === o.hb ? ' hb' : ''}" role="treeitem" data-gt="${attr(n.key)}" data-type="${attr(n.type)}" aria-level="${n.level}" aria-setsize="${size}" aria-posinset="${pos}"${kids ? ` aria-expanded="${open}"` : ''} tabindex="-1" aria-label="${attr(say)}"${n.tally && !work ? ` data-n="${n.tally.n}" data-late="${n.tally.late}"` : ''}${dim ? ` data-dim="${dim}"` : ''}>
    <div class="gt-row">
      ${kids ? `<button type="button" class="gt-tg" data-gt-toggle tabindex="-1" aria-label="${open ? 'اطوِ' : 'افتح'} «${attr(name)}»"></button>` : '<span class="gt-tg none"></span>'}
      ${v && !work ? `<i class="gt-dot" data-h="${attr(v)}" title="${attr(HEALTH_LABEL[v])}"></i>` : ''}
      <span class="gt-main"><span class="gt-name">${icon ? `<span class="gt-ic" aria-hidden="true">${icon}</span> ` : ''}${href ? `<a href="${attr(href)}" data-gt-a="${attr(n.key)}" tabindex="-1">${marked(name, o.f.q)}</a>` : `<b>${marked(name, o.f.q)}</b>`}</span>
        ${work ? `<small class="gt-k">${TYPE_AR[n.type]}</small>${dim === 'done' ? '<span class="ln-h-chip">منجز</span>' : dim === 'out' ? `<span class="ln-h-chip" data-out>${esc(outsideLabel())}</span>` : dim ? '' : `<span class="ln-h-chip" data-h="${attr(v)}">${esc(HEALTH_LABEL[v] || HEALTH_LABEL.noplan)}</span>`}` : ''}
        ${n.archived || dim === 'archived' ? '<span class="badge-archived">مؤرشف</span>' : ''}
        ${facts.length ? `<span class="gt-facts tnum">${facts.map(f => `<span class="gt-${f.k}${f.zero ? ' zero' : ''}">${f.html}</span>`).join('')}</span>` : ''}
        ${home ? `<small class="gt-home">من ${esc(nm(home))}</small>` : ''}
        ${serves.map(x => `<small class="gt-serves" title="${attr([x.name, x.org].filter(Boolean).map(nm).join(' · '))}">🔗 ${esc(x.role)}: ${esc(nm(x.org ? stripOrgSuffix(fixCouncilName(x.name), x.org) : x.name))}${x.org ? ` · ${esc(nm(x.org))}` : ''}</small>`).join('')}
        ${brand ? `<button type="button" class="gt-brand${o.hb === S(brand.id) ? ' on' : ''}" data-hb="${attr(brand.id)}" tabindex="-1" aria-pressed="${o.hb === S(brand.id)}" title="${sp.councils.size > 1 ? `في ${sp.councils.size} مجالس: ` : ''}أبرز كل مواضعه">◆ ${esc(nm(brand.name_ar || brand.name))}${sp.councils.size > 1 ? ` <b class="tnum">${sp.councils.size}</b>` : ''}</button>` : ''}
        ${why ? `<span class="gt-why">${esc(why)}</span>` : ''}</span>
      ${gearOf(o, n, name)}
    </div>${open ? groupHtml(o, n.children) : ''}</li>`;
}
function groupHtml(o, list) {
  const shown = o.N.keep ? list.filter(n => o.N.keep.has(n.key)) : list;
  return `<ul class="gt-g" role="group">${shown.map((n, i) => rowHtml(o, n, i + 1, shown.length)).join('')}</ul>`;
}

/* ─── الصفحة ─── */
export function renderTree(host, store, router, opts) {
  const { B, access, lead, again } = opts, { level, seePf } = B, redraw = () => renderTree(host, store, router, opts);   /* ما لا يغيّر بيانات يرسم الشجرة وحدها */
  const canAct = !lead && (B.isOwner || (store.full.councils || []).some(c => canWriteCouncil(store, c.id)));   /* الكتابة بمجلس الصف لا بالمجلس الحالي */
  const params = parseHash(location.hash).params, pf = parseFilters(params);
  /* النوع والحالة وسما سياق في الشريط أعلاه (يغيّران العدّ)، والكيان والبراند مستوى؛ فهنا الباقي وحده */
  const f = { q: pf.q, late: seePf && params.late === '1', c: pf.c, pf: seePf ? pf.pf : [], e: seePf ? pf.e : [] };
  const T = treeOf(store, B, { access, archived: pf.arch }), F = T.forest, hb = seePf ? S(params.hb) : '';
  const o = { store, B, T, level, canAct, f, hb, spread: brandSpread(F), auto: new Set() };
  o.N = narrow(F, f, { label: (n) => labelOf(o, n), late: T.isLate, entity: T.entityOf });
  const lit = hb ? o.spread.get(hb) : null;
  for (const k of o.N.open) o.auto.add(k);
  for (const k of lit?.keys || []) for (const p of above(F.nodes.get(k))) o.auto.add(p.key);
  o.st = readState(level, F.roots, JSON.stringify([f, hb]));

  /* at=: يفتح الطريق إلى العنصر مرة عند الوصول؛ والرجوع وإعادة التحميل يعودان إلى حيث كان المستخدم */
  const want = keyOfAt(params.at), stamp = `${history.state?.mwEntry || ''}|${S(params.at)}`;
  const fresh = !!want && sessionPrefs.get(AT_KEY) !== stamp, target = want ? F.nodes.get(want) : null, seen = target && (!o.N.keep || o.N.keep.has(want));
  if (fresh) { sessionPrefs.set(AT_KEY, stamp); if (seen) for (const p of above(target)) { o.st.open.add(p.key); o.st.shut.delete(p.key); } }
  writeState(level, o.st);

  const roots = o.N.keep ? F.roots.filter(n => o.N.keep.has(n.key)) : F.roots, narrowed = isNarrowed(f), canMake = !lead && B.isOwner && store.canWrite;
  const brand = hb ? (store.brands || []).find(b => S(b.id) === hb) : null;
  host.innerHTML = `<section class="gt${seePf ? '' : ' nopf'}" data-tree data-scope="${attr(level.orgId || 'top')}">
    <div class="gt-tools"><div class="gt-f" data-gt-filter></div>
      <div class="gt-acts"><button type="button" class="btn sm" data-gt-all>فتح الكل</button><button type="button" class="btn sm" data-gt-none>طيّ الكل</button>${canMake && !level.orgId && store.orgsEnabled ? '<button type="button" class="btn sm" data-new-entity>＋ كيان</button>' : ''}${canMake && level.orgId && store.councilsEnabled ? '<button type="button" class="btn sm" data-new-council>＋ مجلس</button>' : ''}</div></div>
    ${hb ? `<p class="gt-note gt-hb" data-gt-hb role="status">◆ ${brand ? `<b>${esc(nm(brand.name_ar || brand.name))}</b>: ${lit ? `${esc(count(lit.keys.size, ['موضع', 'موضعان', 'مواضع', 'موضعاً']))} · ${esc(count(lit.councils.size, 'council'))}` : 'لا موضع له هنا'}` : 'براند غير متاح'} <button type="button" class="fp-link" data-hb-off>إلغاء الإبراز</button></p>` : ''}
    ${want && !seen ? `<p class="gt-note" data-gt-missing role="status">${target ? 'العنصر المطلوب خارج الفلتر الحالي.' : 'العنصر المطلوب ليس في هذه الشجرة، أو غير متاح لك.'}</p>` : ''}
    ${roots.length ? `<div class="gt-card">
      ${level.orgId ? '' : `<p class="gt-root" id="gt-root" data-gt-root${seePf ? ` data-n="${F.tally.n}" data-late="${F.tally.late}"` : ''}><b>${TOP_NAME}</b>${seePf ? `<span class="gt-facts tnum"><span class="gt-n">أعمال <b>${F.tally.n}</b></span>${F.tally.late ? `<span class="gt-late">متأخر <b>${F.tally.late}</b></span>` : ''}</span>` : ''}</p>`}
      <ul class="gt-tree" role="tree" ${level.orgId ? `aria-label="شجرة ${attr(nm(store.orgById(level.orgId)?.name_ar || ''))}"` : 'aria-labelledby="gt-root"'}>${roots.map((n, i) => rowHtml(o, n, i + 1, roots.length)).join('')}</ul></div>
      ${narrowed ? '<p class="gt-note it-muted">الأرقام للمكان كله، والمعروض ما طابق الفلتر.</p>' : ''}`
      : `<p class="cn-empty idle" data-gt-empty role="status">${narrowed ? 'لا شيء يطابق الفلتر. <button type="button" class="btn sm" data-gt-clear>امسح الفلتر</button>' : 'لا مجالس بعد.'}</p>`}
  </section>`;
  bind(host, router, o, { again, redraw, arch: pf.arch, canAct });
  if (canAct && !actions) import('./tree-actions.js').then(m => { actions = m; addGears(host, o); }, () => {});
  if (fresh && seen) requestAnimationFrame(() => reveal(host, want));
  else { const y = reloadY(); if (y) requestAnimationFrame(() => scrollTo({ top: y, behavior: 'instant' })); }
}

const itemOf = (host, key) => host.querySelector(`[data-gt="${CSS.escape(key)}"]`);
/* الصف النشط وحده في مسار Tab، وروابطه وأزراره معه */
function activate(host, li) {
  const tree = li.closest('[role="tree"]'), was = tree.querySelector('[role="treeitem"][tabindex="0"]');
  const set = (el, on) => { el.tabIndex = on ? 0 : -1; el.querySelectorAll(':scope > .gt-row :is(a, button):not(.gt-tg, .gear-item)').forEach(x => { x.tabIndex = on ? 0 : -1; }); };
  if (was && was !== li) set(was, false);
  set(li, true);
}
/* وصلت الأفعال بعد الرسم: تُضاف إلى الصفوف المعروضة فلا يضيع التركيز ولا الموضع */
function addGears(host, o) {
  for (const li of host.querySelectorAll('[data-tree] [data-gt]')) if (!li.querySelector(':scope > .gt-row > .gear')) { const n = o.T.forest.nodes.get(li.dataset.gt); if (n) li.firstElementChild.insertAdjacentHTML('beforeend', gearOf(o, n, labelOf(o, n))); }
  const on = host.querySelector('[role="treeitem"][tabindex="0"]');
  if (on) activate(host, on);
}
function reveal(host, key) {
  const li = itemOf(host, key);
  if (!li) return;
  activate(host, li);
  li.firstElementChild.scrollIntoView({ block: 'center', behavior: 'instant' });
  li.focus({ preventScroll: true });
}

function bind(host, router, o, { again, redraw, arch, canAct }) {
  const page = host.firstElementChild, F = o.T.forest, { store, level } = o;
  /* فلاتر الشجرة في الرابط بلا خطوة تاريخ؛ والمجلس الواحد «X,» فلا يقرؤه الموجّه رابطاً إلى صفحته */
  const write = (patch) => {
    const { view, params: p } = parseHash(location.hash), next = { ...p, ...patch };
    for (const k of Object.keys(patch)) if (!next[k]) delete next[k];
    delete next.at;
    if (view === 'councils' && next.f_c && !next.f_c.includes(',')) next.f_c += ',';
    router.currentRoute = { view, params: next };
    history.replaceState(history.state, '', location.pathname + location.search + routeHash({ view, params: next }));
    if ('f_c' in patch || 'f_pf' in patch) router.softRefresh(); else redraw();   /* شارة المجلس والمحفظة في شريط المستوى */
  };
  const nodes = [...walk(F.roots)], opt = (type, sub = () => '') => nodes.filter(n => n.type === type).map(n => ({ value: n.id, label: [labelOf(o, n), sub(n)].filter(Boolean).join(' · ') }));
  const org = (n) => { for (const p of above(n)) if (p.type === 'org') return nm(p.name); return ''; };
  const used = new Set(nodes.filter(isWorkNode).map(n => S(n.row.entity_id)).filter(Boolean));
  const groups = [{ key: 'c', label: 'مجلس بعينه', options: opt('council', org) }, { key: 'pf', label: 'محفظة بعينها', options: opt('portfolio', org) },
    { key: 'e', label: 'الجهة', options: (store.full.entities || []).filter(e => used.has(S(e.id))).map(e => ({ value: S(e.id), label: e.name_ar })) }].filter(g => g.options.length > 1 || o.f[g.key].length);
  const sets = Object.fromEntries(groups.map(g => [g.key, o.f[g.key]]).filter(([, v]) => v.length));
  const panel = renderFilterPanel(page.querySelector('[data-gt-filter]'), { id: 'tree', state: { q: o.f.q, sets, flags: { ...(o.f.late ? { late: true } : {}), ...(arch ? { arch: true } : {}) } },
    search: { placeholder: 'ابحث في الشجرة…' }, groups, flags: [...(o.B.seePf ? [{ key: 'late', label: 'المتأخر فقط' }] : []), { key: 'arch', label: 'يشمل المؤرشف' }],
    onChange: (st) => { const list = (k) => (st.sets[k] || []).join(','), patch = { q: S(st.q).trim(), late: st.flags.late ? '1' : '', arch: st.flags.arch ? '1' : '' };
      for (const [k, key] of [['c', 'f_c'], ['pf', 'f_pf'], ['e', 'f_e']]) if (list(k) !== o.f[k].join(',')) patch[key] = list(k);
      write(patch); } });
  if (o.B.seePf) panel.setCount(o.N.works, F.tally.n, 'work');
  page.querySelector('[data-gt-clear]')?.addEventListener('click', () => write({ q: '', late: '', f_c: '', f_pf: '', f_e: '' }));
  page.querySelector('[data-hb-off]')?.addEventListener('click', () => write({ hb: '' }));

  const save = () => writeState(level, o.st);
  const openTo = (key) => { for (let n = F.nodes.get(key); n; n = n.parent) { o.st.open.add(n.key); o.st.shut.delete(n.key); } };
  const act = { orgId: S(level.orgId), after: again,
    created: (parent, key) => { openTo(parent); save(); again(); reveal(host, key); },
    home: (key) => { const n = F.nodes.get(key);
      if (!n) { location.hash = treeHref('', { at: atOfKey(key) }); return; }   /* موطنه في كيان آخر: الشجرة الكاملة */
      if (n.parent) openTo(n.parent.key);
      save(); redraw(); reveal(host, key); } };
  const toggle = (li, want = null) => {
    const n = F.nodes.get(li.dataset.gt), open = li.getAttribute('aria-expanded') === 'true';
    if (!li.hasAttribute('aria-expanded') || open === want) return;
    if (open) { o.st.open.delete(n.key); if (o.auto.has(n.key)) o.st.shut.add(n.key); li.querySelector(':scope > .gt-g').remove(); }
    else { o.st.open.add(n.key); o.st.shut.delete(n.key); li.insertAdjacentHTML('beforeend', groupHtml(o, n.children)); }
    li.setAttribute('aria-expanded', String(!open));
    li.querySelector(':scope > .gt-row > .gt-tg').setAttribute('aria-label', `${open ? 'افتح' : 'اطوِ'} «${labelOf(o, n)}»`);
    save();
  };
  const all = (on) => {
    o.st.open = new Set(on ? nodes.filter(n => n.children.length).map(n => n.key) : []);
    o.st.shut = new Set(on ? [] : o.auto);
    save(); redraw();
  };
  page.querySelector('[data-gt-all]').addEventListener('click', () => { all(true); host.querySelector('[data-gt-all]')?.focus(); });
  page.querySelector('[data-gt-none]').addEventListener('click', () => { all(false); host.querySelector('[data-gt-none]')?.focus(); });
  page.querySelector('[data-new-entity]')?.addEventListener('click', () => import('./new-entity.js').then(m => m.openNewEntity(store, router), () => toastError('تعذّر الفتح. حاول مجدداً')));
  page.querySelector('[data-new-council]')?.addEventListener('click', () => actions ? actions.runTreeAction('council', { type: 'org', id: S(level.orgId), name: '' }, store, router, act) : toastError('تعذّر الفتح. حاول مجدداً'));

  const tree = page.querySelector('[role="tree"]');
  if (!tree) return;
  activate(host, tree.querySelector('[role="treeitem"]'));
  tree.addEventListener('click', (e) => {
    const li = e.target.closest('[role="treeitem"]'), b = e.target.closest('[data-hb]');
    if (b) return write({ hb: o.hb === b.dataset.hb ? '' : b.dataset.hb });
    if (e.target.closest('[data-gt-toggle]') || (e.target.closest('.gt-row') && !e.target.closest('a, button, .gear'))) { toggle(li); activate(host, li); li.focus({ preventScroll: true }); }
  });
  tree.addEventListener('focusin', (e) => activate(host, e.target.closest('[role="treeitem"]')));
  let typed = '', at = 0;
  tree.addEventListener('keydown', (e) => {
    const li = e.target;
    if (li.getAttribute('role') !== 'treeitem' || e.ctrlKey || e.metaKey || e.altKey) return;
    const list = [...tree.querySelectorAll('[role="treeitem"]')], i = list.indexOf(li), open = li.getAttribute('aria-expanded'), go = (x) => x?.focus();
    const act = { ArrowDown: () => go(list[i + 1]), ArrowUp: () => go(list[i - 1]), Home: () => go(list[0]), End: () => go(list[list.length - 1]),
      ArrowLeft: () => (open === 'false' ? toggle(li, true) : open === 'true' && go(li.querySelector('[role="treeitem"]'))),   /* العربية: اليسار إلى الداخل */
      ArrowRight: () => (open === 'true' ? toggle(li, false) : go(li.parentElement.closest('[role="treeitem"]'))),
      Enter: () => { const a = li.querySelector(':scope > .gt-row .gt-name a'); a ? a.click() : toggle(li); }, ' ': () => toggle(li) }[e.key];
    if (act) { e.preventDefault(); act(); return; }
    if (e.key.length !== 1) return;
    typed = Date.now() - at < 700 ? typed + e.key : e.key; at = Date.now();   /* الكتابة تنقل إلى الاسم التالي */
    const name = (x) => x.querySelector('.gt-name').textContent.replace(/^[^\p{L}\p{N}]+/u, '');
    go([...list.slice(i + (typed.length > 1 ? 0 : 1)), ...list.slice(0, i + 1)].find(x => name(x).startsWith(typed)));
  });
  if (canAct) wireGears(page, (a, data) => {
    const n = F.nodes.get(data.node);
    if (a === 'open') { location.hash = hrefOf(o, n); return; }
    actions.runTreeAction(a, n, store, router, act);
  });
}
