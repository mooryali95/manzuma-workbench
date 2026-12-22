/**
 * components/cockpit.js (Q1 «لوحة القيادة»)
 * يرسم طبقات «نظرة» الثلاث فوق js/cockpit-model.js: العام (هدف السنة والمستهدفات)، المحافظ، «يحتاج قرارك».
 * يُركَّب في #home (القمة) وفي رأس #org (الكيان، والبراند بـf_b). بلا مبالغ مالية.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { closeStateOf } from '../close-model.js';   /* C1 */
import { canCloseWork } from './close-work.js';
import { buildCockpit, NEED_LIMIT, SOON_DAYS, PULSE, PULSE_KEYS, pulseHref, pulseStampKey, pulseArrow, rollStamp } from '../cockpit-model.js';
import { countHealthWas } from '../trend-model.js';
import { visibleWorks } from '../visible-works.js';
import { activeFilter, withCtx, isDefaultCtx } from '../context-model.js';   /* R3 */
import { annualModel } from '../annual-model.js';
import { deckTargets, topPlan, TARGET_STATES } from '../plan-deck-model.js';
import { planningScope, planParams } from '../council-data.js';
import { verdictOf, verdictReason, HEALTH_LABEL } from '../health-model.js';
import { count, beside } from '../ar.js';
import { levelName } from '../level-model.js';
import { seatsOn } from '../seats-model.js';
import { miCached } from '../mi-actions.js';
import { pageDate, riyadhToday } from '../dates.js';
import { prefs } from '../prefs.js';
import { kpisOf } from '../kpi-model.js';   /* T1 */
import { glossaryHtml, decisionsChip, decHref } from './kpi-glossary.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { TERMS, countsLine } from '../terms.js';   /* T3: «المسارات» لا «المحافظ» */

const YEAR = 2027;
/* الوارد من MI: المحفوظ محلياً (manzuma_mi_cache_v1) مع ما في المتجر، بلا تكرار */
function miRowsOf(full) {
  const out = new Map();
  for (const r of [...(full.mi_meetings || []), ...miCached()]) if (r?.id != null) out.set(String(r.id), r);
  return [...out.values()];
}
const HEALTH_KEYS = ['on_track', 'at_risk', 'late', 'paused'];

function isOwner(store) { return store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false; }
function canWrite(store, cid) {
  if (!store.auth) return store.adapter?.localCanWriteCouncil ? !!store.adapter.localCanWriteCouncil(cid) : true;
  return store.auth.canWriteIn ? !!store.auth.canWriteIn(cid) : !!store.auth.canWrite;
}

/* L3: صلاحية صفحة (tree|portfolios|workbench): المصادقة، أو مرآة views في mw-local-access بالوضع المحلي */
function canSeeView(store, k) {
  if (store.auth) return typeof store.auth.canSee === 'function' ? store.auth.canSee(k) !== false : true;
  const la = prefs.getJSON('mw-local-access', null);
  return !la || !Array.isArray(la.views) || la.views.map(String).includes(k);
}

