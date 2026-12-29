/**
 * components/governance-tree.js (T4 «الشجرة»)
 * الشجرة الواحدة: Value ← كيان ← مجلس ← محفظة ← مفهوم ← منتج ← عمل. زر في «الكيانات» (gv=tree) وتبويب في صفحة الكيان (tab=tree).
 *  • الأرقام من مصدرها الواحد (tree-context.js): رقم كل صف مجموع ما تحته، والجذر = رأس الصفحة.
 *  • المغلق لا يُرسم، والفتح والطيّ يضيفان فرعهما وحده ولا يعيدان الصفحة.
 *  • المفتوح والموضع يُحفظان لكل نافذة (sessionPrefs)، والبحث والتصفية في الرابط (q, late, arch, f_e, hb)، و«at=<نوع>:<معرّف>» يفتح الطريق إلى عنصر
 *    مرة. f_c وf_pf وvs من الروابط القديمة تبقى تصفّي بشارة تُزال، ولا قائمة لها هنا (في شريط السياق، والبحث يجد المكان بالاسم).
 *  • كل فعل ينتهي عند صفّه: land(مفتاح) يفتح الطريق إليه بعد إعادة الرسم ويُظهره ويركّزه.
 *  • الكتابة من ⚙ في التشغيل وحده، بنماذجها القائمة (tree-actions.js، يُجلب عند الحاجة).
 *   renderTree(host, store, router, { B, access, lead, again, orgVerdicts })
 */
import { nameText as nm, stripOrgSuffix, fixCouncilName } from '../terms.js';
import { HEALTH_LABEL, verdictReason } from '../health-model.js';
import { narrow, isNarrowed, emptyPlaces, brandSpread, above, keyOfAt, atOfKey, isWorkNode, NONE } from '../governance-forest-model.js';
import { walk } from '../governance-tree-model.js';
import { treeOf } from './tree-context.js';
import { outsideLabel } from './governance-branch.js';
import { renderFilterPanel } from './filter-panel.js';
import { wireGears } from './gear.js';
import { portfolioKind } from '../badges-model.js';
import { parseFilters } from '../filters.js';
import { parseHash } from '../filter-model.js';
import { routeHash } from '../route-redirects.js';
import { ctxHref, activeFilter, isTagged } from '../context-model.js';
import { councilLink } from '../council-card-model.js';
import { orgHref, treeHref } from '../created-by-model.js';
import { TOP_NAME } from '../level-model.js';
import { markRanges } from '../link-picker-model.js';
import { canWriteCouncil } from '../queue-actions.js';
import { sessionPrefs, isObject, strings } from '../prefs.js';
import { toastError, navSeq } from './toast.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const enc = encodeURIComponent;
const TYPE_AR = { org: 'كيان', council: 'مجلس', portfolio: 'محفظة', concept: 'مفهوم', product: 'منتج', initiative: 'مبادرة', project: 'مشروع', linked: 'عمل مرتبط', direct: '', nocouncil: '' };
const Y_KEY = 'mw:tree:y';
let actions = null, reloaded = null, emptyShown = '';
let acted = { key: '', at: '' };   /* آخر صف وصل إليه فعل وسياقه: لا يُخفى ما دام المستخدم فيه */
let due = null;   /* { key, other, seq }: صف أُضيف ففُتحت صفحته، أو تُراجع عنه: تنزل إليه أول رسمة بعد العودة، مرة */

/* ─── حالة النافذة: المفتوح لكل نطاق ─── */
const stateKey = (level) => `mw:tree:${S(level.orgId) || 'top'}${level.brandId ? ':' + level.brandId : ''}`;
function readState(level, roots, fkey) {
  const st = sessionPrefs.getJSON(stateKey(level), null, isObject);
  return { open: new Set(strings(st?.open) || roots.filter(n => n.type === 'org').map(n => n.key)),   /* أول فتح: الكيانات إلى مجالسها، وما تحتها مطويّ */
    shut: new Set(st?.fkey === fkey ? strings(st?.shut) || [] : []), fkey };
}
const writeState = (level, st) => sessionPrefs.setJSON(stateKey(level), { open: [...st.open], shut: [...st.shut], fkey: st.fkey });

