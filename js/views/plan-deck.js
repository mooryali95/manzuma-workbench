/**
 * views/plan-deck.js  (المرحلة 1 · «خطة العام» بلغة العرض)
 * #roadmap?view=plan&year=2027 — صفحة واحدة تقرأ من سجلات المنصة:
 *   هدف العام ومستهدفاته بحالة اعتمادها، المحافظ الثلاث بما تحتها، وموضع كل منتج اليوم ونهاية السنة.
 * الكتابة الوحيدة هنا نقل البطاقة بين المحافظ في «التشغيل» (components/deck-move.js)؛ وما سواه في «الخطط السنوية» وصفحة العمل. النموذج في plan-deck-model.js.
 */
import { nameText as nm, stripOrgSuffix, fixCouncilName } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { planningScope, planParams, councilData, overviewOf } from '../council-data.js';
import { annualModel } from '../annual-model.js';
import { planStateOf, deckTargets, stageTrack, designLoad, panorama, topPlan, TARGET_STATES, TRACK, TRACK_LABEL, KIND_TITLE } from '../plan-deck-model.js';
import { TOUCH } from '../components/drag-drop.js';
import { bindDeckMove, lastMoved } from '../components/deck-move.js';
import { canWriteCouncil } from '../council-gate.js';
import { lifeOf } from '../lifecycle-model.js';
import { visibleOrg } from '../components/board-context.js';
import { resolveHome } from '../hierarchy-model.js';
import { resolveKind } from '../kind-model.js';
import { isDone } from '../health-model.js';
import { basisNote } from '../kpi-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { count } from '../ar.js';
import { filterBarHtml, bindFilterBar } from '../filters.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, riyadhToday } from '../dates.js';
import { bindDeckLine, deckLineHtml, foldHint, mergeNow, rowHintHtml } from '../components/work-merge-dialog.js';

/* محافظ النطاق الحية بترتيبها، ولو كانت فارغة: الفارغة وجهة أيضاً. ما كيانه محجوب عن المستخدم لا يُذكر */
function scopePortfolios(store, f) {
  const full = store.full, life = lifeOf(full), org = orgOf(store), at = (p) => Number(store.orgById?.(org(p))?.sort_order ?? 0);
  const on = (set, v) => !set?.length || set.map(String).includes(String(v));
  return (full.portfolios || []).filter(p => p.is_active !== false && life.isLive('portfolios', p) && on(f.pf, p.id) && on(f.c, p.council_id) && on(f.o, org(p)) && (!org(p) || visibleOrg(store, org(p))))
    .sort((a, b) => at(a) - at(b) || (a.sort_order ?? 0) - (b.sort_order ?? 0));   /* محافظ الكيان الواحد متجاورة */
}
const orgOf = (store) => { const by = new Map((store.full.councils || []).map(c => [String(c.id), String(c.org_id ?? '')])); return (p) => (store.orgsEnabled && by.get(String(p.council_id))) || ''; };
/* «كل الكيانات»: المحفظة بلا نوع لها عمودها دائماً، والفارغة في عمود فيه غيرها تُجمع في صف واحد. وباختيار كيان أو مجلس أو محفظة: كلها أعمدة */
function splitEmpty(cols, f) {
  if ([f.o, f.c, f.pf].some(x => x?.length)) return [];
  return cols.filter(c => c.key in KIND_TITLE && c.count).flatMap(c => {
    const out = c.portfolios.filter(p => !p.rows.length);
    c.portfolios = c.portfolios.filter(p => p.rows.length);
    return out;
  });
}
/* المكان مع الاسم: الكيان حين تتعدد الكيانات على الصفحة، ومعه المجلس إن تكرر الاسم في الكيان نفسه */
function placer(store, list) {
  const pf = new Map((store.full.portfolios || []).map(p => [String(p.id), p])), org = orgOf(store), o = (p) => org(pf.get(p.id) || {});
  const many = new Set(list.map(o)).size > 1, key = (p) => o(p) + '|' + p.name, seen = new Map();
  for (const p of list) seen.set(key(p), (seen.get(key(p)) || 0) + 1);
  return (p) => {
    const row = o(p) && visibleOrg(store, o(p)) ? store.orgById(o(p)) : null, oName = row ? nm(row.name_ar || row.name || '') : '';
    const c = seen.get(key(p)) > 1 ? (store.full.councils || []).find(x => String(x.id) === p.councilId) : null;
    return [many ? oName : '', c ? stripOrgSuffix(fixCouncilName(nm(c.name_ar || c.name || '')), oName) : ''].filter(Boolean).join(' · ');
  };
}
/* باختيار براند أو جهة: محفظة فيها أعمال ليست من الاختيار لا يُقال عنها «بلا أعمال» */
function busyPortfolios(store, f) {
  if (!Object.entries(f).some(([k, v]) => !['o', 'c', 'pf', 'arch'].includes(k) && !k.startsWith('_') && (Array.isArray(v) ? v.length : v))) return new Set();
  const full = store.full, life = lifeOf(full);
  return new Set(['products', 'initiatives', 'projects'].flatMap(t => (full[t] || []).filter(r => String(r.id) !== YEAR_ID && r.is_active !== false && life.isLive(t, r)).map(r => String(resolveHome(r, full).portfolioId))));
}
const KIND_TONE = { founding: 'gold', growth: 'teal', vision: 'rose', other: 'slate' };
const STATE_PILL = { approved: ['teal', 'معتمد'], proposed: ['gold', 'مقترح'], unset: ['slate', 'بلا اعتماد'] };   /* «خارج الخطة» بلا شارة */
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

