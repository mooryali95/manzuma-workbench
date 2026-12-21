/**
 * views/relations.js (S-3 «خريطة العلاقات»، v6.118)
 * صفحة واحدة ترى منها الكيانات ومجالسها ومحافظها، والأعمال المشتركة بخطوط إلى أماكنها.
 *   الشبكة: الكيانات أعمدة، والأعمال المشتركة في شريط تحتها، وخط متصل إلى الموطن 📍 ومتقطع لكل رابط بلون دوره.
 *   الشجرة: كيان ← مجلس ← محفظة ← أعمال، والمرتبط يظهر في مكانه الآخر بشارة «🔗 من …».
 *   الضغط على عمل يُضيء أماكنه ويُخفت الباقي مع سطر ملخّص؛ والضغط على مكان يُضيء ما يدخل إليه. Esc يلغي.
 *   على الجوال (≤700px) لا خطوط: شارات الأدوار تحت كل عمل، والأعمدة أقسام تُطوى.
 * #map?mt=rel&rl_o=&rl_c=&rl_p=&rl_r=&rl_a=1&rl_q=&rl_v=tree  (T5: كانت #relations، والرابط القديم يُحوَّل)
 * لا مبالغ مالية، والصورة لا تشمل إلا ما يراه المستخدم (store.full بعد صلاحياته).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { buildRelations, filterWorks, filterCols, edgesOf, placesOfWork, worksIntoPlace, summaryDestinations, treeOf,
  parseRelFilters, relHref, relStats } from '../relations-model.js';
import { LINK_ROLES, ROLE_KEYS, parseTargetKey, linksOn, findWorkRow } from '../links-model.js';
import { canLink, pickRoleAndLink } from '../links-actions.js';
import { openLinkPicker } from '../components/link-picker.js';
import { openForm } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { prefs, isObject } from '../prefs.js';
import { currentScope, scopeCouncilIds } from '../scope.js';
import { mapToggleHtml } from '../route-redirects.js';   /* T5: أوضاع الخريطة الثلاثة */

const FOLD = 'wb_rel_fold';
const NARROW = '(max-width: 700px)';
let cleanup = null;

const folded = () => prefs.getJSON(FOLD, {}, isObject);
const setFold = (k, closed) => { const f = { ...folded() }; if (closed) f[k] = 1; else delete f[k]; prefs.setJSON(FOLD, f); };
/* الرابط بلا hashchange، ومعه معاملات الموجّه كي لا يُعيد router.refresh() الفلاتر القديمة */
function replaceRoute(router, f, sel = null) {
  const next = new URLSearchParams(relHref(f).split('?')[1]);
  for (const [k, v] of Object.entries(router?.currentRoute?.params || {})) {
    if (k.startsWith('f_')) next.set(k, v);
  }
  if (sel) next.set('rl_' + sel.type, sel.key);
  /* T5: «خريطة العلاقات» وضع في الخريطة (#map?mt=rel) */
  const h = '#map' + (next.size ? '?' + next.toString().replace(/\+/g, '%20') : '');
  if (h !== location.hash) history.replaceState(history.state, '', h);
  if (router) router.currentRoute = { view: 'map', params: Object.fromEntries(next) };
}
const placeHref = pl => pl.kind === 'portfolio' ? '#portfolio?pf=' + encodeURIComponent(pl.id) : '#seats?council=' + encodeURIComponent(pl.id);
const roleBadge = (l) => `<span class="rl-badge" data-role="${attr(l.role)}">${l.icon} ${esc(l.role_ar)}</span>`;