/* موضع الصفحة عند إعادة التحميل: الموجّه يحفظ مواضع التنقل في الذاكرة وحدها */
addEventListener('pagehide', () => (document.querySelector('[data-tree]') ? sessionPrefs.setJSON(Y_KEY, { hash: location.hash, y: scrollY }) : sessionPrefs.remove(Y_KEY)));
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
  : n.type === 'council' ? councilLink(o.store.full, n.id, o.level) : n.type === 'portfolio' ? (o.B.seePf ? '#portfolio?pf=' + enc(n.id) : '')   /* بلا «المحافظ» صفحتها ترتدّ */
    : n.type === 'concept' ? '#concept?id=' + enc(n.id) : isWorkNode(n) || n.type === 'linked' ? '#item?id=' + enc(n.id) : '');
function marked(name, q) {
  const r = q ? markRanges(name, q) : [];
  let out = '', at = 0;
  for (const [a, b] of r) { out += esc(name.slice(at, a)) + '<mark>' + esc(name.slice(a, b)) + '</mark>'; at = b; }
  return out + esc(name.slice(at));
}
const isShown = (o, n) => (!o.N.keep || o.N.keep.has(n.key)) && !o.hide.has(n.key);
const hasKids = (o, n) => n.children.some(c => isShown(o, c));
const isOpen = (o, n) => !o.st.shut.has(n.key) && (o.st.open.has(n.key) || o.auto.has(n.key));

