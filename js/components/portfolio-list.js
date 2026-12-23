/**
 * components/portfolio-list.js («كل المحافظ» وتبويب المحافظ في صفحة الكيان)
 * المحافظ بأنواعها؛ كل محفظة صف يُفتح فيسرد أعمالها، ثم المرتبط بها (🔗 باسم كيانه، لا يُعدّ)، ثم الباهت «خارج الفترة».
 *   portfolioListHtml(store, model, { orgId, lead, canFinance, kind, q, params }) حيث model من portfolioGroups،
 *   ثم bindPortfolioList(root, store, router, { again, kind }).
 */
import { nameText as nm, fixCouncilName, stripOrgSuffix } from '../terms.js';
import { HEALTH_LABEL } from '../health-model.js';
import { ctxHref, isTagged } from '../context-model.js';
import { renderFilterPanel } from './filter-panel.js';
import { getFilter, saveFilter, syncFilter } from '../filter-model.js';
import { portfolioForm } from '../views/portfolios.js';
import { doneChipHtml } from './close-work.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const enc = encodeURIComponent;
const S = (v) => (v == null ? '' : String(v));
const BAR = [['late', 'late'], ['at_risk', 'at_risk'], ['on_track', 'on_track'], ['other', 'noplan']];
const BAR_LABEL = { ...HEALTH_LABEL, other: 'بلا خطة أو موقوف' };
const filter = getFilter('councilsPf');
let last = null;

/* فلتر البحث في الرابط (fq)، يُقرأ قبل حساب النموذج */
export const portfolioQuery = () => syncFilter('councilsPf').q;

const bar = (h, n) => {
  if (!n) return '<span class="bd-bar empty" aria-hidden="true"></span>';
  const lab = BAR.filter(([k]) => h[k]).map(([k]) => `${BAR_LABEL[k]} ${h[k]}`).join('، ');
  return `<span class="bd-bar" role="img" aria-label="${attr(lab)}">${BAR.filter(([k]) => h[k]).map(([k, c]) => `<i class="${c}" style="flex:${h[k]}"></i>`).join('')}</span>`;
};
export const lateText = (n) => (n ? ` · <b class="pl-late">متأخر ${n}</b>` : '');

/* عمل واحد: الاسم والحكم، ثم سبب عدم عدّه إن لم يُعدّ. المرتبط المنجز (done) بشارة «مكتمل» لا بحكم جارٍ */
export const workLine = (w, note = '', kind = '', store = null) => `<li class="pl-work${kind ? ' ' + kind : ''}" data-work="${attr(w.id)}">
    <a href="#item?id=${attr(enc(w.id))}">${kind === 'linked' ? '🔗 ' : ''}${esc(nm(w.name))}</a>
    ${w.done ? doneChipHtml(store, w.done) : `<span class="ln-h-chip" data-h="${attr(w.bucket)}">${esc(HEALTH_LABEL[w.health] || BAR_LABEL.other)}</span>`}${note ? `<small>${esc(note)}</small>` : ''}</li>`;

/* سطر «n أعمال بلا محفظة»: يُفتح فيسردها، فالعدد وقائمته واحد */
export const looseHtml = (list, text, cls = '') => (list.length ? `<details class="pl-loose ${cls}" data-loose="${list.length}"><summary><b class="tnum">${esc(count(list.length, 'work'))}</b> ${esc(text)}</summary>
    <ul class="pl-works">${list.map(w => workLine(w)).join('')}</ul></details>` : '');

