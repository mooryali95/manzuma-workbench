/**
 * views/orbit.js (v6.3)
 * المدار: قرص واحد يجيب عن ثلاثة أسئلة — أين نقف؟ أين يتكدّس العمل؟ ماذا ينتظر قراري؟
 * الشكل نفسه في كل مستوى (Value ← المجلس ← المحفظة)، والحساب كله في orbit-model.js
 *
 * هندسة القرص (من المركز للخارج):
 *   المركز (القرارات) · منطقة الانتظار · خمس حلقات للمحطات · طوق الحِمل
 */

import { nameText as nm, TOP_NAME, TOP_SAY } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity, flattenGroups } from '../entity-group-model.js';   /* S3 */
import { entityGroupsHtml, atTopLevel } from '../components/entity-groups.js';
import { ORBIT, applyStages } from '../orbit-config.js';
import { verdictFn } from '../health-model.js';   /* L1: الحكم الموحّد */
import { isLate, buildOrbit, flowSentence, planBand, nextSteps, daysAr, planSignals, isLateAndDecision, arcPath, polar, sectorAngles, trimText } from '../orbit-model.js';
import { escapeText, escapeAttr } from '../utils.js';
import { parseFilters, parseScoped, serializeFilters, rawMatcher, filterBarHtml, bindFilterBar, activeCount as scopeActive } from '../filters.js';
let curF = parseFilters({});   /* v6.13: الفلتر الحالي يرافق كل تنقل داخل المدار */
let filtersOpen = false;      /* v6.25: الجوال: لوحة الفلاتر مطوية حتى تُطلب أو يُفعّل فلتر */
const fqs = () => { const q = new URLSearchParams(serializeFilters(curF)).toString(); return q ? '&' + q : ''; };
import { toastSuccess, toastError } from '../components/toast.js';
import { openInPlanner, createPlanFor, pendingPlanFor } from '../components/planner-view.js';
import { followUp, historyOf, dueAr, minutesText, clearsPendingDecision } from '../decisions-model.js';
import { decideFormHtml, bindDecideForm, historyHtml, actionRowHtml, bindDoneToggles } from '../components/decisions-ui.js';
import { openMeeting } from '../components/meeting-mode.js';
import { miCached } from '../mi-actions.js';
import { latestForCouncil } from '../mi-model.js';
import { openBrief } from '../components/brief.js';
import { orbitPredicate, getFilter, syncFilter, saveFilter, pageFilterParams, activeCount as fpActive } from '../filter-model.js';
import { dualDate, riyadhToday } from '../dates.js';
import { count, verb } from '../ar.js';
import { softFail } from '../soft-fail.js';
import { viewAccess } from '../components/cockpit.js';
import { scopeKpis, scopeVerdict, verdictLine, namedOrbit, orbitKeep } from '../components/scope-kpis.js';   /* T1 */
import { basisNote, decisionRow } from '../kpi-model.js';
import { nameAtLevel, applyLevel, levelName } from '../level-model.js';
import { isTagged } from '../context-model.js';
import { basisChip, glossaryHtml } from '../components/kpi-glossary.js';
import { isDone as isDoneWork } from '../health-model.js';
import { delayOfWork, DELAY } from '../metrics.js';
import { inOneOp } from '../one-op.js';
import { ownerIn, ownerOptions, ownerPatch } from '../responsible.js';
import { sharingOn } from '../task-core.js';
import { councilFollowed } from '../council-follow-model.js';
import { nextMeeting } from '../council-card-model.js';

/* الأبعاد (وحدات SVG، المركز عند 0,0) */
const G = { center: 46, waitIn: 54, waitOut: 92, ringIn: 100, ringW: 34, loadIn: 276, loadW: 9, labelR: 304 };
const RING_OUT = 270;   /* ثابت: عرض الحلقة يتكيّف مع عدد المحطات */
const DOT_R = { 1: 5, 2: 7, 3: 9.5 };
const narrow = () => !!window.matchMedia?.('(max-width:760px)').matches;
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let isolated = null;   /* القطاع المعزول (يبقى عبر إعادة الرسم في نفس المستوى) */
let lastLevelKey = '';
const obFilter = getFilter('orbit');
let legendOpen = false;
let openedItemHash = '';   /* v6.55: آخر رابط فُتحت بطاقته (?i=) */
const canClassify = (store) => store.canWrite || store.isProposer;   /* v6.14: الفلاتر تبقى عبر المستويات خلال الجلسة */

