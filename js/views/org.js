import { mountStudio } from '../components/overview-studio.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { manageAssociated, bindAssociated } from '../components/associated-councils.js';
/**
 * views/org.js (v6.71)
 * «بيت الكيان» #org?o=<id>: رأس الكيان (الاسم، النوع، الحالة، شارة المالية)، مجالسه بنوعها،
 * محافظه مجمّعة بنوع المحفظة، الصحة، القرارات المنتظرة، والبراندات. بلا مبالغ: المالية من «رؤية».
 * النموذج في js/org-model.js، والصحة من health-model، والحالة من lifecycle-model.
 */

import { orgSummary } from '../org-model.js';
import { cockpitModel, cockpitHtml, bindCockpit, queueHref } from '../components/cockpit.js';
import { execSummaryHtml } from '../components/exec-summary.js';   /* R2: القالب نفسه في القمة والكيان */
import { isLeadView } from '../components/hub-tabs.js';   /* Q1: لوحة القيادة بمستوى الكيان/البراند */
import { creatorLine } from '../data-setup-model.js';   /* S4 */
import { bornFrom } from '../graduation-model.js';   /* N3 */
import { journeyStrip } from '../components/journey-strip.js';
import { createdHtml } from '../components/created-by.js';   /* R4: أنشأ / أنشأه */   /* N4: خط الرحلة الموحّد */
import { FINANCE_PLACEHOLDER } from '../finance-model.js';
import { LINK_STATUS } from '../ruya-model.js';   /* المرحلة 2 */

/* سطر حالة ربط أعمال الكيان بـ«رؤية»: 🔗 · ⏳ · — · ⚠ (والنص البديل قبل الترحيل أو لكيان بلا مالية) */
function ruyaOrgLine(store, o) {
  if (!store.ruyaEnabled || !o.has_finance) return `<p class="fin-note" data-fin-placeholder>${esc(FINANCE_PLACEHOLDER)}</p>`;
  const n = { linked: 0, suggested: 0, no_finance: 0, unlinked: 0, gone: 0 };
  for (const t of ['products', 'initiatives', 'projects']) for (const it of store.full?.[t] || []) {
    if (it.is_active === false || it.deleted_at || it.archived_at || String(store.orgOfItem(it)?.id ?? '') !== String(o.id)) continue;
    const st = store.ruyaStatus(it);
    if (st) n[st.status]++;
  }
  const note = n.linked || n.gone ? '' : `<p class="fin-note" data-fin-placeholder>${esc(FINANCE_PLACEHOLDER)}</p>`;
  return note + `<p class="og-ruya" data-ruya-org>${Object.entries(n).filter(([, v]) => v).map(([k, v]) =>
    `<span class="ruya-badge" data-ruya-status="${k}" title="${esc(LINK_STATUS[k].label)}"><b aria-hidden="true">${esc(LINK_STATUS[k].badge)}</b> ${esc(LINK_STATUS[k].label)} <span class="tnum">${v}</span></span>`).join(' ') || '<span class="it-muted">لا أعمال بعد.</span>'}</p>`;
}
import { orgBrandsHtml } from './brand-journey-ui.js';
import { orgTasksHtml, bindOrgTasks } from '../components/task-pf.js';   /* N1: مهام الكيان */   /* U5: البراندات بنوع العلاقة */
import { statusBadgeText } from '../lifecycle-model.js';
import { HEALTH_LABEL } from '../health-model.js';
import { ORDER } from '../board-model.js';
import { count } from '../ar.js';
import { icon } from '../icons.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

export const ORG_KIND_LABEL = { company: 'شركة', nonprofit: 'غير ربحي', brand_house: 'بيت براندات', other: 'أخرى' };

function bar(h, n) {
  if (!n) return '<span class="bd-bar empty" aria-hidden="true"></span>';
  const lab = ORDER.filter(k => h[k]).map(k => `${HEALTH_LABEL[k]} ${h[k]}`).join('، ');
  return `<span class="bd-bar" role="img" aria-label="${attr(lab)}" title="${attr(lab)}">${ORDER.filter(k => h[k]).map(k => `<i class="${k}" style="flex:${h[k]}"></i>`).join('')}</span>`;
}
const kindDot = (color) => color ? `<i class="kind-${attr(color)}" aria-hidden="true"></i>` : '';