function rowHtml(r, orgId, store) {
  const place = [orgId ? '' : r.org, stripOrgSuffix(fixCouncilName(r.council), r.org), r.kind === '_other' ? r.kindLabel : ''].filter(Boolean).map(nm).join(' · ');
  const n = r.own.length + r.links.length + r.dimmed.length;
  return `<article class="pl-row" data-pf="${attr(r.id)}">
    <div class="pl-main"><h4 class="pl-name"><a href="#portfolio?pf=${attr(enc(r.id))}">${esc(nm(r.name))}</a></h4><p class="pl-place">${esc(place)}</p></div>
    ${bar(r.health, r.works)}
    ${n ? `<details class="pl-open" data-pf-works="${r.works}"><summary class="tnum"><span class="pl-n">أعمال ${r.works}${lateText(r.late)}${r.linked ? ` · <span class="pl-link">🔗 ${r.linked}</span>` : ''}</span></summary>
      <ul class="pl-works">${r.own.map(w => workLine(w)).join('')}${r.links.map(w => workLine(w, w.orgName, 'linked', store)).join('')}${r.dimmed.map(w => workLine(w, isTagged() ? 'خارج الفلتر' : 'خارج الفترة', 'dim')).join('')}</ul></details>`
    : '<p class="pl-n none">لا أعمال</p>'}
  </article>`;
}

export function portfolioListHtml(store, model, { orgId = null, lead = false, canFinance = false } = {}) {
  const M = model, at = '?' + new URLSearchParams({ f_o: S(orgId), ...M.at });   /* بالمستوى والفلتر اللذين عُدّت بهما القائمة */
  last = { M, orgId };
  const add = !lead && store.canWrite;
  return `<section class="pl" data-portfolio-list>
    <div class="cc-bar-tools"><div class="cl-links">
      <a class="btn sm" href="${attr(ctxHref('#board' + at))}" data-pl-board>الأعمال ←</a>
      ${canFinance ? `<a class="btn sm" href="${attr(ctxHref('#risks' + at))}" data-pl-risks>المخاطر ←</a>` : ''}</div>
      ${add ? '<button class="btn sm primary" type="button" data-pf-new>＋ محفظة</button>' : ''}</div>
    ${M.all > 3 || filter.q ? '<div id="pl-filters"></div>' : ''}
    ${M.groups.length ? M.groups.map(g => `<section class="pl-group" data-pkind="${attr(g.kind)}" aria-labelledby="plg-${attr(g.kind)}">
      <h3 class="cc-group-h" id="plg-${attr(g.kind)}" tabindex="-1">${esc(g.label)} <small class="tnum">${esc(count(g.n, 'portfolio'))} · أعمال ${g.works}${lateText(g.late)}</small></h3>
      <div class="pl-rows">${g.rows.map(r => rowHtml(r, orgId, store)).join('')}</div></section>`).join('')
      : `<p class="cn-empty idle" data-pl-empty>${filter.q ? 'لا محافظ تطابق البحث.' : 'لا محافظ بعد.'}</p>`}
    ${looseHtml(M.outsideList, 'بلا محفظة ظاهرة')}
    ${M.direct.length ? `<details class="pl-loose" data-pl-direct="${M.direct.length}"><summary>🔗 مرتبط بالمجلس مباشرة <b class="tnum">${M.direct.length}</b></summary>
      <ul class="pl-works">${M.direct.map(w => workLine(w, `${nm(w.orgName)} ← ${nm(w.council)}`, 'linked', store)).join('')}</ul></details>` : ''}
  </section>`;
}

export function bindPortfolioList(root, store, router, { again = () => router.refresh(), kind = '' } = {}) {
  if (!last) return;
  const { M, orgId } = last;
  const fh = root.querySelector('#pl-filters');
  if (fh) renderFilterPanel(fh, { id: 'councilsPf', state: filter, search: { placeholder: 'ابحث باسم المحفظة أو كيانها أو مجلسها…' }, groups: [], flags: [],
    onChange: (st) => { saveFilter('councilsPf', st); again(); } }).setCount(M.n, M.all, 'portfolio');
  root.querySelector('[data-pf-new]')?.addEventListener('click', () => {
    const mine = orgId ? (store.councils || []).filter(c => S(c.org_id) === S(orgId)) : [];
    portfolioForm(store, null, () => router.refresh(), mine.length === 1 ? mine[0].id : undefined);
  });
  /* k=نوع: ينزل إليه مرة عند الفتح، وبقية الأنواع باقية */
  const h = kind && root.querySelector(`[data-pkind="${CSS.escape(kind)}"] h3`);
  if (h && root.dataset.plKind !== kind) { root.dataset.plKind = kind; requestAnimationFrame(() => { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); }); }
}
