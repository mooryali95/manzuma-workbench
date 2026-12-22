/**
 * views/entities.js (R4 «الكيانات والتفصيل») — #entities: صفحة «الكيانات» في القيادة (المنظورات مرقّاةً).
 *  • في القمة: بطاقة لكل كيان: الحكم، والأرقام الثلاثة (متأخر · معرّض · ينتظر قراري) من قمرة القيادة للكيان
 *    (المصدر الواحد؛ تساوي «الملخص» للكيان نفسه)، والمحافظ، وتقدّم مقاعد المجالس ومتطلباتها، والبراندات،
 *    و«أنشأ / أنشأه». النقر على رقم يفتح الدرج (dr=n:…|كيان) واسم الكيان يدخل شبكته.
 *  • داخل الكيان (f_o): شبكة المحافظ × المجالس (تأسيس/نمو/رؤية × مجالس الكيان): الخلية عدد الأعمال ولون الحكم
 *    الأسوأ، والنقر يفتح الدرج (dr=cell:…) بقائمة عدد صفوفها = رقم الخلية.
 *  • البراند (f_b) نطاق كامل: داخل الكيان أعمال البراند فيه، وفي القمة (f_o=&f_b=) كيانات البراند وأعماله كلها.
 * للقراءة: بلا أفعال تحرير. النماذج: entity-grid-model.js وcreated-by-model.js.
 */
