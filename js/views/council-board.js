import { workBadgesFor } from '../components/work-badges.js';
/**
 * views/council-board.js  (S3 · docs/ROADMAP_2027.md، E3)
 * 🏛 «لوحة المجلس»: وضع داخل «الخطة الشاملة» — #roadmap?view=board&year=2027
 *   أربعة مسارات (النمو، التأسيس، المجالس، الممكنات)، لكل عمل صف بمراحله الملوّنة بنوعها ومعالمه ◆ وخط «اليوم».
 *   المقياس: السنة كلها أو ربع واحد (z=quarter&qt=1..4). على الجوال ربع واحد ويُسحب بين الأرباع.
 *   الفلترة: النطاق من filter-panel عبر filters.js (f_o, f_c, f_pf, f_b, f_e)، وفلاتر اللوحة في الرابط أيضاً:
 *     bl المسار · bk نوع المرحلة · bs مقترح/معتمد · bh الصحة · bq بحث. مفتاح القراءة يبدّل bk مباشرة.
 *   التفاعل: بطاقة عند التمرير أو التركيز أو اللمس (الاسم، النوع، التاريخان ميلادي ثم هجري، الإنجاز، الحالة)،
 *     الأسهم تنتقل بين الأشرطة، اسم الصف يفتح العمل على تبويب «الخطة»، والمسار يُطوى ويُحفظ طيّه.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity, homeAccessors } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { filterBarHtml, bindFilterBar, itemHealthStatus } from '../filters.js';
import { scopedState } from '../scope-sync.js';
import { councilData, planningScope, planParams } from '../council-data.js';
import { buildBoard, filterBoard, windowOf, geo, todayAt, kindCounts, parseBoardParams, serializeBoard,
  LANES, BOARD_LANES, UNASSIGNED, isPlanLane, BOARD_STATES, BOARD_HEALTH } from '../council-board-model.js';
import { PHASE_KINDS } from '../phase-kind.js';
import { PHASE_STATUSES } from '../models.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday, dualDate, hijri, MONTHS } from '../dates.js';
import { count, beside } from '../ar.js';
import { activeFilter, withCtx } from '../context-model.js';
import { boardCsv, boardCsvName, scopeStamp, printScale } from '../board-export-model.js';
import { APP } from '../../config.js';
import { isDone, outsidePeriod } from '../health-model.js';
import { basisNote } from '../kpi-model.js';
import { basisChip } from '../components/kpi-glossary.js';
import { hubTabsHtml, editInOpsHtml } from '../components/hub-tabs.js';
import { plansWaiting, waitingText, waitingHref, blockedText, hiddenText, inCouncils, orgBeside } from '../plan-waiting-model.js';   /* S4 */
import { resolveLevel } from '../level-model.js';
import { writeOpen } from '../write-gate.js';
import { viewAccess } from '../components/cockpit.js';
import { prefs } from '../prefs.js';
import { closeChipFor } from '../components/close-work.js';   /* C1 */
import { milestoneVariance, slipText, approvalPlan, approvalSummary, approvalOps, approvalUndo, approvalSnapName, APPROVE_SCOPE_ALL } from '../gates-model.js';
import { downloadFile, csvBlob } from '../download.js';
import { noteExport } from '../app-events.js';
import { inOneOp } from '../one-op.js';
import { checkUnified } from '../work-merge-model.js';   /* v6_120 */

