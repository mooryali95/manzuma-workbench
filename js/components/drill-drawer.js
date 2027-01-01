/**
 * components/drill-drawer.js (R4 «التفصيل في درج جانبي»)
 * في «القيادة»: النقر على رقم كبير أو خلية في شبكة الكيان أو بطاقة نوع/محفظة أو عمل ([data-dr]) يفتح درجاً
 * جانبياً بدل الانتقال إلى صفحة تشغيل. يمين الشاشة (RTL) على الحاسوب، وورقة سفلية على ≤600px.
 *  • الحالة في الرابط (dr=…، drill-model.js): الفتح pushState فيعمل الرجوع والتقدم وإعادة التحميل.
 *  • الإتاحة: role="dialog" وaria-modal وحصر التركيز وEsc وإعادة التركيز إلى ما فتحه، والخلفية inert.
 *  • القائمة بالمكوّن الواحد work-rows.js، وتفصيل العمل بشريط الرحلة (journey-strip.js).
 *  • «افتح في التشغيل»: ينقل الوضع إلى «التشغيل» ويفتح الصفحة التي تعرض القائمة نفسها (opsHref).
 * C2: dr=c:<كائن>:<معرّف>:<قائمة> (عدّادات الصفحات) يعمل في الوضعين؛ صفوفه تنقل إلى العمل بمعامل from
 * (رقاقة العودة والسابق/التالي في القائمة)، والرجوع يعيد الدرج مفتوحاً على موضع التمرير نفسه.
 * الأعداد من المصدر الواحد: قمرة القيادة (pulseRows) وworksAtLevel وentityGrid، فعدد الصفوف = الرقم.
 */
import { resolveUnified } from '../work-merge-model.js';   /* v6_120 */
import { parseDr, drValue, withDr, opsHref, workRow, worksOfKind, worksOfPortfolio, drTitle, workKind, resolveList, fromValue, itemHrefFrom, listAllowed } from '../drill-model.js';
import { entityGrid, cellWorks } from '../entity-grid-model.js';
import { cockpitModel, viewAccess, needSubHtml } from './cockpit.js';
import { pulseRows } from '../cockpit-model.js';
import { worksAtLevel, verdictOf, verdictLabel, verdictReason } from '../health-model.js';
import { activeFilter } from '../context-model.js';
import { doneState, plannerLineHtml } from './work-verdict.js';
import { nameText as nm } from '../terms.js';
import { resolveLevel, brandInOrg, levelName } from '../level-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { effectiveParams } from '../scope.js';
import { workRowHtml, workRange } from './work-rows.js';
import { journeyStrip } from './journey-strip.js';
import { STATUS_LABEL } from '../lifecycle-model.js';
import { riyadhToday } from '../dates.js';
import { sessionPrefs } from '../prefs.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
let state = null;          /* { el, prevFocus, onKey, value } */
let routerRef = null;

const WORK_ROWS = new Set(['late', 'risk', 'on_track', 'noplan', 'paused']);
const isLead = () => document.body?.dataset?.mode === 'lead';
const findWork = (full, id) => { for (const t of ['products', 'initiatives', 'projects']) { const r = (full?.[t] || []).find(x => S(x.id) === S(id)); if (r) return { t, r }; } return null; };

/* المستوى الذي يُبنى به الدرج: مستوى الصفحة، أو كيان صريح في القيمة (بطاقة كيان في القمة: n:late|org) */
function drawerLevel(store, view, params, spec) {
  const full = store.full || {};
  let level = { orgId: null, brandId: null };
  try { if (store.orgsEnabled) level = resolveLevel(view, effectiveParams(params), full); } catch { /* القمة */ }
  if (spec.type === 'n' && spec.b) {
    const bid = level.brandId && brandInOrg(full, level.brandId, spec.b) ? level.brandId : null;
    return { orgId: spec.b, brandId: bid };
  }
  return level;
}

function rowsFor(store, full, list) {
  const today = riyadhToday();
  const opts = { healthOf: (r) => verdictOf(store, r, today), statusOf: (r, t) => store.life?.status?.(t, r) || 'active', today };
  return list.map(raw => workRow(full, raw, opts));
}