export function renderOrbit(root, store, router, params = {}) {
  const isOwner = !store.auth || store.auth.isOwner;
  applyStages(store.full?.orbit_stages);
  G.ringW = (RING_OUT - G.ringIn) / ORBIT.stages.length;
  /* v6.61: بلا ?c يُؤخذ المجلس من النطاق (f_c أو المحفوظ) كي يتّسق المدار مع اللوحة */
  const sf = params.c ? null : parseScoped(params);
  /* مستوى البراند يبقى براند ولو سكنت أعماله مجلساً واحداً: مجلسه المشتق ليس اختياراً، فلا تُعنون الصفحة باسمه */
  const sc = sf?._cFromO && sf.b.length === 1 ? null : sf?.c;
  const level = resolveLevel(store, sc && sc.length === 1 ? { ...params, c: sc[0] } : params);
  const BL = level.type === 'all' && sf?.b.length === 1 && sf.o.length < 2 ? applyLevel(store.full, { orgId: sf.o[0] || null, brandId: sf.b[0] }) : null;
  if (BL?.brandId) level.councilIds = BL.councils.map(c => String(c.id));   /* قطاعات البراند: مجالسه وحدها */
  /* v6.61: لا يغيّر المدار المجلس العام؛ app.js يزامنه من الرابط عبر deriveScope */
  const levelKey = JSON.stringify(level);
  if (levelKey !== lastLevelKey) { isolated = null; lastLevelKey = levelKey; }

  /* v6.13 نطاق (المجلس/المحفظة/الجهة من الرابط) + v6.14 فلاتر المدار، بمعنى «و» */
  curF = parseScoped(params);   /* v6.54: النطاق يرافقك من الشجرة والمصفوفة */
  store.includeArchived = !!curF.arch;   /* v6.64: «يشمل المؤرشف» */
  curF.q = '';   /* v6.25: بحث واحد في المدار (لوحة الفلاتر)، فلا يبقى بحث خفي من رابط قديم */
  if (level.type !== 'all') {   /* المستوى يحدد المجلس: النطاق المحفوظ يُقصر عليه (محفظة من مجلس آخر لا تُفرغ المدار) */
    const pfs = new Set(store.scopeFor(level.councilId).portfolios.map(p => String(p.id)));
    curF = { ...curF, c: [String(level.councilId)], pf: curF.pf.filter(id => pfs.has(String(id))) };
  }
  syncFilter('orbit');
  delete obFilter.sets?.brand;   /* v6.54: البراند صار ضمن النطاق الموحّد */
  const obFields = level.type === 'portfolio' ? ['b', 'e'] : level.type === 'council' ? ['pf', 'b', 'e'] : ['c', 'pf', 'b', 'e'];
  /* المستوى يحدد المجلس/المحفظة؛ نطاق غير ظاهر هنا يُحفظ ولا يُطبَّق */
  const effF = { ...curF, k: [], s: [], ...Object.fromEntries(['c', 'pf', 'b', 'e'].filter(k => !obFields.includes(k)).map(k => [k, []])) };
  const scope = rawMatcher(store, effF);
  /* P1a: الكيان والبراند هما المستوى (مجالس f_o المشتقة ليست فلتراً أضيق منه)، فلا يُسمّى «النطاق المختار» */
  const narrower = obFields.some(k => effF[k]?.length && !(k === 'c' && curF._cFromO) && !(k === 'b' && curF.b.length === 1 && curF.o.length < 2)) || curF.o.length > 1;
  const scopePred = orbitKeep(scope);   /* P1a: ومعه فترة شريط السياق ووسومه، كالحكم أعلى الصفحة */
  const vo = { verdictOf: verdictFn(store) };   /* L1 */
  const all = namedOrbit(buildOrbit(store, level, Date.now(), scopePred, vo));
  const pred0 = orbitPredicate(obFilter, { ownerOf: ownerIn(store) });
  const pred = pred0 ? (scopePred ? (i) => scopePred(i) && pred0(i) : pred0) : null;
  const m = pred ? namedOrbit(buildOrbit(store, level, Date.now(), pred, vo)) : all;
  /* S3 (R2): في «Value» قطاعات المجالس بترتيب الكيان ثم نوع المجلس، والقوائم تحت كياناتها */
  const egTop = level.type === 'all' && atTopLevel(store);
  if (egTop) for (const mm of new Set([m, all])) mm.sectors = flattenGroups(groupByEntity(mm.sectors, sc => sc.id, store.full, { kindType: 'council' }));
  const egList = (items, mode, none) => !items.length ? none
    : egTop ? entityGroupsHtml(groupByEntity(items, i => i.council?.id, store.full, { kindType: null }), (arr) => arr.map(i => rowHtml(i, mode, level, ownerIn(store)(i.raw))).join(''), { isOwner, orgTag: 'h4', showKinds: false })
    : items.map(i => rowHtml(i, mode, level, ownerIn(store)(i.raw))).join('');
  /* T1: «قرارات معلّقة» بتعريف kpi-model الواحد على مستوى الكل بلا فلاتر العناصر؛ القائمة هنا أعمال المدار الحية منها */
  const LK = level.type === 'all' ? scopeKpis(store, params) : null;
  const obDec = m.decisions.filter(i => !isDoneWork(i.raw));
  const title = BL?.brandId ? 'المدار · ' + levelName(store.full, BL) : levelTitle(store, level);
  /* P1a: الحكم من execVerdict: المستوى كالملخص، والمجلس والمحفظة من العدّاد الواحد بفلتر النطاق (الجهة والبراند) نفسه */
  const access = viewAccess(store);
  const V = LK && !narrower ? LK.verdict : scopeVerdict(store, level.type === 'all' ? store.councils.map(c => c.id) : [level.councilId],
    { pfId: level.portfolioId || null, access, keep: scope, name: level.type === 'all' ? (narrower ? 'النطاق المختار' : TOP_SAY)
      : nameAtLevel(store.full, { orgId: curF.o.length === 1 ? curF.o[0] : null, brandId: curF.b.length === 1 ? curF.b[0] : null }, title)
        + ((effF.e.length || effF.pf.length || effF.b.length > 1) && !isTagged() ? ' (ضمن الفلتر)' : '') });   /* اسم المجلس وحده لا يحمل حكم بعض أعماله */
  /* P1a: القرارات بتعريف kpi-model في كل مستوى (منها المنتجات)؛ وبلا «المحافظ» لا حكم من أعمال محجوبة، وتبقى أرقام المدار وحركته */
  const lvDec = LK && !narrower ? LK : null;
  const decN = pred0 || V.hidden ? m.decisions.length : lvDec ? lvDec.pendingDecisions : V.decisions;
  /* الرقم يفتح قائمته كاملة: أعمال المدار، ثم ما لا يظهر فيه (المنتجات) والخطة بانتظار الاعتماد */
  const inDial = new Set(obDec.map(i => String(i.id)));
  const decMore = pred0 || V.hidden ? [] : (lvDec ? lvDec.m.decisions.rows : V.decisionWorks.map(decisionRow)).filter(r => !inDial.has(String(r.id)));
  const planDec = !pred0 && !V.hidden && lvDec?.decisionParts.plans ? lvDec.m.decisions.planHref || '#roadmap?view=board' : '';
  /* v6.7: متابعة تكليفات القرارات في هذا المستوى */
  const fu = store.decisionsEnabled ? followUp(store.decisions, m.items.map(i => i.id)) : null;
  const itemById = new Map(m.items.map(i => [i.id, i]));
  const fuVerdict = !fu?.overdue ? '' : fu.overdue === 1 ? ' تكليف واحد متأخر عن موعده.' : fu.overdue === 2 ? ' تكليفان متأخران عن موعدهما.' : ` ${fu.overdue} ${fu.overdue > 10 ? 'تكليفاً متأخراً' : 'تكليفات متأخرة'} عن موعدها.`;

  const fActive = scopeActive(effF) + fpActive(obFilter);
  root.innerHTML = `
    <section class="ob">
      <header class="ob-head">
        <div class="ob-title-row">
          <h2 class="ob-title">${escapeText(title.startsWith('المدار') ? nm(title) : 'المدار · ' + nm(title))}</h2>
          <span class="ob-actions">
          ${level.type !== 'all' && store.councils.length > 1 ? `<a class="btn ghost sm" href="#orbit${fqs().replace('&', '?')}">كل المدار</a>` : ''}
          ${level.type === 'council' ? `<a class="btn ghost sm" href="#council?id=${encodeURIComponent(level.councilId)}" data-council-page-link>صفحة المجلس ←</a>` : ''}
          ${m.items.length ? '<button class="btn sm primary" id="ob-meeting">▶ وضع الاجتماع</button>' : ''}
          ${all.items.length ? '<button class="btn sm" id="ob-brief">📋 الموجز الأسبوعي</button>' : ''}
          ${isOwner && store.full?.orbit_stages && store.adapter.saveOrbitStages
            ? '<button class="btn sm" id="ob-stages">⚙ إدارة المحطات</button>' : ''}
          </span>
        </div>
        <p class="ob-verdict" role="status">${pred ? '<span class="ob-filtered">حركة المحطات حسب الفلاتر</span> ' : ''}${V.hidden ? `<small class="vd-flow">${escapeText([flowSentence(m, isOwner), fuVerdict.trim()].filter(Boolean).join(' '))}</small>` : verdictLine(V, [flowSentence(m, isOwner), fuVerdict.trim()].filter(Boolean).join(' '))}</p>
      </header>
      <button class="btn ob-ftoggle${fActive ? ' on' : ''}" id="ob-ftoggle" aria-expanded="${filtersOpen || fActive ? 'true' : 'false'}" aria-controls="ob-fwrap">⚲ الفلاتر${fActive ? ` <b class="tnum">${fActive}</b>` : ''}</button>
      <div class="ob-fwrap" id="ob-fwrap" data-open="${filtersOpen || fActive ? '1' : '0'}">
        ${filterBarHtml(store, curF, { fields: obFields, archived: true })}
      </div>
      ${all.items.length ? kpisHtml(all, m, canClassify(store), orbitNote(store, params, all, V), decN) : ''}

      <div class="ob-stage">
        <div class="ob-dial-wrap">
          ${m.items.length || m.sectors.length ? dialSvg(m, isOwner) : emptyHtml()}
        </div>
        <details class="ob-legend" aria-label="مفتاح القراءة"${legendOpen ? ' open' : ''}>
          <summary>مفتاح القراءة</summary>
          ${legendHtml(m)}
        </details>
      </div>

      <div class="ob-lists">
        <section class="ob-list" id="ob-decisions">
          <h3>${isOwner ? 'قرارات معلّقة' : `قرارات معلّقة على <bdi>${TOP_NAME}</bdi>`} <span class="ob-count tnum" data-one-decisions="${decN}">${decN}</span></h3>
          ${egList(obDec, 'decision', decMore.length || planDec ? '' : '<p class="ob-none">لا قرارات معلّقة ✓</p>')}
          ${decMore.map(moreDecHtml).join('')}${planDec ? `<a class="ob-row" href="${escapeAttr(planDec)}" data-ob-dec="plan"><span class="ob-row-name">خطة السنة</span><span class="ob-row-q">بانتظار الاعتماد</span></a>` : ''}
        </section>
        <section class="ob-list">
          <h3>الأطول وقوفاً</h3>
          ${egList(m.longest, 'days', '<p class="ob-none">لا أعمال مفتوحة</p>')}
        </section>
        ${fu ? `<section class="ob-list" id="ob-actions">
          <h3>تكليفات قيد المتابعة <span class="ob-count tnum${fu.overdue ? ' warn' : ''}">${fu.open.length}</span></h3>
          ${fu.open.length ? fu.open.slice(0, 8).map(a => {
              const it = itemById.get(String(a.item_id));
              const where = level.type === 'all' ? nm(it?.council?.name_ar) : (it?.portfolio?.name_ar || '');
              return actionRowHtml(a, it?.name, where, store.canWrite);
            }).join('') + (fu.open.length > 8 ? `<p class="ob-none">و${fu.open.length - 8} أخرى في وضع الاجتماع.</p>` : '')
            : '<p class="ob-none">لا تكليفات مفتوحة ✓</p>'}
        </section>` : ''}
      </div>
    </section>`;

  wire(root, store, router, m, level);
  mountFilters(root, store, router, all, m, level);
  root.querySelector('#ob-brief')?.addEventListener('click', () => openBrief(store, level, title));
  root.querySelector('#ob-ftoggle')?.addEventListener('click', (e) => {
    const w = root.querySelector('#ob-fwrap');
    const open = w.dataset.open !== '1';
    w.dataset.open = open ? '1' : '0';
    e.currentTarget.setAttribute('aria-expanded', String(open));
    filtersOpen = open;
  });
  /* إشارات الخطط تُجلب مرة في الخلفية ثم يُعاد الرسم إن بقي المستخدم في المدار */
  store.loadPlanSignals(planSignals).then(fresh => {
    if (fresh && root.isConnected && root.querySelector('.ob') && location.hash.startsWith('#orbit')) {
      renderOrbit(root, store, router, params);
    }
  });
  const startMeeting = () => {
    /* v6.8.3: التكليفات المفتوحة والمحضر من سجل القرارات، إن كان مفعّلاً */
    const since = new Date(Date.now() - 60000).toISOString();   /* هامش لفرق ساعة الخادم */
    const ids = new Set(m.items.map(i => String(i.id)));
    const nameOf = (id) => m.items.find(i => String(i.id) === String(id))?.name || '';
    const STATE = { overdue: 'متأخر', soon: 'قريب', open: 'مفتوح' };
    const mi = isOwner && level.councilId ? latestForCouncil(miCached(), level.councilId) : null;
    openMeeting(m, {
      title: nm(title), isOwner, verdict: V.hidden ? null : V, lateCount: lateN(m),
      miSummary: mi ? { title: mi.title, when: mi.started_at ? dualDate(mi.started_at) : '', summary: String(mi.summary || mi.summary_preview || '').slice(0, 1200),
        decisions: (mi.decisions || []).slice(0, 8), actions: (mi.actions || []).slice(0, 8) } : null,
      onOpenItem: (it) => openCard(it, store, router, () => renderOrbit(root, store, router, routeParams(level))),
      followUp: store.decisionsEnabled ? () => followUp(store.decisions, ids).open
        .map(a => ({ ...a, itemName: nameOf(a.item_id), stateLabel: a.action_due ? dueAr(a) : STATE[a.state] })) : null,
      followed: level.councilId && store.tasksEnabled && sharingOn(store.full) ? () => councilFollowed(store.full, level.councilId, riyadhToday(), { skip: nextMeeting(store.full, level.councilId, riyadhToday())?.taskId }) : null,
      minutes: store.decisionsEnabled ? () => {
        const made = (store.decisions || []).filter(d => ids.has(String(d.item_id)) && String(d.decided_at || '') >= since);
        const names = new Map(m.items.map(i => [String(i.id), i.name]));
        return { count: made.length, text: minutesText({ title, date: dualDate(new Date()), decisions: made, names }) };
      } : null
    });
  };
  root.querySelector('#ob-meeting')?.addEventListener('click', startMeeting);
  if (params.meet) startMeeting();
  bindDoneToggles(root, store, () => renderOrbit(root, store, router, params));
  root.querySelector('#ob-stages')?.addEventListener('click', () =>
    openStagesEditor(store, () => renderOrbit(root, store, router, routeParams(level))));
  animateIn(root);
  /* v6.55: رابط «اليوم» يحمل i: تُفتح بطاقة القرار مرة واحدة لا مع كل إعادة رسم */
  if (!params.i) openedItemHash = '';
  else if (openedItemHash !== location.hash) {
    openedItemHash = location.hash;
    const it = m.items.find(x => String(x.id) === String(params.i));
    if (it) openCard(it, store, router, () => renderOrbit(root, store, router, routeParams(level)));
  }
}

