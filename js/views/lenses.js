/**
 * views/lenses.js («مركز المنظورات») — #lenses?lv=pf|council|org
 *  • المحافظ (افتراضي): الكيانات × أنواع المحافظ، والخلية تفتح محافظ الكيان من النوع بأعمالها (lvo + lvk).
 *  • المجالس: الكيانات × أنواع المجالس بالمقاعد والمتطلبات، والروابط إلى #seats / #reqs.
 *  • الكيانات: بطاقة لكل كيان، واسمه يفتح «بيت الكيان» بنطاقه.
 * اسم الكيان يحصر النطاق به (setScope)، و«الكل» يمسحه. بلا مبالغ مالية إطلاقاً.
 * النموذج في js/lenses-model.js.
 */
import { NO_ORG as EG_NO_ORG } from '../entity-group-model.js';   /* S3 */
import { isOwnerOf } from '../components/entity-groups.js';
import { councilBrand, journeyOn } from '../brand-journey-model.js';   /* U5 */
import { lensContext, pfLens, pfCellDetail, councilLens, orgLens, lensParams, LENS_KEYS, LENS_LABEL, NO_ORG } from '../lenses-model.js';
import { healthOfItem, HEALTH_LABEL } from '../health-model.js';
import { creatorLine } from '../data-setup-model.js';   /* S4 */
import { STATUS_LABEL } from '../lifecycle-model.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { currentScope, scopeCouncilIds, councilInScope, setScope } from '../scope.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const BAR_KEYS = ['late', 'at_risk', 'on_track', 'other'];
const BAR_LABEL = { ...HEALTH_LABEL, other: 'بلا خطة أو موقوف' };
const enc = encodeURIComponent;

function bar(h, n) {
  if (!n) return '<span class="bd-bar empty" aria-hidden="true"></span>';
  const lab = BAR_KEYS.filter(k => h[k]).map(k => `${BAR_LABEL[k]} ${h[k]}`).join('، ');
  return `<span class="bd-bar" role="img" aria-label="${attr(lab)}" title="${attr(lab)}">${BAR_KEYS.filter(k => h[k]).map(k => `<i class="${k === 'other' ? 'noplan' : k}" style="flex:${h[k]}"></i>`).join('')}</span>`;
}

const range = (w) => w.start || w.end
  ? `<span class="ln-dates">${w.start ? esc(dualDate(w.start)) : '—'} <span aria-hidden="true">←</span> ${w.end ? esc(dualDate(w.end)) : '—'}</span>`
  : '<span class="ln-dates it-muted">بلا تواريخ</span>';