/* المحتوى: { title, sub, html, count, ops } */
function content(store, view, params, spec) {
  const full = store.full || {};
  const level = drawerLevel(store, view, params, spec);
  const pk = store.portfolioKinds || [];
  const scopeName = levelName(full, level);
  const list = (rows) => rows.length ? `<ul class="ln-works dd-list" data-dd-list>${rows.map(w => workRowHtml(w, full, { drill: true })).join('')}</ul>`
    : '<p class="it-muted" data-dd-empty>لا أعمال هنا.</p>';
  if (spec.type === 'n') {
    const m = cockpitModel(store, params, level, { pulseOnly: true });
    const rows = pulseRows(m, spec.a);
    const works = [], other = [];
    for (const r of rows) {
      const id = r.ref || (/^(late|risk|on_track|noplan|paused):/.test(r.key || '') ? S(r.key).split(':')[1] : '');
      const w = id && WORK_ROWS.has(r.type) ? findWork(full, id) : null;
      if (w) works.push(w.r); else other.push(r);
    }
    const otherHtml = other.map(r => `<li class="ln-work dd-need" data-dd-need="${attr(r.type)}"><a class="ln-wn" href="${attr(r.href)}">${esc(r.type === 'task' ? r.title : nm(r.title))}</a><span class="ln-wk">${needSubHtml(r)}</span></li>`).join('');
    const workHtml = rowsFor(store, full, works).map(w => workRowHtml(w, full, { drill: true })).join('');
    return { title: drTitle(spec), sub: scopeName, count: rows.length,
      html: rows.length ? `<ul class="ln-works dd-list" data-dd-list>${workHtml}${otherHtml}</ul>` : '<p class="it-muted" data-dd-empty>لا شيء هنا الآن.</p>',
      ops: opsHref(spec, level) };
  }
  if (spec.type === 'c') return listContent(store, full, spec, scopeName);
  /* بلا «المحافظ»: لا قوائم محافظ ولا رابط إلى #board (قاعدة seePf) */
  if (viewAccess(store).canSee('portfolios') === false) return { title: drTitle(spec, { full }), sub: scopeName, count: 0, html: '<p class="it-muted" data-dd-empty>هذه القائمة تحتاج صلاحية «المحافظ».</p>', ops: '' };
  const works = worksAtLevel(store, level, viewAccess(store));
  if (spec.type === 'cell') {
    const today = riyadhToday();
    const grid = entityGrid(full, { orgId: level.orgId, works, healthOf: (r) => verdictOf(store, r, today), portfolioKinds: pk });
    const ids = new Set(cellWorks(grid, spec.a, spec.b));
    const raws = works.filter(w => ids.has(S(w.id)));
    const pfIds = grid.cells[`${spec.a}|${spec.b}`]?.pfIds || [];
    return { title: drTitle(spec, { full, grid }), sub: scopeName, count: raws.length, html: list(rowsFor(store, full, raws)), ops: opsHref(spec, level, { pfIds }) };
  }
  if (spec.type === 'k') {
    const raws = worksOfKind(full, works, spec.a, pk);
    const pfIds = [...new Set(raws.map(w => workKind(full, w, pk).pfId).filter(Boolean))];
    return { title: drTitle(spec), sub: scopeName, count: raws.length, html: list(rowsFor(store, full, raws)), ops: opsHref(spec, level, { pfIds }) };
  }
  if (spec.type === 'pf') {
    const raws = worksOfPortfolio(full, works, spec.a);
    const pf = (full.portfolios || []).find(p => S(p.id) === spec.a);
    const council = pf ? (full.councils || []).find(c => S(c.id) === S(pf.council_id)) : null;
    return { title: drTitle(spec, { full }), sub: council ? nm(council.name_ar || '') : scopeName, count: raws.length, html: list(rowsFor(store, full, raws)), ops: opsHref(spec, level) };
  }
  /* w: تفصيل عمل */
  const found = findWork(full, resolveUnified(full, 'work', spec.a) || spec.a);
  if (!found) return { title: 'عمل', sub: '', count: 0, html: '<p class="it-muted" data-dd-empty>العمل غير موجود أو خارج صلاحيتك.</p>', ops: opsHref(spec, level) };
  const today = riyadhToday();
  const w = rowsFor(store, full, [found.r])[0];
  const h = resolveHome(found.r, full);
  const pf = h.portfolioId != null ? (full.portfolios || []).find(p => S(p.id) === S(h.portfolioId)) : null;
  const council = (full.councils || []).find(c => S(c.id) === S(h.councilId ?? pf?.council_id)) || null;
  const path = [council?.name_ar, pf?.name_ar || pf?.name].filter(Boolean).map(nm).join(' › ');
  const over = doneState(found.r);
  const why = over ? over.line : verdictReason(store, found.r, today).text;   /* P1a: السبب نفسه في الطابور وصفحة العمل */
  const html = `<dl class="dd-facts" data-dd-work="${attr(w.id)}">
      <div><dt>النوع</dt><dd>${esc(w.kindLabel)}</dd></div>
      <div><dt>الحكم</dt><dd><span class="ln-h-chip" data-h="${attr(over?.chip || w.bucket)}">${esc(over?.label || verdictLabel(store, found.r, today))}</span>${why ? `<small class="wv-why" data-verdict-reason>${esc(why)}</small>` : ''}${plannerLineHtml(store, found.r, { today })}</dd></div>
      ${STATUS_LABEL[w.status] ? `<div><dt>الحالة</dt><dd>${esc(STATUS_LABEL[w.status])}</dd></div>` : ''}
      ${path ? `<div><dt>الموطن</dt><dd>${esc(path)}</dd></div>` : ''}
      <div><dt>المدة</dt><dd>${workRange(w)}</dd></div>
    </dl>
    ${journeyStrip(store, { kind: 'item', id: w.id }, { label: 'رحلة العمل' }) || ''}`;
  return { title: w.name, sub: path || scopeName, count: 1, html, ops: opsHref(spec, level) };
}