export function renderOrg(root, store, router, params = {}, access = {}, opts = {}) {
  const oid = params.o || (String(params.f_o || '').split(',')[0]) || '';
  const S = oid ? orgSummary(store, oid, { brandId: params.f_b }) : null;
  if (!S) {
    const list = store.orgsEnabled ? store.orgs : [];
    root.innerHTML = `<section class="og-page"><h1>الكيانات</h1>
      ${list.length ? `<ul class="og-list">${list.map(o => `<li><a href="#org?o=${attr(encodeURIComponent(o.id))}">${icon('org')} ${esc(nm(o.name_ar))}</a></li>`).join('')}</ul>`
        : '<p class="it-muted">لا كيانات بعد. رتّبها من «الإدارة ← الهيكل ← معالج الهيكل».</p>'}</section>`;
    return;
  }
  const o = S.org;
  if (isLeadView(opts)) {
    /* R2: «القيادة»: «بيت الكيان» هو الملخص التنفيذي بالقالب نفسه للقمة (بلا مهام ولا أدوات تحرير) */
    const m = cockpitModel(store, params, { orgId: o.id, brandId: params.f_b || null });
    root.innerHTML = `<div class="og-page" data-org="${attr(o.id)}">${execSummaryHtml(m, { scopeName: m.name, queueHref: queueHref(m) })}${createdHtml(store.full || {}, o.id) ? `<section class="ex-block en-created-block" aria-label="أنشأ / أنشأه">${createdHtml(store.full || {}, o.id)}</section>` : ''}</div>`;   /* R4: «أنشأ / أنشأه» */
    return;
  }
  const stKey = store.life?.status?.('orgs', o) || 'active';
  const st = statusBadgeText(stKey);
  const n = S.works;
  const level = new URLSearchParams({ f_o: o.id, ...(params.f_b ? { f_b: params.f_b } : {}) }).toString();
  const brandsOld = `<section class="card og-card" data-sec="brands">
        <h3>البراندات <small class="tnum">${S.brands.length}</small></h3>
        ${S.brands.length ? `<ul>${S.brands.map(b => `<li><a href="#brands?b=${attr(encodeURIComponent(b.id))}">◆ ${esc(nm(b.name))}</a></li>`).join('')}</ul>`
          : '<p class="it-muted">لا براندات.</p>'}
      </section>`;
  root.innerHTML = `<section class="og-page" data-org="${attr(o.id)}">
    <header class="og-head">
      <a class="btn sm" href="#roadmap?view=overview&year=2027&${attr(level)}">نظرة 2027</a>
      <h1>${icon('org')} ${esc(nm(o.name_ar))}</h1>
      ${o.name_en ? `<span class="it-muted" dir="ltr">(${esc(o.name_en)})</span>` : ''}
      <span class="kind-chip">${esc(ORG_KIND_LABEL[o.kind] || o.kind || '')}</span>
      ${st ? `<span class="badge-${attr(stKey)}">${esc(st)}</span>` : ''}
      ${creatorLine(store.full, o) ? `<span class="og-creator" data-creator>${esc(creatorLine(store.full, o))}</span>` : ''}
      <span class="og-fin" data-fin-status="${attr(S.finance.status)}" title="${attr(S.finance.label)}"><b aria-hidden="true">${esc(S.finance.badge)}</b> ${esc(S.finance.label)}</span>
    </header>
    ${bornHtml(store, o)}
    ${createdHtml(store.full || {}, o.id)}
    ${params.f_b ? '' : manageAssociated(store, o)}
    <p class="bd-date">${esc(dualDate(riyadhToday()))} · ${esc(count(S.councils.length, 'council'))} · ${esc(count(S.portfolios.length, 'portfolio'))} · ${esc(count(n, 'work'))}</p>
    ${params.f_b ? '' : ruyaOrgLine(store, o)}
    ${cockpitHtml(cockpitModel(store, params, { orgId: o.id, brandId: params.f_b || null }))}

    <section class="card og-card" aria-label="الصحة">
      <h3>الصحة <small>(Health)</small></h3>
      ${bar(S.health, n)}
      <div class="bd-legend">${ORDER.map(h => `<span><i class="bd-dot ${h}"></i>${HEALTH_LABEL[h]} <b class="tnum">${S.health[h] ?? 0}</b></span>`).join('')}</div>
      <p><a href="#board?${attr(level)}">كل محافظ الكيان ←</a></p>
    </section>

    <div class="og-grid">
      <section class="card og-card" data-sec="councils">
        <h3>المجالس <small class="tnum">${S.councils.length}</small></h3>
        ${S.councils.length ? `<ul>${S.councils.map(c => `<li data-council="${attr(c.id)}"><a href="#councils?${attr(level)}&f_c=${attr(encodeURIComponent(c.id))}">${esc(c.icon || '🏛')} ${esc(nm(c.name))}</a>
          ${c.kindLabel ? `<span class="kind-chip" data-kind="${attr(c.kind)}">${esc(c.kindLabel)}</span>` : ''}<small class="it-muted">${esc(count(c.portfolios, 'portfolio'))}</small></li>`).join('')}</ul>`
          : '<p class="it-muted">لا مجالس بعد.</p>'}
      </section>
      <section class="card og-card" data-sec="decisions">
        <h3>قرارات معلّقة على الأعمال <small class="tnum">${S.decisions.length}</small></h3>
        ${S.decisions.length ? `<ul>${S.decisions.slice(0, 8).map(d => `<li><a href="#item?id=${attr(encodeURIComponent(d.id))}">${esc(nm(d.name))}</a><small class="it-muted">${esc(d.question)}</small></li>`).join('')}</ul>`
          : '<p class="it-muted">لا قرارات معلّقة.</p>'}
      </section>
      ${params.f_b ? brandsOld : orgBrandsHtml(store, o.id, brandsOld)}
    </div>
    ${params.f_b ? '' : orgTasksHtml(store, o)}

    <section class="og-kinds" aria-label="المحافظ حسب المسار">
      <h2 class="cn-h3">المحافظ حسب المسار</h2>
      ${S.portfoliosByKind.length ? `<div class="og-grid">${S.portfoliosByKind.map(g => `<section class="card og-card og-kind" data-pkind="${attr(g.id)}">
        <h3>${kindDot(g.color)}${esc(g.id === '_none' ? g.label : 'محافظ ' + g.label)} <small class="tnum">${g.rows.length}</small></h3>
        <ul>${g.rows.map(p => `<li><a href="#portfolio?pf=${attr(encodeURIComponent(p.id))}">${esc(nm(p.name))}</a>${bar(p.health, p.n)}<small class="it-muted">${esc(nm(p.councilName))}</small></li>`).join('')}</ul>
      </section>`).join('')}</div>` : '<p class="it-muted">لا محافظ بعد.</p>'}
    </section>
  </section>`;
  bindCockpit(root);
  if (!params.f_b) bindOrgTasks(root, store, o, () => renderOrg(root, store, router, params, access, opts));
  mountStudio(root,store,router,params,o,access);
  if (!params.f_b) bindAssociated(root, store, o, () => renderOrg(root, store, router, params, access, opts));
}

/* N3: «🌱 نشأ من <منتج> في <الكيان الأم> · التاريخين» وخط الرحلة */
function bornHtml(store, o) {
  const b = bornFrom(store.full, o);
  if (!b?.product) return '';
  return `<div class="og-born" data-born>
    <p>🌱 ${esc(b.label)} <a href="#item?id=${attr(encodeURIComponent(b.product.id))}">${esc(nm(b.product.name || ''))}</a>${b.parent ? ` في <a href="#org?o=${attr(encodeURIComponent(b.parent.id))}">${esc(nm(b.parent.name_ar))}</a>` : ''}${b.at ? ` · <span class="tnum">${esc(dualDate(b.at))}</span>` : ''}</p>
    ${journeyStrip(store, { kind: 'org', id: o.id }, { label: 'رحلة الكيان' })}
  </div>`;
}