export function renderRelations(root, store, router, params = {}, access = {}) {
  cleanup?.(); cleanup = null;
  const full = store.full || store.state || {};
  const f = parseRelFilters(params);
  let sel = params.rl_work ? { type: 'work', key: params.rl_work } : params.rl_place ? { type: 'place', key: params.rl_place } : null;
  /* نطاق الشريط يحدّ الأعمدة والأعمال أولاً. تظلّ وجهات الروابط المرئية متاحة في ملخّص العمل. */
  const scope = currentScope(store);
  /* عند تضييق البراند بمجلس تصبح شارة النطاق للمجلس ويبقى البراند في رابط المستوى. */
  const brandId = scope.brandId || (store.orgsEnabled && router?.currentRoute?.params?.f_b);
  const R = buildRelations(full, { brandId });
  const scopeIds = scopeCouncilIds(store, scope);
  const ids = new Set(scopeIds);
  const inScope = pl => pl && ids.has(pl.councilId) && (!scope.pfId || (pl.kind === 'portfolio' && pl.id === String(scope.pfId)));
  const RS = scopeIds.length ? {
    ...R,
    cols: R.cols.map(c => ({ ...c, councils: c.councils.filter(cn => ids.has(cn.id))
      .map(cn => ({ ...cn, portfolios: cn.portfolios.filter(inScope) })) })).filter(c => c.councils.length),
    works: R.works.filter(w => [w.home, ...w.links.map(l => l.key)].some(k => inScope(R.places.get(k)))),
  } : R;
  const scopeNote = scopeIds.length && scope.label?.text ? `<p class="rl-sub" data-scope-note>ضمن النطاق: ${esc(String(scope.label.text).replace(/^●\s*/, ''))}</p>` : '';
  const allCouncils = RS.cols.flatMap(c => c.councils);
  const opt = (v, label, cur) => `<option value="${attr(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const councilsForOrg = allCouncils.filter(cn => !f.org || cn.orgId === f.org);
  if (f.council && !councilsForOrg.some(c => c.id === f.council)) f.council = '';
  const pfsForScope = councilsForOrg.filter(cn => !f.council || cn.id === f.council).flatMap(cn => cn.portfolios.map(p => ({ ...p, cName: cn.name })));

  if (f.pf && !pfsForScope.some(p => p.id === f.pf)) f.pf = '';
  root.innerHTML = `
    <section class="rl-hero">
      <div>
        <h2 class="rl-h">الخريطة · خريطة العلاقات</h2>
        <p class="rl-sub">اختر عملاً لترى موطنه والجهات المرتبطة به. افتح أي جهة من الملخّص، أو اضغط <kbd>Esc</kbd> لإلغاء التحديد.</p>
        ${scopeNote}
      </div>
      ${mapToggleHtml(params, access)}
      <div class="rl-stats" data-stats></div>
    </section>
    ${linksOn(store) ? '' : '<div class="tk-setup rl-setup">الروابط غير مفعّلة بعد: طبّق ترحيل <code>v6_99_item_links.sql</code> ثم أعد التحميل. تظهر الأعمال بمواطنها فقط.</div>'}
    <div class="rl-bar" role="group" aria-label="أدوات خريطة العلاقات">
      <div class="rl-seg" role="radiogroup" aria-label="طريقة العرض">
        <button type="button" role="radio" class="rl-seg-b" data-view="net" aria-checked="${f.view === 'net'}">↔ بالخطوط</button>
        <button type="button" role="radio" class="rl-seg-b" data-view="tree" aria-checked="${f.view === 'tree'}">☰ متدرّجة</button>
      </div>
      ${store.orgsEnabled ? (f.org ? '<span>بلا كيان</span>' : '') : `<label class="rl-f"><span>الكيان</span><select data-f="org">${opt('', 'كل الكيانات', f.org)}${R.cols.map(c => opt(c.id, c.name, f.org)).join('')}</select></label>`}
      <label class="rl-f"${scope.councilId ? ' hidden' : ''}><span>المجلس</span><select data-f="council">${opt('', 'كل المجالس', f.council)}${councilsForOrg.map(c => opt(c.id, c.name, f.council)).join('')}</select></label>
      <label class="rl-f"${scope.pfId ? ' hidden' : ''}><span>المحفظة</span><select data-f="pf">${opt('', 'كل المحافظ', f.pf)}${pfsForScope.map(p => opt(p.id, `${p.name} · ${p.cName}`, f.pf)).join('')}</select></label>
      <label class="rl-f"><span>دور الرابط</span><select data-f="role">${opt('', 'كل الأدوار', f.role)}${ROLE_KEYS.map(r => opt(r, `${LINK_ROLES[r].icon} ${LINK_ROLES[r].ar}`, f.role)).join('')}</select></label>
      <label class="rl-f rl-q"><span>بحث</span><input type="search" data-f="q" value="${attr(f.q)}" placeholder="اسم العمل…" autocomplete="off"></label>
      <label class="rl-chk"><input type="checkbox" data-f="all"${f.all ? ' checked' : ''}> إظهار الكل</label>
      <button type="button" class="btn ghost sm" data-clear${f.org || f.council || f.pf || f.role || f.q || f.all ? '' : ' hidden'}>مسح</button>
    </div>
    <div class="rl-legend" aria-label="مفتاح الخطوط">
      <span class="rl-lg" data-role="home"><i aria-hidden="true"></i>📍 الموطن</span>
      ${ROLE_KEYS.map(r => `<span class="rl-lg" data-role="${r}"><i aria-hidden="true"></i>${LINK_ROLES[r].icon} ${esc(LINK_ROLES[r].ar)}</span>`).join('')}
    </div>
    <div class="rl-summary" data-summary aria-live="polite"></div>
    <div class="rl-body" data-body></div>`;

  const body = root.querySelector('[data-body]');
  const state = { f, works: [], cols: [] };

  const sync = () => { replaceRoute(router, state.f, sel); root.querySelector('[data-clear]').hidden = !(state.f.org || state.f.council || state.f.pf || state.f.role || state.f.q || state.f.all); };

  const draw = () => {
    state.works = filterWorks(RS, state.f);
    state.cols = filterCols(RS, state.f);
    if (sel?.type === 'work' && !state.works.some(w => w.id === sel.key)) sel = null;
    if (sel?.type === 'place' && !state.cols.some(c => c.councils.some(cn => cn.key === sel.key || cn.portfolios.some(p => p.key === sel.key)))) sel = null;
    sync();
    const st = relStats({ ...RS, cols: state.cols }, state.works);
    root.querySelector('[data-stats]').innerHTML = `<span><b>${st.works}</b> ${state.f.all ? 'عملاً' : 'عملاً مشتركاً'}</span><span><b>${st.links}</b> رابطاً</span><span><b>${st.councils}</b> مجلساً</span>`;
    body.innerHTML = state.f.view === 'tree' ? treeHtml(R, state) : netHtml(R, state);
    wireBody();
    applySel();
    if (state.f.view === 'net') drawEdges();
  };

  /* ===== الشبكة ===== */
  function netHtml(R, s) {
    if (!s.cols.length) return '<p class="rl-empty">لا مجالس في هذا النطاق.</p>';
    const place = (p, cls) => `<button type="button" class="rl-place ${cls}" data-place="${attr(p.key)}" aria-pressed="false">
        <span class="rl-pn">${esc(nm(p.name))}</span><span class="rl-pc" title="موطنها هنا · مرتبطة به">${p.home}${p.linked ? ` · 🔗${p.linked}` : ''}</span></button>`;
    const cols = s.cols.map(c => `
      <details class="rl-col" data-col="${attr(c.id)}"${folded()['col:' + c.id] ? '' : ' open'}>
        <summary class="rl-col-h">${esc(nm(c.name))}</summary>
        <div class="rl-col-b">${c.councils.map(cn => `
          <div class="rl-council">${place(cn, 'is-council')}
            <div class="rl-pfs">${cn.portfolios.map(p => place(p, 'is-pf')).join('') || '<span class="rl-none">بلا محافظ</span>'}</div>
          </div>`).join('')}</div>
      </details>`).join('');
    const works = s.works.length ? s.works.map((w, i) => `
      <button type="button" class="rl-work${w.shared ? '' : ' is-solo'}" data-work="${attr(w.id)}" aria-pressed="false" tabindex="${i === 0 ? 0 : -1}">
        <span class="rl-wk">${esc(w.kind_ar)}</span>
        <span class="rl-wn">${esc(nm(w.name))}</span>
        <span class="rl-badges">${w.links.map(roleBadge).join('') || '<span class="rl-badge is-home">📍 موطنه فقط</span>'}</span>
      </button>`).join('')
      : `<p class="rl-empty">${state.f.all ? 'لا أعمال تطابق الفلتر.' : 'لا أعمال مشتركة في هذا النطاق بعد. اربط عملاً بمكان آخر من صفحته («＋ ربط»)، أو فعّل «إظهار الكل».'}</p>`;
    return `<div class="rl-net" data-net>
        <svg class="rl-svg" data-svg aria-hidden="true" focusable="false"></svg>
        <div class="rl-cols" style="--rl-n:${s.cols.length}">${cols}</div>
        <div class="rl-works" role="group" aria-label="الأعمال">${works}</div>
      </div>`;
  }

  /* ===== الشجرة ===== */
  function treeHtml(R, s) {
    const T = treeOf(R, s.works, s.cols);
    const workRow = (w) => `<li class="rl-tw"><a href="#item?id=${encodeURIComponent(w.id)}" data-work-link="${attr(w.id)}">${esc(nm(w.name))}</a> <span class="rl-wk">${esc(w.kind_ar)}</span>
      ${w.links.map(roleBadge).join('')}</li>`;
    const linkedRow = (w) => `<li class="rl-tw is-linked"><a href="#item?id=${encodeURIComponent(w.id)}">${esc(nm(w.name))}</a>
      <span class="rl-from">🔗 من ${esc(w.from)}</span> ${w.via.map(roleBadge).join('')}</li>`;
    const list = (n) => {
      const rows = [...n.homeWorks.map(workRow), ...n.linkedWorks.map(linkedRow)];
      return rows.length ? `<ul class="rl-tl">${rows.join('')}</ul>` : '';
    };
    const node = (k, label, count, inner, cls) => `<details class="rl-tn ${cls}" data-fold="${attr(k)}"${folded()[k] ? '' : ' open'}>
      <summary><span class="rl-tn-n">${esc(label)}</span>${count ? `<span class="rl-tn-c">${count}</span>` : ''}</summary>${inner}</details>`;
    if (!T.length) return '<p class="rl-empty">لا مجالس في هذا النطاق.</p>';
    return `<div class="rl-tree">${T.map(c => node('t:' + c.id, c.name, '', c.councils.map(cn => {
      const n = cn.homeWorks.length + cn.linkedWorks.length + cn.portfolios.reduce((a, p) => a + p.homeWorks.length + p.linkedWorks.length, 0);
      return node('t:' + cn.key, cn.name, n, list(cn) + cn.portfolios.map(p => node('t:' + p.key, p.name, p.homeWorks.length + p.linkedWorks.length, list(p), 'is-pf')).join(''), 'is-council');
    }).join(''), 'is-org')).join('')}</div>`;
  }

  /* ===== الخطوط ===== */
  function drawEdges() {
    const net = body.querySelector('[data-net]');
    const svg = body.querySelector('[data-svg]');
    if (!net || !svg) return;
    if (matchMedia(NARROW).matches) { svg.innerHTML = ''; return; }
    const box = net.getBoundingClientRect();
    svg.setAttribute('width', box.width); svg.setAttribute('height', box.height);
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const E = edgesOf(state.works, state.cols);
    const paths = [];
    for (const e of E) {
      const wEl = net.querySelector(`[data-work="${CSS.escape(e.work)}"]`);
      const pEl = net.querySelector(`[data-place="${CSS.escape(e.to)}"]`);
      if (!wEl || !pEl || !pEl.offsetParent) continue;   /* داخل عمود مطويّ */
      const a = wEl.getBoundingClientRect(), b = pEl.getBoundingClientRect();
      const x1 = a.left + a.width / 2 - box.left, y1 = a.top - box.top;
      const x2 = b.left + b.width / 2 - box.left, y2 = b.bottom - box.top;
      const my = (y1 + y2) / 2;
      paths.push(`<path class="rl-e" data-type="${e.type}" data-ew="${attr(e.work)}" data-ep="${attr(e.to)}" d="M${x1.toFixed(1)},${y1.toFixed(1)} C${x1.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}"/>`);
    }
    svg.innerHTML = paths.join('');
    applySel(false);
  }

  /* ===== الإضاءة والملخّص ===== */
  function applySel(renderSummary = true) {
    const net = body;
    const hlWorks = new Set(), hlPlaces = new Set();
    let work = null;
    if (sel?.type === 'work') {
      work = state.works.find(w => w.id === sel.key) || null;
      if (work) { hlWorks.add(work.id); placesOfWork(work).forEach(k => hlPlaces.add(k)); }
    } else if (sel?.type === 'place' && R.places.has(sel.key)) {
      hlPlaces.add(sel.key);
      worksIntoPlace(R, state.works, sel.key).forEach(id => hlWorks.add(id));
    }
    const on = hlWorks.size > 0 || hlPlaces.size > 0;
    root.classList.toggle('rl-focus', on);
    net.querySelectorAll('[data-work]').forEach(el => { const h = hlWorks.has(el.dataset.work); el.classList.toggle('is-hl', h); el.setAttribute('aria-pressed', String(sel?.type === 'work' && sel.key === el.dataset.work)); });
    net.querySelectorAll('[data-place]').forEach(el => { el.classList.toggle('is-hl', hlPlaces.has(el.dataset.place)); el.setAttribute('aria-pressed', String(sel?.type === 'place' && sel.key === el.dataset.place)); });
    net.querySelectorAll('.rl-e').forEach(el => el.classList.toggle('is-hl', hlWorks.has(el.dataset.ew) && (sel?.type !== 'place' || hlPlaces.has(el.dataset.ep) || R.places.get(el.dataset.ep)?.councilId === R.places.get(sel.key)?.id)));
    if (!renderSummary) return;  /* إعادة رسم الخطوط لا تستبدل الرابط الذي يحمل التركيز */
    const sum = root.querySelector('[data-summary]');
    if (work) {
      const row = findWorkRow(full, work.id)?.row;
      const linkable = row && canLink(store, row);
      sum.innerHTML = `<b class="rl-sn">${esc(nm(work.name))}</b>
        <div class="rl-destinations">${summaryDestinations(R, work).map(p => {
          const roles = p.roles.map(r => `<span data-action="${r.role}">${r.icon} ${esc(r.label)}</span>`).join(' · ');
          return `<a class="rl-sp" data-role="${p.roles[0].role}" href="${placeHref(R.places.get(p.key))}"><strong>${roles}:</strong> ${esc(p.place)}</a>`;
        }).join('')}</div>
        <span class="rl-sa"><a class="btn sm" href="#item?id=${encodeURIComponent(work.id)}">افتح العمل</a>${linkable ? '<button type="button" class="btn ghost sm" data-sum-link>＋ ربط</button>' : ''}
        <button type="button" class="btn ghost sm" data-sum-clear aria-label="إلغاء الإضاءة">×</button></span>`;
      sum.hidden = false;
      sum.querySelector('[data-sum-link]')?.addEventListener('click', () => openLinkPicker(store, { title: `اربط «${row.name || ''}» بـ`, onPick: (key) => {
        const t = parseTargetKey(key);
        if (!t) { toastError('اختر مجلساً أو محفظة أو مفهوماً أو عملاً'); return; }
        pickRoleAndLink(store, row, t.kind, t.id, { openForm, after: () => renderRelations(root, store, router, Object.fromEntries(new URLSearchParams((location.hash.split('?')[1]) || ''))) });
      } }));
    } else if (sel?.type === 'place' && R.places.has(sel.key)) {
      const pl = R.places.get(sel.key);
      sum.innerHTML = `<b class="rl-sn">${esc(nm(pl.name))}</b><span class="rl-sp">${hlWorks.size} عملاً يدخل إليه (موطناً أو رابطاً)</span>
        <span class="rl-sa"><a class="btn sm" href="${placeHref(pl)}">افتح</a>
        <button type="button" class="btn ghost sm" data-sum-clear aria-label="إلغاء الإضاءة">×</button></span>`;
      sum.hidden = false;
    } else { sum.innerHTML = ''; sum.hidden = true; }
    sum.querySelector('[data-sum-clear]')?.addEventListener('click', clearSelection);
  }

  function clearSelection() {
    const selected = body.querySelector('[aria-pressed="true"]');
    sel = null;
    sync();
    applySel();
    selected?.focus({ preventScroll: true });
  }

  /* ===== الربط ===== */
  function wireBody() {
    body.querySelectorAll('[data-work]').forEach(el => el.addEventListener('click', () => {
      sel = sel?.type === 'work' && sel.key === el.dataset.work ? null : { type: 'work', key: el.dataset.work }; sync(); applySel();
    }));
    body.querySelectorAll('[data-place]').forEach(el => el.addEventListener('click', () => {
      sel = sel?.type === 'place' && sel.key === el.dataset.place ? null : { type: 'place', key: el.dataset.place }; sync(); applySel();
    }));
    body.querySelectorAll('details[data-col]').forEach(d => d.addEventListener('toggle', () => { setFold('col:' + d.dataset.col, !d.open); drawEdges(); }));
    body.querySelectorAll('details[data-fold]').forEach(d => d.addEventListener('toggle', () => setFold(d.dataset.fold, !d.open)));
    /* الأسهم بين الأعمال (تركيز متجوّل)؛ Home/End للطرفين */
    const list = body.querySelector('.rl-works');
    list?.addEventListener('keydown', (e) => {
      const items = [...list.querySelectorAll('[data-work]')];
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      const rtl = getComputedStyle(list).direction === 'rtl';
      const step = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step != null ? Math.max(0, Math.min(items.length - 1, i + step)) : -1;
      if (to < 0) return;
      e.preventDefault();
      items.forEach((el, k) => el.tabIndex = k === to ? 0 : -1);
      items[to].focus();
    });
  }

  /* ===== الأدوات ===== */
  root.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    if (state.f.view === b.dataset.view) return;
    state.f.view = b.dataset.view;
    sel = null;
    root.querySelectorAll('[data-view]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    draw();
  }));
  const setF = (k, v) => {
    state.f[k] = v;
    /* تضييق السلّم: تغيير الكيان يُسقط المجلس والمحفظة الغريبين، والمجلس يُسقط المحفظة */
    if (k === 'org' || k === 'council') {
      renderRelations(root, store, router, Object.fromEntries(new URLSearchParams(relHref(state.f).split('?')[1])), access);
      return;
    }
    draw();
  };
  root.querySelectorAll('select[data-f]').forEach(s => s.addEventListener('change', () => setF(s.dataset.f, s.value)));
  root.querySelector('[data-f="all"]').addEventListener('change', (e) => setF('all', e.target.checked));
  let t = null;
  root.querySelector('[data-f="q"]').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { if (e.target.isConnected) setF('q', e.target.value.trim()); }, 200); });
  root.querySelector('[data-clear]').addEventListener('click', () => {
    const view = state.f.view;
    renderRelations(root, store, router, view === 'tree' ? { mt: 'rel', rl_v: 'tree' } : { mt: 'rel' }, access);
  });

  const onKey = (e) => { if (e.key === 'Escape' && sel && !document.querySelector('.modal[data-open="true"], .os-sheet')) clearSelection(); };
  document.addEventListener('keydown', onKey);
  let raf = 0;
  const onResize = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (state.f.view === 'net') drawEdges(); }); };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  ro?.observe(root);
  window.addEventListener('resize', onResize);
  /* يُنظَّف حين تغادر الصفحة أو تُرسم من جديد */
  const onHash = () => { if (!/^#map\?(.*&)?mt=rel(&|$)/.test(location.hash)) { sel = null; cleanup?.(); cleanup = null; } };
  window.addEventListener('hashchange', onHash);
  cleanup = () => { document.removeEventListener('keydown', onKey); ro?.disconnect(); window.removeEventListener('resize', onResize);
    window.removeEventListener('hashchange', onHash); cancelAnimationFrame(raf); clearTimeout(t); };

  draw();
}
