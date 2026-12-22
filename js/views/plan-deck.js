/**
 * views/plan-deck.js  (المرحلة 1 · «خطة العام» بلغة العرض)
 * #roadmap?view=plan&year=2027 — صفحة واحدة تقرأ من سجلات المنصة:
 *   هدف العام ومستهدفاته بحالة اعتمادها، المحافظ الثلاث بما تحتها، وموضع كل منتج اليوم ونهاية السنة.
 * لا كتابة هنا: التعديل في «الخطط السنوية» وصفحة العمل، وهذه الصفحة تعكسه. النموذج في plan-deck-model.js.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { planningScope, planParams, councilData, overviewOf } from '../council-data.js';
import { annualModel } from '../annual-model.js';
import { deckTargets, stageTrack, designLoad, panorama, topPlan, TARGET_STATES, TRACK, TRACK_LABEL, KIND_TITLE } from '../plan-deck-model.js';
import { resolveKind } from '../kind-model.js';
import { isDone } from '../health-model.js';
import { basisNote } from '../kpi-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { count } from '../ar.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, riyadhToday } from '../dates.js';

const KIND_TONE = { founding: 'gold', growth: 'teal', vision: 'rose', other: 'slate' };
const STATE_PILL = { approved: ['teal', 'معتمد'], proposed: ['gold', 'مقترح'], unknown: ['slate', 'غير محدد'] };
const TYPE = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
const split = (name) => { const i = String(name).indexOf(' · '); return i < 0 ? [String(name), ''] : [String(name).slice(0, i), String(name).slice(i + 3)]; };
const pill = (tone, label) => `<span class="id-pill ${tone}">${esc(label)}</span>`;
const code = (c) => (c ? `<span class="id-code" dir="ltr">${esc(c)}</span>` : '');

export function targetCard(t, href) {
  const st = TARGET_STATES[t.state];
  return `<a class="pd-target ${st.tone}" data-pd-target="${attr(t.id)}" data-state="${t.state}" href="${href}">
    <span class="pd-t-label">${esc(t.title)}</span>
    <span class="pd-t-goal tnum" dir="ltr">${esc(t.goalText)}</span>
    <span class="pd-t-note">${esc(t.note || t.unit)}</span>
    ${t.percent == null ? '' : `<span class="pd-t-bar" aria-hidden="true"><i style="inline-size:${t.percent}%"></i></span>`}
    <span class="pd-t-foot"><span>اليوم: <b class="tnum" dir="ltr">${esc(t.todayText)}</b></span>${pill(st.tone, st.label)}</span>
  </a>`;
}

function workLine(r, partnerOf) {
  const [name, tail] = split(r.name);
  const partner = partnerOf(r.raw) || tail;
  const [tone, label] = STATE_PILL[r.state] || STATE_PILL.unknown;
  return `<li class="pd-work" data-pd-work="${attr(r.id)}">
    <a href="${attr(r.href)}">${code(r.raw?.ref_code)}<b>${esc(name)}</b></a>
    <small>${esc([TYPE[r.kind], partner].filter(Boolean).join(' · '))}</small>${pill(tone, label)}</li>`;
}

function column(col, partnerOf) {
  const tone = KIND_TONE[col.kind] || 'slate';
  const rows = col.portfolios.flatMap(p => p.rows);
  const main = rows.filter(r => r.kind !== 'project'), projects = rows.filter(r => r.kind === 'project');
  const doneN = rows.filter(r => isDone(r.raw)).length;   /* P1a: الخطة تعرض المنجز، والمحدِّد لا يعدّه: الفرق في الحاشية */
  const names = col.portfolios.map(p => p.name).join('، ');
  return `<section class="pd-col ${tone}" data-pd-col="${col.kind}">
    <header><h4>${esc(col.portfolios.length === 1 ? col.portfolios[0].name : KIND_TITLE[col.kind])}</h4>
      <span class="tnum">${rows.length ? count(rows.length, 'work') : 'تُحدَّد لاحقاً'}</span>${basisChip(doneN ? basisNote(rows.length, rows.length - doneN, [{ n: doneN, label: 'منجزة أو مغلقة' }]) : null)}</header>
    ${col.portfolios.length > 1 ? `<p class="pd-col-sub">${esc(names)}</p>` : ''}
    ${rows.length ? `<ul role="list">${main.map(r => workLine(r, partnerOf)).join('')}</ul>
      ${projects.length ? `<details class="pd-proj"><summary>المشاريع · <span class="tnum">${projects.length}</span></summary><ul role="list">${projects.map(r => workLine(r, partnerOf)).join('')}</ul></details>` : ''}`
      : '<p class="pd-reserved">مساحة محفوظة<br><small>تُملأ بقرار لاحق</small></p>'}
  </section>`;
}

