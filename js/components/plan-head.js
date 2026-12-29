/**
 * components/plan-head.js (Q3 «الخطة صفحة واحدة»)
 * الترويسة الثابتة لصفحة «الخطة»: هدف العام، والمستهدفات السبع شريطاً مختصراً يتسع بنقرة،
 * وزر «🖨 الملف التنفيذي»، ومبدّل العرض (السنة · اللوحة · الجانت)، وشرائح «السنة».
 * تقرأ النماذج القائمة (annualModel ← topPlan ← deckTargets) ولا تكرر حساباً؛ والبطاقة targetCard من plan-deck.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { planningScope, planParams } from '../council-data.js';
import { annualModel } from '../annual-model.js';
import { deckTargets, topPlan } from '../plan-deck-model.js';
import { targetCard } from '../views/plan-deck.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { pageDate } from '../dates.js';   /* R1: تاريخ رأس الصفحة الواحد */
import { PLAN_VIEWS, PLAN_VIEW_LABEL, YEAR_SECTIONS, YEAR_SECTION_LABEL, planView, yearSection, targetsOpen,
  planSwitchHrefs, yearSectionHrefs, executiveHref, planHref } from '../plan-unify-model.js';

const ICON = { year: '◎', board: '🏛', gantt: '🗓', cards: '▤' };

export function planHeadModel(store, params = {}) {
  const year = /^(20\d\d|2100)$/.test(String(params.year)) ? Number(params.year) : 2027;
  const { f, state } = planningScope(store, params);
  const owner = store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() === true;
  const annualOn = !!store.full?.features?.annual;
  let top = null, targets = [];
  if (annualOn) {
    try {
      const am = annualModel(store, year, f, state, owner);
      top = topPlan(am, f);
      targets = top?.plan ? deckTargets([...top.targets.values()]) : [];
    } catch { top = null; targets = []; }
  }
  const scoped = { ...planParams(f), year: String(year) };
  return { year, f, annualOn, top, targets, pv: planView(params), ys: yearSection(params), open: targetsOpen(params),
    scoped, annualHref: planHref(scoped, 'year', { ys: 'annual', tx: '1' }) };
}

export function planHeadHtml(m) {
  const sw = planSwitchHrefs({ ...m.scoped, ...(m.open ? { tx: '1' } : {}) });
  const ys = yearSectionHrefs(m.scoped);
  const goal = m.top?.plan ? esc(m.top.plan.purpose) : m.annualOn ? 'لم يُكتب هدف العام بعد. أضفه من «الخطط والمستهدفات».' : 'بيانات الخطط السنوية غير متاحة.';
  const n = m.targets.length;
  const counts = n ? `${m.targets.filter(t => t.state === 'approved').length} معتمد · ${m.targets.filter(t => t.state === 'proposed').length} مقترح · ${m.targets.filter(t => t.state === 'tbd').length} يُحدَّد` : '';
  return `<header class="pu-head" data-pu-head data-pu-view="${m.pv}">
    <div class="pu-top">
      <div class="pu-id">
        <span class="pu-eyebrow">الخطة · ${esc(pageDate())}</span>
        <h2 class="pu-title id-title">خطة <span class="tnum" dir="ltr">${m.year}</span></h2>
      </div>
      <section class="pu-goal" data-pd-goal aria-label="هدف العام">
        <span class="pu-goal-tab">هدف العام</span>
        <p>${goal}</p>
        ${m.top?.plan ? `<small>${esc(m.top.label)} · ${esc(nm(m.top.name))}</small>` : ''}
      </section>
      <div class="pu-actions">
        <a class="btn sm pu-exec" data-pu-exec href="${attr(executiveHref(m.scoped))}" title="المشهد التنفيذي للطباعة والعرض">🖨 الملف التنفيذي</a>
      </div>
    </div>
    ${n ? `<section class="pu-targets" data-pu-targets data-open="${m.open ? 1 : 0}" aria-labelledby="pu-tx-h">
      <div class="pu-tx-bar">
        <h3 id="pu-tx-h" class="pu-tx-h">إلى أين نريد أن نصل <span class="tnum">${n}</span> <small>${esc(counts)}</small></h3>
        <button type="button" class="pu-tx-btn" data-pu-tx aria-expanded="${m.open}" aria-controls="pu-tx-list">${m.open ? 'اطوِ المستهدفات' : 'وسّع المستهدفات'}<span aria-hidden="true" class="pu-chev"></span></button>
      </div>
      <div class="pd-targets pu-strip" id="pu-tx-list">${m.targets.map(t => targetCard(t, attr(m.annualHref))).join('')}</div>
    </section>` : ''}
    <div class="pu-nav">
      <nav class="pu-switch cb-mode" aria-label="طريقة عرض الخطة">
        ${PLAN_VIEWS.map(v => `<a class="pu-seg${m.pv === v ? ' on' : ''}" data-pv="${v}" href="${attr(sw[v])}"${m.pv === v ? ' aria-current="page"' : ''}><span aria-hidden="true">${ICON[v]}</span> ${PLAN_VIEW_LABEL[v]}</a>`).join('')}
      </nav>
      ${m.pv === 'year' ? `<nav class="pu-chips" aria-label="عرض السنة">
        ${YEAR_SECTIONS.map(s => `<a class="pu-chip${m.ys === s ? ' on' : ''}" data-ys="${s || 'deck'}" href="${attr(ys[s])}"${m.ys === s ? ' aria-current="true"' : ''}>${YEAR_SECTION_LABEL[s]}</a>`).join('')}
      </nav>` : ''}
    </div>
  </header>`;
}

/* الطيّ والتوسيع بلا إعادة رسم؛ والحال في الرابط (tx=1) فيبقى بعد التحميل */
export function bindPlanHead(root, router) {
  const box = root.querySelector('[data-pu-targets]');
  const btn = root.querySelector('[data-pu-tx]');
  if (!box || !btn) return;
  btn.addEventListener('click', () => {
    const open = box.dataset.open !== '1';
    box.dataset.open = open ? '1' : '0';
    btn.setAttribute('aria-expanded', String(open));
    btn.firstChild.textContent = open ? 'اطوِ المستهدفات' : 'وسّع المستهدفات';
    try {
      const [v, qs = ''] = location.hash.slice(1).split('?');
      const q = new URLSearchParams(qs);
      if (open) q.set('tx', '1'); else q.delete('tx');
      const s = q.toString();
      history.replaceState(history.state, '', '#' + v + (s ? '?' + s : ''));
      if (router?.currentRoute) router.currentRoute = { view: v, params: Object.fromEntries(q) };
    } catch { /* الرابط اختياري */ }
  });
}