/* R1: الصلاحية نفسها لكل صفحة تعدّ الأعمال (نظرة واليوم والمجالس): visibleWorks(…, access) */
export const viewAccess = (store) => ({ canSee: (k) => canSeeView(store, k) });
/* نموذج اللوحة من المتجر والمستوى */
/* L5: ختم الأرقام الثلاثة المحلي (مفتاح لكل مستوى)؛ السهم من ختم الصحة إن وُجد، وإلا من هنا */
export const PULSE_STAMP = 'mw-pulse-stamp';
function whoOf(store) {
  if (store.auth) {
    const a = store.auth;
    return { userId: a.user?.id || '', role: a.role || '', views: Array.isArray(a.allowedViews) ? a.allowedViews : null,
      councils: Array.isArray(a.councilRows) ? a.councilRows.map(r => `${r.council_id}:${r.role || ''}`) : null };
  }
  const la = prefs.getJSON('mw-local-access', null);
  return { userId: String(store.myUserId ?? 'local'), role: la?.role || 'owner', views: Array.isArray(la?.views) ? la.views : null,
    councils: Array.isArray(la?.rows) ? la.rows.map(r => `${r.council_id}:${r.role || ''}`).concat(la.all_councils ? ['*all'] : []) : null };
}
function pulsePrev(store, m, level, access, today) {
  if (!isDefaultCtx(activeFilter()?.ctx)) return {};   /* R3: بسياق مفلتر لا ختم ولا سهم (الختم للعدّ الكامل وحده) */
  const all = prefs.getJSON(PULSE_STAMP, {}) || {};
  const k = pulseStampKey(whoOf(store), level);
  const { prev, next } = rollStamp(all[k], today, m.counts);
  try { prefs.setJSON(PULSE_STAMP, { ...all, [k]: next }); } catch { /* التخزين غير متاح: بلا سهم لاحقاً */ }
  const out = { ...(prev || {}) };
  if (store.healthPrev) {
    const works = visibleWorks(store.full || {}, access, { level });
    for (const [key, v] of [['late', 'late'], ['risk', 'at_risk']]) {
      const was = countHealthWas(works, v, store.healthPrev);
      if (was != null) out[key] = was;
    }
  }
  return out;
}

export function cockpitModel(store, params = {}, level = { orgId: null, brandId: null }, { pulseOnly = false } = {}) {
  const today = riyadhToday();
  const full = store.full || {};
  const owner = isOwner(store);
  let targets = [], goal = '', annualHref = '';
  if (full.features?.annual && !pulseOnly) {
    try {
      const { f, state } = planningScope(store, { ...params, f_o: level.orgId || '', f_b: level.brandId || '', f_c: '', f_pf: '' });
      const am = annualModel(store, YEAR, f, state, owner);
      const top = topPlan(am, f);
      if (top?.plan) { targets = deckTargets([...top.targets.values()]); goal = top.plan.purpose || ''; }
      annualHref = '#roadmap?' + new URLSearchParams({ ...planParams(f), view: 'annual', year: String(YEAR) }).toString();
    } catch { /* الخطط غير متاحة: حالة فارغة */ }
  }
  const access = viewAccess(store);
  const cx = activeFilter()?.ctx || null;
  const onlyCouncils = cx?.tags?.c || [];   /* P1a: وسم المجلس يصفّي المقاعد والمتطلبات والمهام أيضاً */
  const m = buildCockpit(full, {
    level, today, year: YEAR, owner, access, canWrite: (cid) => canWrite(store, cid), canFinance: !!store.canFinance,
    healthOf: (r) => verdictOf(store, r, today), reasonOf: (r) => verdictReason(store, r, today).text, onlyCouncils, targets, goal, portfolioKinds: store.portfolioKinds || [],
    miOn: owner && !!store.adapter?.miCall, miRows: owner && store.adapter?.miCall ? miRowsOf(full) : [],
    seatsOn: seatsOn(store), reqsOn: !!full.features?.councilReqs, tasksOn: !!store.tasksEnabled,
    closeOf: (r) => closeStateOf(store, r), closeCan: (r) => canCloseWork(store, r, { anyMode: true }),   /* C1؛ P1a: العدد بالصلاحية لا بالوضع، فيتساوى الطابور في الوضعين */
    councilOfTask: (t) => { try { return store.councilOfNode?.(t.link_level + ':' + t.link_id) ?? null; } catch { return null; } }
  });
  const lv = { orgId: m.orgId, brandId: m.brandId };
  const prev = pulseOnly ? {} : pulsePrev(store, m, lv, access, today);
  /* R3: روابط الأرقام الكبرى تحمل الفترة والوسوم، فعدد صفوف القائمة = الرقم */
  const cxHref = (h) => cx ? withCtx(h, cx) : h;
  const stats = PULSE_KEYS.map(k => ({ key: k, ...PULSE[k], n: m.counts[k], arrow: pulseArrow(m.counts[k], prev[k]), href: cxHref(pulseHref(k, lv)) }));
  if (cx) for (const k of m.kinds || []) k.href = cxHref(k.href);
  const out = { ...m, today, annualHref, name: levelName(full, level), owner, stats, cxNote: contextNote(cx, m), filtered: Object.values(cx?.tags || {}).some(t => t?.length) };
  return { ...out, verdict: kpisOf(out, m.top && !m.brandId ? '' : out.name).verdict };   /* P1a: الحكم من execVerdict وحدها */
}