/* أرقام المكان: أعمال ومتأخر، وللمجلس مقاعده */
function factsOf(o, n) {
  const t = n.tally, s = n.type === 'council' ? o.T.seats.get(n.id) : null, out = [];
  if (s?.total) out.push({ k: 'seats', html: `مقاعد <b>${s.confirmed}/${s.total}</b>`, say: `مقاعد ${s.confirmed} من ${s.total}` });
  if (isWorkNode(n) || n.type === 'linked') return out;
  const links = n.children.filter(c => c.type === 'linked').length;
  if (t.n || n.works || !links) out.push({ k: 'n', html: t.n ? `أعمال <b>${t.n}</b>` : n.works ? 'لا أعمال معدودة' : 'بلا أعمال', say: t.n ? count(t.n, 'work') : '', zero: !t.n });
  if (t.late) out.push({ k: 'late', html: `متأخر <b>${t.late}</b>` });   /* وجملة الحكم تقوله للقارئ */
  return out;
}
/* ⚙ في مسار Tab مع صفّه النشط وحده */
const gearOf = (o, n, name) => (actions && o.canAct ? actions.treeGearHtml(o.store, n, name, { isOwner: o.B.isOwner, open: !!hrefOf(o, n) }).replace('class="gear-btn"', 'class="gear-btn" tabindex="-1"') : '');
function rowHtml(o, n, pos, size) {
  const { store, T, B } = o, name = labelOf(o, n), href = hrefOf(o, n), work = isWorkNode(n), kids = hasKids(o, n), open = kids && isOpen(o, n);
  const dim = work ? T.dimOf(n) : '', v = work && !dim ? T.verdict(n.row) : '', at = work || n.type === 'linked' || n.archived ? null : T.verdictAt(n);   /* at: حكم المكان كما في «الكيانات» وصفحة المجلس */
  const facts = factsOf(o, n), serves = work ? T.serves(n) : [], home = n.type === 'linked' ? T.homeOrg(n.row) : '';
  const brand = work && n.row.brand_id && store.brandsEnabled ? store.brands.find(b => S(b.id) === S(n.row.brand_id)) : null, sp = brand && o.spread.get(S(brand.id));
  const why = work && v === 'late' ? verdictReason(store, n.row, B.today).text : '';
  const kind = n.type === 'portfolio' ? portfolioKind(store.full, n.row) : null;
  const icon = { org: '', council: n.row?.icon || '🏛', portfolio: kind?.icon || '📁', concept: '💡', linked: '🔗' }[n.type] || '';
  const say = [TYPE_AR[n.type], name, n.archived || dim === 'archived' ? 'مؤرشف' : '', dim === 'done' ? 'منجز' : dim === 'out' ? outsideLabel() : why || HEALTH_LABEL[v] || '', at?.text, ...facts.map(f => f.say),
    home ? 'من ' + nm(home) : '', ...serves.map(x => `${x.role}: ${[x.name, x.org].filter(Boolean).map(nm).join('، ')}`), brand ? `براند ${nm(brand.name_ar || brand.name)}` : ''].filter(Boolean).join('، ');
  return `<li class="gt-i t-${work ? 'work' : n.type}${n.archived || n.under ? ' dim' : ''}${o.hb && work && S(n.row.brand_id) === o.hb ? ' hb' : ''}" role="treeitem" data-gt="${attr(n.key)}" data-type="${attr(n.type)}" aria-level="${n.level}" aria-setsize="${size}" aria-posinset="${pos}"${kids ? ` aria-expanded="${open}"` : ''} tabindex="-1" aria-label="${attr(say)}"${n.tally && !work ? ` data-n="${n.tally.n}" data-late="${n.tally.late}"` : ''}${dim ? ` data-dim="${dim}"` : ''}>
    <div class="gt-row">
      ${kids ? `<button type="button" class="gt-tg" data-gt-toggle tabindex="-1" aria-label="${open ? 'اطوِ' : 'افتح'} «${attr(name)}»"></button>` : '<span class="gt-tg none"></span>'}
      ${at ? `<i class="gt-dot" data-tone="${attr(at.tone)}" title="${attr(at.text)}"></i>` : ''}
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
  const shown = list.filter(n => isShown(o, n));
  return `<ul class="gt-g" role="group">${shown.map((n, i) => rowHtml(o, n, i + 1, shown.length)).join('')}</ul>`;
}

/* ─── الصفحة ─── */
const VERDICTS = Object.keys(HEALTH_LABEL);
export function renderTree(host, store, router, opts) {
  const { B, access, lead, again } = opts, { level } = B, redraw = () => renderTree(host, store, router, opts);   /* ما لا يغيّر بيانات يرسم الشجرة وحدها */
  const canAct = !lead && (B.isOwner || (store.full.councils || []).some(c => canWriteCouncil(store, c.id)));   /* الكتابة بمجلس الصف لا بالمجلس الحالي */
  const params = parseHash(location.hash).params, pf = parseFilters(params);
  /* النوع والحالة وسما سياق في الشريط أعلاه (يغيّران العدّ)، والكيان والبراند مستوى؛ فهنا الباقي وحده */
  const f = { q: pf.q, late: params.late === '1', c: pf.c, pf: pf.pf, e: pf.e, v: S(params.vs).split(',').filter(v => VERDICTS.includes(v)) };
  const T = treeOf(store, B, { access, archived: pf.arch, orgVerdicts: opts.orgVerdicts }), F = T.forest, hb = S(params.hb);
  const o = { store, B, T, level, canAct, f, hb, spread: brandSpread(F), auto: new Set(), hide: new Set() };
  o.N = narrow(F, f, { label: (n) => labelOf(o, n), verdict: T.verdict, entity: T.entityOf });
  const lit = hb ? o.spread.get(hb) : null;
  for (const k of o.N.open) o.auto.add(k);
  for (const k of lit?.keys || []) for (const p of above(F.nodes.get(k))) o.auto.add(p.key);
  o.st = readState(level, F.roots, JSON.stringify([f, hb]));

  /* at=: يفتح الطريق إلى العنصر مرة لكل خطوة في التاريخ (history.state)، فالرجوع وإعادة التحميل تبقى حيث كان المستخدم؛ وتغيير السياق يُسقطه (app.js) */
  const want = keyOfAt(params.at), target = want ? F.nodes.get(want) : null, seen = target && (!o.N.keep || o.N.keep.has(want)), fresh = seen && history.state?.mwAt !== params.at;
  if (fresh) history.replaceState({ ...history.state, mwAt: params.at }, '');
  if (fresh) for (const p of above(target)) { o.st.open.add(p.key); o.st.shut.delete(p.key); }
  writeState(level, o.st);
  /* وسوم السياق تُفرغ أماكن من أعمالها: تُطوى في سطر واحد؛ ويبقى ما وُجد بالبحث وما وصل إليه رابط أو فعل، والمؤرشف المطلوب */
  const ctxKey = isTagged() ? JSON.stringify(activeFilter()?.ctx?.tags) : '', all = ctxKey === emptyShown;
  const here = JSON.stringify([ctxKey, level.orgId, level.brandId]);
  const E = ctxKey ? emptyPlaces(F, [...o.N.hits, want, acted.at === here ? acted.key : '', ...(pf.arch ? [...F.nodes.values()].filter(n => n.archived || n.under).map(n => n.key) : [])], o.N.keep) : { hide: o.hide, count: 0 };
  if (!all) o.hide = E.hide;

  const roots = F.roots.filter(n => isShown(o, n)), narrowed = isNarrowed(f), canMake = !lead && B.isOwner && store.canWrite;
  const brand = hb ? (store.brands || []).find(b => S(b.id) === hb) : null;
  host.innerHTML = `<section class="gt${hb ? ' hb-on' : ''}" data-tree data-scope="${attr(level.orgId || 'top')}">
    <div class="gt-tools"><div class="gt-f" data-gt-filter></div>
      <div class="gt-acts"><button type="button" class="btn sm" data-gt-all>فتح الكل</button><button type="button" class="btn sm" data-gt-none>طيّ الكل</button>${canMake && !level.orgId && store.orgsEnabled ? '<button type="button" class="btn sm" data-new-entity>＋ كيان</button>' : ''}${canMake && level.orgId && store.councilsEnabled ? '<button type="button" class="btn sm" data-new-council>＋ مجلس</button>' : ''}</div></div>
    ${hb ? `<p class="gt-note gt-hb" data-gt-hb role="status">◆ ${brand ? `<b>${esc(nm(brand.name_ar || brand.name))}</b>: ${lit ? `${esc(count(lit.keys.size, ['موضع', 'موضعان', 'مواضع', 'موضعاً']))} · ${esc(count(lit.councils.size, 'council'))}` : 'لا موضع له هنا'}` : 'براند غير متاح'} <button type="button" class="fp-link" data-hb-off>إلغاء الإبراز</button></p>` : ''}
    ${want && !seen ? `<p class="gt-note" data-gt-missing role="status">${target ? 'العنصر المطلوب خارج الفلتر الحالي.' : 'العنصر المطلوب ليس في هذه الشجرة، أو غير متاح لك.'}</p>` : ''}
    ${E.count ? `<p class="gt-note" data-gt-hidden="${E.count}" role="status">${all ? 'تظهر الأماكن التي لا أعمال فيها ضمن الفلتر.' : `أُخفي ${esc(count(E.count, ['مكان', 'مكانان', 'أماكن', 'مكاناً']))} بلا أعمال ضمن الفلتر.`} <button type="button" class="fp-link" data-gt-empties>${all ? 'أخفِها' : 'أظهرها'}</button></p>` : ''}
    ${roots.length ? `<div class="gt-card">
      ${level.orgId ? '' : `<p class="gt-root" id="gt-root" data-gt-root data-n="${F.tally.n}" data-late="${F.tally.late}"><bdi><b>${TOP_NAME}</b></bdi><span class="gt-facts tnum"><span class="gt-n">أعمال <b>${F.tally.n}</b></span>${F.tally.late ? `<span class="gt-late">متأخر <b>${F.tally.late}</b></span>` : ''}</span></p>`}
      <ul class="gt-tree" role="tree" ${level.orgId ? `aria-label="شجرة ${attr(nm(store.orgById(level.orgId)?.name_ar || ''))}"` : 'aria-labelledby="gt-root"'}>${roots.map((n, i) => rowHtml(o, n, i + 1, roots.length)).join('')}</ul></div>
      ${narrowed ? '<p class="gt-note it-muted">الأرقام للمكان كله، والمعروض ما طابق الفلتر.</p>' : ''}`
      : `<p class="cn-empty idle" data-gt-empty role="status">${narrowed ? 'لا شيء يطابق الفلتر. <button type="button" class="btn sm" data-gt-clear>امسح الفلتر</button>' : E.count ? 'لا أعمال تطابق الفلتر أعلى الصفحة.' : level.brandId ? 'لا أعمال لهذا البراند هنا بعد.' : 'لا مجالس بعد.'}</p>`}
  </section>`;
  bind(host, router, o, { again, redraw, arch: pf.arch, canAct, ctxKey, here, all });
  if (canAct && !actions) import('./tree-actions.js').then(m => { actions = m; addGears(host, o); }, () => {});
  const back = due && due.seq !== navSeq() ? due : null;
  if (back) due = null;
  if (fresh) requestAnimationFrame(() => land(want));
  else if (back) requestAnimationFrame(() => land(back.key, back.other));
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
/* nearest يُحسب هنا: المتصفحات الأقدم (Chromium 141 مثلاً) لا تطبّق هامش التمرير على صف ظاهر جزئياً، فيبقى تحت شريط الهاتف؛ وارتفاع الشريط يُقاس لأنه يكبر بخط المستخدم */
function showRow(li, block = 'nearest') {
  const row = li.firstElementChild;
  if (block !== 'nearest') { row.scrollIntoView({ block, behavior: 'instant' }); return; }
  const r = row.getBoundingClientRect(), nav = document.querySelector('.main-nav'), fixed = nav && getComputedStyle(nav).position === 'fixed' && nav.offsetHeight;
  const top = parseFloat(getComputedStyle(row).scrollMarginTop) || 0, low = (fixed ? nav.getBoundingClientRect().top : innerHeight) - 16;
  const by = r.top < top ? r.top - top : r.bottom > low ? Math.min(r.bottom - low, r.top - top) : 0;
  if (by) scrollBy({ top: by, behavior: 'instant' });
}
/* بعد أي فعل: الصف في الشجرة المعروضة الآن (قد تكون الصفحة رُسمت من جديد)، مفتوح الطريق ظاهراً وعليه التركيز.
   other: صف بديل إن غادر هذه الشجرة · part: زر داخل الصف يأخذ التركيز بدله */
function land(key, other = '', part = '', opened = false) {
  const page = document.querySelector('[data-tree]'), t = page?._gt;
  if (!t) return;
  const n = t.F.nodes.get(key) || t.F.nodes.get(other);
  if (!n) { const at = document.activeElement; if (at === document.body || at?.closest('.toast')) page.querySelector('[role="treeitem"][tabindex="0"]')?.focus({ preventScroll: true }); return; }   /* لا صف له هنا («＋ مجلس» في صفحة الكيان): الصف النشط، وزر التنبيه يزول بعد لحظة */
  acted = { key: n.key, at: t.here };
  const host = page.parentElement;
  const li = itemOf(host, n.key);
  if (!li) return void (opened || (t.open(n), land(n.key, '', part, true)));
  activate(host, li);
  if (part) li.querySelector(':scope > .gt-row ' + part)?.focus({ preventScroll: true }); else li.focus({ preventScroll: true });
  const r = li.firstElementChild.getBoundingClientRect(), bar = parseFloat(getComputedStyle(li.firstElementChild).scrollMarginTop) || 0;
  showRow(li, r.top < bar || r.bottom > innerHeight ? 'center' : 'nearest');
}
/* النافذة تعيد التركيز إلى زرها عند إغلاقها: ننتظر إغلاقها ثم ننزل */
function landSoon(key, other = '', tries = 40) {
  requestAnimationFrame(() => (tries && document.querySelector('.modal[data-open="true"]') ? setTimeout(() => landSoon(key, other, tries - 1), 25) : land(key, other)));
}

function bind(host, router, o, { again, redraw, arch, canAct, ctxKey, here, all: allShown }) {
  const page = host.firstElementChild, F = o.T.forest, { store, level } = o;
  /* فلاتر الشجرة في الرابط بلا خطوة تاريخ؛ والمجلس الواحد «X,» فلا يقرؤه الموجّه رابطاً إلى صفحته */
  const write = (patch) => {
    const { view, params: p } = parseHash(location.hash), next = { ...p, ...patch };
    for (const k of Object.keys(patch)) if (!next[k]) delete next[k];
    delete next.at;
    if (view === 'councils' && next.f_c && !next.f_c.includes(',')) next.f_c += ',';
    router.currentRoute = { view, params: next };
    history.replaceState(history.state, '', location.pathname + location.search + routeHash({ view, params: next }));
    if ((patch.f_c ?? o.f.c.join(',')) !== o.f.c.join(',') || (patch.f_pf ?? o.f.pf.join(',')) !== o.f.pf.join(',')) router.softRefresh(); else redraw();   /* شارة المجلس والمحفظة في شريط المستوى */
  };
  const NO = { q: '', late: '', f_c: '', f_pf: '', f_e: '', vs: '' };
  /* عنصر تحكم أُعيد رسمه يستعيد تركيزه، وإلا فالصف النشط */
  const hold = (sel) => requestAnimationFrame(() => { if (document.activeElement !== document.body) return; const p = document.querySelector('[data-tree]'); ((sel && p?.querySelector(sel)) || p?.querySelector('[role="treeitem"][tabindex="0"]'))?.focus({ preventScroll: true }); });
  const nodes = [...walk(F.roots)], used = new Set(nodes.filter(isWorkNode).map(n => S(n.row.entity_id)).filter(Boolean));
  const groups = [{ key: 'v', label: 'الحالة', chip: true, options: o.f.v.map(v => ({ value: v, label: HEALTH_LABEL[v] })) },
    { key: 'e', label: 'الجهة', options: (store.full.entities || []).filter(e => used.has(S(e.id))).map(e => ({ value: S(e.id), label: e.name_ar })) }].filter(g => (!g.chip && g.options.length > 1) || o.f[g.key].length);
  const sets = Object.fromEntries(['c', 'pf', 'v', 'e'].map(k => [k, o.f[k]]).filter(([, v]) => v.length));   /* المجلس والمحفظة شارتهما «فلتر الصفحة» في شريط المستوى */
  const panel = renderFilterPanel(page.querySelector('[data-gt-filter]'), { id: 'tree', state: { q: o.f.q, sets, flags: { ...(o.f.late ? { late: true } : {}), ...(arch ? { arch: true } : {}) } },
    search: { placeholder: 'ابحث في الشجرة…' }, groups, flags: [{ key: 'late', label: 'المتأخر فقط' }, { key: 'arch', label: 'يشمل المؤرشف' }],
    onChange: (st) => { const list = (k) => (st.sets[k] || []).join(','), patch = { q: S(st.q).trim(), late: st.flags.late ? '1' : '', arch: st.flags.arch ? '1' : '' };
      for (const [k, key] of [['c', 'f_c'], ['pf', 'f_pf'], ['e', 'f_e'], ['v', 'vs']]) if (list(k) !== o.f[k].join(',')) patch[key] = list(k);
      const ctl = !!st.flags.late !== o.f.late ? '[data-flag="late"]' : !!st.flags.arch !== arch ? '[data-flag="arch"]' : 'f_e' in patch ? '[data-g="e"]' : '';
      write(patch); hold(ctl); } });
  panel.setCount(o.N.works, F.tally.n, 'work');
  /* شريط أدوات واحد: على الهاتف صف يُمرَّر أفقياً تحت البحث */
  const strip = document.createElement('div');
  strip.className = 'gt-strip';
  page.querySelector('.fp-search').after(strip);
  strip.append(...page.querySelectorAll('.fp-flags, .fp-groups, .gt-acts'));
  page.querySelector('[data-gt-clear]')?.addEventListener('click', () => { write(NO); hold(); });
  page.querySelector('[data-hb-off]')?.addEventListener('click', () => { const n = F.nodes.get(acted.key); write({ hb: '' }); S(n?.row?.brand_id) === o.hb ? land(n.key) : hold(); });
  page.querySelector('[data-gt-empties]')?.addEventListener('click', () => { emptyShown = allShown ? '' : ctxKey; redraw(); hold('[data-gt-empties]'); });

  const save = () => writeState(level, o.st);
  const openTo = (key) => { for (let n = F.nodes.get(key); n; n = n.parent) { o.st.open.add(n.key); o.st.shut.delete(n.key); } };
  /* ما يحتاجه land من هذه الرسمة: صف يخفيه الفلتر يُمسح له الفلتر، والمطويّ يُفتح طريقه */
  page._gt = { F, here, open: (n) => {
    if (n.parent) openTo(n.parent.key);
    save();
    if (o.N.keep && !o.N.keep.has(n.key)) write(NO); else redraw();
  } };
  const act = { after: (key, other = '') => () => { again(); landSoon(key, other); },
    later: (key, other = '', now = false) => { due = { key, other, seq: now ? -1 : navSeq() }; },   /* now: بلا انتظار تنقّل */
    home: (key) => { if (F.nodes.has(key)) land(key); else location.hash = treeHref('', { at: atOfKey(key) }); } };   /* موطنه في كيان آخر: الشجرة الكاملة */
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
    o.st.open = new Set(on ? nodes.filter(n => hasKids(o, n)).map(n => n.key) : []);
    o.st.shut = new Set(on ? [] : o.auto);
    save(); redraw();
  };
  page.querySelector('[data-gt-all]').addEventListener('click', () => { all(true); host.querySelector('[data-gt-all]')?.focus(); });
  page.querySelector('[data-gt-none]').addEventListener('click', () => { all(false); host.querySelector('[data-gt-none]')?.focus(); });
  page.querySelector('[data-new-entity]')?.addEventListener('click', () => import('./new-entity.js').then(m => m.openNewEntity(store, router), () => toastError('تعذّر الفتح. حاول مجدداً')));
  page.querySelector('[data-new-council]')?.addEventListener('click', () => actions ? actions.runTreeAction('council', { type: 'org', id: S(level.orgId), name: '', key: '' }, store, router, act) : toastError('تعذّر الفتح. حاول مجدداً'));

  const tree = page.querySelector('[role="tree"]');
  if (!tree) return;
  activate(host, tree.querySelector('[role="treeitem"]'));
  tree.addEventListener('click', (e) => {
    const li = e.target.closest('[role="treeitem"]'), b = e.target.closest('[data-hb]');
    if (b) { write({ hb: o.hb === b.dataset.hb ? '' : b.dataset.hb }); return land(li.dataset.gt, '', '[data-hb]'); }
    if (e.target.closest('[data-gt-toggle]') || (e.target.closest('.gt-row') && !e.target.closest('a, button, .gear'))) { toggle(li); activate(host, li); li.focus({ preventScroll: true }); }
  });
  tree.addEventListener('focusin', (e) => activate(host, e.target.closest('[role="treeitem"]')));
  let typed = '', at = 0;
  tree.addEventListener('keydown', (e) => {
    const li = e.target;
    if (li.getAttribute('role') !== 'treeitem' || e.ctrlKey || e.metaKey || e.altKey) return;
    const list = [...tree.querySelectorAll('[role="treeitem"]')], i = list.indexOf(li), open = li.getAttribute('aria-expanded'), go = (x) => { if (!x) return; x.focus({ preventScroll: true }); showRow(x); };
    const flip = (want) => { toggle(li, want); showRow(li); };
    const act = { ArrowDown: () => go(list[i + 1]), ArrowUp: () => go(list[i - 1]), Home: () => go(list[0]), End: () => go(list[list.length - 1]),
      ArrowLeft: () => (open === 'false' ? flip(true) : open === 'true' && go(li.querySelector('[role="treeitem"]'))),   /* العربية: اليسار إلى الداخل */
      ArrowRight: () => (open === 'true' ? flip(false) : go(li.parentElement.closest('[role="treeitem"]'))),
      Enter: () => { const a = li.querySelector(':scope > .gt-row .gt-name a'); a ? a.click() : flip(); }, ' ': () => flip() }[e.key];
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
