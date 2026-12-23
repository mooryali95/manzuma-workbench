import { mountStudio } from '../components/overview-studio.js';
import { nameText as nm, countsLine } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { associatedHtml } from '../components/associated-councils.js';
/**
 * views/home.js (S5 «دمج المكرر») — #home: «نظرة» في القمة.
 *  بطاقة لكل كيان بترتيبه (المجالس واكتمال مقاعدها، المحافظ بنوعها، البراندات بعلاقتها، المشترك، «🌱 أنشأه»)،
 *  و«بلا كيان» آخراً وللمالك رابط إلى بطاقة الإعداد في الإدارة.
 *  داخل كيان تبقى «نظرة» بيت الكيان (#org?o=)؛ فيُحوَّل إليه هنا بلا خطوة تاريخ.
 * النموذج في js/home-model.js. بلا مبالغ مالية.
 */
import { homeCards, SETUP_HREF } from '../home-model.js';
import { cockpitModel, cockpitHtml, bindCockpit } from '../components/cockpit.js';   /* Q1: لوحة القيادة */
import { verdictOf } from '../health-model.js';
import { execSummaryHtml } from '../components/exec-summary.js';   /* R2: الملخص التنفيذي في «القيادة» */
import { queueHref } from '../components/cockpit.js';
import { isLeadView } from '../components/hub-tabs.js';
import { isOwnerOf } from '../components/entity-groups.js';
import { resolveLevel } from '../level-model.js';
import { effectiveParams, setScope } from '../scope.js';
import { activeFilter } from '../context-model.js';
import { pageDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const enc = encodeURIComponent;

export function renderHome(root, store, router, params = {}, access = {}, opts = {}) {
  const lead = isLeadView(opts);   /* R2: «القيادة» ملخص تنفيذي للقراءة، و«التشغيل» مكتب العمل */
  const full = store.full || store.state || {};
  /* بلا كيانات: لا بطاقة «بلا كيان» وحيدة ولا دعوة إعداد؛ الوجهة السابقة (يحوّلها الموجّه أيضاً) */
  if (!store.orgsEnabled) {
    try { history.replaceState(history.state, '', location.pathname + location.search + '#lenses?lv=org'); } catch {}
    return router.handle?.();
  }
  let topBrand = null;   /* R4: البراند في القمة (f_o=&f_b=) نطاق كامل للملخص */
  {
    const lvl = resolveLevel('home', effectiveParams(params), full);
    topBrand = lvl?.brandId && !lvl.orgId ? lvl.brandId : null;
    if (lvl?.orgId) {
      const q = new URLSearchParams({ ...params, o: lvl.orgId });
      try { history.replaceState(history.state, '', location.pathname + location.search + '#org?' + q.toString()); } catch {}
      return router.handle?.();
    }
  }
  const today = riyadhToday();
  const cards = homeCards(full, {
    today, councils: store.councils || [],
    orgs: store.orgsEnabled ? store.orgs : [], councilKinds: store.councilKinds, portfolioKinds: store.portfolioKinds,
    healthOf: (r) => verdictOf(store, r, today), keep: activeFilter(),
    statusOf: (r, t) => store.life?.status?.(t, r) || 'active'
  });
  const owner = isOwnerOf(store);
  const seatsLine = (c) => c.councils.n
    ? `<span data-seats>المجالس <b class="tnum">${c.councils.n}</b> · مكتملة المقاعد <b class="tnum">${c.councils.complete}/${c.councils.n}</b></span>`
    : '<span class="it-muted">لا مجالس</span>';
  const card = (c) => `<article class="ln-card hm-card${c.noOrg ? ' hm-noorg' : ''}" data-org="${attr(c.id)}">
      <h3>${c.noOrg ? 'عام · '+esc(nm(c.name)) : `<a href="${attr(c.href)}" data-home="${attr(c.id)}">${esc(nm(c.name))}</a>`}</h3>
      ${c.creator ? `<p class="og-creator" data-creator>${esc(c.creator)}</p>` : ''}
      <p class="ln-facts tnum">${seatsLine(c)}${c.councils.n && !c.noOrg ? ` · <a href="#seats?f_o=${attr(enc(c.id))}" data-seats-link>المقاعد</a>` : ''}</p>
      ${c.councils.total ? `<div class="vs-coverage"><progress max="${c.councils.total}" value="${c.councils.confirmed}" aria-label="المقاعد المؤكدة"></progress><small>${c.councils.confirmed} من ${c.councils.total} مقعدًا مؤكدًا</small></div>` : ''}
      ${associatedHtml(store.full, c.id)}
      <div class="vs-chips">${c.councils.list.map(x=>`<a href="#${c.noOrg?'home?f_o=':'org?o='+enc(c.id)+'&amp;f_o='+enc(c.id)}&amp;f_c=${enc(x.id)}">${esc(nm(x.name))} ←</a>`).join('')}</div>
      <h4>المحافظ <small class="tnum">${c.pfs}</small></h4>
      ${c.kinds.length ? `<ul class="ln-mini" data-kinds>${c.kinds.map(k => `<li data-kind="${attr(k.id)}"><span>${esc(k.label)}</span><span class="tnum">${esc(countsLine({ portfolio: k.pfs, work: k.n }))}</span></li>`).join('')}</ul>` : '<p class="it-muted">لا محافظ.</p>'}
      ${c.noOrg ? '' : `<h4>البراندات <small class="tnum">${c.brands.length}</small></h4>
      ${c.brands.length ? `<ul class="ln-mini" data-brands>${c.brands.map(b => `<li><a href="${attr(b.href)}">◆ ${esc(nm(b.name))}</a><small class="it-muted">${esc(b.rel)}</small></li>`).join('')}</ul>` : '<p class="it-muted">لا براندات.</p>'}`}
      <p class="ln-facts tnum">${c.noOrg ? `<span data-shared>🔗 أعمال مشتركة ${c.shared}</span> · الأعمال ${c.works}` : `<a data-shared href="${attr(c.href)}&amp;look=network">🔗 أعمال مشتركة ${c.shared}</a> · <a href="${attr(c.href)}&amp;look=orbit">الأعمال ${c.works} ←</a>`}</p>
      ${c.noOrg && owner && !lead ? `<p><a class="eg-move" href="${attr(SETUP_HREF)}" data-eg-move data-setup-link>رتّب المجالس في كيانات…</a></p>` : ''}
    </article>`;
  if (lead) {
    const m = cockpitModel(store, params, { orgId: null, brandId: topBrand });
    const ents = cards.length ? `<h3 class="ex-h">الكيانات <small class="tnum">${cards.length}</small></h3><div class="ln-cards hm-page" data-home-page>${cards.map(card).join('')}</div>` : '';
    root.innerHTML = execSummaryHtml(m, { entitiesHtml: ents, queueHref: queueHref(m) });
    root.querySelectorAll('[data-home]').forEach(a => a.addEventListener('click', (e) => {
      e.preventDefault();
      const id = a.dataset.home;
      router.navigate('org', { o: id, ...setScope(store, { o: [id] }) });
    }));
    return;
  }
  root.innerHTML = `${cockpitHtml(cockpitModel(store, params, { orgId: null, brandId: topBrand }))}
  <section class="ln-page hm-page" data-home-page>
    <header class="ln-hero">
      <div><h2 class="ln-h">الكيانات</h2>
        <p class="ln-sub">${esc(pageDate(today))}</p></div>
      <nav class="hm-links" aria-label="مقارنات">
        <a class="btn sm ghost" href="#lenses?lv=pf&amp;f_o=">مقارنة الكيانات</a>
        <a class="btn sm ghost" href="#lenses?lv=council&amp;f_o=">المجالس بالنوع</a>
      </nav>
    </header>
    ${cards.length ? `<div class="ln-cards">${cards.map(card).join('')}</div>` : '<p class="it-muted ln-empty">لا كيانات بعد.</p>'}
  </section>`;
  bindCockpit(root);
  mountStudio(root,store,router,params,null,access);
  root.querySelectorAll('[data-home]').forEach(a => a.addEventListener('click', (e) => {
    e.preventDefault();
    const id = a.dataset.home;
    router.navigate('org', { o: id, ...setScope(store, { o: [id] }) });
  }));
}