/* جملة الحكم وفيها رأسها بارزاً («تحتاج تدخلك» / «على المسار») */
export function verdictHtml(v) {
  const i = v.head ? v.text.indexOf(v.head) : -1;
  return i < 0 ? esc(v.text) : `${esc(v.text.slice(0, i))}<b>${esc(v.head)}</b>${esc(v.text.slice(i + v.head.length))}`;
}
/* P1a: وسوم السياق على الأعمال وحدها (المحفظة والحالة والنوع) لا تصفّي المقاعد والمتطلبات والمهام والاجتماعات: يُسمّى ما لم يُصفَّ */
function contextNote(cx, m) {
  const on = [['k', 'المحفظة'], ['s', 'الحالة'], ['t', 'النوع']].filter(([k]) => cx?.tags?.[k]?.length).map(([, l]) => l);
  if (!on.length) return '';
  const rest = [['seats', 'المقاعد'], ['reqs', 'المتطلبات'], ['mi', 'اجتماعات MI'], ['task', 'المهام'], ['close_formal', 'الإغلاق']].filter(([k]) => m.needs.all.some(n => n.type === k)).map(([, l]) => l);
  return rest.length ? `فلتر ${on.join(' و')} يصفّي الأعمال وحدها؛ و«يحتاج انتباهك» يشمل بلا تصفية: ${rest.join('، ')}.` : '';
}
export const contextNoteHtml = (m) => m.cxNote ? `<p class="it-muted kpi-cx-note" data-cx-unfiltered role="note">${esc(m.cxNote)}</p>` : '';
/* P1a: صفحة لا يصفّي شريطُ السياق كل ما فيها تقول ذلك (وسم محفظة أو مجلس أو حالة أو نوع نشط) */
export const unfilteredNote = (text) => (Object.values(activeFilter()?.ctx?.tags || {}).some(t => t?.length) ? `<p class="it-muted kpi-cx-note" data-cx-unfiltered role="note">${esc(text)}</p>` : '');
/* P1a: سطر البند: «متأخر» مرة واحدة إن بدأ السبب بها («متأخر 5 أيام: مرحلة …») */
export function needSubHtml(n) {
  const sub = String(n.sub || ''), label = String(n.label || '');
  if (label && sub.startsWith(label)) return `<span class="ck-need-type">${esc(label)}</span>${esc(sub.slice(label.length))}`;
  return `${label ? `<span class="ck-need-type">${esc(label)}</span> · ` : ''}${esc(sub)}`;
}