/* ─── الفلاتر (v6.14؛ وفي v6.54 شريط واحد: النطاق + فلاتر المدار) ─── */
function mountFilters(root, store, router, all, m, level) {
  const nav = (nf) => router.navigate('orbit', { ...routeParams(level, false), ...serializeFilters(nf), ...pageFilterParams(obFilter) });
  if (!all.items.length) { bindFilterBar(root, curF, nav); return; }
  const cnt = (fn) => all.items.filter(fn).length;
  const groups = [
    { key: 'importance', label: 'الأهمية', options: [3, 2, 1].map(v => ({ value: String(v), label: ORBIT.importance[v], count: cnt(i => i.importance === v) })) },
    { key: 'stage', label: 'المحطة', options: ORBIT.stages.map(s => ({ value: s.key, label: s.label, count: cnt(i => i.stage === s.key) })) },
    { key: 'kind', label: 'النوع', options: [
      { value: 'projects', label: 'مشاريع', count: cnt(i => i.tb === 'projects') },
      { value: 'initiatives', label: 'مبادرات', count: cnt(i => i.tb === 'initiatives') }] }
  ];
  if (store.ownersEnabled) {   /* v6.22: المسؤول */
    const owners = [...new Set(all.items.map(i => ownerIn(store)(i.raw)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
    groups.push({ key: 'owner', label: 'المسؤول', options: [
      ...owners.map(o => ({ value: o, label: o, count: cnt(i => ownerIn(store)(i.raw) === o) })),
      { value: '_none', label: 'بلا مسؤول', count: cnt(i => !ownerIn(store)(i.raw)) }] });
  }
  const flags = [
    { key: 'decision', label: 'ينتظر قراراً', tone: 'decision', count: all.decisions.length },
    { key: 'late', label: 'متأخر', tone: 'danger', count: cnt(isLate) },
    { key: 'critical', label: 'مهام حرجة متأخرة', tone: 'danger', count: cnt(i => i.criticalLate > 0) },
    { key: 'estimated', label: 'محطة مقدّرة', count: cnt(i => i.estimated) },
    { key: 'noPlan', label: 'بلا خطة', count: cnt(i => delayOfWork(i) === DELAY.noplan) }   /* T1: كالملخص واللوحة */
  ].filter(f => f.count || obFilter.flags[f.key]);
  bindFilterBar(root, curF, nav, {
    id: 'orbit', state: obFilter, groups, flags,
    search: { placeholder: 'ابحث باسم العمل أو القرار…' },
    count: m.items.length, total: all.items.length, noun: 'work',
    onChange: (st) => { obFilter.q = st.q; obFilter.sets = st.sets; obFilter.flags = st.flags; saveFilter('orbit', obFilter); }
  });
}

/* ─── المستوى من الرابط ─── */
export function resolveLevel(store, p) {
  const councils = store.councils;
  const single = councils.length === 1;
  if (p.pf && p.c) return { type: 'portfolio', councilId: p.c, portfolioId: p.pf };
  if (p.c && councils.some(c => c.id === p.c)) return { type: 'council', councilId: p.c };
  if (single) return { type: 'council', councilId: councils[0].id };
  return { type: 'all' };
}
export function levelTitle(store, lv) {
  if (lv.type === 'all') return 'المدار · كل المسارات';
  const c = store.councils.find(x => x.id === lv.councilId);
  if (lv.type === 'council') return nm(c?.name_ar);
  const pf = store.scopeFor(lv.councilId).portfolios.find(p => String(p.id) === String(lv.portfolioId));
  return pf?.name_ar || '';
}
/* ─── الرسم ─── */
function dialSvg(m, isOwner) {
  /* على الجوال يُصغَّر القرص لنحو نصف حجمه، فتُكبَّر اللافتات كي تبقى مقروءة */
  const LB = narrow() ? { w: 196, h: 44, dy: 8, chars: 13 } : { w: 124, h: 26, dy: 4.5, chars: 18 };
  const n = Math.max(1, m.sectors.length);
  const angles = sectorAngles(m);
  const gap = n > 1 ? 0.025 : 0;
  const neckIdx = m.neck ? ORBIT.stages.findIndex(s => s.key === m.neck.stage) : -1;
  const parts = [];

  /* حلقات المحطات (العنق مظلّل) */
  ORBIT.stages.forEach((st, i) => {
    const r = G.ringIn + G.ringW * i;
    parts.push(`<circle class="ob-ring${i === neckIdx ? ' neck' : ''}" r="${r + G.ringW / 2}" stroke-width="${G.ringW}"/>`);
  });
  /* القطاعات + طوق الحِمل + الأسماء */
  m.sectors.forEach((s, i) => {
    const a1 = angles[i][0] + gap, a2 = angles[i][1] - gap;
    const iso = isolated && isolated !== s.id ? ' dim' : '';
    parts.push(`<path class="ob-sector${iso}" data-sector="${escapeAttr(s.id)}" d="${arcPath(G.waitIn, RING_OUT, a1, a2)}" style="--c:${escapeAttr(s.color)}"/>`);
    const load = Math.min(1, s.open / s.wip);
    const over = s.open > s.wip;
    parts.push(`<path class="ob-load-bg${iso}" d="${arcPath(G.loadIn, G.loadIn + G.loadW, a1, a2)}"/>`);
    if (load > 0) parts.push(`<path class="ob-load${over ? ' over' : ''}${iso}" style="--c:${escapeAttr(s.color)}" d="${arcPath(G.loadIn, G.loadIn + G.loadW, a1, a1 + (a2 - a1) * load)}"><title>${escapeAttr(s.name)}: ${s.open} مفتوحة من حدّ ${s.wip}</title></path>`);
    const mid = (a1 + a2) / 2;
    let [lx, ly] = polar(G.labelR, mid);
    /* اللافتة لا تخرج من حدود القرص (تُقصّ على الجوال حيث هي أعرض) */
    const lim = G.labelR + 30 - LB.w / 2 - 4;
    lx = Math.max(-lim, Math.min(lim, lx));
    parts.push(`<g class="ob-label${iso}${isolated === s.id ? ' on' : ''}" data-isolate="${escapeAttr(s.id)}" tabindex="0" role="button"
      aria-pressed="${isolated === s.id}" aria-label="عزل ${escapeAttr(s.name)}" transform="translate(${lx.toFixed(1)} ${ly.toFixed(1)})">
      <rect x="${-LB.w / 2}" y="${-LB.h / 2}" width="${LB.w}" height="${LB.h}" rx="${LB.h / 2}"/>
      <text text-anchor="middle" dy="${LB.dy}">${escapeText(trim(`${s.icon} ${s.name}`, LB.chars))}${over ? ' ⚠' : ''}</text></g>`);
  });
  /* أسماء المحطات على المحور العلوي */
  ORBIT.stages.forEach((st, i) => {
    const r = G.ringIn + G.ringW * i + G.ringW / 2;
    parts.push(`<text class="ob-stage-name${i === neckIdx ? ' neck' : ''}" x="0" y="${(-r + 4).toFixed(1)}" text-anchor="middle">${escapeText(st.label)}</text>`);
  });
  /* منطقة الانتظار */
  parts.push(`<circle class="ob-wait" r="${(G.waitIn + G.waitOut) / 2}" stroke-width="${G.waitOut - G.waitIn}"/>`);

  /* النقاط */
  const sectorIdx = new Map(m.sectors.map((s, i) => [s.id, i]));
  const cells = new Map();
  for (const it of m.items) {
    const ring = it.decision ? -1 : ORBIT.stages.findIndex(s => s.key === it.stage);
    const k = `${sectorIdx.get(it.sector)}|${ring}`;
    (cells.get(k) || cells.set(k, []).get(k)).push(it);
  }
  for (const [k, full] of cells) {
    const [si, ring] = k.split('|').map(Number);
    const a1 = angles[si][0] + gap * 2, a2 = angles[si][1] - gap * 2;
    const rIn = ring < 0 ? G.waitIn : G.ringIn + G.ringW * ring;
    const rW = ring < 0 ? G.waitOut - G.waitIn : G.ringW;
    full.sort((x, y) => y.importance - x.importance || y.days - x.days);
    /* السعة: نقاط لا تتراكب. الزائد يُجمع في فقاعة عدد تفتح قائمته */
    const maxRows = Math.max(1, Math.floor(rW / 17));
    const perRowCap = Math.max(1, Math.floor((a2 - a1) * (rIn + rW / 2) / 21));
    const cap = maxRows * perRowCap;
    const list = full.length > cap ? full.slice(0, cap - 1) : full;
    const rest = full.slice(list.length);
    const rows = Math.min(maxRows, Math.max(1, Math.ceil((list.length + (rest.length ? 1 : 0)) / perRowCap)));
    const perRow = Math.ceil((list.length + (rest.length ? 1 : 0)) / rows);
    if (rest.length) {
      const j = list.length, row = Math.floor(j / perRow), col = j % perRow;
      const inRow = Math.min(perRow, list.length + 1 - row * perRow);
      const [x, y] = polar(rIn + rW * (row + 0.5) / rows, a1 + (a2 - a1) * (col + 0.5) / inRow);
      const iso = isolated && isolated !== m.sectors[si]?.id ? ' dim' : '';
      parts.push(`<g class="ob-cluster${iso}" data-cluster="${escapeAttr(k)}" tabindex="0" role="button"
        aria-label="${count(rest.length, ['عمل آخر', 'عملان آخران', 'أعمال أخرى', 'عملاً آخر'], { oneLabel: false })}، ${verb(rest.length, ['اعرضه', 'اعرضهما', 'اعرضها'])}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
        <rect x="-15" y="-9" width="30" height="18" rx="9"/><text text-anchor="middle" dy="4">+${rest.length}</text></g>`);
    }
    list.forEach((it, j) => {
      const row = Math.floor(j / perRow), col = j % perRow;
      const inRow = Math.min(perRow, list.length - row * perRow);
      const a = a1 + (a2 - a1) * (col + 0.5) / inRow;
      const r = rIn + rW * (row + 0.5) / rows;
      const [x, y] = polar(r, a);
      const band = it.decision ? 'decision' : planBand(it);
      const iso = isolated && isolated !== it.sector ? ' dim' : '';
      const R = DOT_R[it.importance];
      parts.push(`<g class="ob-dot ${band}${iso}${it.estimated ? ' est' : ''}" data-item="${escapeAttr(it.id)}" tabindex="0" role="button"
        aria-label="${escapeAttr(`${it.name}، ${dotA11y(it)}`)}" style="--x:${x.toFixed(1)}px;--y:${y.toFixed(1)}px;--c:${escapeAttr(sectorColor(m, it))}">
        ${band === 'late' || band === 'decision' ? `<circle class="halo" r="${R + 4}"/>` : ''}
        <circle class="core" r="${R}"/>
        ${it.criticalLate ? `<circle class="crit-badge" cx="${(R * 0.75).toFixed(1)}" cy="${(-R * 0.75).toFixed(1)}" r="3.4"/>` : ''}
        <title>${escapeText(nm(it.name))} · ${escapeText(dotA11y(it))}</title></g>`);
    });
  }

  /* المركز */
  parts.push(`<g class="ob-center" data-center tabindex="0" role="button" aria-label="${count(m.decisions.length, ['قرار معلّق', 'قراران معلّقان', 'قرارات معلّقة', 'قراراً معلّقاً'])}، اعرض القائمة">
    <circle r="${G.center}"/>
    <text class="n tnum" text-anchor="middle" dy="2">${m.decisions.length}</text>
    <text class="l" text-anchor="middle" dy="20">${isOwner ? 'قراراتك' : `بانتظار ${TOP_NAME}`}</text></g>`);

  const V = G.labelR + 30;
  return `<svg class="ob-dial" viewBox="${-V} ${-V} ${V * 2} ${V * 2}" role="group" aria-label="قرص المدار: اضغط اسم القطاع لعزله، والنقطة لبطاقتها">${parts.join('')}</svg>`;
}

function sectorColor(m, it) { return m.sectors.find(s => s.id === it.sector)?.color || '#8B6914'; }
export function stageLabel(k) { return ORBIT.stages.find(s => s.key === k)?.label || k; }
function dotA11y(it) {
  if (it.decision) return `ينتظر قراراً منذ ${daysAr(it.decisionDays)}`;
  return `${stageLabel(it.stage)}${it.estimated ? ' (مقدّرة)' : ''}، واقف ${daysAr(it.days)}، أهمية ${ORBIT.importance[it.importance]}${it.criticalLate ? `، ${count(it.criticalLate, ['مهمة حرجة متأخرة', 'مهمتان حرجتان متأخرتان', 'مهام حرجة متأخرة', 'مهمة حرجة متأخرة'], { oneLabel: false })}` : ''}`;
}
const trim = trimText;

function legendHtml(m) {
  return `
    <div class="ob-lg-group"><b>لون النقطة · صحة الخطة</b>
      <span><i class="sw normal"></i>على المسار</span>
      <span><i class="sw medium"></i>معرّضة للخطر</span>
      <span><i class="sw late"></i>متأخر (بطوق)</span>
      <span><i class="sw noplan"></i>بلا خطة: لا حكم بالتأخير</span>
      <span><i class="sw decision"></i>ينتظر قراراً</span>
      <span><i class="sw crit"></i>نقطة حمراء صغيرة: مهام حرجة متأخرة في الخطة</span></div>
    <div class="ob-lg-group"><b>حجم النقطة · الأهمية</b>
      <span><i class="sz s1"></i>عادية</span><span><i class="sz s2"></i>مهمة</span><span><i class="sz s3"></i>حرجة</span></div>
    <div class="ob-lg-group"><b>الطوق الخارجي</b><span>امتلاء حدّ العمل الجاري؛ يحمرّ عند التجاوز</span></div>
    <div class="ob-lg-group"><b>المحطات من الداخل</b><span>${ORBIT.stages.map(s => s.label).join(' ‹ ')}</span></div>
    <p class="ob-hint">اضغط اسم القطاع لعزله، واضغطه ثانيةً للدخول إلى مستواه. اضغط نقطة لبطاقتها.</p>`;
}

/* T1: المدار يعدّ المشاريع والمبادرات بمحطاتها (بلا المنتجات، ومعها المنجز في محطة التسليم):
   حاشية تشرح الفرق عن رقم الأعمال في الملخص (المحدِّد الواحد) */
const lateN = (m) => m.items.filter(isLate).length;   /* P1a: عدد نتائج فلتر «متأخر» نفسه، بما فيها ما في محطة التسليم ولم يُغلق */
function orbitNote(store, params, all, V) {
  const K = scopeKpis(store, params);
  if (!K || V?.hidden) return '';
  /* P1a: المتأخر في المدار بلا المنتجات: يُشرح الفرق عن رقم الحكم أعلى الصفحة */
  const nl = lateN(all), late = V?.tally ? V.tally.late : K.late;
  const lateNote = nl !== late ? basisChip(basisNote(nl, late, [{ n: nl - late, label: 'منتجات متأخرة خارج المدار' }], 'المتأخر')) : '';
  return worksNote(all, V?.tally ? V.tally.n : K.works) + lateNote;
}
function worksNote(all, base) {
  const done = all.items.filter(i => isDoneWork(i.raw)).length;
  const live = all.items.length - done;
  return basisChip(basisNote(all.items.length, base, [{ n: live - base, label: 'منتجات خارج المدار' }, { n: done, label: 'منجزة في محطة التسليم' }], 'الأعمال'));
}

/* شريط أرقام علوي: يقرأه المدير قبل القرص */
function kpisHtml(all, m, canEdit, note = '', decN = m.decisions.length) {
  const est = all.items.filter(i => i.estimated).length;
  const k = (n, label, tone = '', act = '') => `<div class="ob-kpi ${tone}"${act}><b class="tnum">${n}</b><span>${label}</span></div>`;
  return `<div class="ob-kpis">
    ${k(m.filtered ? `${m.items.length}<small>/${all.items.length}</small>` : all.items.length, all.items.length === 1 ? 'عمل' : all.items.length === 2 ? 'عملان' : all.items.length <= 10 ? 'أعمال' : 'عملاً')}
    ${k(decN, 'قرارات معلّقة', decN ? 'decision' : '')}
    ${k(lateN(m), 'متأخر', lateN(m) ? 'danger' : '')}
    ${k(all.overWip.length, 'قطاعات تجاوزت حدّ العمل الجاري', all.overWip.length ? 'danger' : '')}
    ${est ? `<div class="ob-kpi est"><b class="tnum">${est}</b><span>محطتها مقدّرة</span>
      ${canEdit ? '<button class="btn sm primary" id="ob-classify">صنّف المحطات</button>' : ''}</div>` : ''}
  </div>${note}${glossaryHtml()}`;
}

/* قائمة الفقاعة: المبادرات التي لم تتسع لها الخلية */
function openList(items, title, level, onPick) {
  document.querySelector('.ob-card-bg')?.remove();
  const bg = document.createElement('div');
  bg.className = 'ob-card-bg';
  bg.innerHTML = `<article class="ob-card ob-cluster-list" role="dialog" aria-modal="true" aria-label="${escapeAttr(title)}">
    <header><div><h3>${escapeText(title)}</h3></div><button class="btn-icon" data-close aria-label="إغلاق">✕</button></header>
    <div class="ob-list">${items.map(i => rowHtml(i, i.decision ? 'decision' : 'days', level, ownerIn(store)(i.raw))).join('')}</div></article>`;
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.querySelector('[data-close]').addEventListener('click', close);
  bg.querySelector('[data-close]').focus();
  bg.querySelectorAll('[data-item]').forEach(b => b.addEventListener('click', () => {
    const it = items.find(x => x.id === b.dataset.item);
    close(); if (it) onPick(it);
  }));
}

/* تصنيف سريع: تسجيل محطة كل مبادرة مقدّرة دفعة واحدة، فيتوزع القرص على الواقع */
function openClassifier(items, store, refresh) {
  document.querySelector('.ob-card-bg')?.remove();
  const list = items.filter(i => i.estimated)
    .sort((a, b) => String(a.council?.name_ar).localeCompare(String(b.council?.name_ar), 'ar') || a.name.localeCompare(b.name, 'ar'));
  const opts = (sel) => ORBIT.stages.map(s => `<option value="${s.key}"${s.key === sel ? ' selected' : ''}>${escapeText(s.label)}</option>`).join('');
  const bg = document.createElement('div');
  bg.className = 'ob-card-bg';
  bg.innerHTML = `<article class="ob-card ob-classify" role="dialog" aria-modal="true" aria-label="تصنيف المحطات">
    <header><div><p class="ob-card-path">${count(list.length, 'work')} ${verb(list.length, ['محطته مقدّرة', 'محطتاهما مقدّرتان', 'محطاتها مقدّرة'])} من المراحل والخطة</p><h3>صنّف المحطات</h3></div>
      <button class="btn-icon" data-close aria-label="إغلاق">✕</button></header>
    <p class="ob-hint">التقدير يضع أغلب الأعمال في المحطة الأولى. اختر المحطة الفعلية لكل عمل، أو اضبطها للكل ثم عدّل الاستثناءات.</p>
    <label class="ob-cl-all">للكل: <select data-all><option value="">اختر…</option>${opts('')}</select></label>
    <ul class="ob-cl-list">${list.map(i => `<li>
      <span class="ob-cl-name"><b>${escapeText(nm(i.name))}</b><small>${escapeText([nm(i.council?.name_ar), i.portfolio?.name_ar].filter(Boolean).join(' ‹ '))}</small></span>
      <select data-cl="${escapeAttr(i.id)}" aria-label="محطة ${escapeAttr(i.name)}">${opts(i.stage)}</select></li>`).join('')}</ul>
    <footer><button class="btn primary sm" data-save>حفظ المحطات</button><span class="ob-cl-note" data-note></span></footer></article>`;
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.querySelector('[data-close]').addEventListener('click', close);
  bg.querySelector('[data-all]').addEventListener('change', (e) => {
    if (e.target.value) bg.querySelectorAll('[data-cl]').forEach(sel => { sel.value = e.target.value; });
  });
  bg.querySelector('[data-save]').addEventListener('click', async (e) => {
    const btn = e.target, note = bg.querySelector('[data-note]');
    btn.disabled = true;
    let done = 0;
    try {
      await inOneOp(store, async (s) => { for (const sel of bg.querySelectorAll('[data-cl]')) {
        const it = list.find(x => x.id === sel.dataset.cl);
        note.textContent = `جارٍ الحفظ ${++done} من ${list.length}…`;
        /* v6.58 (NL-02): بدء عدّاد الوقوف مع كل تسجيل محطة، في الرقعة نفسها (يغطي LocalAdapter أيضاً) */
        await s.actUpdate(it.tb, it.raw.id, stagePatch(sel.value), `تصنيف محطة «${it.name}»`);
      } });
      store.logAudit?.({ action: 'orbit_classify', entity_type: 'orbit',
        summary_ar: `تصنيف محطات ${count(list.length, 'work')} دفعة واحدة` }).catch?.(softFail('orbit:463'));
      toastSuccess(`سُجّلت محطات ${count(list.length, 'work')}`);
      close(); refresh();
    } catch (err) {
      btn.disabled = false; note.textContent = '';
      if (err.code === 'PROPOSAL_SUBMITTED') { close(); return; }
      toastError(`حُفظ ${done - 1} ثم تعذّر الباقي: ${err.message}`);
    }
  });
}

/* أسماء مقترحة للمسؤول: المسجّلون سابقاً ثم أفراد الورشة */
function ownerSuggestions(store) {
  const names = new Set();
  for (const tb of ORBIT.kinds) for (const i of store.full?.[tb] || []) if (i.orbit_owner) names.add(i.orbit_owner);
  for (const p of store.full?.individuals || []) if (p.name_ar) names.add(p.name_ar);
  return [...names].sort((a, b) => a.localeCompare(b, 'ar')).slice(0, 200);
}

function rowHtml(it, mode, level, who) {
  const where = level.type === 'all' ? nm(it.council?.name_ar) : (it.portfolio?.name_ar || it.concept?.name || '');
  const meta = mode === 'decision'
    /* v6.55: علَم «متأخر وينتظر قراراً» داخل سطر القرار (الصف شبكة ٢×٢) */
    ? `<span class="ob-row-q">${escapeText(it.decision)}${isLateAndDecision(it) ? ' <b class="ob-latedec">متأخر وينتظر قراراً</b>' : ''}</span><span class="ob-row-n tnum">${daysAr(it.decisionDays)}</span>`
    : `<span class="ob-row-q">${escapeText(stageLabel(it.stage))}${it.estimated ? ' (مقدّرة)' : ''}</span><span class="ob-row-n tnum ${planBand(it)}">${daysAr(it.days)}</span>`;
  return `<button class="ob-row" data-item="${escapeAttr(it.id)}">
    <span class="ob-row-name">${escapeText(nm(it.name))}</span>
    <span class="ob-row-where">${escapeText(where || '')}${who ? ` · ${escapeText(who)}` : ''}</span>${meta}</button>`;
}

/* قرار على عمل خارج المدار (منتج): صف يفتح صفحة العمل */
const moreDecHtml = (r) => `<a class="ob-row" href="${escapeAttr(r.href)}" data-ob-dec="${escapeAttr(r.id)}"><span class="ob-row-name">${escapeText(nm(r.title))}</span><span class="ob-row-q">${escapeText(r.sub)}</span></a>`;

function emptyHtml() {
  return `<div class="ob-empty"><div class="icon">🪐</div><div class="title">لا أعمال هنا بعد</div>
    <div class="desc">أضف مشاريع أو مبادرات من صفحة المحافظ لتظهر في المدار.</div></div>`;
}

/* ─── التفاعل ─── */
function wire(root, store, router, m, level) {
  const byId = new Map(m.items.map(i => [i.id, i]));
  const act = (el, fn) => {
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } });
  };
  root.querySelectorAll('[data-isolate]').forEach(el => act(el, () => {
    const id = el.dataset.isolate;
    if (isolated === id) {   /* الضغطة الثانية: ادخل المستوى أو ألغِ العزل */
      const s = m.sectors.find(x => x.id === id);
      isolated = null;
      if (s?.drill) return router.navigate('orbit', { ...(s.drill.type === 'council'
        ? { c: s.drill.councilId } : { c: s.drill.councilId, pf: s.drill.portfolioId }), ...serializeFilters(curF), ...pageFilterParams(obFilter) });
    } else isolated = id;
    renderOrbit(root, store, router, routeParams(level));
  }));
  root.querySelectorAll('[data-item]').forEach(el => act(el, () => {
    const it = byId.get(el.dataset.item);
    if (it) openCard(it, store, router, () => renderOrbit(root, store, router, routeParams(level)));
  }));
  const reopen = () => renderOrbit(root, store, router, routeParams(level));
  root.querySelectorAll('[data-cluster]').forEach(el => act(el, () => {
    const [si, ring] = el.dataset.cluster.split('|').map(Number);
    const sec = m.sectors[si];
    const list = m.items.filter(i => i.sector === sec?.id &&
      (ring < 0 ? !!i.decision : !i.decision && ORBIT.stages.findIndex(s => s.key === i.stage) === ring))
      .sort((x, y) => y.importance - x.importance || y.days - x.days);
    const where = ring < 0 ? 'ينتظر قراراً' : stageLabel(ORBIT.stages[ring]?.key);
    openList(list, `${sec?.name || ''} · ${where}`, level, (it) => openCard(it, store, router, reopen));
  }));
  root.querySelector('#ob-classify')?.addEventListener('click', () =>
    openClassifier(buildOrbit(store, level, Date.now(), null, { verdictOf: verdictFn(store) }).items, store, reopen));
  root.querySelector('.ob-legend')?.addEventListener('toggle', (e) => { legendOpen = e.target.open; });
  const center = root.querySelector('[data-center]');
  if (center) act(center, () => root.querySelector('#ob-decisions')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }));
}
export const routeParams = (lv, withF = true) => ({ ...(lv.type === 'all' ? {} : lv.type === 'council' ? { c: lv.councilId } : { c: lv.councilId, pf: lv.portfolioId }),
  ...(withF ? serializeFilters(curF) : {}) });