import { nameText as nm, countsLine } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { homeCards } from '../home-model.js';
import { orgLens } from '../lenses-model.js';
import { entityGrid, entityCardModel, attentionBasis, GRID_ROWS, cellKey } from '../entity-grid-model.js';
import { createdHtml } from '../components/created-by.js';
import { cockpitModel, viewAccess } from '../components/cockpit.js';
import { verdictOf, worksAtLevel, HEALTH_LABEL } from '../health-model.js';
import { resolveLevel, brandInOrg, brandLiveOrgs, liveBrand, levelName } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { activeFilter } from '../context-model.js';
import { NEED_TYPES } from '../cockpit-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { count } from '../ar.js';
import { pageDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const enc = encodeURIComponent;
const S = (v) => (v == null ? '' : String(v));
const NUM_ICON = { late: '⏰', risk: '⚠', need: '⚖' };
const TONE_LABEL = { late: 'متأخر', at_risk: 'معرّض للخطر', on_track: 'على المسار', noplan: 'بلا خطة', paused: 'موقوف' };

const progress = (done, total, label) => total
  ? `<div class="en-prog"><span>${esc(label)} <b class="tnum">${done}/${total}</b></span><progress max="${total}" value="${done}" aria-label="${attr(`${label} ${done} من ${total}`)}"></progress></div>`
  : `<div class="en-prog it-muted"><span>${esc(label)} —</span></div>`;

export function renderEntities(root, store, router, params = {}) {
  const full = store.full || {};
  const today = riyadhToday();
  let level = { orgId: null, brandId: null };
  try { if (store.orgsEnabled) level = resolveLevel('entities', effectiveParams(params), full); } catch { /* القمة */ }
  const lvQ = (o) => new URLSearchParams({ f_o: S(o), ...(level.brandId && (!o || brandInOrg(full, level.brandId, o)) ? { f_b: level.brandId } : {}) }).toString();

  /* بلا صلاحية «المحافظ» (قاعدة buildCockpit: seePf): لا أنواع محافظ ولا أعدادها ولا روابط إلى #board */
  const seePf = viewAccess(store).canSee('portfolios') !== false;
  if (level.orgId) return seePf ? renderGrid(root, store, level, today, lvQ) : renderCouncilsOnly(root, store, level, today, lvQ);

  /* ─── القمة: بطاقة لكل كيان ─── */
  const opts = { today, councils: store.councils || [], orgs: store.orgsEnabled ? store.orgs : [], councilKinds: store.councilKinds, portfolioKinds: store.portfolioKinds,
    healthOf: (r) => verdictOf(store, r, today), keep: activeFilter(), statusOf: (r, t) => store.life?.status?.(t, r) || 'active' };
  const lens = new Map(orgLens(full, opts).map(o => [o.id, o]));
  const brand = level.brandId ? liveBrand(full, level.brandId) : null;
  const inBrand = brand ? new Set(brandLiveOrgs(full, brand)) : null;
  /* P1a: فلتر المجلس في شريط السياق: الكيان بلا مجلس مختار «خارج الفلتر» بلا حكم ولا أرقام */
  const cx = activeFilter()?.ctx || null, fc = cx?.tags?.c || [];
  const inOrgs = fc.length ? new Set((full.councils || []).filter(c => fc.includes(S(c.id))).map(c => S(c.org_id))) : null;
  const queues = [];
  const cards = homeCards(full, opts).filter(c => !c.noOrg && (!inBrand || inBrand.has(c.id))).map(c => {
    if (inOrgs && !inOrgs.has(S(c.id))) return entityCardModel({ card: c, lens: lens.get(c.id), outside: true });
    const m = cockpitModel(store, params, { orgId: c.id, brandId: brand ? S(brand.id) : null }, { pulseOnly: true });
    queues.push(m.needs.all);
    return entityCardModel({ card: c, lens: lens.get(c.id), m });
  }).sort((a, b) => a.outside - b.outside);
  const shown = cards.filter(c => !c.outside).length;
  const topNeeds = cards.length > 1 && !brand ? cockpitModel(store, params, { orgId: null, brandId: null }, { pulseOnly: true }).needs.all : null;
  const basis = topNeeds ? basisChip(attentionBasis(queues, topNeeds, (t) => NEED_TYPES[t]?.label || t)) : '';
  const tagged = !!cx && ['k', 'c', 's', 't'].some(k => cx.tags?.[k]?.length);
  const card = (e) => `<article class="ln-card en-card tone-${attr(e.verdict.tone)}" data-entity="${attr(e.id)}"${e.outside ? ' data-outside' : ''}>
      <h3><a href="#entities?${attr(lvQ(e.id))}" data-entity-open="${attr(e.id)}">${esc(nm(e.name))}</a>
        <a class="en-sum" href="${attr(`#org?o=${enc(e.id)}&${lvQ(e.id)}`)}">الملخص ←</a></h3>
      <p class="en-verdict" data-entity-verdict="${attr(e.verdict.tone)}"><span aria-hidden="true">${e.verdict.icon}</span> ${esc(e.verdict.text)}</p>
      ${e.outside ? '' : `<ul class="en-nums" role="list">${e.numbers.map(x => `<li><a class="en-num ${attr(x.key)}" href="${attr('#entities?' + lvQ(''))}" data-dr="${attr(`n:${x.key}|${e.id}`)}" data-entity-num="${attr(x.key)}" data-n="${x.n}"
          aria-label="${attr(`${x.label}: ${x.n} — افتح القائمة`)}"><b class="tnum">${x.n}</b><span><span aria-hidden="true">${NUM_ICON[x.key]}</span> ${esc(x.label)}</span></a></li>`).join('')}</ul>`}
      ${createdHtml(full, e.id)}
      ${seePf && !e.outside ? `<h4>المحافظ <small class="tnum">${e.pfs}</small></h4>
      ${e.kinds.length ? `<ul class="ln-mini" data-kinds>${e.kinds.map(k => `<li data-kind="${attr(k.id)}"><span>${esc(k.label)}</span><span class="tnum">${esc(countsLine({ portfolio: k.pfs, work: k.n }))}</span></li>`).join('')}</ul>` : '<p class="it-muted">لا محافظ.</p>'}` : ''}
      <h4>المجالس <small class="tnum">${e.councils.n}</small></h4>
      ${progress(e.councils.seats.confirmed, e.councils.seats.total, 'المقاعد المؤكدة')}
      ${progress(e.councils.reqs.done, e.councils.reqs.total, 'المتطلبات المنجزة')}
      <h4>البراندات <small class="tnum">${e.brands.length}</small></h4>
      ${e.brands.length ? `<ul class="en-brands" data-brands>${e.brands.map(b => `<li><a href="${attr(b.href)}">◆ ${esc(nm(b.name))}</a> <small class="it-muted">${esc(b.rel)}</small></li>`).join('')}</ul>` : '<p class="it-muted">لا براندات.</p>'}
    </article>`;
  root.innerHTML = `<section class="ln-page en-page" data-entities="top">
    <header class="ln-hero">
      <div><h2 class="ln-h">الكيانات${brand ? ` · ◆ ${esc(nm(brand.name_ar || brand.name || ''))}` : ''}</h2>
        <p class="ln-sub">${esc(pageDate(today))} · ${esc(count(shown, 'org'))}${shown < cards.length ? ` · ${esc(count(cards.length - shown, 'org'))} خارج الفلتر` : ''}</p>
        ${tagged ? '<p class="it-muted" data-cx-unfiltered role="note">الفلتر يصفّي الأعمال وأرقامها؛ والمقاعد والمتطلبات والبراندات في البطاقة للكيان كله.</p>' : ''}${basis}</div>
    </header>
    ${cards.length ? `<div class="ln-cards en-cards">${cards.map(card).join('')}</div>` : '<p class="it-muted ln-empty">لا كيانات في هذا النطاق بعد.</p>'}
  </section>`;
  root.querySelectorAll('[data-entity-open]').forEach(a => a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    router.navigate('entities', Object.fromEntries(new URLSearchParams(lvQ(a.dataset.entityOpen))));
  }));
}

/* ─── داخل الكيان: شبكة المحافظ × المجالس ─── */
function renderGrid(root, store, level, today, lvQ) {
  const full = store.full || {};
  const works = worksAtLevel(store, level, viewAccess(store));
  const G = entityGrid(full, { orgId: level.orgId, works, healthOf: (r) => verdictOf(store, r, today), portfolioKinds: store.portfolioKinds || [] });
  const name = levelName(full, level);
  const cell = (r, c) => {
    const x = G.cells[cellKey(r.id, c.id)];
    const label = `${r.label} · ${nm(c.name)}: ${count(x.n, 'work')}${x.tone ? '، ' + (TONE_LABEL[x.tone] || '') : ''}`;
    if (!x.n) return `<td class="en-cell empty" data-cell="${attr(cellKey(r.id, c.id))}" data-n="0"><span class="it-muted" aria-label="${attr(label)}">—</span></td>`;
    return `<td class="en-cell" data-cell="${attr(cellKey(r.id, c.id))}" data-n="${x.n}" data-tone="${attr(x.tone)}">
      <button type="button" class="en-cbtn" data-dr="${attr(`cell:${r.id}|${c.id}`)}" aria-label="${attr(label + ' — افتح القائمة')}">
        <b class="tnum">${x.n}</b><span class="en-tone">${esc(TONE_LABEL[x.tone] || '')}</span>
        <small class="tnum">${x.late ? `⏰ ${x.late}` : ''}${x.at_risk ? ` ⚠ ${x.at_risk}` : ''}</small>
      </button></td>`;
  };
  root.innerHTML = `<section class="ln-page en-page" data-entities="org" data-org="${attr(level.orgId)}">
    <header class="ln-hero">
      <div><p class="ln-sub"><a href="#entities?${attr(lvQ('') )}" data-entities-up>← كل الكيانات</a></p>
        <h2 class="ln-h">${esc(name)} · المحافظ × المجالس</h2>
        <p class="ln-sub">${esc(pageDate(today))} · <span data-grid-total="${G.total}">${esc(count(G.total, 'work'))}</span></p></div>
      <a class="btn sm ghost" href="${attr(`#org?o=${enc(level.orgId)}&${lvQ(level.orgId)}`)}">الملخص ←</a>
    </header>
    ${createdHtml(full, level.orgId)}
    <div class="ln-legend en-legend" aria-label="مفتاح الألوان">${['late', 'at_risk', 'on_track', 'noplan'].map(k => `<span><i class="ln-dot ${k}" aria-hidden="true"></i>${esc(HEALTH_LABEL[k])}</span>`).join('')}</div>
    ${G.cols.length ? `<div class="ln-scroll en-scroll" role="region" aria-label="شبكة المحافظ بالنوع والمجالس" tabindex="0">
      <table class="ln-table en-grid" data-grid>
        <thead><tr><th scope="col">المحفظة</th>${G.cols.map(c => `<th scope="col" data-council="${attr(c.id)}">${esc(nm(c.name))}</th>`).join('')}</tr></thead>
        <tbody>${GRID_ROWS.map(r => `<tr data-kind="${attr(r.id)}"><th scope="row"><span aria-hidden="true">${r.icon}</span> ${esc(r.label)}</th>${G.cols.map(c => cell(r, c)).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>` : '<p class="it-muted ln-empty">لا مجالس لهذا الكيان بعد.</p>'}
    ${G.outside ? `<p class="it-muted" data-grid-outside="${G.outside}">${esc(count(G.outside, 'work'))} خارج الشبكة (بلا محفظة من الأنواع الثلاثة أو مجلسها من كيان آخر).</p>` : ''}
  </section>`;
}

/* داخل الكيان بلا صلاحية «المحافظ»: المجالس وحدها بمقاعدها ومتطلباتها، وحالة فارغة تشرح غياب الشبكة */
function renderCouncilsOnly(root, store, level, today, lvQ) {
  const full = store.full || {};
  const opts = { today, councils: store.councils || [], orgs: store.orgsEnabled ? store.orgs : [], councilKinds: store.councilKinds, portfolioKinds: store.portfolioKinds,
    healthOf: () => 'noplan', statusOf: (r, t) => store.life?.status?.(t, r) || 'active' };
  const row = orgLens(full, opts).find(o => o.id === S(level.orgId));
  const cs = row?.councils || [];
  root.innerHTML = `<section class="ln-page en-page" data-entities="org" data-org="${attr(level.orgId)}" data-no-portfolios>
    <header class="ln-hero">
      <div><p class="ln-sub"><a href="#entities?${attr(lvQ(''))}" data-entities-up>← كل الكيانات</a></p>
        <h2 class="ln-h">${esc(levelName(full, level))} · المجالس</h2>
        <p class="ln-sub">${esc(pageDate(today))}</p></div>
    </header>
    ${createdHtml(full, level.orgId)}
    <p class="it-muted" data-entities-empty>شبكة المحافظ تحتاج صلاحية «المحافظ»؛ تظهر هنا المجالس وحدها.</p>
    ${cs.length ? `<ul class="ln-mini" data-councils>${cs.map(c => `<li data-council="${attr(c.id)}"><span>${esc(nm(c.name))} <small class="it-muted">${esc(c.kindLabel)}</small></span>
      <span class="tnum">المقاعد ${c.seats.confirmed}/${c.seats.total}${c.reqs.seeded ? ` · المتطلبات ${c.reqs.done}/${c.reqs.total}` : ''}</span></li>`).join('')}</ul>` : '<p class="it-muted">لا مجالس لهذا الكيان بعد.</p>'}
  </section>`;
}