const FOLD_KEY = 'mw-cboard-folded';
const readFold = () => new Set(prefs.getJSON(FOLD_KEY, [], (v) => Array.isArray(v) ? v : undefined) || []);
const saveFold = (s) => prefs.set(FOLD_KEY, JSON.stringify([...s]));   /* prefs يحتفظ بها في الذاكرة إن حُجب التخزين */
/* الأنواع الستة و«بلا نوع» (none): إخفاء نوع لا يُخفي المراحل بلا نوع، ولها زرها في المفتاح والفلتر */
const KIND_KEYS = [...Object.keys(PHASE_KINDS), 'none'];
const KMETA = (k) => PHASE_KINDS[k] || { label: 'بلا نوع', token: '--ink-4' };
const HEALTH_LABEL = Object.fromEntries(BOARD_HEALTH.map(h => [h.key, h.label]));
const LEVEL = { product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
const narrow = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches;

let cleanup = null;   /* مستمعات document/window من الرسم السابق */
export function renderCouncilBoard(root, store, router, params = {}) {
  cleanup?.(); cleanup = null;
  const today = riyadhToday();
  const { f, state, breakdown } = planningScope(store, params);
  const s = parseBoardParams(params, today);
  const printing = !!params.__print;   /* S4: نسخة المجلس — السنة كاملة والمسارات مفتوحة، بلا تغيير الرابط */
  if (printing) s.zoom = 'year';
  else if (!params.z && narrow()) s.zoom = 'quarter';   /* الجوال: ربع واحد افتراضياً */
  const win = windowOf(s.year, s.zoom, s.q);
  const st = councilData(store, state);
  /* P1a: اللوحة تعرض المنجز مع الحي؛ المحدِّد يعدّ الحي وحده: الفرق في الحاشية */
  const allW = [...(st.products || []), ...(st.initiatives || []), ...(st.projects || [])];
  const doneN = allW.filter(isDone).length, outN = outsidePeriod(store, allW);
  const board = buildBoard(st,
    { year: s.year, healthOf: (r) => itemHealthStatus(store, r, today) });
  const view = filterBoard(board, { lanes: s.lanes, kinds: s.kinds, states: s.states, health: s.health, q: s.bq });
  const kc = kindCounts(board);
  const folded = readFold();
  const nowAt = todayAt(win, today);
  /* S6: المعلم مقابل خط أساس المجلس الساري (store.cmp)، و«متأخر» بلا خط أيضاً */
  const cmpRows = store.cmp && store.cmp.councilId === store.councilId ? (store.cmp.rows || []) : [];
  const msInfo = new Map(milestoneVariance(cmpRows, store.full?.project_phases || [], { today }).map(m => [m.phase_id, m]));
  const isOwner = store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false;   /* baseline.approve للمالك؛ الخادم يحسم */
  /* الاعتماد: ما تُظهره اللوحة بفلاترها، وفي المجلس الحالي وحده (خط الأساس لمجلس واحد) */
  const approveIds = approvableIds(store, view);
  const proposedCount = approvalPlan(store.full, { itemIds: approveIds, year: s.year });
  /* S4: المجالس المنتظرة في هذا المستوى (مصدر بطاقة «اليوم»). أكثر من مجلس بلا اختيار ← قائمة، والزر بعد الاختيار */
  const level = resolveLevel('roadmap', params, store.full);
  const wait = isOwner && !printing ? plansWaiting(store.full, { level, access: viewAccess(store), year: s.year,
    only: activeFilter()?.ctx?.tags?.c || [] }) : null;
  /* الاختيار: مجلس صريح، أو محفظة واحدة (مجلسها هو store.councilId، والاعتماد يبقى لما تُظهره اللوحة) */
  const picked = f.c.length === 1 && !f._cFromO ? String(f.c[0])
    : f.pf.length === 1 && store.councils.some(c => String(c.id) === String(store.councilId)) ? String(store.councilId) : '';
  const here = String(store.councilId);
  const others = (wait?.councils || []).filter(c => c.id !== (picked || here));
  /* الزر يعتمد خطة store.councilId: فلا يظهر إلا وهو المجلس المختار، أو المنتظر الوحيد المعروض */
  const canApprove = !!wait && !proposedCount.empty && (picked ? picked === here : !others.length && wait.councils.some(c => c.id === here));
  /* ما يخفيه وسم المجلس من المنتظر: يُقال بعدده ورابط القائمة كاملة (بلا الوسم وحده) */
  const cx = activeFilter()?.ctx;
  const hidden = wait && cx?.tags?.c?.length ? plansWaiting(store.full, { level, access: viewAccess(store), year: s.year }).councils
    .filter(c => c.id !== picked && !wait.councils.some(x => x.id === c.id)).length : 0;

  const idNames = (ids, rows, key = 'name_ar') => ids.map(id => { const x = (rows || []).find(r => String(r.id) === String(id)); return x?.[key] || x?.name || x?.name_ar || id; });
  const stampOf = (on = '') => scopeStamp({ year: s.year, zoom: s.zoom, q: s.q, lanes: s.lanes, kinds: s.kinds, states: s.states, health: s.health, search: s.bq,
    shown: view.shown, total: board.total, printedOn: on,
    scope: { councils: f._cFromO ? [] : idNames(f.c, store.councils).map(nm), portfolios: idNames(f.pf, store.full?.portfolios), orgs: idNames(f.o || [], store.orgs),
      brands: idNames(f.b, store.brands, 'name'), entities: idNames(f.e, store.full?.entities) } });
  let page = { q: s.bq, sets: { bl: [...s.lanes], bk: [...s.kinds], bs: [...s.states], bh: [...s.health] }, flags: {} };
  const nav = (nf, patch = {}) => router.navigate('roadmap', { ...planParams(nf || f),
    ...serializeBoard({ ...s, lanes: page.sets.bl || [], kinds: page.sets.bk || [], states: page.sets.bs || [], health: page.sets.bh || [], bq: page.q || '', ...patch }) });
  const go = (patch) => nav(null, patch);

  /* ─── الأجزاء ─── */
  const dates = (a, b) => a === b ? dualDate(a) : `${dualDate(a)} ← ${dualDate(b)}`;
  const phaseBtn = (r, p) => {
    const g = geo(win, p.start, p.end);
    if (!g) return '';
    const tok = p.kind ? PHASE_KINDS[p.kind].token : '--ink-4';
    return `<button type="button" class="cb-bar${p.state === 'proposed' ? ' is-proposed' : ''}${p.status === 'completed' ? ' is-done' : ''}${g.clipStart ? ' clip-s' : ''}${g.clipEnd ? ' clip-e' : ''}"
      data-nav data-card="ph" data-row="${attr(r.id)}" data-id="${attr(p.id)}" data-kind="${attr(p.kind || 'none')}"
      style="inset-inline-start:${g.start.toFixed(3)}%;width:${g.width.toFixed(3)}%;--phc:var(${tok})"
      aria-label="${attr(`${r.name}: ${p.kindLabel}${p.name && p.name !== p.kindLabel ? ' · ' + p.name : ''} · ${dates(p.start, p.end)} · ${p.progress}%${p.state === 'proposed' ? ' · مقترح' : ''}`)}">
      <i class="cb-fill" style="width:${p.progress}%"></i><span class="cb-blbl">${esc(p.kindLabel)}</span></button>`;
  };
  const msBtn = (r, m) => {
    const g = geo(win, m.date);
    if (!g) return '';
    const mi = msInfo.get(m.id);
    const st = slipText(mi);
    return `<button type="button" class="cb-ms${m.done ? ' is-done' : ''}${m.state === 'proposed' ? ' is-proposed' : ''}${mi?.late ? ' is-late' : ''}${mi?.slip > 0 ? ' is-slip' : ''}" data-nav data-card="ms" data-row="${attr(r.id)}" data-id="${attr(m.id)}"
      style="inset-inline-start:${(g.start + g.width / 2).toFixed(3)}%" aria-label="${attr(`◆ ${m.label || 'مَعلَم'} · ${dualDate(m.date)}${st ? ' · ' + st : ''}`)}"><i aria-hidden="true"></i>${m.label ? `<span class="cb-ms-lbl" aria-hidden="true">${esc(m.label)}</span>` : ''}</button>`;
  };
  const grid = win.months.map(m => `<i class="cb-gl${m.month % 3 === 0 ? ' q0' : ''}" style="inset-inline-start:${m.start.toFixed(3)}%"></i>`).join('');
  const rowHtml = (r) => `
      <div class="cb-row" data-row-id="${attr(r.id)}">
        <div class="cb-name">
          <i class="cb-hdot h-${attr(r.health)}" title="${attr(HEALTH_LABEL[r.health] || '')}" aria-hidden="true"></i>
          <a href="${attr(r.href)}" class="cb-nm" title="${attr(nm(r.name))}">${esc(nm(r.name))}</a>
          ${r.state === 'proposed' ? '<span class="cb-prop">مقترح</span>' : ''}
          ${printing ? '' : closeChipFor(store, r.id)}
          ${printing ? '' : workBadgesFor(store.full, r.id)}
          ${!printing && isOwner && store.canWrite && !r.inPlan
            ? `<button type="button" class="btn sm ghost cb-assign" data-assign-lane="${attr(r.id)}" aria-label="تحديد مسار ${attr(r.name)}">تحديد المسار</button>` : ''}
          <small class="cb-sub">${LEVEL[r.kind] || ''} · ${esc(HEALTH_LABEL[r.health] || '')}${r.state === 'unknown' ? ' · الاعتماد غير محدد' : ''}</small>
        </div>
        <div class="cb-track">${grid}${r.phases.map(p => phaseBtn(r, p)).join('')}${r.milestones.map(m => msBtn(r, m)).join('')}
          ${!r.phases.some(p => geo(win, p.start, p.end)) && !r.milestones.some(m => geo(win, m.date)) ? `<span class="cb-empty">${s.zoom === 'quarter' ? 'لا مراحل في هذا الربع' : 'لا مراحل في السنة'}</span>` : ''}
        </div>
      </div>`;
  /* S3 (R2): في «Value» صفوف كل مسار تحت كياناتها (المسار هو النوع)، و«بلا كيان» آخراً */
  const egTop = !printing && atTopLevel(store);   /* نسخة المجلس (الطباعة) بلا رؤوس كيان: 18 صفاً في صفحة */
  const egA = egTop ? homeAccessors(store.full) : null;
  const egRaw = (r) => (store.full?.[r.table] || []).find(w => String(w.id) === String(r.id)) || { id: r.id };
  const laneHtml = (l) => {
    const open = printing || !folded.has(l.key);
    return `<section class="cb-lane" data-lane="${attr(l.key)}">
      <h3 class="cb-lh"><button type="button" class="cb-lt" data-fold="${attr(l.key)}" aria-expanded="${open}">
        <span class="cb-chev" aria-hidden="true"></span>${esc(nm(l.name))}<span class="cb-ln tnum">${l.rows.length}</span></button></h3>
      ${l.key === UNASSIGNED && open && l.rows.length ? '<p class="cb-none">تُحتسب هذه الأعمال في النطاق، ويتطلب اعتمادها تحديد مسار المجلس.</p>' : ''}
      ${open ? (l.rows.length ? (egTop
        ? entityGroupsHtml(groupByEntity(l.rows, r => egA.councilOf(egRaw(r)), store.full, { kindType: null }), (rows) => `<div class="cb-rows">${rows.map(rowHtml).join('')}</div>`, { isOwner: isOwnerOf(store), orgTag: 'h4', showKinds: false, cls: 'cb-eg' })
        : `<div class="cb-rows">${l.rows.map(rowHtml).join('')}</div>`) : '<p class="cb-none">لا أعمال تطابق الفلتر في هذا المسار.</p>') : ''}
    </section>`;
  };
  const axis = `<div class="cb-axis" aria-hidden="true">${s.zoom === 'year'
      ? `<div class="cb-qs">${[1, 2, 3, 4].map(q => `<span style="inset-inline-start:${((q - 1) * 25).toFixed(3)}%;width:25%"${nowAt !== null && Math.floor(nowAt / 25) + 1 === q ? ' class="now"' : ''}>الربع ${q}</span>`).join('')}</div>` : ''}
      <div class="cb-ms-axis">${win.months.map(m => `<span style="inset-inline-start:${m.start.toFixed(3)}%;width:${m.width.toFixed(3)}%"${m.month === Number(today.slice(5, 7)) - 1 && Number(today.slice(0, 4)) === s.year ? ' class="now"' : ''}>${MONTHS[m.month]}</span>`).join('')}</div>
      ${nowAt !== null ? `<b class="cb-now-lbl" style="inset-inline-start:${nowAt.toFixed(3)}%">اليوم</b>` : ''}</div>`;
  const legend = `<div class="cb-legend" role="group" aria-label="مفتاح القراءة: اضغط نوعاً لإظهاره وحده أو إخفائه">
      ${KIND_KEYS.filter(k => kc[k]).map(k => `<button type="button" class="cb-lg${s.kinds.length && !s.kinds.includes(k) ? ' off' : ''}" data-kind-toggle="${k}" aria-pressed="${!s.kinds.length || s.kinds.includes(k)}"
        style="--phc:var(${KMETA(k).token})"><i aria-hidden="true"></i>${KMETA(k).label}<small class="tnum">${kc[k]}</small></button>`).join('')}
      <span class="cb-lg static"><i class="lg-ms" aria-hidden="true"></i>مَعلَم</span>
      <span class="cb-lg static"><i class="lg-prop" aria-hidden="true"></i>مقترح</span>
      ${nowAt !== null ? '<span class="cb-lg static"><i class="lg-now" aria-hidden="true"></i>اليوم</span>' : ''}
    </div>`;

  const waitingHtml = () => {
    const note = blockedText(wait.blocked);
    const list = !picked && others.length ? wait.councils : [];
    if (!list.length && !(picked && others.length) && !hidden && !note) return '';
    return `<section class="card cb-wait" data-cb-wait aria-label="خطط بانتظار الاعتماد">
      ${list.length ? `<h3>خطة ${s.year} بانتظار الاعتماد في ${inCouncils(list.length)}</h3>
        <p class="muted">يُعتمد كل مجلس وحده. اختر مجلساً لتراجع خطته وتعتمدها.</p>
        <ul>${list.map(c => `<li><a href="${attr(waitingHref(s.year, level, c.id))}" data-cb-wait-c="${attr(c.id)}"><b>${esc(nm(c.name))}${c.org ? ` <small>${esc(c.org)}</small>` : ''}</b><span class="tnum">${esc(waitingText(c.plan.counts))}</span><i aria-hidden="true">←</i></a></li>`).join('')}</ul>` : ''}
      ${picked && others.length ? `<p><a href="${attr(waitingHref(s.year, level))}" data-cb-wait-more>${others.length === 1 ? 'مجلس آخر ينتظر' : others.length === 2 ? 'مجلسان آخران ينتظران' : `${count(others.length, 'council')} أخرى تنتظر`} اعتماد الخطة ←</a></p>` : ''}
      ${hidden ? `<p data-cb-wait-hidden>${esc(hiddenText(hidden))} <a href="${attr(withCtx(waitingHref(s.year, level), { ...cx, tags: { ...cx.tags, c: [] } }))}">اعرض القائمة كاملة ←</a></p>` : ''}
      ${note ? `<p class="muted" data-cb-wait-blocked>${esc(note)}</p>` : ''}
    </section>`;
  };

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="sx-hero rm-hero cb-hero">
      <div><h2 class="sx-h">🏛 لوحة المجلس · ${s.year}</h2>
        <p class="sx-sub">تظهر مراحل العمل ومعالمه على مسارات المجلس. اضغط على أي شريط لتفاصيله.</p></div>
      <div class="sx-actions">
        ${!printing && s.year === 2027 ? `<a class="btn sm" data-overview href="#roadmap?view=overview&year=2027&${attr(new URLSearchParams(planParams(f)).toString())}">نظرة 2027</a>` : ''}
        <button class="btn ghost sm" type="button" data-cb-print${view.shown ? '' : ' disabled'}>🖨 نسخة المجلس</button>
        <button class="btn ghost sm" type="button" data-cb-csv${view.shown ? '' : ' disabled'}>⬇ CSV</button>
        ${!canApprove ? '' : writeOpen() ? `<button class="btn primary sm" type="button" data-cb-approve>✓ اعتماد الخطة…</button>` : editInOpsHtml(true, 'btn primary sm', 'انتقل إلى التشغيل لتعتمد')}</div>
    </section>
    ${wait ? waitingHtml() : ''}
    <header class="cb-print-head" data-cb-stamp>
      <h1>لوحة المجلس · ${s.year}</h1>
      <dl>${stampOf(dualDate(today)).slice(1).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    </header>
    ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: view.shown, total: board.total, search: false })}
    <div class="sx-bar cb-ctl">
      <div class="sx-tabs" role="group" aria-label="المقياس">
        <button type="button" class="sx-tab${s.zoom === 'year' ? ' on' : ''}" data-zoom="year" aria-pressed="${s.zoom === 'year'}">السنة</button>
        <button type="button" class="sx-tab${s.zoom === 'quarter' ? ' on' : ''}" data-zoom="quarter" aria-pressed="${s.zoom === 'quarter'}">ربع</button>
      </div>
      ${s.zoom === 'quarter' ? `<div class="cb-qnav" role="group" aria-label="الربع">
        <button type="button" class="btn ghost sm" data-q="${s.q - 1}"${s.q <= 1 ? ' disabled' : ''} aria-label="الربع السابق">›</button>
        <b class="tnum" aria-live="polite">الربع ${s.q} · ${s.year}</b>
        <button type="button" class="btn ghost sm" data-q="${s.q + 1}"${s.q >= 4 ? ' disabled' : ''} aria-label="الربع التالي">‹</button></div>` : ''}
      <span class="cb-count tnum">في النطاق · <span data-plan-counts>${breakdown}</span></span>
      <span class="tnum" data-cb-count>${view.shown} من ${board.total} ${beside(board.total, 'work')}</span>${basisChip(doneN || outN ? basisNote(board.total, board.total - doneN - outN, [{ n: outN, label: 'خارج الربع الحالي' }, { n: doneN, label: 'منجزة أو مغلقة' }]) : null)}
    </div>
    ${legend}
    ${!board.total ? `<div class="it-empty">لا توجد أعمال مطابقة للنطاق المحدد.</div>`
    : !view.shown ? '<div class="it-empty">لا شيء يطابق الفلتر. <button class="btn ghost sm" type="button" data-cb-reset>مسح فلاتر اللوحة</button></div>'
    : `<div class="cb-wrap" data-zoom="${s.zoom}">
      <div class="cb-grid" role="region" aria-label="لوحة المجلس ${s.year}${s.zoom === 'quarter' ? ` · الربع ${s.q}` : ''}">
        <div class="cb-head"><div class="cb-name cb-corner">العمل</div><div class="cb-track">${axis}</div></div>
        ${view.lanes.map(laneHtml).join('')}
        ${nowAt !== null ? `<i class="cb-now" style="--at:${nowAt.toFixed(3)}" aria-hidden="true"></i>` : ''}
      </div>
    </div>`}
    <footer class="cb-print-foot"><span>مقترح = إطار متقطع · ◆ مَعلَم · الخط الذهبي = اليوم</span><span>منظومة · الإصدار ${esc(APP.version)}</span></footer>
    <div class="cb-card" id="cb-card" role="tooltip" hidden></div>`;

  /* ─── الفلترة ─── */
  bindFilterBar(root, f, (nf) => nav(nf), {
    id: 'cboard', state: page, noun: 'work', count: view.shown, total: board.total,
    search: { placeholder: 'ابحث باسم العمل…' },
    groups: [
      { key: 'bl', label: 'المسار', options: BOARD_LANES.map(l => ({ value: l.key, label: l.name, count: board.lanes.find(x => x.key === l.key)?.rows.length ?? 0 })) },
      { key: 'bk', label: 'نوع المرحلة', options: KIND_KEYS.filter(k => k !== 'none' || kc.none || s.kinds.includes('none')).map(k => ({ value: k, label: KMETA(k).label, dot: `var(${KMETA(k).token})`, count: kc[k] || 0 })) },
      { key: 'bs', label: 'الاعتماد', options: BOARD_STATES.map(x => ({ value: x.key, label: x.label })) },
      { key: 'bh', label: 'الصحة', options: BOARD_HEALTH.map(x => ({ value: x.key, label: x.label })) }
    ],
    onChange: (stt) => { page = stt; }
  });

  /* تحمل حاوية اللوحة data-zoom للتنسيق أيضاً. تغيير المقياس من الزرين فقط. */
  root.querySelectorAll('.cb-ctl button[data-zoom]').forEach(b => b.addEventListener('click', () => go({ zoom: b.dataset.zoom })));
  root.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => go({ zoom: 'quarter', q: Number(b.dataset.q) })));
  root.querySelector('[data-cb-reset]')?.addEventListener('click', () => { page = { q: '', sets: {}, flags: {} }; go({}); });
  root.querySelectorAll('[data-kind-toggle]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.kindToggle;
    const shown = s.kinds.length ? new Set(s.kinds) : new Set(KIND_KEYS.filter(x => kc[x]));
    shown.has(k) ? shown.delete(k) : shown.add(k);
    const all = KIND_KEYS.filter(x => kc[x]);
    const next = shown.size === 0 || all.every(x => shown.has(x)) ? [] : [...shown];
    page = { ...page, sets: { ...page.sets, bk: next } };
    go({});
  }));
  root.querySelectorAll('[data-fold]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.fold; folded.has(k) ? folded.delete(k) : folded.add(k); saveFold(folded);
    renderCouncilBoard(root, store, router, params);
    root.querySelector(`[data-fold="${CSS.escape(k)}"]`)?.focus();
  }));

  /* ─── البطاقة ─── */
  const card = root.querySelector('#cb-card');
  const rowById = new Map(view.lanes.flatMap(l => l.rows).map(r => [r.id, r]));
  root.querySelectorAll('[data-assign-lane]').forEach(btn => btn.addEventListener('click', async () => {
    const row = rowById.get(btn.dataset.assignLane);
    if (!row || !isOwner || !store.canWrite) return;
    const [{ openForm }, { toastSuccess }] = await Promise.all([import('../components/modal.js'), import('../components/toast.js')]);
    openForm({ title: 'تحديد مسار المجلس', confirmLabel: 'حفظ المسار',
      intro: `<p>${esc(nm(row.name))}</p><p class="muted">يتغير التصنيف فقط. تبقى ملكية العمل ومحفظته وحالة اعتماده كما هي.</p>`,
      fields: [{ name: 'lane', label: 'المسار', type: 'select', required: true,
        options: [{ value: '', label: 'اختر المسار' }, ...LANES.map(l => ({ value: l.key, label: l.name }))] }],
      confirm: async ({ lane }) => {
        const current = planningScope(store, params).state[row.table].find(r => String(r.id) === row.id);
        if (!current || current.plan_lane !== row.lane || !isPlanLane(lane)) throw new Error('تغيّر العمل أو مساره. أعد فتح اللوحة.');
        const saved = await store.actUpdate(row.table, row.id, { plan_lane: lane }, 'تحديد مسار المجلس');
        if (saved?.plan_lane !== lane) throw new Error('تعذّر التحقق من حفظ المسار.');
        toastSuccess('حُفظ مسار العمل');
        return true;
      } });
  }));
  const cardHtml = (el) => {
    const r = rowById.get(el.dataset.row); if (!r) return '';
    if (el.dataset.card === 'ms') {
      const m = r.milestones.find(x => x.id === el.dataset.id); if (!m) return '';
      return `<b class="cc-h">◆ ${esc(m.label || 'مَعلَم')}</b><span class="cc-w">${esc(nm(r.name))}</span>
        <span class="cc-d">${esc(dualDate(m.date))}</span>
        <span class="cc-s">${m.done ? '✓ تحقّق' : 'لم يتحقق بعد'}${m.state === 'proposed' ? ' · مقترح' : ''}</span>
        ${(() => { const mi = msInfo.get(m.id); const t = slipText(mi); return t ? `<span class="cc-slip${mi.tone === 'red' || mi.late ? ' red' : ''}" data-cb-slip>${esc(t)}${mi.base ? ` · في الخط ${esc(dualDate(mi.base))}` : ''}</span>` : ''; })()}`;
    }
    const p = r.phases.find(x => x.id === el.dataset.id); if (!p) return '';
    return `<b class="cc-h"><i class="cc-k" style="--phc:var(${p.kind ? PHASE_KINDS[p.kind].token : '--ink-4'})"></i>${esc(p.kindLabel)}${p.name && p.name !== p.kindLabel ? ` · ${esc(nm(p.name))}` : ''}</b>
      <span class="cc-w">${esc(nm(r.name))}</span>
      <span class="cc-d">${esc(dualDate(p.start))}</span><span class="cc-d">← ${esc(dualDate(p.end))}</span>
      <span class="cc-p"><i style="width:${p.progress}%"></i></span>
      <span class="cc-s tnum">${p.progress}% · ${esc(PHASE_STATUSES[p.status]?.label_ar || p.status)}${p.state === 'proposed' ? ' · مقترح للنقاش' : ''}</span>`;
  };
  let pinned = null, anchor = null;
  const place = (el) => {
    const b = el.getBoundingClientRect(), c = card.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let x = b.left + b.width / 2 - c.width / 2; x = Math.max(8, Math.min(vw - c.width - 8, x));
    let y = b.top - c.height - 10; if (y < 8) y = b.bottom + 10;
    card.style.left = x + 'px'; card.style.top = y + 'px';
  };
  const show = (el) => {
    if (!card) return;
    const h = cardHtml(el); if (!h) return;
    card.innerHTML = h; card.hidden = false; anchor = el;
    place(el);
    el.setAttribute('aria-describedby', 'cb-card');
  };
  const hide = () => { if (card) { card.hidden = true; } pinned = null; anchor = null; root.querySelectorAll('[aria-describedby="cb-card"]').forEach(x => x.removeAttribute('aria-describedby')); };
  const gridEl = root.querySelector('.cb-grid');
  if (gridEl) {
    gridEl.addEventListener('mouseover', (e) => { const t = e.target.closest('[data-card]'); if (t && !pinned) show(t); });
    gridEl.addEventListener('mouseout', (e) => { const t = e.target.closest('[data-card]'); if (t && !pinned && !t.contains(e.relatedTarget)) hide(); });
    gridEl.addEventListener('focusin', (e) => { const t = e.target.closest('[data-card]'); if (t) show(t); });
    gridEl.addEventListener('focusout', (e) => { if (e.target.closest('[data-card]') && !pinned) hide(); });
    gridEl.addEventListener('click', (e) => {
      const t = e.target.closest('[data-card]'); if (!t) return;
      if (pinned === t) { hide(); return; }
      pinned = null; show(t); pinned = t;
    });
    /* الأسهم: يمين/يسار بين أشرطة الصف بترتيب الزمن (الاتجاه من اليمين)، أعلى/أسفل إلى أقرب شريط في الصف المجاور */
    gridEl.addEventListener('keydown', (e) => {
      const t = e.target.closest('[data-nav]');
      if (e.key === 'Escape') { hide(); return; }
      if (!t || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      const rowEl = t.closest('.cb-row');
      const items = (r) => [...r.querySelectorAll('[data-nav]')].sort((a, b) => parseFloat(a.style.insetInlineStart) - parseFloat(b.style.insetInlineStart));
      const own = items(rowEl), i = own.indexOf(t);
      let next = null;
      const rtl = getComputedStyle(gridEl).direction === 'rtl';
      if (e.key === 'Home') next = own[0];
      else if (e.key === 'End') next = own[own.length - 1];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') next = own[i + ((e.key === 'ArrowLeft') === rtl ? 1 : -1)];
      else {
        const rows = [...gridEl.querySelectorAll('.cb-row')].filter(r => r.querySelector('[data-nav]'));
        const ri = rows.indexOf(rowEl), to = rows[ri + (e.key === 'ArrowDown' ? 1 : -1)];
        if (to) { const at = parseFloat(t.style.insetInlineStart); next = items(to).reduce((best, x) => !best || Math.abs(parseFloat(x.style.insetInlineStart) - at) < Math.abs(parseFloat(best.style.insetInlineStart) - at) ? x : best, null); }
      }
      if (next) { e.preventDefault(); next.focus(); }
    });
  }
  const onDoc = (e) => { if (pinned && !e.target.closest('[data-card], #cb-card')) hide(); };
  document.addEventListener('click', onDoc);
  /* التمرير (ومنه تمرير التركيز إلى الشريط) يحرّك البطاقة مع شريطها، ويخفيها إن خرج من الشاشة */
  const onScroll = () => {
    if (!card || card.hidden || !anchor) return;
    if (!anchor.isConnected) return hide();
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return hide();
    place(anchor);
  };
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  /* عند تبديل الفلاتر قد تُرسم اللوحة الجديدة أثناء hashchange نفسه.
     يزيل كل رسم مستمعاته وحدها حتى لا يُعطّل إغلاق البطاقة في الرسم التالي. */
  const dispose = () => {
    document.removeEventListener('click', onDoc);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('hashchange', dispose);
    if (cleanup === dispose) cleanup = null;
  };
  cleanup = dispose;
  window.addEventListener('hashchange', dispose, { once: true });

  /* ─── السحب بين الأرباع على الجوال ─── */
  /* ─── نسخة المجلس: طباعة 16:9 وتصدير CSV ─── */
  root.querySelector('[data-cb-csv]')?.addEventListener('click', () => {
    const csv = boardCsv(view, { hijriOf: (d) => hijri(d), stamp: stampOf(dualDate(today)) });
    downloadFile(boardCsvName(s.year, today), csvBlob(csv), { adapter: store.adapter, what: 'council_board' });
  });
  root.querySelector('[data-cb-print]')?.addEventListener('click', () => {
    noteExport(store.adapter, 'council_board', 'print');
    if (printing) return printBoard(root);
    /* ربع أو مسار مطويّ: تُرسم نسخة السنة كاملة للطباعة ثم تعود الصفحة كما كانت */
    renderCouncilBoard(root, store, router, { ...params, __print: 1 });
    printBoard(root, () => { const y = window.scrollY; renderCouncilBoard(root, store, router, params); window.scrollTo(0, y); root.querySelector('[data-cb-print]')?.focus(); });
  });

  /* ─── S6: اعتماد الخطة — النطاق والسبب ← المعاينة ← «معتمد» ← خط أساس من لقطة ← «تراجع» ─── */
  /* S4: من بطاقة «خطة السنة بانتظار الاعتماد»: ما يُفعل أمام العين، مرة واحدة (يُزال ap من الرابط) */
  if (params.ap === '1') {
    try { history.replaceState(history.state, '', location.hash.replace(/([?&])ap=1(&|$)/, (_, a, b) => (b ? a : ''))); } catch { /* بلا تاريخ */ }
    const at = canApprove ? '.cb-hero' : '.cb-wait';
    requestAnimationFrame(() => setTimeout(() => {
      const el = document.querySelector(at), top = document.querySelector('.app-header');
      if (!el) return;
      const fixed = top && ['sticky', 'fixed'].includes(getComputedStyle(top).position) ? top.getBoundingClientRect().height : 0;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - fixed - 12), behavior: 'instant' });
    }, 60));
  }
  root.querySelector('[data-cb-approve]')?.addEventListener('click', () => approvePlan(root, store, router, params, approveIds, s.year, store.full));

  const wrap = root.querySelector('.cb-wrap');
  if (wrap && s.zoom === 'quarter') {
    let x0 = null, y0 = null;
    wrap.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    wrap.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
      const q = s.q + (dx > 0 ? 1 : -1);   /* RTL: السحب يميناً يكشف ما بعده */
      if (q >= 1 && q <= 4) go({ zoom: 'quarter', q });
    }, { passive: true });
  }
}

/* الطباعة على صفحة 16:9: يُقاس المحتوى بمقاس الصفحة ثم يُصغَّر ليتسع؛ تحت 60% تنقسم الصفحات بالمسارات */
function approvableIds(store, view) {
  const current = scopedState(store, [store.councilId]);
  const mine = new Set(['products', 'initiatives', 'projects'].flatMap(t => (current[t] || []).map(r => String(r.id))));
  return view.lanes.flatMap(l => l.rows.map(r => r.id)).filter(id => mine.has(String(id)));
}

/* المعاينة تسمّي أول 40 مرحلة، ثم تقول كم بقي مما سيُعتمد معها */
const PREVIEW_MAX = 40;
const moreText = (rest) => { const ms = rest.filter(p => p.is_milestone).length;
  return 'ومعها أيضاً ' + [rest.length - ms ? count(rest.length - ms, 'phase') : '', ms ? count(ms, 'milestone') : ''].filter(Boolean).join(' و'); };
async function approvePlan(root, store, router, params, ids, year, full) {
  const [{ openForm }, { confirmDiff }, toast, { offerUndo }] = await Promise.all([import('../components/modal.js'),
    import('../components/impact-dialog.js'), import('../components/toast.js'), import('../components/undo.js')]);
  const lanes = LANES.filter(l => !approvalPlan(full, { lane: l.key, itemIds: ids, year }).empty);
  const all = approvalPlan(full, { itemIds: ids, year });
  /* المجلس الذي تُعتمد خطته يُسمّى في النموذج والمعاينة */
  const cn = (full.councils || []).find(c => String(c.id) === String(store.councilId)), org = orgBeside(full, cn);
  const who = nm(cn?.name_ar || cn?.name || '') + (org ? ` — ${org}` : '');
  openForm({ title: `اعتماد خطة ${year}`, confirmLabel: 'معاينة الأثر…',
    intro: `<p><b data-cb-who>${esc(who)}</b></p><p class="muted">«مقترح» يصير «معتمداً»، ثم تُلتقط لقطة للمجلس وتُعتمد خط أساس يُقاس عليه انزياح المعالم. ${esc(approvalSummary(all))}</p>`,
    fields: [
      { name: 'scope', label: 'النطاق', type: 'select', value: APPROVE_SCOPE_ALL,
        options: [{ value: APPROVE_SCOPE_ALL, label: 'الخطة كاملة' }, ...lanes.map(l => ({ value: l.key, label: l.name }))] },
      { name: 'reason', label: 'السبب', type: 'textarea', required: true, placeholder: 'مثلاً: اعتمدها المجلس في اجتماع …' }],
    confirm: (d) => { setTimeout(() => run(d.scope || APPROVE_SCOPE_ALL, String(d.reason || '').trim()), 60); return true; } });

  async function run(lane, reason) {
    if (reason.length < 3) { toast.toastError('اكتب سبب الاعتماد'); return; }
    const plan = approvalPlan(full, { lane, itemIds: ids, year });
    const laneLabel = lane === APPROVE_SCOPE_ALL ? null : LANES.find(l => l.key === lane)?.name;
    const ok = await confirmDiff({ title: `أثر اعتماد ${laneLabel ? '«' + laneLabel + '»' : 'الخطة كاملة'}`, head: who, summary: approvalSummary(plan), confirmLabel: 'اعتمد',
      items: [...plan.items.map(r => ({ head: r.name || r.name_ar || r.id, plus: ['معتمد'], minus: ['مقترح'] })),
        ...plan.phases.slice(0, PREVIEW_MAX).map(p => ({ head: `${p.is_milestone ? '◆ ' : ''}${p.name_ar || p.name || p.id}`, plus: ['معتمد'], minus: ['مقترح'] })),
        ...(plan.phases.length > PREVIEW_MAX ? [{ head: moreText(plan.phases.slice(PREVIEW_MAX)) }] : [])],
      note: `بعدها: لقطة «${approvalSnapName(year, laneLabel)}» تُعتمد خط أساس للمجلس. «تراجع» يعيد «مقترح»، وتبقى اللقطة في السجل.` });
    if (!ok) return;
    const ops = approvalOps(plan), done = [];
    try { await inOneOp(store, async (s) => { for (const o of ops) { await s.actUpdate(o.table, o.id, o.patch); done.push(o); } }); }
    catch (e) { toast.toastError('توقّف الاعتماد: ' + (e?.message || e)); }
    const complete = done.length === ops.length;   /* لا خط أساس لخطة نصف معتمدة */
    try { await store.logAudit?.({ action: 'plan_approve', entity_type: 'wb_items', entity_id: lane, summary_ar: `اعتماد ${laneLabel || 'الخطة كاملة'} ${year}: ${approvalSummary(plan)} (السبب: ${reason})` }); } catch { /* اختياري */ }
    /* خط الأساس: لقطة المجلس ← اقتراح «قرار مجلس» ← اعتماد. فشله لا يُلغي الاعتماد ويُبلَّغ */
    let bl = '';
    const ad = store.adapter || {};
    if (!complete && done.length) bl = '؛ لم يُلتقط خط أساس لأن الاعتماد لم يكتمل';
    if (complete && done.length && typeof ad.captureSnapshot === 'function') {
      try {
        const snap = await ad.captureSnapshot('council', store.councilId, approvalSnapName(year, laneLabel), reason);
        if (snap?.queued) bl = '؛ اللقطة في الطابور حتى يعود الاتصال، فاعتمدها خطاً من «اللقطات»';
        else if (snap?.id) {
          import('../health-seal.js').then(m => m.sealSnapshot(store, snap.id)).catch(() => {});
          const pr = await ad.proposeBaseline(snap.id, 'council_decision', reason);
          await ad.approveBaseline(pr.id);
          bl = ` وخط أساس جديد BL${pr.seq}`;
          await store.loadCmp?.().catch(() => {});
        }
      } catch (e) { bl = `؛ تعذّر خط الأساس: ${e?.message || e}`; }
    }
    if (root.isConnected) renderCouncilBoard(root, store, router, params);
    if (!done.length) return;
    offerUndo(`اعتُمد ${count(done.length, ['بند', 'بندان', 'بنود', 'بنداً'])}${bl}`, async () => {
      let n = 0;
      try { await inOneOp(store, async (s) => { checkUnified(s.full, approvalUndo(done)); for (const u of approvalUndo(done)) { await s.actUpdate(u.table, u.id, u.patch); n++; } }); }
      catch (e) { toast.toastError(`تراجع جزئي: أُعيد ${n} من ${done.length} — ${e?.message || e}`); return; }
      toast.toastSuccess('تم التراجع: عاد «مقترح» (اللقطة باقية في السجل)');
    }, () => { if (root.isConnected) renderCouncilBoard(root, store, router, params); });
  }
}

/* 16:9 = 338.67×190.5mm (13.33×7.5in)، وتُطرح الهوامش في PRINT_PAGE */
export const PAGE_CSS = '@page{size:338.67mm 190.5mm;margin:7mm}';

function printBoard(view, after = null) {
  /* Q3: اللوحة في جسم صفحة «الخطة» الموحدة؛ الجذر المطبوع جذر التطبيق (الترويسة مخفية في الطباعة) */
  const root = view.closest?.('#app-root') || view;
  const body = document.body;
  body.classList.add('cb-printing');
  root.classList.add('cb-print-root');
  /* الارتفاع الكامل لما يُطبع (الجذر بحواشيه) لا مجموع الأجزاء، مع هامش أمان للتقريب */
  const h = Math.ceil(root.getBoundingClientRect().height) + 32;
  const { scale, multi } = printScale(h);
  root.style.setProperty('--cb-ps', String(scale));
  root.classList.toggle('cb-print-multi', multi);
  const page = document.createElement('style');
  page.id = 'cb-page-style';
  page.textContent = PAGE_CSS;
  document.head.appendChild(page);
  let done = false;
  let finish = () => {
    if (done) return; done = true;
    body.classList.remove('cb-printing'); root.classList.remove('cb-print-root', 'cb-print-multi'); root.style.removeProperty('--cb-ps'); page.remove();
    window.removeEventListener('afterprint', onAfter);
    after?.();
  };
  const onAfter = () => finish();
  window.addEventListener('afterprint', onAfter);
  /* لا إنهاء فوري: print() لا يحجب في بعض المتصفحات (iOS Safari وFirefox Android) فيُطبع العرض المستعاد.
     ننتظر afterprint، أو خروج الوسيط من print، ومهلة احتياطية طويلة لمن لا يطلق أيهما */
  const mq = window.matchMedia?.('print');
  const onMq = (e) => { if (!e.matches) finish(); };
  mq?.addEventListener?.('change', onMq);
  const t = setTimeout(finish, 60000);
  const _finish = finish;
  finish = () => { clearTimeout(t); mq?.removeEventListener?.('change', onMq); _finish(); };
  window.print();
}

/* Q3: مبدّل العرض صار في ترويسة «الخطة» الموحدة (components/plan-head.js)؛ يبقى للتوافق بروابط pv */
export function modeSwitch(mode, year = 2027, f = {}) {
  const scope = attr(new URLSearchParams(planParams(f)).toString());
  return `<div class="sx-tabs cb-mode" role="group" aria-label="طريقة العرض">
    <a class="sx-tab${mode === 'gantt' ? ' on' : ''}" href="#roadmap?pv=gantt&amp;year=${year}&amp;${scope}"${mode === 'gantt' ? ' aria-current="page"' : ''}>🗓 الجانت</a>
    <a class="sx-tab${mode === 'board' ? ' on' : ''}" href="#roadmap?pv=board&amp;year=${year}&amp;${scope}"${mode === 'board' ? ' aria-current="page"' : ''}>🏛 لوحة المجلس</a>
  </div>`;
}