/* C2: قائمة عدّاد: الصفوف من resolveList نفسها التي رسمت الرقم */
function listContent(store, full, spec, scopeName) {
  const r = resolveList(full, spec.a, { today: riyadhToday(), me: store.myUserId });
  if (!r) return { title: 'قائمة', sub: scopeName, count: 0, html: '<p class="it-muted" data-dd-empty>القائمة غير متاحة.</p>', ops: '' };
  const acc = viewAccess(store);
  const allowed = listAllowed(r.list, { canSee: (k) => acc.canSee(k), tasksEnabled: store.tasksEnabled !== false, seatsOn: seatsOn(store), reqsOn: reqsOn(store) });
  if (!allowed) return { title: r.title, sub: r.ownerName, count: 0, html: '<p class="it-muted" data-dd-empty data-dd-denied>لا صلاحية لعرض هذه القائمة.</p>', ops: '' };
  const from = fromValue(withDr(location.hash || '', 'c:' + r.key), activeFilter()?.ctx);
  const works = rowsFor(store, full, r.rows.filter(x => x.kind === 'work').map(x => x.raw));
  const byId = new Map(works.map(w => [w.id, w]));
  const items = r.rows.map(x => x.kind === 'work'
    ? workRowHtml(byId.get(x.id), full, { go: itemHrefFrom(x.id, from) })
    : `<li class="ln-work dd-need" data-dd-link="${attr(x.id)}"><a class="ln-wn" href="${attr(x.href)}" data-dd-go>${esc(x.title)}</a><span class="ln-wk">${esc(x.sub || '')}</span></li>`).join('');
  return { title: `${r.title}`, sub: r.ownerName, count: r.count,
    html: r.count ? `<ul class="ln-works dd-list" data-dd-list>${items}</ul>` : '<p class="it-muted" data-dd-empty>لا شيء هنا.</p>',
    ops: opsHref(spec) };
}