/* حركة الدخول الواحدة: من المركز إلى المواضع */
function animateIn(root) {
  const dots = root.querySelectorAll('.ob-dot');
  if (reduceMotion()) { dots.forEach(d => d.classList.add('placed')); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => dots.forEach((d, i) => {
    d.style.transitionDelay = `${Math.min(i * 12, 400)}ms`;
    d.classList.add('placed');
  })));
}

/* v6.58 (NL-02): كل كتابة للمحطة تحمل وقت الانتقال */
export const stagePatch = (stage, now = Date.now()) => ({ orbit_stage: stage, orbit_stage_at: new Date(now).toISOString() });

/* ─── بطاقة المبادرة ─── */
function openCard(it, store, router, refresh) {
  document.querySelector('.ob-card-bg')?.remove();
  const canEdit = store.canWrite || store.isProposer;
  const bg = document.createElement('div');
  bg.className = 'ob-card-bg';
  const path = [nm(it.council?.name_ar), it.portfolio?.name_ar, it.concept?.name].filter(Boolean).join(' ‹ ');
  bg.innerHTML = `
    <article class="ob-card" role="dialog" aria-modal="true" aria-label="${escapeAttr(nm(it.name))}" style="--c:${escapeAttr(it.council?.color || '#8B6914')}">
      <header>
        <div><p class="ob-card-path">${escapeText(path)}</p><h3>${escapeText(nm(it.name))}${it.paused ? ' <span class="badge-paused">موقوف</span>' : ''}${it.archived ? ' <span class="badge-archived">مؤرشف</span>' : ''}</h3></div>
        <button class="btn-icon" data-close aria-label="إغلاق">✕</button>
      </header>
      <div class="ob-card-facts">
        <div><span>المحطة</span><b>${escapeText(stageLabel(it.stage))}${it.estimated ? ' <em>مقدّرة</em>' : ''}</b></div>
        <div><span>أيام الوقوف</span><b class="tnum ${planBand(it)}">${it.days}</b></div>
        <div><span>الأهمية</span><b>${ORBIT.importance[it.importance]}</b></div>
        ${store.ownersEnabled ? `<div><span>المسؤول</span><b class="ob-owner">${escapeText(ownerIn(store)(it.raw) || '—')}</b></div>` : ''}
      </div>
      ${it.planId ? `<div class="ob-card-signals">
        <span>آخر مَعلَم مكتمل: <b class="tnum">${escapeText(it.lastMilestone || 'لا يوجد بعد')}</b></span>
        <span class="${it.criticalLate ? 'warn' : ''}">مهام حرجة متأخرة: <b class="tnum">${it.criticalLate}</b></span>
      </div>` : ''}
      ${it.decision ? `<div class="ob-card-decision" data-decision-box><span>القرار المنتظر · منذ ${daysAr(it.decisionDays)}</span><p>${escapeText(it.decision)}</p>
        ${store.canWrite && store.decisionsEnabled ? '<button class="btn sm primary" data-decide-open>✓ اتخذ القرار</button>' : ''}</div>` : ''}
      <section class="ob-card-steps"><h4>الخطوات الثلاث التالية</h4><div data-steps>${it.planId ? '<p class="ob-none">جارٍ القراءة من المخطِّط…</p>' : (pendingPlanFor(it.raw) ? '<p class="ob-none">بانتظار إنشاء الخطة في المخطِّط، ستُربط تلقائياً عند عودتك.</p>' : '<p class="ob-none">لا خطة مربوطة بعد.</p>') + (store.canWrite ? '<button class="btn sm primary" data-create-plan>➕ أنشئ خطة لهذا المشروع</button>' : '')}</div></section>
      ${store.decisionsEnabled ? `<section class="ob-card-hist"><h4>سجل القرارات</h4><div data-hist>${historyHtml(historyOf(store.decisions, it.id), store.canWrite)}</div></section>` : ''}
      ${canEdit ? `
      <form class="ob-card-edit" data-edit>
        <label>المحطة<select name="orbit_stage">${ORBIT.stages.map(s => `<option value="${s.key}"${s.key === it.stage && !it.estimated ? ' selected' : ''}>${s.label}</option>`).join('')}${it.estimated ? '<option value="" selected>غير محددة</option>' : ''}</select></label>
        <label>الأهمية<select name="orbit_importance">${[1, 2, 3].map(v => `<option value="${v}"${v === it.importance ? ' selected' : ''}>${ORBIT.importance[v]}</option>`).join('')}</select></label>
        ${sharingOn(store.full) ? `<label class="wide">المسؤول<select name="responsible">${(({ value, options }) => options.map(o => `<option value="${escapeAttr(o.value)}"${o.value === value ? ' selected' : ''}>${escapeText(o.label)}</option>`).join(''))(ownerOptions(store.full, it.raw))}</select></label>` : store.ownersEnabled ? `<label class="wide">المسؤول<input name="orbit_owner" list="ob-owners" maxlength="80" value="${escapeAttr(it.raw?.orbit_owner || '')}" placeholder="اسم المسؤول عن المبادرة">
          <datalist id="ob-owners">${ownerSuggestions(store).map(n => `<option value="${escapeAttr(n)}"></option>`).join('')}</datalist></label>` : ''}
        <label class="wide">القرار المنتظر (يُحسم من «اتخاذ القرار»، لا بمسح النص)<textarea name="orbit_decision" rows="2" maxlength="280">${escapeText(it.decision || '')}</textarea></label>
        <button class="btn primary sm" type="submit">حفظ</button>
      </form>` : ''}
      <footer>
        ${it.tb === 'projects' || it.tb === 'initiatives' ? '<button class="btn sm" data-open>صفحة المشروع</button>' : ''}
        ${it.planId ? '<button class="btn sm" data-plan>فتح الخطة في المخطِّط</button>' : ''}
      </footer>
    </article>`;
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  bg.querySelector('[data-close]').addEventListener('click', close);
  bg.querySelector('[data-close]').focus();
  bg.querySelector('[data-open]')?.addEventListener('click', () => {
    close(); store.setCouncil(it.council.id); router.navigate('project', { id: it.id });
  });
  bg.querySelector('[data-plan]')?.addEventListener('click', () => openInPlanner(it.planId));
  bg.querySelector('[data-create-plan]')?.addEventListener('click', () => { createPlanFor(store, it.raw); close(); });

  /* v6.7: اتخاذ القرار من البطاقة نفسها */
  const box = bg.querySelector('[data-decision-box]');
  const keep = box?.innerHTML;
  const openDecide = () => {
    box.innerHTML = `<span>القرار المنتظر · منذ ${daysAr(it.decisionDays)}</span>` + decideFormHtml(it.decision);
    bindDecideForm(box.querySelector('[data-decide]'), store, it, {
      onDone: () => { close(); refresh(); },
      onCancel: () => { box.innerHTML = keep; box.querySelector('[data-decide-open]')?.addEventListener('click', openDecide); }
    });
  };
  box?.querySelector('[data-decide-open]')?.addEventListener('click', openDecide);
  const hist = bg.querySelector('[data-hist]');
  const bindHist = () => bindDoneToggles(hist, store, () => {
    hist.innerHTML = historyHtml(historyOf(store.decisions, it.id), store.canWrite);
    bindHist(); refresh();
  });
  if (hist) bindHist();

  if (it.planId && store.adapter.getPlan) {
    store.adapter.getPlan(it.planId).then(plan => {
      const box = bg.querySelector('[data-steps]');
      if (!box) return;
      const steps = nextSteps(plan);
      box.innerHTML = steps.length ? `<ol>${steps.map(t => `<li>${t.critical ? '<span class="crit" title="على المسار الحرج">حرج</span>' : ''}
        <span class="nm">${escapeText(nm(t.name || ''))}</span><span class="dt tnum">${escapeText(t.start || '')}</span></li>`).join('')}</ol>`
        : '<p class="ob-none">كل مهام الخطة مكتملة ✓</p>';
    }).catch(() => {
      const box = bg.querySelector('[data-steps]');
      if (box) box.innerHTML = '<p class="ob-none">تعذّرت القراءة من المخطِّط الآن.</p>';
    });
  }

  bg.querySelector('[data-edit]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const patch = {
      orbit_importance: Number(f.get('orbit_importance')),
      orbit_decision: String(f.get('orbit_decision') || '').trim() || null
    };
    /* v6.62 (G-01): النموذج لا يمسح قراراً منتظراً؛ الحسم من نافذة «اتخاذ القرار» (wb_record_decision) */
    let keptDecision = false;
    if (clearsPendingDecision(it.decision, patch.orbit_decision)) { delete patch.orbit_decision; keptDecision = true; }
    if (sharingOn(store.full)) Object.assign(patch, ownerPatch(store.full, f.get('responsible'), it.raw));
    else if (store.ownersEnabled) patch.orbit_owner = String(f.get('orbit_owner') || '').trim().slice(0, 80) || null;
    const st = f.get('orbit_stage');
    /* v6.58 (NL-02): تغيّر المحطة يعيّن orbit_stage_at = الآن في الرقعة نفسها */
    if (st && st !== it.raw?.orbit_stage) Object.assign(patch, stagePatch(st));
    else if (st) patch.orbit_stage = st;
    try {
      await store.actUpdate(it.tb, it.raw.id, patch, `تحديث المدار: «${it.name}»`);
      /* v6.62 (NG-01): أحداث القرار تُسجَّل في wb_audit و wb_decisions فقط، لا عبر logAudit */
      /* v6.62: رسالة واحدة غير متعارضة */
      toastSuccess(keptDecision ? 'حُفظ، وبقي القرار المنتظر: احسمه من «اتخاذ القرار» ليُحفظ في السجل' : 'حُفظ');
      close(); refresh();
    } catch (err) {
      if (err.code === 'PROPOSAL_SUBMITTED') { close(); return; }
      toastError(/orbit_/.test(err.message) ? 'طبّق ترحيل المدار أولاً في قاعدة البيانات' : 'فشل: ' + err.message);
    }
  });
}