function trackRow(t, year) {
  const [name, tail] = split(t.name);
  const cell = (k) => {
    const marks = `${t.today === k ? '<span class="pd-now" title="الموضع اليوم"><span class="sr-only">الموضع اليوم</span></span>' : ''}${t.end === k ? `<span class="pd-end" title="الموضع نهاية ${year}"><span class="sr-only">الموضع نهاية ${year}</span></span>` : ''}`;
    return `<td data-label="${TRACK_LABEL[k]}" data-kind="${k}"><span class="pd-seg${t.spans[k] ? ' on' : ''}">${marks}</span></td>`;
  };
  return `<tr data-pd-track="${attr(t.id)}" data-today="${t.today || ''}" data-end="${t.end || ''}">
    <th scope="row"><a href="${attr(t.href)}">${code(t.code)}${esc(name)}</a></th>
    <td data-label="الجهة" class="pd-partner">${esc(t.partner || tail || '—')}</td>
    ${TRACK.map(cell).join('')}
    <td data-label="نهاية ${year}">${t.end ? `<span class="id-pill kind-${t.end}">${TRACK_LABEL[t.end]}</span>` : '<span class="pd-none">بلا مرحلة</span>'}</td></tr>`;
}

/* Q3: embedded — داخل صفحة «الخطة» الموحدة: هدف العام والمستهدفات في ترويستها فلا تتكرر هنا */
export function renderPlanDeck(root, store, router, params, { embedded = false } = {}) {
  const year = /^(20\d\d|2100)$/.test(params.year) ? Number(params.year) : 2027;
  const { f, state } = planningScope(store, params);
  const today = riyadhToday();
  const data = councilData(store, state);
  const { rows, groups } = overviewOf(store, data, null, today, year);
  const owner = store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() === true;
  const annualOn = !!store.full.features?.annual;
  const am = annualOn ? annualModel(store, year, f, state, owner) : null;
  const top = am ? topPlan(am, f) : null;
  const targets = top?.plan ? deckTargets([...top.targets.values()]) : [];
  const entities = new Map((store.full.entities || []).map(e => [String(e.id), e.name_ar || e.name || '']));
  const partnerOf = (raw) => entities.get(String(raw?.entity_id)) || '';
  const councils = new Map((store.full.councils || []).map(c => [String(c.id), c]));
  const kindOf = (pf) => resolveKind('portfolio', pf, { kinds: store.portfolioKinds || [], council: councils.get(String(pf.council_id)) });
  const cols = panorama(groups, kindOf);
  const track = stageTrack(rows, { today, partnerOf });
  const load = designLoad(track);
  const q = (view, extra = {}) => '#roadmap?' + attr(new URLSearchParams({ ...planParams(f), view, year, ...extra }).toString());
  const annualHref = q('annual');
  const proposed = rows.some(r => r.state !== 'approved');

  const intro = embedded ? `${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: rows.length, search: false })}` : `<header class="pd-head">
      <div><h2 class="pd-title id-title">خطة <span class="tnum" dir="ltr">${year}</span></h2>
        <p class="pd-sub">المحافظ والمستهدفات وموضع كل منتج · ${esc(dualDate(today))}</p></div>
      <nav class="pd-links" aria-label="صفحات الخطة">
        <a class="btn sm" href="${q('board')}">لوحة المجلس</a>
        <a class="btn sm" href="${annualHref}">الخطط السنوية</a>
        <a class="btn sm" href="${q('overview')}">مصفوفة المحافظ</a></nav>
    </header>
    ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: rows.length, search: false })}

    <section class="pd-goal" data-pd-goal aria-label="هدف العام">
      <span class="pd-goal-tab">هدف العام</span>
      <p>${top?.plan ? esc(top.plan.purpose) : annualOn ? 'لم يُكتب هدف العام بعد. أضفه من «الخطط السنوية».' : 'بيانات الخطط السنوية غير متاحة.'}</p>
      ${top?.plan ? `<small>${esc(top.label)} · ${esc(nm(top.name))}</small>` : ''}
    </section>

    <section class="pd-block" aria-labelledby="pd-h-targets">
      <div class="pd-block-h"><h3 id="pd-h-targets" class="id-title">إلى أين نريد أن نصل</h3>
        <p>${targets.length ? `${targets.length} مستهدفات للسنة · «يُحدَّد» يضع رقمه المجلس التنفيذي` : 'لا مستهدفات في خطة هذا النطاق بعد.'}</p></div>
      ${targets.length ? `<div class="pd-targets">${targets.map(t => targetCard(t, annualHref)).join('')}</div>` : ''}
    </section>`;

  root.innerHTML = `<section class="pd${embedded ? ' pd-embedded' : ''}" data-pd="${year}">
    ${intro}

    <section class="pd-block" aria-labelledby="pd-h-all">
      <div class="pd-block-h"><h3 id="pd-h-all" class="id-title">المحفظة كاملة</h3>
        <p>ثلاث محافظ مستقلة، وما تحت كل محفظة من منتجات ومبادرات</p></div>
      <div class="pd-cols">${cols.map(c => column(c, partnerOf)).join('')}</div>
    </section>

    <section class="pd-block" aria-labelledby="pd-h-track">
      <div class="pd-block-h"><h3 id="pd-h-track" class="id-title">موضع كل منتج اليوم ونهاية <span class="tnum" dir="ltr">${year}</span></h3>
        <p class="pd-legend"><span><span class="pd-now"></span> الموضع اليوم</span><span><span class="pd-end"></span> الموضع نهاية ${year}</span></p></div>
      ${track.length ? `<div class="pd-track-wrap"><table class="pd-track" aria-label="موضع المنتجات">
        <thead><tr><th scope="col">المنتج</th><th scope="col">الجهة</th>${TRACK.map(k => `<th scope="col">${TRACK_LABEL[k]}</th>`).join('')}<th scope="col">نهاية ${year}</th></tr></thead>
        <tbody>${track.map(t => trackRow(t, year)).join('')}</tbody></table></div>` : '<p class="pd-none">لا منتجات في النطاق المحدد.</p>'}
      <p class="pd-cap${load.over ? ' over' : load.full ? ' full' : ''}" data-pd-cap="${load.count}">حد الطاقة: <b class="tnum">${load.limit}</b> منتجات في التصميم في وقت واحد، ويدخل التالي عند خروج منتج · اليوم <b class="tnum">${load.count}</b></p>
    </section>

    <footer class="pd-foot"><span>خطة ${year} · محفظة منظومة</span>${proposed ? '<span>التوزيع والتواريخ مقترحة للنقاش</span>' : ''}</footer>
  </section>`;
  bindFilterBar(root, f, nf => router.navigate('roadmap', { ...planParams(nf), ...(embedded ? { pv: 'year' } : { view: 'plan' }), year }));
}