const CARD = { brand: 'براند', project: 'مشروع', initiative: 'مبادرة' };
function workLine(r, partnerOf, mv) {   /* mv.like: ما يشبه أعمال الخطة (v6_120) */
  const like = mv?.like?.get(r.id);
  const [name, tail] = split(r.name);
  const partner = partnerOf(r.raw) || tail, p = STATE_PILL[r.plan];
  const can = mv?.can(r);
  return `<li class="pd-work${p ? '' : ' plain'}${can ? ' can' : ''}" data-pd-work="${attr(r.id)}">
    ${can ? `<button type="button" class="pd-mv" data-mut data-pd-move="${attr(r.id)}" aria-label="انقل «${attr(name)}» إلى محفظة أخرى" title="اسحب البطاقة، أو اضغط لتختار المحفظة"><span class="pd-grip" aria-hidden="true"></span><span class="pd-mv-t">انقل</span></button>` : ''}
    <a href="${attr(r.href)}" draggable="false">${code(r.raw?.ref_code)}<b>${esc(name)}</b></a>
    <small>${esc([CARD[r.raw?.card_type] || TYPE[r.kind], partner].filter(Boolean).join(' · '))}</small>${p ? pill(...p) : ''}${like ? rowHintHtml(mv.full, like) : ''}</li>`;
}
const listOf = (rows, partnerOf, mv) => `<ul role="list">${rows.map(r => workLine(r, partnerOf, mv)).join('')}</ul>`;
const folds = new Map();   /* ما فتحه المستخدم أو طواه بنفسه يبقى بعد إعادة الرسم */
/* محتوى محفظة: بطاقات الخطة أولاً، ثم المشاريع التي ليست بطاقات، ثم الأعمال القائمة خارج الخطة مطوية (ومفتوحة إن لم يكن في المحفظة غيرها) */
function pfBody(pfId, rows, partnerOf, mv) {
  const planned = rows.filter(r => r.inPlan), old = rows.filter(r => !r.inPlan);
  const main = planned.filter(r => r.kind !== 'project' || r.raw.card_type).sort((a, b) => a.sort - b.sort), projects = planned.filter(r => !main.includes(r));
  const fold = (key, label, list) => (list.length ? `<details class="pd-proj" data-pd-fold="${attr(key + ':' + pfId)}"${list.some(r => r.id === lastMoved.id) || (folds.get(key + ':' + pfId) ?? !planned.length) ? ' open' : ''}><summary>${label} · <span class="tnum">${list.length}</span>${foldHint(key === 'old' && mv?.like ? list.filter(r => mv.like.has(r.id)).length : 0)}</summary>${listOf(list, partnerOf, mv)}</details>` : '');
  return (main.length ? listOf(main, partnerOf, mv) : '') + fold('projects', 'المشاريع', projects) + fold('old', 'أعمال قائمة خارج الخطة', old);
}

const NO_WORK = 'لا أعمال هنا بعد', NO_MATCH = 'لا أعمال لهذا الاختيار';
const placeHtml = (t) => (t ? `<small class="pd-place">${esc(t)}</small>` : '');
const YEAR_ID = 'p27:year';   /* «مواعيد العام» صف تقويم لا عمل: رابط، ولا يُعدّ ولا يُنقل */
function column(col, partnerOf, mv, { placeOf, busy }) {
  const tone = KIND_TONE[col.kind] || 'slate', none = col.kind === 'none', one = col.portfolios.length === 1;
  const all = none ? col.rows : col.portfolios.flatMap(p => p.rows), rows = all.filter(r => r.id !== YEAR_ID), year = all.find(r => r.id === YEAR_ID);
  const planned = rows.filter(r => r.inPlan).length, doneN = rows.filter(r => isDone(r.raw)).length;   /* P1a: الخطة تعرض المنجز، والمحدِّد لا يعدّه: الفرق في الحاشية */
  const drop = (p) => `data-pd-drop="${attr(p.id)}"`;
  const empty = (p) => (busy.has(p.id) ? NO_MATCH : NO_WORK), away = col.portfolios.some(p => busy.has(p.id));
  const body = (list, id) => pfBody(id, list.filter(r => r.id !== YEAR_ID), partnerOf, mv);
  return `<section class="pd-col ${tone}" data-pd-col="${attr(col.kind)}"${one ? ' ' + drop(col.portfolios[0]) : ''}>
    <header><h4>${esc(none ? 'بلا محفظة' : one ? col.portfolios[0].name : KIND_TITLE[col.kind])}${one ? placeHtml(placeOf(col.portfolios[0])) : ''}</h4>
      <span class="tnum">${!rows.length ? (away ? '' : 'بلا أعمال') : planned ? `${planned} في الخطة من ${rows.length}` : count(rows.length, 'work')}</span>${basisChip(doneN ? basisNote(rows.length, rows.length - doneN, [{ n: doneN, label: 'منجزة أو مغلقة' }]) : null)}</header>
    ${none ? body(rows, 'none')
      : !col.portfolios.length ? '<p class="pd-reserved">مساحة محفوظة<br><small>تُملأ بقرار لاحق</small></p>'
      : one ? body(rows, col.portfolios[0].id) || `<p class="pd-reserved">${empty(col.portfolios[0])}</p>`
      : col.portfolios.map(p => `<div class="pd-pf" ${drop(p)}><p class="pd-col-sub">${esc(p.name)}${placeHtml(placeOf(p))}</p>${body(p.rows, p.id) || `<p class="pd-empty">${empty(p)}</p>`}</div>`).join('')}
    ${year ? `<a class="pd-year" href="${attr(year.href)}">مواعيد العام</a>` : ''}
  </section>`;
}