/* ─── إدارة المحطات (للمالك) ───────────────────────────────────────
   إعادة تسمية، ترتيب بالأسهم، إضافة، وحذف آمن: المحطة التي فيها
   مبادرات لا تُحذف قبل اختيار محطة تنتقل إليها. الحفظ ذرّي في القاعدة. */
function openStagesEditor(store, refresh) {
  document.querySelector('.ob-card-bg')?.remove();
  const counts = new Map();
  for (const c of store.councils) {
    const s = store.scopeFor(c.id);
    for (const tb of ORBIT.kinds) for (const i of s[tb] || []) {
      if (i.is_active !== false && i.orbit_stage) counts.set(i.orbit_stage, (counts.get(i.orbit_stage) || 0) + 1);
    }
  }
  let rows = ORBIT.stages.map(s => ({ key: s.key, label: s.label, isNew: false }));
  const removed = [];   /* [{key,label,count,moveTo}] */
  const newKey = () => 'st_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  const bg = document.createElement('div');
  bg.className = 'ob-card-bg';
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });

  let drawn = false;   /* حركة الدخول مرة واحدة فقط، لا مع كل إعادة رسم */
  const draw = () => {
    const opts = rows.map(r => `<option value="${escapeAttr(r.key)}">${escapeText(r.label || 'بلا اسم')}</option>`).join('');
    bg.innerHTML = `
      <article class="ob-card ob-stages${drawn ? ' still' : ''}" role="dialog" aria-modal="true" aria-label="إدارة المحطات">
        <header>
          <div><p class="ob-card-path">المدار · لكل المجالس</p><h3>إدارة المحطات</h3></div>
          <button class="btn-icon" data-close aria-label="إغلاق">✕</button>
        </header>
        <p class="ob-hint">الترتيب من مركز القرص إلى خارجه. الأولى بداية الرحلة والأخيرة هي التسليم، وتُستثنى من العنق والحِمل. بين ${ORBIT.minStages} و${ORBIT.maxStages} محطات.</p>
        <ol class="ob-st-list">
          ${rows.map((r, i) => `
            <li data-i="${i}">
              <span class="ob-st-n tnum">${i + 1}</span>
              <input type="text" maxlength="30" value="${escapeAttr(r.label)}" aria-label="اسم المحطة ${i + 1}" data-label>
              <span class="ob-st-c tnum" title="مبادرات مسجّلة في هذه المحطة">${counts.get(r.key) || 0}</span>
              <button class="btn-icon sm" data-up ${i === 0 ? 'disabled' : ''} aria-label="أعلى">↑</button>
              <button class="btn-icon sm" data-down ${i === rows.length - 1 ? 'disabled' : ''} aria-label="أسفل">↓</button>
              <button class="btn-icon sm" data-del ${rows.length <= ORBIT.minStages ? 'disabled' : ''} aria-label="حذف">✕</button>
            </li>`).join('')}
        </ol>
        <button class="btn sm" data-add ${rows.length >= ORBIT.maxStages ? 'disabled' : ''}>+ محطة جديدة</button>
        ${removed.filter(r => r.count).length ? `
          <section class="ob-st-moves"><h4>نقل مبادرات المحطات المحذوفة</h4>
            ${removed.filter(r => r.count).map(r => `
              <label>«${escapeText(r.label)}» فيها ${r.count} ← إلى
                <select data-move="${escapeAttr(r.key)}">
                  <option value="">غير محددة (تُقدَّر تلقائياً)</option>${opts}
                </select></label>`).join('')}
          </section>` : ''}
        <footer>
          <button class="btn primary sm" data-save>حفظ المحطات</button>
          <button class="btn sm" data-reset>الأسماء الافتراضية</button>
        </footer>
      </article>`;
    drawn = true;
    removed.forEach(r => { const sel = bg.querySelector(`[data-move="${CSS.escape(r.key)}"]`); if (sel) sel.value = r.moveTo || ''; });
    bind();
  };

  const sync = () => bg.querySelectorAll('[data-label]').forEach((inp, i) => { rows[i].label = inp.value; });
  const bind = () => {
    bg.querySelector('[data-close]').addEventListener('click', close);
    bg.querySelectorAll('[data-move]').forEach(sel => sel.addEventListener('change', () => {
      removed.find(r => r.key === sel.dataset.move).moveTo = sel.value;
    }));
    bg.querySelectorAll('.ob-st-list li').forEach(li => {
      const i = +li.dataset.i;
      li.querySelector('[data-up]').addEventListener('click', () => { sync(); [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); });
      li.querySelector('[data-down]').addEventListener('click', () => { sync(); [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); });
      li.querySelector('[data-del]').addEventListener('click', () => {
        sync();
        const [r] = rows.splice(i, 1);
        if (!r.isNew) removed.push({ key: r.key, label: r.label, count: counts.get(r.key) || 0, moveTo: rows[Math.min(i, rows.length - 1)].key });
        draw();
      });
    });
    bg.querySelector('[data-add]').addEventListener('click', () => {
      sync(); rows.splice(rows.length - 1, 0, { key: newKey(), label: '', isNew: true }); draw();
      const inputs = bg.querySelectorAll('[data-label]'); inputs[inputs.length - 2]?.focus();
    });
    bg.querySelector('[data-reset]').addEventListener('click', () => {
      sync();
      const byPos = ['تعريف', 'تخطيط', 'تنفيذ', 'مراجعة', 'تسليم'];
      if (rows.length === byPos.length) rows.forEach((r, i) => { r.label = byPos[i]; });
      draw();
    });
    bg.querySelector('[data-save]').addEventListener('click', async (e) => {
      sync();
      const labels = rows.map(r => r.label.trim());
      if (labels.some(l => !l)) return toastError('كل محطة تحتاج اسماً');
      if (new Set(labels).size !== labels.length) return toastError('أسماء المحطات يجب ألا تتكرر');
      const moves = Object.fromEntries(removed.map(r => [r.key, r.moveTo || '']));
      e.target.disabled = true; e.target.textContent = 'جارٍ الحفظ…';
      try {
        await store.adapter.saveOrbitStages(rows.map(r => ({ key: r.key, label: r.label.trim() })), moves);
        await store.logAudit({ action: 'orbit_stages', entity_type: 'system',
          summary_ar: `تحديث محطات المدار: ${labels.join(' ‹ ')}` });
        await store.reload();
        toastSuccess('حُفظت المحطات');
        close(); refresh();
      } catch (err) {
        e.target.disabled = false; e.target.textContent = 'حفظ المحطات';
        toastError(/function|does not exist/.test(err.message) ? 'طبّق ترحيل المحطات أولاً' : 'فشل: ' + err.message);
      }
    });
  };
  draw();
  bg.querySelector('[data-label]')?.focus();
}