const SCROLL_KEY = 'dd-scroll:';
const scrollGet = (v) => Number(sessionPrefs.get(SCROLL_KEY + v)) || 0;
const scrollSet = (v, y) => { if (y) sessionPrefs.set(SCROLL_KEY + v, String(y)); else sessionPrefs.remove(SCROLL_KEY + v); };

function setInert(on) {
  for (const sel of ['#shell-header', '#app-root', '#section-tabs', '#page-crumbs', '#entity-bar', '#ctx-bar', '#setup-banner']) {
    document.querySelectorAll(sel).forEach(el => { if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
  }
}

function focusables(el) {
  return [...el.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea')].filter(x => x.getClientRects().length);
}

export function closeDrawerDom() {
  if (!state) return;
  const { el, onKey, value } = state;
  document.removeEventListener('keydown', onKey, true);
  el.remove();
  setInert(false);
  document.body.classList.remove('dd-open');
  state = null;
  /* التركيز يعود إلى ما فتح الدرج (إن بقي في الصفحة)، وإلا المحتوى */
  try {
    const back = document.querySelector(`#app-root [data-dr="${CSS.escape(value)}"]`) || document.querySelector('#app-root');
    if (back && !back.matches('a, button, [tabindex]')) back.setAttribute('tabindex', '-1');
    back?.focus?.({ preventScroll: true });
  } catch { /* عنصر زال */ }
}

/* إغلاق بطلب المستخدم: بالرجوع إن كان الدرج فُتح بدفعنا، وإلا بإزالة dr من الرابط */
export function requestClose() {
  const depth = Number(history.state?.dd) || 0;
  if (depth > 0) { history.go(-depth); return; }
  try { history.replaceState(history.state, '', location.pathname + location.search + withDr(location.hash, '')); } catch { /* بلا تاريخ */ }
  routerRef?.handle?.();
}

export function openDrawer(value) {
  if (!value || !parseDr(value)) return;
  const next = withDr(location.hash || '#home', value);
  if (next === location.hash) return;
  /* P1b (task-06): كل خطوة داخل الدرج (قائمة ← عمل) مدخل تاريخ يحمل عمقه (dd)، فالرجوع من العمل يعيد القائمة
     على موضع التمرير نفسه (scrollSet)؛ وEsc و✕ و«إغلاق» تغلق الدرج كاملاً بضغطة واحدة من أي عمق (history.go) */
  const depth = Number(history.state?.dd) || 0;
  const inside = !!state;
  if (inside) scrollSet(state.value, state.el.querySelector('.dd-body')?.scrollTop || 0);
  try {
    /* درج فُتح من رابط مباشر (بلا مدخل دفعناه): التنقل داخله يستبدل كما كان، فلا يُحسب عمق ناقص */
    if (inside && !depth) history.replaceState(history.state, '', location.pathname + location.search + next);
    else history.pushState({ dd: inside ? depth + 1 : 1 }, '', location.pathname + location.search + next);
  } catch { location.hash = next; return; }
  routerRef?.handle?.();
}

/* يُستدعى بعد كل رسم: يفتح الدرج أو يحدّثه أو يغلقه بحسب dr في الرابط والوضع */
export function syncDrawer({ store, router, view, params = {}, mode = 'lead' }) {
  routerRef = router;
  bindOnce();
  const value = S(params.dr);
  const parsed = parseDr(value);
  /* «التشغيل»: قوائم العدّادات (c:) وحدها؛ أدراج «القيادة» الأخرى لها صفحاتها هناك */
  const spec = mode === 'lead' || parsed?.type === 'c' ? parsed : null;
  if (!spec) { closeDrawerDom(); return; }
  let c;
  try { c = content(store, view, params, spec); } catch (e) { console.warn('drawer:', e); closeDrawerDom(); return; }
  const wasOpen = !!state;
  const prevFocus = wasOpen ? state.prevFocus : document.activeElement;
  /* إعادة رسم الدرج نفسه (تحديث تلقائي للبيانات) لا تسرق التركيز إلا إن كان فيه */
  const hadFocus = wasOpen && state.el.contains(document.activeElement);
  const same = wasOpen && state.value === drValue(spec);
  if (wasOpen) { document.removeEventListener('keydown', state.onKey, true); state.el.remove(); }
  const el = document.createElement('div');
  el.className = 'dd-root';
  el.innerHTML = `<div class="dd-scrim" data-dd-close aria-hidden="true"></div>
    <aside class="dd" role="dialog" aria-modal="true" aria-labelledby="dd-h" aria-describedby="dd-sub" data-dd="${attr(drValue(spec))}" data-dd-type="${attr(spec.type)}" tabindex="-1">
      <header class="dd-head">
        <span class="dd-grip" aria-hidden="true"></span>
        <div class="dd-titles"><h2 class="dd-h" id="dd-h">${esc(c.title)}</h2>
          <p class="dd-sub" id="dd-sub"><bdi>${esc(c.sub || '')}</bdi>${spec.type !== 'w' ? ` · <b class="tnum" data-dd-count="${c.count}">${c.count}</b>` : ''}</p></div>
        ${Number(history.state?.dd) > 1 ? '<button type="button" class="btn sm ghost dd-back" data-dd-back aria-label="عُد إلى القائمة"><span aria-hidden="true">‹</span> القائمة</button>' : ''}
        <button type="button" class="btn sm ghost dd-x" data-dd-close aria-label="إغلاق الدرج">✕</button>
      </header>
      <div class="dd-body">${c.html}</div>
      <footer class="dd-foot">
        ${c.ops && mode === 'lead' ? `<a class="btn sm dd-ops" href="${attr(c.ops)}" data-dd-ops>افتح في التشغيل</a>` : '<span></span>'}
        <button type="button" class="btn sm ghost" data-dd-close>إغلاق</button>
      </footer>
    </aside>`;
  document.body.appendChild(el);
  document.body.classList.add('dd-open');
  setInert(true);
  const dlg = el.querySelector('.dd');
  const onKey = (e) => {
    if (!state) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); requestClose(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(dlg);
    if (!f.length) { e.preventDefault(); dlg.focus(); return; }
    const first = f[0], last = f[f.length - 1];
    if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  el.querySelectorAll('[data-dd-close]').forEach(b => b.addEventListener('click', () => requestClose()));
  el.querySelector('[data-dd-ops]')?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const href = e.currentTarget.getAttribute('href');
    closeDrawerDom();
    /* P1b (task-09): التبديل مُعلَن، والرجوع يعيد «القيادة» والدرج (js/app.js) */
    window.dispatchEvent(new CustomEvent('manzuma:open-in-ops', { detail: { href } }));
  });
  el.querySelector('[data-dd-back]')?.addEventListener('click', () => history.back());
  /* C2: صف القائمة ينقل إلى العمل (مدخل تاريخ جديد يحمل الأصل)؛ الرجوع يعيد الدرج على موضع التمرير نفسه */
  const body = el.querySelector('.dd-body');
  el.querySelectorAll('[data-dd-go]').forEach(a => a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    scrollSet(drValue(spec), body?.scrollTop || 0);
    const from = new URLSearchParams(href.split('?')[1] || '').get('from') || '';
    try { history.pushState({ ddFrom: from }, '', location.pathname + location.search + href); } catch { location.hash = href; return; }
    routerRef?.handle?.();
  }));
  state = { el, prevFocus, onKey, value: drValue(spec) };
  if (!same) { const y = scrollGet(drValue(spec)); if (y && body) { body.scrollTop = y; scrollSet(drValue(spec), 0); } }
  if (!same || hadFocus) dlg.focus({ preventScroll: true });
}

/* النقر على [data-dr] في «القيادة» يفتح الدرج (الصفحة أو الدرج نفسه)؛ Ctrl/⌘ يبقي الرابط كما هو */
let bound = false;
function bindOnce() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-dr]');
    if (!t || !(isLead() || S(t.dataset.dr).startsWith('c:')) || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    if (!t.closest('#app-root') && !t.closest('.dd')) return;
    e.preventDefault();
    openDrawer(t.dataset.dr);
  });
}