/* الفارغة في صف واحد، وكل اسم فيه وجهة */
const emptyRow = (list, { placeOf, busy }) => (list.length ? `<div class="pd-empties" data-pd-empties><p>${busy.size ? NO_MATCH : 'محافظ بلا أعمال'}</p>${list.map(p => `<div class="pd-slot" data-pd-drop="${attr(p.id)}"><b>${esc(p.name)}</b>${placeHtml(placeOf(p))}</div>`).join('')}</div>` : '');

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
export function renderPlanDeck(root, store, router, params, { embedded = false, mode = 'lead' } = {}) {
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
  const phasesOf = new Map();
  for (const p of store.full.project_phases || []) (phasesOf.get(String(p.item_id)) || phasesOf.set(String(p.item_id), []).get(String(p.item_id))).push(p);
  for (const r of rows) r.plan = planStateOf(r.raw, phasesOf.get(r.id));
  const kindOf = (pf) => resolveKind('portfolio', pf, { kinds: store.portfolioKinds || [] });
  const pfs = scopePortfolios(store, f);
  const cols = panorama(groups, kindOf, pfs), all = cols.flatMap(c => c.portfolios), pfN = all.length;
  const ctx = { placeOf: placer(store, all), busy: busyPortfolios(store, f) }, empties = splitEmpty(cols, f);
  const byKind = (c) => c.key in KIND_TITLE;   /* المحافظ بلا نوع و«بلا محفظة» فوق بعضها في العمود الرابع، فلا تنزل تحت أطول عمود */
  const redraw = () => (router.softRefresh || router.refresh)?.call(router);
  const merge = mergeNow(store, () => { if (root.querySelector('.pd')?.isConnected) redraw(); });   /* «وحّد»: null قبل v6_120 ولغير المالك */
  const mv = mode === 'lead' ? null : { can: (r) => canWriteCouncil(store, r.home.councilId), full: store.full, like: new Map((merge?.rows || []).map(s => [String(s.old.id ?? s.old), s])) };
  const track = stageTrack(rows, { today, partnerOf });
  const load = designLoad(track);
  const q = (view, extra = {}) => '#roadmap?' + attr(new URLSearchParams({ ...planParams(f), view, year, ...extra }).toString());
  const annualHref = q('annual');
  const proposed = rows.some(r => r.plan === 'proposed' || r.plan === 'unset');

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
        <p>${esc(count(pfN, 'portfolio'))}${mv ? (TOUCH ? '. اضغط «انقل» في البطاقة' : '. اسحب البطاقة إلى محفظة أخرى، أو اضغط النقاط الست لتختار') : ''}</p></div>
      ${deckLineHtml(store, merge, { lead: mode === 'lead', filtered: Object.entries(f).some(([k, v]) => !k.startsWith('_') && k !== 'arch' && (Array.isArray(v) ? v.length : v)) })}
      <div class="pd-cols">${cols.filter(byKind).map(c => column(c, partnerOf, mv, ctx)).join('')}${cols.every(byKind) ? '' : `<div class="pd-stack">${cols.filter(c => !byKind(c)).map(c => column(c, partnerOf, mv, ctx)).join('')}</div>`}</div>
      ${emptyRow(empties, ctx)}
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
  if (mv) { bindDeckMove(root.querySelector('.pd'), store, redraw); bindDeckLine(root.querySelector('.pd'), store, router, merge, redraw); }
  /* النقر وحده (وEnter نقر): الطية المرسومة مفتوحة تطلق toggle أيضاً، وذلك ليس اختياره */
  root.querySelectorAll('[data-pd-fold] > summary').forEach(el => el.addEventListener('click', () => { const d = el.parentElement; folds.set(d.dataset.pdFold, !d.open); lastMoved.id = null; }));
  bindFilterBar(root, f, nf => router.navigate('roadmap', { ...planParams(nf), ...(embedded ? { pv: 'year' } : { view: 'plan' }), year }));
}