/* L5: الجملة الواحدة والأرقام الثلاثة أعلى «نظرة» */
function pulseHtml(m) {
  const s = m.verdict;
  return `<section class="ck-pulse tone-${attr(s.tone)}" data-ck-pulse aria-labelledby="ck-pulse-h">
    <p class="ck-verdict" id="ck-pulse-h" data-ck-verdict="${attr(s.tone)}"><span aria-hidden="true">${s.icon}</span> <span>${verdictHtml(s)}</span></p>
    <ul class="ck-stats" role="list">${m.stats.map(x => {
      const a = x.arrow;
      const aria = `${x.label}: ${x.n}${a ? ' · ' + a.label : ''} — افتح القائمة`;
      return `<li><a class="ck-stat ${attr(x.key)}" href="${attr(x.href)}" data-ck-stat="${attr(x.key)}" data-n="${x.n}" aria-label="${attr(aria)}">
        <span class="ck-stat-label"><span aria-hidden="true">${x.icon}</span> ${esc(x.label)}</span>
        <span class="ck-stat-row"><b class="ck-stat-n tnum">${x.n}</b>${a ? `<span class="ck-arrow ${attr(a.dir)}${a.good === true ? ' good' : a.good === false ? ' bad' : ''}" data-ck-arrow="${attr(a.dir)}" aria-hidden="true">${a.glyph}${a.delta ? `<small class="tnum">${a.delta}</small>` : ''}</span>` : ''}</span>
      </a></li>`;
    }).join('')}</ul>
    <div class="kpi-aside">${decisionsChip(kpisOf(m), decHref(m))}${glossaryHtml()}</div>${contextNoteHtml(m)}
  </section>`;
}