export function renderLenses(root, store, router, params = {}) {
  const P = lensParams(params);
  const today = riyadhToday();
  const scope = currentScope(store);
  const ids = scopeCouncilIds(store, scope);
  const councils = (store.councils || []).filter(c => !c._virtual && councilInScope(store, c.id, ids));
  const narrowed = ids.length > 0;
  const ctx = lensContext(store.full, {
    today, councils, restricted: narrowed,
    orgs: store.orgsEnabled ? store.orgs : [], councilKinds: store.councilKinds, portfolioKinds: store.portfolioKinds,
    healthOf: (r) => healthOfItem(store, r, today),
    statusOf: (r, t) => store.life?.status?.(t, r) || 'active'
  });
  const go = (patch) => router.navigate('lenses', { lv: P.lv, ...patch });

  const chips = `<div class="ln-scope" role="group" aria-label="الكيان">
      <button type="button" class="ln-chip" data-all aria-pressed="${!narrowed}">الكل</button>
      ${ctx.rows.length && narrowed ? ctx.rows.map(r => `<span class="ln-chip on">${esc(r.name)}</span>`).join('') : ''}
    </div>`;
  const switcher = `<div class="ln-switch" role="radiogroup" aria-label="المنظور">${LENS_KEYS.map(k =>
    `<button type="button" role="radio" class="ln-tab" data-lv="${k}" aria-checked="${k === P.lv}">${LENS_LABEL[k]}</button>`).join('')}</div>`;
  /* S3 (R4): «بلا كيان» آخراً (lenses-model)، وللمالك «انقل إلى كيان…» */
  const orgName = (r) => r.id === NO_ORG ? `${esc(r.name)}${isOwnerOf(store) ? ' <a class="eg-move" href="#admin?tab=structure" data-eg-move>انقل إلى كيان…</a>' : ''}`
    : `<button type="button" class="ln-org" data-narrow="${attr(r.id)}" title="احصر النطاق بهذا الكيان">${esc(r.name)}</button>`;

  let body = '';
  if (!ctx.rows.length) body = '<p class="it-muted ln-empty">لا كيانات في هذا النطاق بعد.</p>';
  else if (P.lv === 'council') body = councilBody(store, councilLens(store.full, { ctx }), orgName, params.lb === '1' || params.lb === 1);
  else if (P.lv === 'org') body = orgBody(orgLens(store.full, { ctx }), store.full);
  else {
    body = pfBody(pfLens(store.full, { ctx }), orgName, P);
    const D = P.org && P.kind ? pfCellDetail(store.full, P.org, P.kind, { ctx }) : null;
    if (D) body += detailBody(D);
  }

  root.innerHTML = `<section class="ln-page" data-lens="${P.lv}">
    <header class="ln-hero">
      <div><h2 class="ln-h">🔭 مركز المنظورات</h2>
        <p class="ln-sub">${esc(dualDate(today))} · انتقل بين منظور المحافظ والمجالس والكيانات. بلا مبالغ مالية.</p></div>
      <a class="btn sm" href="#roadmap?view=overview&year=2027">نظرة 2027</a>
      ${switcher}
    </header>
    ${chips}
    ${body}
  </section>`;

  root.querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => router.navigate('lenses', { lv: b.dataset.lv })));
  root.querySelector('[data-lb]')?.addEventListener('click', () => go({ lvk: params.lvk, lvo: params.lvo, lb: params.lb === '1' || params.lb === 1 ? undefined : 1 }));
  root.querySelector('[data-all]')?.addEventListener('click', () => go(setScope(store, {})));
  root.querySelectorAll('[data-narrow]').forEach(b => b.addEventListener('click', () => go(setScope(store, { o: [b.dataset.narrow] }))));
  /* V1: خلية «كيان × نوع المجلس»: النقر على المجلس ينقل المستوى إلى كيان صفّه */
  root.querySelectorAll('[data-corg]').forEach(b => b.addEventListener('click', () => {
    const o = b.closest('tr[data-org]')?.dataset.org;
    if (o && o !== NO_ORG) go({ lvk: params.lvk, lvo: params.lvo, lb: params.lb, ...setScope(store, { o: [o] }) });
  }));
  root.querySelectorAll('[data-cell]').forEach(b => b.addEventListener('click', () => {
    const [o, k] = b.dataset.cell.split('|');
    const open = P.org === o && P.kind === k;
    /* V1: الخلية (كيان × نوع) تنقل المستوى إلى كيانها وتفتح التفصيل */
    const lvl = o && o !== NO_ORG ? setScope(store, { o: [o] }) : {};
    go(open ? {} : { lvo: o, lvk: k, ...lvl });
  }));
  root.querySelectorAll('[data-home]').forEach(a => a.addEventListener('click', (e) => {
    e.preventDefault();
    const id = a.dataset.home;
    const sc = setScope(store, { o: [id] });
    router.navigate('org', { o: id, ...sc });
  }));
  root.querySelector('[data-close]')?.addEventListener('click', () => go({}));
  if (P.org && P.kind) root.querySelector('.ln-detail')?.scrollIntoView?.({ block: 'nearest' });
}