const ring = (pct, size = 64, stroke = 6) => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = pct == null ? 0 : pct;
  return `<svg class="ck-ring-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle class="ck-ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
    <circle class="ck-ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"
      stroke-dasharray="${(c * v / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
};

export function targetsHtml(m) {
  const T = m.targets;
  if (T.empty) return `<div class="ck-empty" data-ck-targets-empty>
      <p>لم تُضبط مستهدفات ${m.year} لهذا المستوى بعد.</p>
      ${T.adminHref ? `<a class="ck-link" href="${attr(T.adminHref)}" data-ck-admin>الإدارة ← خطة ${m.year}</a>` : ''}</div>`;
  return `<ul class="ck-rings" role="list">${T.list.map(t => {
    const st = TARGET_STATES[t.state];
    const href = t.itemId ? '#item?id=' + encodeURIComponent(t.itemId) + '&tab=plan' : m.annualHref || '#roadmap?view=plan&year=' + m.year;
    return `<li><a class="ck-target" data-ck-target="${attr(t.id)}" data-state="${attr(t.state)}" href="${attr(href)}"
        aria-label="${attr(`${t.title}: ${t.ring == null ? 'لم يُقَس' : t.ring + '٪'} · ${st.label}`)}">
      <span class="ck-ring ${attr(st.tone)}">${ring(t.ring)}<b class="tnum">${t.ring == null ? '—' : t.ring + '٪'}</b></span>
      <span class="ck-t-title">${esc(t.title)}</span>
      <span class="ck-t-goal tnum" dir="ltr">${esc(t.todayText)} / ${esc(t.goalText)}</span>
      <span class="ck-pill ${attr(st.tone)}">${esc(st.label)}</span></a></li>`;
  }).join('')}</ul>`;
}

export function kindCard(k, top) {
  const tot = HEALTH_KEYS.reduce((s, h) => s + k.health[h], 0);
  const lab = HEALTH_KEYS.filter(h => k.health[h]).map(h => `${HEALTH_LABEL[h]} ${k.health[h]}`).join('، ') || 'بلا حكم صحة';
  return `<a class="ck-kind ${attr(k.tone)}" data-ck-kind="${attr(k.id)}" href="${attr(k.href)}">
    <span class="ck-kind-head"><span class="ck-kind-icon" aria-hidden="true">${k.icon}</span><span class="ck-kind-name">${esc(k.label)}</span>
      <b class="ck-kind-n tnum">${k.n}</b><small>${beside(k.n, 'work')}</small></span>
    <span class="ck-health" role="img" aria-label="${attr(lab)}">${tot ? HEALTH_KEYS.filter(h => k.health[h]).map(h => `<i class="${h}" style="flex:${k.health[h]}"></i>`).join('') : '<i class="none"></i>'}</span>
    <span class="ck-legend">${HEALTH_KEYS.filter(h => h !== 'paused' || k.health.paused).map(h => `<span><i class="ck-dot ${h}" aria-hidden="true"></i>${HEALTH_LABEL[h]} <b class="tnum">${k.health[h]}</b></span>`).join('')}</span>
    <span class="ck-soon" data-ck-soon>◆ <b class="tnum">${k.soon}</b> ${beside(k.soon, ['معلم', 'معلمان', 'معالم', 'معلماً'])} خلال ${SOON_DAYS} يوماً</span>
    ${k.pfs != null ? `<span class="ck-soon" data-ck-kind-pfs>${esc(countsLine({ portfolio: k.pfs }))}</span>` : ''}
    ${k.finance && k.finance.redRisks ? `<span class="ck-risk" data-ck-risk>⚠ <b class="tnum">${k.finance.redRisks}</b> خطر أحمر</span>` : ''}
    ${top && k.split.length ? `<span class="ck-split" data-ck-split>${k.split.map(s => `${esc(nm(s.name))} <b class="tnum">${s.n}</b>`).join(' · ')}</span>` : ''}
  </a>`;
}

/* L3: «للمتابعة»: يُرى ولا يُكتب فيه ← بلا زر فعل، والعنوان رابط قراءة */
function followRow(n) {
  return `<li class="ck-need follow" data-ck-need="${attr(n.type)}" data-ck-follow>
    <span class="ck-need-icon ${attr(n.type)}" aria-hidden="true">${n.icon}</span>
    <span class="ck-need-body"><a class="ck-need-title" href="${attr(n.href)}">${esc(n.type === 'task' ? n.title : nm(n.title))}</a>
      <span class="ck-need-sub">${needSubHtml(n)}</span></span>
    <span class="ck-pill" data-ck-follow-badge>للمتابعة</span></li>`;
}

function needRow(n, i) {
  return `<li class="ck-need" data-ck-need="${attr(n.type)}"${i >= NEED_LIMIT ? ' data-ck-extra hidden' : ''}>
    <span class="ck-need-icon ${attr(n.type)}" aria-hidden="true">${n.icon}</span>
    <span class="ck-need-body"><span class="ck-need-title">${esc(n.type === 'task' ? n.title : nm(n.title))}</span>
      <span class="ck-need-sub">${needSubHtml(n)}</span></span>
    <a class="ck-act" href="${attr(n.href)}" data-ck-act="${attr(n.type)}">${esc(n.action)}</a></li>`;
}

/* L6: «الطابور» بالمستوى نفسه (صفوفه = «يحتاج قرارك» كاملاً بلا حد) */
export function queueHref(m) {
  const q = new URLSearchParams({ f_o: m.orgId || '' });
  if (m.brandId) q.set('f_b', m.brandId);
  const cx = activeFilter()?.ctx;   /* R3: الطابور بالسياق نفسه */
  return cx ? withCtx('#queue?' + q.toString(), cx) : '#queue?' + q.toString();
}

/* D1: «أغلقه رسمياً» الذي يقدر عليه المستخدم ← رابط «أغلق الكل» إلى الطابور (المعاينة والتراجع هناك) */
const closeFormalN = (m) => m.needs.all.filter(n => n.type === 'close_formal').length;

export function cockpitHtml(m) {
  const T = m.targets;
  const lvl = m.brandId ? 'brand' : m.orgId ? 'org' : 'top';
  return `<section class="ck" data-cockpit data-level="${lvl}" aria-label="لوحة القيادة">
    ${pulseHtml(m)}
    <header class="ck-hero" data-ck-layer="year">
      <div class="ck-hero-text">
        <p class="ck-eyebrow">لوحة القيادة · ${esc(nm(m.name))}</p>
        <h2 class="ck-title">أين نحن من هدف <span class="tnum" dir="ltr">${m.year}</span>؟</h2>
        <p class="ck-goal" data-ck-goal>${m.goal ? esc(m.goal) : 'لم يُكتب هدف العام بعد.'}</p>
        <p class="ck-date">${esc(pageDate(m.today))}</p>
      </div>
      <div class="ck-overall" role="img" aria-label="${attr((T.overall == null ? 'لا قياس بعد' : `متوسط التحقق ${T.overall}٪`) + ' · ' + Object.entries(TARGET_STATES).map(([k, s]) => `${s.label} ${T.states[k]}`).join('، '))}">
        <span class="ck-ring big">${ring(T.overall, 120, 9)}<b class="tnum">${T.overall == null ? '—' : T.overall + '٪'}</b></span>
        <span class="ck-states">${Object.entries(TARGET_STATES).map(([k, s]) => `<span><i class="ck-dot ${attr(s.tone)}" aria-hidden="true"></i>${esc(s.label)} <b class="tnum">${T.states[k]}</b></span>`).join('')}</span>
      </div>
      <div class="ck-targets" data-ck-layer="targets">
        <h3 class="ck-h">المستهدفات <small class="tnum">${T.list.length}</small></h3>
        ${targetsHtml(m)}
      </div>
    </header>
    ${m.portfolios ? `<section class="ck-layer" data-ck-layer="kinds" aria-labelledby="ck-kinds-h">
      <div class="ck-layer-head"><h3 class="ck-h" id="ck-kinds-h">${TERMS.track.plural}</h3><small class="tnum" data-terms-counts>${esc(countsLine({ track: m.kinds.length, portfolio: m.pfTotal || 0 }))}</small><small class="tnum" data-one-works="${m.works}">${esc(count(m.works, 'work'))} في النطاق · <span data-ck-late="${m.late}">⏰ ${m.late} متأخر</span></small></div>
      <div class="ck-kinds">${m.kinds.map(k => kindCard(k, m.top)).join('')}</div>
    </section>` : ''}
    <section class="ck-layer ck-needs" data-ck-layer="needs" aria-labelledby="ck-needs-h">
      <div class="ck-layer-head"><h3 class="ck-h" id="ck-needs-h">يحتاج انتباهك</h3>${m.needs.all.length ? `<small class="tnum" data-ck-count>${m.needs.all.length}</small>` : ''}
        ${closeFormalN(m) ? `<a class="ck-link" href="${attr(queueHref(m) + '&qk=close_formal')}" data-ck-close-all>📁 أغلق الكل <span class="tnum">(${closeFormalN(m)})</span></a>` : ''}
        <a class="ck-link ck-queue-link" href="${attr(queueHref(m))}" data-ck-queue>الطابور ←</a></div>
      ${m.needs.empty ? (m.follow.empty ? '<p class="ck-clear" data-ck-clear>🟢 لا شيء يحتاجك الآن</p>' : '<p class="ck-clear" data-ck-clear-act>🟢 لا شيء يحتاج انتباهك الآن</p>')
        : `<ol class="ck-need-list" role="list">${m.needs.all.map(needRow).join('')}</ol>
        ${m.needs.more ? `<button type="button" class="ck-more" data-ck-more aria-expanded="false">عرض الكل <span class="tnum">(${m.needs.all.length})</span></button>` : ''}`}
      ${m.follow.empty ? '' : `<div class="ck-follow" data-ck-follow-group>
        <h4 class="ck-h ck-follow-h">للمتابعة <small class="tnum" data-ck-follow-count>${m.follow.n}</small></h4>
        <p class="ck-follow-note">تراه ولا تملك الكتابة فيه؛ الفعل لمحرري مجلسه.</p>
        <ol class="ck-need-list" role="list">${m.follow.all.map(followRow).join('')}</ol></div>`}
    </section>
  </section>`;
}

export function bindCockpit(root) {
  const btn = root.querySelector('[data-ck-more]');
  btn?.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    root.querySelectorAll('[data-ck-extra]').forEach(li => { li.hidden = !open; });
    btn.setAttribute('aria-expanded', String(open));
    btn.firstChild.textContent = open ? 'عرض الأهم ' : 'عرض الكل ';
  });
}