function pfBody(M, orgName, P) {
  const cell = (r, c, x) => {
    const sel = P.org === r.id && P.kind === c.id;
    const label = `${r.name} · ${c.label}: ${x.n} عمل${x.overdue ? `، ${x.overdue} متأخر` : ''}${x.shared ? `، ${x.shared} مرتبط` : ''}`;
    if (!x.pfs && !x.shared) return '<td class="ln-cell empty"><span class="it-muted" aria-label="لا محفظة">—</span></td>';
    return `<td class="ln-cell"><button type="button" class="ln-cbtn" data-cell="${attr(r.id + '|' + c.id)}" aria-expanded="${sel}" aria-label="${attr(label)}">
      <span class="ln-n tnum">${x.n}</span>${bar(x.health, x.n)}
      <span class="ln-meta">${x.overdue ? `<span class="ln-late" data-overdue>⚠ <span class="tnum">${x.overdue}</span></span>` : ''}${x.shared ? `<span class="ln-shared" data-shared>🔗 <span class="tnum">${x.shared}</span></span>` : ''}</span>
    </button></td>`;
  };
  return `<div class="ln-legend" aria-label="مفتاح الصحة">${BAR_KEYS.map(k => `<span><i class="ln-dot ${k === 'other' ? 'noplan' : k}" aria-hidden="true"></i>${esc(BAR_LABEL[k])}</span>`).join('')}<span>⚠ متأخر</span><span>🔗 مرتبط من خارجها</span></div>
  <div class="ln-scroll" role="region" aria-label="مصفوفة المحافظ بالكيان ونوع المحفظة" tabindex="0">
    <table class="ln-table" data-matrix="pf">
      <thead><tr><th scope="col">الكيان</th>${M.cols.map(c => `<th scope="col" data-kind="${attr(c.id)}">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${M.rows.map(r => `<tr data-org="${attr(r.id)}"${M.rows.length > 1 ? ` data-eg-org="${attr(r.id === NO_ORG ? EG_NO_ORG : r.id)}"` : ''}><th scope="row">${orgName(r)}</th>${M.cols.map(c => cell(r, c, M.cells[r.id + '|' + c.id]).replace('<td', `<td data-eg-kind="${attr(c.id)}"`)).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr data-total><th scope="row">المجموع</th>${M.cols.map(c => { const t = M.total[c.id]; return `<td class="ln-cell"><span class="ln-n tnum">${t.n}</span>${bar(t.health, t.n)}<span class="ln-meta">${t.overdue ? `<span class="ln-late">⚠ <span class="tnum">${t.overdue}</span></span>` : ''}${t.shared ? `<span class="ln-shared">🔗 <span class="tnum">${t.shared}</span></span>` : ''}</span></td>`; }).join('')}</tr></tfoot>
    </table>
  </div>`;
}

function workLi(w) {
  const st = STATUS_LABEL[w.status] || '';
  return `<li class="ln-work" data-work="${attr(w.id)}"${w.linked ? ' data-linked="1"' : ''}>
    <a href="#item?id=${attr(enc(w.id))}" class="ln-wn">${esc(w.name)}</a>
    <span class="ln-wk">${esc(w.kindLabel)}</span>
    ${st ? `<span class="ln-st">${esc(st)}</span>` : ''}
    <span class="ln-h-chip" data-h="${attr(w.bucket)}">${esc(HEALTH_LABEL[w.health] || BAR_LABEL.other)}</span>
    ${w.overdue ? '<span class="ln-late">⚠ متأخر</span>' : ''}
    ${w.linked ? `<span class="ln-badge" data-badge="linked" title="${attr('موطنه: ' + w.home)}">🔗 مرتبط · ${esc(w.home)}</span>` : '<span class="ln-badge" data-badge="home">📍 موطن</span>'}
    ${range(w)}
  </li>`;
}

function detailBody(D) {
  return `<section class="ln-detail" aria-label="${attr(`${D.org.name} · ${D.kind.label}`)}">
    <header class="ln-dh"><h3>${esc(D.org.name)} · محافظ ${esc(D.kind.label)}</h3><button type="button" class="btn sm ghost" data-close>إغلاق</button></header>
    ${D.portfolios.length ? D.portfolios.map(p => `<article class="ln-pf" data-pf="${attr(p.id)}">
      <h4><a href="#portfolio?pf=${attr(enc(p.id))}">${esc(p.name)}</a> <small class="it-muted">${esc(p.councilName)}</small></h4>
      ${p.works.length || p.linked.length ? `<ul class="ln-works">${p.works.map(workLi).join('')}${p.linked.map(workLi).join('')}</ul>` : '<p class="it-muted">لا أعمال بعد.</p>'}
    </article>`).join('') : '<p class="it-muted">لا محفظة من هذا النوع.</p>'}
  </section>`;
}

function councilBody(store, M, orgName, byBrand = false) {
  const sOn = seatsOn(store), rOn = reqsOn(store);
  /* U5: براند المجلس (councils.brand_id) شارةً على المجلس، و«حسب البراند» (lb=1) يرتّب الخلية بالبراند */
  const brandOf = (c) => councilBrand(store.full, (store.full?.councils || []).find(x => String(x.id) === String(c.id)));
  const sortCell = (list) => !byBrand ? list : list.slice().sort((a, b) => (brandOf(a) ? 0 : 1) - (brandOf(b) ? 0 : 1)
    || String(brandOf(a)?.name || '').localeCompare(String(brandOf(b)?.name || ''), 'ar') || String(a.name).localeCompare(String(b.name), 'ar'));
  const one = (c) => { const br = brandOf(c); return `<li class="ln-cn" data-council="${attr(c.id)}">
    <button type="button" class="ln-cname" data-corg title="انقل المستوى إلى كيان هذا المجلس">${esc(c.icon || '🏛')} ${esc(c.name)}</button>
    ${br ? `<a class="ln-brand" href="#brands?b=${attr(enc(br.id))}" data-brand="${attr(br.id)}">◆ ${esc(br.name)}</a>` : ''}
    ${sOn ? `<a class="ln-seats tnum" href="#seats?council=${attr(enc(c.id))}" data-seats${c.seats.complete ? ' data-done="1"' : ''}>المقاعد ${c.seats.confirmed}/${c.seats.total}</a>` : ''}
    ${rOn ? `<a class="ln-reqs tnum" href="#reqs?council=${attr(enc(c.id))}" data-reqs>${c.reqs.seeded ? `المتطلبات ${c.reqs.done}/${c.reqs.total}` : 'المتطلبات —'}${c.reqs.overdue ? ` · <span class="ln-late">⚠ ${c.reqs.overdue} متأخر</span>` : ''}</a>` : ''}
  </li>`; };
  return `${journeyOn(store) ? `<div class="ln-scope"><button type="button" class="ln-chip" data-lb aria-pressed="${byBrand}">◆ حسب البراند</button></div>` : ''}
  <div class="ln-scroll" role="region" aria-label="مصفوفة المجالس بالكيان ونوع المجلس" tabindex="0">
    <table class="ln-table" data-matrix="council">
      <thead><tr><th scope="col">الكيان</th>${M.cols.map(c => `<th scope="col" data-kind="${attr(c.id)}">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${M.rows.map(r => `<tr data-org="${attr(r.id)}"><th scope="row">${orgName(r)}</th>${M.cols.map(k => {
        const list = M.cells[r.id + '|' + k.id] || [];
        return list.length ? `<td class="ln-cell"><ul class="ln-cns">${sortCell(list).map(one).join('')}</ul></td>` : '<td class="ln-cell empty"><span class="it-muted" aria-label="لا مجلس">—</span></td>';
      }).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>`;
}

/* S4: «🌱 أنشأه: …» على بطاقة الكيان */
const crOf = (full, id) => creatorLine(full, (full?.orgs || []).find(x => String(x.id) === String(id)));
function orgBody(cards, full) {
  return `<div class="ln-cards">${cards.map(o => `<article class="ln-card" data-org="${attr(o.id)}">
    <h3>${o.id === NO_ORG ? esc(o.name) : `<a href="#org?o=${attr(enc(o.id))}" data-home="${attr(o.id)}">${esc(o.name)}</a>`}</h3>
    ${o.id !== NO_ORG && crOf(full, o.id) ? `<p class="og-creator" data-creator>${esc(crOf(full, o.id))}</p>` : ''}
    <p class="ln-facts tnum"><span>البراندات ${o.brands}</span> · <span>الأعمال ${o.works}</span>${o.shared ? ` · <span data-shared>🔗 ${o.shared} مرتبط</span>` : ''}</p>
    <h4>المجالس</h4>
    ${o.councils.length ? `<ul class="ln-mini">${o.councils.map(c => `<li><span>${esc(c.name)} <small class="it-muted">${esc(c.kindLabel)}</small></span>
      <span class="tnum">المقاعد ${c.seats.confirmed}/${c.seats.total}${c.reqs.seeded ? ` · المتطلبات ${c.reqs.done}/${c.reqs.total}` : ''}</span></li>`).join('')}</ul>` : '<p class="it-muted">لا مجالس.</p>'}
    <h4>المحافظ</h4>
    ${o.kinds.length ? `<ul class="ln-mini">${o.kinds.map(k => `<li><span>${esc(k.label)} <small class="it-muted tnum">${k.pfs} محفظة · ${k.n} عمل</small></span>${bar(k.health, k.n)}</li>`).join('')}</ul>` : '<p class="it-muted">لا محافظ.</p>'}
  </article>`).join('')}</div>`;
}
