/**
 * views/council.js (T4 «صفحة المجلس»)  #council?id=ID[&sec=seats|reqs|tasks|works|links|compare|terms]
 * مجلس واحد في صفحة واحدة بلا تبويبات داخلية: ما ينقصه بجملة، والمطلوب الآن، والمقاعد والمتطلبات جنباً إلى جنب،
 * ومهامه واجتماعه، ومحافظه وأعماله، وما يخدمه ويخدم غيره، ومكانه بين مجالس كيانه ومجالس نوعه، ودوراته.
 *  • كل حفظ و«تراجع» يعيد رسم الصفحة كلها (draw) فيطابق الرأس الأقسام، والتمرير والطيّ والتركيز كما كانت.
 *  • «القيادة» للقراءة إلا اعتماد القرار (nav-model: LEAD_DETAIL)، والمنع الحقيقي في write-gate.js.
 *  • بلا «المحافظ»: المقاعد والمتطلبات والاجتماع ومهام المجلس وحدها، ولا صفر مكان المحجوب. ولا مالية في الصفحة.
 *  • المجلس المحجوب والمفقود رسالة واحدة بلا اسم.
 *  • الأرقام بسياق الصفحات الأخرى (الفترة والوسوم)؛ وما خارجه يظهر خافتاً ولا يُعدّ.
 */
import { councilCard, councilLink, buildCouncilCards, isCompletionTask } from '../council-card-model.js';
import { councilSentence, councilNow, councilTasks, councilLinks, overseenOrgs, councilCompare } from '../council-page-model.js';
import { branchOf, openPath } from '../governance-tree-model.js';
import { requestCompletionFor, scheduleMeeting, canActOn } from '../council-card-actions.js';
import { canEditSeats } from '../seats-actions.js';
import { syncReqs } from '../reqs-actions.js';
import { syncCompletion } from '../completion-sync.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { linksOn, LINK_ROLES, findWorkRow } from '../links-model.js';
import { addLink, canLink } from '../links-actions.js';
import { oversightRoles } from '../structure-plan.js';
import { visibleWorks, seesPortfolios } from '../visible-works.js';
import { worksInCouncils, verdictOf, verdictReason, verdictTally, countedWork } from '../health-model.js';
import { decisionRow } from '../kpi-model.js';
import { resolveLevel, nameAtLevel, brandWorks, levelName, TOP } from '../level-model.js';
import { effectiveParams, hashRoute } from '../scope.js';
import { isTagged } from '../context-model.js';
import { openTaskCount } from './tasks.js';
import { resolveHome } from '../hierarchy-model.js';
import { scopeVerdict, verdictLine } from '../components/scope-kpis.js';
import { branchHtml, outsideLabel } from '../components/governance-branch.js';
import { seatArcSvg } from '../components/seat-arc.js';
import { crumbsHtml } from '../components/crumbs.js';
import { crumbsFor } from '../crumbs-model.js';
import { termPanel, bindTerms } from '../components/term-panel.js';
import { decideFormHtml, bindDecideForm } from '../components/decisions-ui.js';
import { openLinkPicker } from '../components/link-picker.js';
import { openObjectSheet } from '../components/object-sheet.js';
import { openForm } from '../components/modal.js';
import { finishWithToast } from '../components/task-done.js';
import { toastError } from '../components/toast.js';
import { isLeadView, editInOpsHtml, FINISH_IN_OPS } from '../components/hub-tabs.js';
import { renderSeatsOf } from './seats.js';
import { renderReqsOf } from './reqs.js';
import { miCached } from '../mi-actions.js';
import { latestForCouncil } from '../mi-model.js';
import { focusKey, uniqueEl } from '../auto-refresh.js';
import { ownStatus, STATUS_LABEL } from '../lifecycle-model.js';
import { nameText as nm } from '../terms.js';
import { count } from '../ar.js';
import { sharingOn, isWriter } from '../task-core.js';
import { writerName } from '../task-share.js';
import { LATE_TASK } from '../person-model.js';
import { councilTaskView, councilTasksHtml, bindCouncilTasks, mayFinishHere } from '../components/council-follow.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { orgHref } from '../created-by-model.js';
import { NO_ORG_LABEL } from '../entity-group-model.js';

const enc = encodeURIComponent;
const S = (v) => (v == null ? '' : String(v));
export const SECTIONS = ['seats', 'reqs', 'tasks', 'works', 'links', 'compare', 'terms'];
/* الأقسام من «الأعمال» فما بعد تُطوى على الجوال وعددها في عنوانها، و«الدورات» مطوية دائماً */
const narrow = () => { try { return window.matchMedia('(max-width: 760px)').matches; } catch { return false; } };

/* حال الطيّ لكل مجلس خلال الجلسة: يبقى بعد الحفظ وبعد الرجوع من عمل */
const memory = new Map();
const stateOf = (id) => memory.get(id) || memory.set(id, { sec: {}, nodes: null, reqDone: false }).get(id);
const jumped = new Set();   /* مدخل التاريخ الذي قُفز فيه إلى sec: الرجوع إليه يعيد موضعه لا القسم */

export const NOT_AVAILABLE = 'هذا المجلس غير متاح لك';

export function renderCouncil(root, store, router, params = {}, access = null, opts = {}) {
  const id = S(params.id);
  const council = (store.allCouncils || []).find(c => S(c.id) === id && !c._virtual) || null;
  if (!council) {
    root.innerHTML = `<section class="gv-page"><div class="cn-empty idle" data-council-missing>
      <h2 class="gv-name">${NOT_AVAILABLE}</h2><p>قد يكون الرابط قديماً أو المجلس خارج صلاحيتك.</p>
      <p><a class="btn primary" href="#councils?gv=councils&f_o=">كل المجالس ←</a></p></div></section>`;
    return;
  }
  const fresh = root.querySelector('[data-council-page]')?.dataset.councilPage !== id;
  draw(root, store, router, council, access, opts, { keep: !fresh });
  if (!fresh || !SECTIONS.includes(params.sec)) return;
  const key = history.state?.mwEntry || location.hash;
  if (jumped.has(key)) return;
  jumped.add(key);
  /* بعد arrive() في الموجّه (تمرير إلى الأعلى عند تبديل الصفحة) */
  setTimeout(() => { if (root.isConnected) jumpTo(root, id, params.sec, { smooth: false }); }, 0);
}

function jumpTo(root, id, sec, { smooth = true } = {}) {
  const el = root.querySelector(`[data-gv-sec="${sec}"]`);
  if (!el) return;
  if (el.tagName === 'DETAILS' && !el.open) { el.open = true; stateOf(id).sec[sec] = true; }
  const calm = !smooth || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: calm ? 'instant' : 'smooth' });
  (el.querySelector('.gv-h3') || el).focus?.({ preventScroll: true });
}

/* v6_115: الحكم من خطط الأعمال وحدها، والمهام المتأخرة تُقال معه في الجملة نفسها. العدد لمن يعرفه */
function lateNote(V, F, tally) {
  const n = F && F.number !== '' ? F.followed.late : 0;
  if (!n || V.hidden || V.tone === 'red' || tally.late || !tally.n) return V;
  const tasks = `وعليه ${count(n, LATE_TASK)}`;
  return { ...V, text: V.tone === 'green' ? `${V.text.slice(0, V.text.length - V.short.length)}${V.head} بحسب خطط أعماله، ${tasks}` : `${V.text}، ${tasks}` };
}

function draw(root, store, router, council, access, opts, { keep = false } = {}) {
  const id = S(council.id), today = riyadhToday(), full = store.full || {};
  const lead = isLeadView(opts), st = stateOf(id), archived = !store.councils.some(c => S(c.id) === id);
  const online = store.online !== false;
  const writer = canEditSeats(store, council);
  const can = writer && !lead && !archived;
  const tasksOn = !!store.tasksEnabled;
  const hidden = !seesPortfolios(access);
  const isOwner = store.auth ? !!store.auth.isOwner : store.adapter?.localIsOwner?.() !== false;

  /* المستوى كيان المجلس، أو براند داخله: عندها تُعدّ أعمال البراند وحدها كما في «المجالس» (المقاعد والمتطلبات للمجلس كله) */
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('council', effectiveParams(hashRoute().params), full); } catch { level = TOP; }
  const inBrand = brandWorks(full, level), brandName = inBrand ? nm(levelName(full, level)) : '';

  const counted = hidden ? [] : worksInCouncils(store, [id], { access, level, openCouncil: id });   /* المؤرشف يعرض ما يحمله */
  const inCount = new Set(counted.map(w => S(w.id)));
  const outOf = (w) => (inCount.has(S(w.id)) ? '' : inBrand && !inBrand(w) ? 'خارج البراند' : outsideLabel());
  const V = scopeVerdict(store, [id], { access, name: nameAtLevel(full, level, council.name_ar), today, level, openCouncil: id });
  const tally = V.tally;
  const mine = hidden ? [] : visibleWorks(full, access, { filter: false, openCouncil: id }).filter(w => S(resolveHome(w, full).councilId) === id);
  const branch = hidden ? null : branchOf(full, id, mine);
  const decisions = hidden ? [] : V.decisionWorks.map(decisionRow);
  const card = councilCard(full, council, { today, seatsOn: seatsOn(store), reqsOn: reqsOn(store), pendingOf: () => decisions.length });
  /* أسوأ عمل متأخر: الأكثر أياماً بسببه من النموذج */
  const lateRows = counted.filter(w => verdictOf(store, w, today) === 'late').map(w => ({ w, r: verdictReason(store, w, today) })).sort((a, b) => (b.r.days || 0) - (a.r.days || 0));
  const worst = lateRows[0] ? { id: S(lateRows[0].w.id), name: nm(lateRows[0].w.name || lateRows[0].w.name_ar || ''), text: lateRows[0].r.text } : null;
  const T = tasksOn ? councilTasks(full, id, { today, card, me: store.myUserId }) : { own: [] };
  /* v6_115: قائمة «يتابعها المجلس» بدل «مهام المجلس»، وما كتبه غيري (الاجتماع والإكمال) يعدّله هو */
  const F = tasksOn && sharingOn(full) ? councilTaskView(store, council, { today, skip: card.meeting?.taskId, writer }) : null;
  const byOther = (t) => (F && t && !isWriter(t, store.myUserId) ? writerName(full, t) : '');
  /* العدد من القائمة التي يفتحها الرابط؛ والمجلس المؤرشف خارج الهيكل فلا قائمة ولا مدار له */
  const listed = tasksOn && !archived && store.hierarchy.nodes.has('council:' + id);
  /* بنطاق صريح (كيان المجلس، بلا براند ولا مجلس محفوظين) كي يفتح القائمة التي عُدّت */
  const tasksHref = `#tasks?node=${enc('council:' + id)}&f_o=${enc(S(council.org_id))}&f_b=&f_c=`;
  const allTasks = listed && !hidden ? openTaskCount(store, { node: 'council:' + id }) : null;
  const canOpen = opts.canOpen || (() => true);
  const openTask = tasksOn ? (full.tasks || []).find(t => isCompletionTask(t, card)) || null : null;
  const links = !hidden && linksOn(store) ? councilLinks(full, id) : null;
  const overseen = overseenOrgs(full, council);
  const cmp = compareOf(store, council, card, { access, today, level, brandName, complete: isOwner });
  const say = councilSentence({ card, tally, today, meetings: tasksOn, works: mine.length, brand: brandName, filtered: isTagged() });
  const now = archived ? [] : councilNow({ card, tally, today, decisions: decisions.length, worst, meetings: tasksOn });
  const mi = isOwner ? latestForCouncil(miCached(), id) : null;
  const status = ownStatus(council);
  const outs = mine.filter(w => countedWork(w) && outOf(w)), outN = outs.length;

  const isOpen = (sec) => st.sec[sec] ?? (sec !== 'terms' && !narrow());
  const needs = card.status !== 'complete';
  const asked = byOther(openTask);
  const request = can && tasksOn && needs && asked ? `<span class="gv-note" data-gv-asked>الطلب من ${esc(asked)}</span>` : can && tasksOn && needs ? `<button type="button" class="btn primary" data-gv-request data-mut${online ? '' : ' disabled aria-describedby="gv-off"'}>${openTask ? 'حدّث مهمة الإكمال' : 'اطلب الإكمال'}</button>` : '';
  const seatN = card.seats ? `${card.seats.confirmed}/${card.seats.total}` : '';
  const reqN = card.reqs ? (card.reqs.seeded ? `${card.reqs.done}/${card.reqs.total}` : 'لم تُنشأ') : '';
  const linkN = links ? links.incoming.length + links.outgoing.length : 0;
  const jumps = [
    card.seats && ['seats', 'المقاعد', seatN, card.seats.complete ? 'good' : 'warn'],
    card.reqs && ['reqs', 'المتطلبات', reqN, card.reqs.overdue ? 'danger' : card.reqs.complete ? 'good' : 'warn'],
    tasksOn && ['tasks', 'المهام', F ? F.number : T.own.length, (F ? F.followed.late : T.own.some(t => t.late)) ? 'danger' : ''],
    !hidden && ['works', 'الأعمال', tally.late ? `${tally.n} · متأخر ${tally.late}` : tally.n, tally.late ? 'danger' : ''],
    (links || overseen.length) && ['links', 'الروابط', linkN + overseen.length, ''],
    cmp && ['compare', 'قارن', '', '']
  ].filter(Boolean);
  const fold = (sec, title, n, body, extra = '') => `<details class="gv-sec gv-fold" data-gv-sec="${sec}"${isOpen(sec) ? ' open' : ''}>
      <summary><h3 class="gv-h3" tabindex="-1">${title}${n ? ` <small class="tnum">${n}</small>` : ''}</h3></summary>${extra}<div class="gv-body">${body}</div></details>`;
  const sub = [card.kind ? `<span class="kind-chip" data-kind="${attr(card.kind.id)}">${esc(card.kind.label)}</span>` : '',
    card.org ? `<a href="${attr(orgHref(card.org.id))}">${esc(card.org.name)}</a>` : `<span>${NO_ORG_LABEL}</span>`,
    card.brand ? `<a href="#brands?b=${attr(enc(card.brand.id))}">◆ ${esc(nm(card.brand.name))}</a>` : ''].filter(Boolean).join('<i aria-hidden="true">·</i>');

  const html = `<article class="gv-page" data-council-page="${attr(id)}">
    ${crumbsHtml(crumbsFor(full, { kind: 'council', id }), { extraClass: 'gv-crumbs' })}
    <header class="gv-head" data-tone="${archived ? 'none' : say.tone}">
      <div class="gv-id">
        <p class="gv-sub">${sub}${archived || status === 'archived' ? '<span class="badge-archived">مؤرشف</span>' : status === 'paused' ? `<span class="badge-paused">${STATUS_LABEL.paused}</span>` : ''}</p>
        <h2 class="gv-name"><span aria-hidden="true">${esc(council.icon || '🏛')}</span> ${esc(nm(council.name_ar || ''))}</h2>
        ${archived ? '' : `<p class="gv-say" data-gv-say role="status">${esc(say.text)}</p>`}
        ${hidden ? '<p class="gv-note" data-gv-hidden>أعمال المجلس غير متاحة لحسابك.</p>' : ''}
        ${archived ? '<p class="gv-note">المجلس مؤرشف: للقراءة فقط' + (writer && !lead ? '، ويُستعاد من ⚙.' : '.') + '</p>' : ''}
        <div class="gv-acts">
          ${request}
          ${archived ? '' : `<a class="btn" href="#meeting?c=${attr(enc(id))}">▶ وضع الاجتماع</a>`}
          ${!archived ? editInOpsHtml(writer || (lead && F && mayFinishHere(store, F)), 'btn', writer ? undefined : FINISH_IN_OPS) : ''}
          ${writer && !lead ? '<button type="button" class="btn-icon" data-gv-gear data-mut aria-haspopup="menu" aria-label="إدارة المجلس" title="تعديل المجلس وإدارته">⚙</button>' : ''}
          <a class="gv-all" href="#councils?gv=councils&f_o=">كل المجالس ←</a>
        </div>
        ${!online && can && tasksOn ? '<p class="gv-note" id="gv-off" data-gv-offline>دون اتصال: القراءة متاحة، و«اطلب الإكمال» والجدولة يحتاجان الاتصال.</p>' : ''}
      </div>
      ${card.seats ? `<div class="gv-arc">${card.seats.total <= 12 ? seatArcSvg(card.seats.list, { size: 'lg', label: nm(card.name) }) : ''}
        <p class="gv-arc-n tnum"><b>${seatN}</b><span>مقعد مثبت</span></p><p class="gv-arc-l tnum" data-gv-seatline>${esc(card.seats.line)}</p></div>` : ''}
    </header>
    ${now.length ? `<section class="gv-now" aria-label="المطلوب الآن"><h3 class="gv-now-h">المطلوب الآن</h3><ol>${now.map(x => `<li data-now="${x.key}" data-tone="${x.tone}"><a href="${attr(x.href || councilLink(full, id, level, x.sec))}"${x.href ? '' : ` data-jump="${x.sec}"`}>${esc(x.text)}</a></li>`).join('')}</ol></section>` : ''}
    <nav class="gv-jump" aria-label="أقسام المجلس"><ul>${jumps.map(([k, l, n, tone]) => `<li><a href="${attr(councilLink(full, id, level, k))}" data-jump="${k}"${tone ? ` data-tone="${tone}"` : ''}>${l}${n !== '' ? ` <b class="tnum">${esc(S(n))}</b>` : ''}</a></li>`).join('')}</ul></nav>
    ${card.seats || card.reqs ? `<div class="gv-two">
      ${card.seats ? '<section class="gv-sec" data-gv-sec="seats"><h3 class="gv-h3" tabindex="-1">المقاعد</h3><div class="gv-body" data-gv-host="seats"></div></section>' : ''}
      ${card.reqs ? '<section class="gv-sec" data-gv-sec="reqs"><h3 class="gv-h3" tabindex="-1">المتطلبات</h3><div class="gv-body" data-gv-host="reqs"></div></section>' : ''}</div>` : ''}
    ${tasksOn || decisions.length ? `<section class="gv-sec" data-gv-sec="tasks"><h3 class="gv-h3" tabindex="-1">المهام والاجتماع</h3><div class="gv-body">${tasksHtml({ card, T, shared: F ? { html: councilTasksHtml(store, council, F, { lead, archived }), by: byOther((full.tasks || []).find(t => S(t.id) === S(card.meeting?.taskId))) } : null, tasksHref: listed ? tasksHref : '', allTasks, decisions, can: can && canActOn(store, council), decide: !archived && store.canWrite && !!store.decisionsEnabled, online, tasksOn })}</div></section>` : ''}
    ${hidden ? '' : fold('works', 'المحافظ والأعمال', `${count(tally.n, 'work')}${tally.late ? ` · متأخر ${tally.late}` : ''}`,
      `${mine.length ? `<p class="gv-verdict">${verdictLine(lateNote(V, F, tally))}${outN ? `<small class="vd-flow" data-gv-out>${count(outN, 'work')} ${[...new Set(outs.map(outOf))].join(' و')}: معروضة خافتة ولا تُعدّ.</small>` : ''}</p>` : ''}
      ${branch.groups.length ? branchHtml(store, branch, { open: st.nodes || openPath(branch.groups, (w) => countedWork(w) && !outOf(w) && verdictOf(store, w, today) === 'late'), today, outOf }) : '<p class="it-muted">لا محافظ ولا أعمال على هذا المجلس بعد.</p>'}${mine.length && !archived ? `<p class="gv-more-l"><a href="#orbit?c=${attr(enc(id))}">أعمال المجلس في المدار ←</a></p>` : ''}`)}
    ${links || overseen.length ? fold('links', 'يخدم ويُخدَم', linkN + overseen.length || '', linksHtml({ links, overseen, canAdd: can && !!links })) : ''}
    ${cmp ? fold('compare', 'قارن', '', compareHtml(cmp, card, hidden)) : ''}
    ${termsHtml(store, council, { can, mi, isOpen, fold })}
  </article>`;

  /* إعادة الرسم في المكان: التمرير والتركيز كما كانا */
  const y = window.scrollY, act = document.activeElement, fk = keep && root.contains(act) ? focusKey(act) : null;
  const rowKey = fk ? focusKey(act.closest?.('[data-seat].st-seat, [data-req], [data-gv-task]')) : null;
  root.innerHTML = html;
  const page = root.firstElementChild;
  const again = () => {
    if (!page.isConnected && !root.querySelector(`[data-council-page="${CSS.escape(id)}"]`)) return;   /* غادر الصفحة */
    const c = (store.allCouncils || []).find(x => S(x.id) === id);
    if (c) draw(root, store, router, c, access, opts, { keep: true }); else router.refresh();
  };
  const seatHost = page.querySelector('[data-gv-host="seats"]'), reqHost = page.querySelector('[data-gv-host="reqs"]');
  if (seatHost) renderSeatsOf(seatHost, store, council, { can, after: again });
  if (reqHost) renderReqsOf(reqHost, store, council, { can, after: again, openDone: st.reqDone, onToggle: (v) => { st.reqDone = v; } });
  /* رابط لا يفتح لهذا المستخدم (كيان بلا «المحافظ» مثلاً) يُعرض نصاً: لا يُخرجه من الصفحة ولا ينقل مستواه */
  page.querySelectorAll('a[href^="#"]').forEach(a => { if (canOpen(a.getAttribute('href'))) return; const t = document.createElement('span'); t.className = a.className; t.append(...a.childNodes); a.replaceWith(t); });
  bind(page, { store, router, council, card, again, can, decisions, id, st, lead, F: lead ? null : F });
  if (keep) {
    const el = uniqueEl(root, fk) || root.querySelector(rowKey || null)?.querySelector('button, summary, a');
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
    if (window.scrollY !== y) window.scrollTo({ top: y, behavior: 'instant' });
  }
  /* اكتمال المهمة المسندة ← «منجز»، ثم مهمة الإكمال بحال المجلس الآن (قد أكمله غير صاحبها)؛ لا في «القيادة» ولا بلا صلاحية */
  if (can && online) Promise.resolve(reqsOn(store) ? syncReqs(store, [council]) : 0).then(() => syncCompletion(store, council));
}

function tasksHtml({ card, T, shared, tasksHref, allTasks, decisions, can, decide, online, tasksOn }) {
  const m = card.meeting;
  const meet = !tasksOn ? '' : `<p class="cc-meet${m ? '' : ' none'}" data-gv-meeting="${attr(m?.date || '')}"><span aria-hidden="true">📅</span>
      <span>${m ? `الاجتماع القادم: <b>${esc(dualDate(m.date))}</b>` : 'لا اجتماع مجدول'}</span>
      ${shared?.by ? `<small class="gv-note" data-gv-by>الموعد من ${esc(shared.by)}، ولا يعدّله غير كاتبه.</small>` : can ? `<button type="button" class="btn sm" data-gv-schedule data-mut${online ? '' : ' disabled aria-describedby="gv-off"'}>${m ? 'تعديل' : 'جدولة'}</button>` : ''}</p>`;
  const dec = decisions.length ? `<div class="gv-dec"><h4 class="gv-h4">قرارات معلّقة <small class="tnum">${decisions.length}</small></h4><ul class="gv-list">${decisions.map(w => `<li data-gv-dec="${attr(w.id)}">
      <span class="gv-li-t"><a href="${attr(w.href)}">${esc(nm(w.title))}</a><small>${esc(w.sub)}</small></span>
      ${decide ? `<button type="button" class="btn sm" data-gv-decide="${attr(w.id)}">اعتمد القرار</button>` : ''}<div class="gv-form" hidden></div></li>`).join('')}</ul></div>` : '';
  const own = !tasksOn ? '' : `${shared ? shared.html : `<h4 class="gv-h4">مهام المجلس <small class="tnum">${T.own.length}</small></h4><p class="gv-note" data-gv-private>المهام هنا مهامك أنت، ولا يراها بقية الأعضاء.</p>${T.own.length ? `<ul class="gv-list">${T.own.map(t => `<li data-gv-task="${attr(t.id)}"${t.late ? ' data-late' : ''}>
      ${can ? `<button type="button" class="gv-tick" data-gv-done="${attr(t.id)}" data-mut aria-label="${attr('أنجز: ' + t.title)}"></button>` : ''}
      <span class="gv-li-t"><span>${esc(t.title)}</span><small>${t.due ? `${t.late ? '⚠ متأخرة · ' : ''}${esc(dualDate(t.due))}` : 'بلا موعد'}${t.assignee ? ` · ${esc(t.assignee)}` : ''}</small></span></li>`).join('')}</ul>` : '<p class="it-muted">لا مهام مفتوحة على المجلس.</p>'}`}
      ${tasksHref ? `<p class="gv-more-l"><a href="${attr(tasksHref)}" data-gv-alltasks>${allTasks ? `${shared ? 'مهامك على' : 'كل مهام'} المجلس وأعماله (${allTasks}) ←` : shared ? 'مهامك على المجلس ←' : 'كل مهام المجلس ←'}</a></p>` : ''}`;
  return `${meet}<div class="gv-tasks${dec ? ' two' : ''}">${dec}<div>${own}</div></div>`;
}

const roles = (xs) => `<span class="gv-role">${esc(xs.join('، '))}</span>`;
const place = (p) => `<a class="gv-place" href="#council?id=${attr(enc(p.councilId))}">🔗 ${esc([p.org?.name, nm(p.council)].filter(Boolean).join(' · '))}</a>`;
function linksHtml({ links, overseen, canAdd }) {
  const inc = links?.incoming || [], out = links?.outgoing || [];
  const list = (items) => `<ul class="gv-list">${items.join('')}</ul>`;
  return `<div class="gv-links">
    ${links ? `<div><h4 class="gv-h4">يخدم هذا المجلس <small class="tnum">${inc.length}</small></h4>
      ${inc.length ? list(inc.map(x => `<li data-gv-in="${attr(x.id)}"><span class="gv-li-t"><a href="#item?id=${attr(enc(x.id))}">${esc(nm(x.name))}</a> ${roles(x.roles)}</span>${place(x.from)}</li>`)) : '<p class="it-muted">لا أعمال من مجالس أخرى.</p>'}
      ${canAdd ? '<button type="button" class="btn sm ghost" data-gv-link data-mut>＋ ربط عمل يخدمه</button>' : ''}</div>
    <div><h4 class="gv-h4">وأعماله تخدم <small class="tnum">${out.length}</small></h4>
      ${out.length ? list(out.map(x => `<li data-gv-outlink="${attr(x.id)}"><span class="gv-li-t"><a href="#item?id=${attr(enc(x.id))}">${esc(nm(x.name))}</a></span>${x.to.map(t => `<span class="gv-to">${roles(t.roles)} ${t.key.startsWith('council:') ? '' : `<a href="${attr(t.href)}">${esc(nm(t.name))}</a> `}${place(t)}</span>`).join('')}</li>`)) : '<p class="it-muted">لا روابط إلى خارجه.</p>'}</div>` : ''}
    ${overseen.length ? `<div><h4 class="gv-h4">ويشرف على كيانات أخرى <small class="tnum">${overseen.length}</small></h4>${list(overseen.map(o => `<li><span class="gv-li-t"><a href="${attr(orgHref(o.id))}">${esc(nm(o.name))}</a> ${roles([oversightRoles[o.role] || o.role])}</span></li>`))}</div>` : ''}
  </div>`;
}

/* المقارنة بالمجالس المرئية وحدها، وأرقام كل مجلس من بطاقته وعدّاد حكمه */
function compareOf(store, council, card, { access, today, level, brandName, complete }) {
  const all = buildCouncilCards(store.full, { councils: store.councils.filter(c => !c._virtual), today, seatsOn: seatsOn(store), reqsOn: reqsOn(store), byEntity: false }).all;
  const cmp = store.orgsEnabled ? councilCompare(all, all.find(c => c.id === card.id) || null, { full: store.full, complete }) : null;
  if (!cmp) return null;
  const late = new Map();
  if (seesPortfolios(access)) for (const g of [cmp.org, cmp.type]) for (const c of g?.rows || []) if (!late.has(c.id)) late.set(c.id, verdictTally(store, worksInCouncils(store, [c.id], { access, level, openCouncil: c.id }), today).late);
  return { ...cmp, late, brandName, link: (id) => councilLink(store.full, id, level) };
}
function compareHtml(cmp, card, hidden) {
  const table = (g, title, showOrg) => !g ? '' : `<div class="gv-cmp"><h4 class="gv-h4">${esc(title)} <small class="tnum">${g.total}</small></h4>
    <ul class="gv-cmp-l">${g.rows.map(c => `<li${c.id === card.id ? ' class="is-me" aria-current="true"' : ''} data-gv-cmp="${attr(c.id)}">
      ${c.id === card.id ? `<b>${esc(nm(c.name))}</b>` : `<a href="${attr(cmp.link(c.id))}">${esc(nm(c.name))}</a>`}${showOrg && c.org ? `<small>${esc(c.org.name)}</small>` : ''}
      <span class="gv-cmp-b" aria-hidden="true"><i style="width:${c.pct}%"></i></span>
      <span class="gv-cmp-n tnum">${[c.seats ? `المقاعد ${c.seats.confirmed}/${c.seats.total}` : '', c.reqs ? (c.reqs.seeded ? `المتطلبات ${c.reqs.done}/${c.reqs.total}` : 'بلا متطلبات') : ''].filter(Boolean).join(' · ')}${!hidden && cmp.late.get(c.id) ? ` · <em>${cmp.brandName ? esc(cmp.brandName) + ': ' : ''}متأخر ${cmp.late.get(c.id)}</em>` : ''}</span></li>`).join('')}</ul></div>`;
  return `<p class="gv-pos tnum" data-gv-pos>${esc(cmp.line)}</p><div class="gv-cmps">${table(cmp.org, `مجالس ${card.org?.name || ''}`, false)}${table(cmp.type, `«${card.kind?.label || ''}» في الكيانات`, true)}</div>
    ${cmp.missing.length ? `<p class="gv-more-l" data-gv-missing>بلا مجلس «${esc(card.kind.label)}»: ${cmp.missing.map(o => `<a href="${attr(orgHref(o.id))}">${esc(o.name)}</a>`).join('، ')}</p>` : ''}
    ${card.kind ? '<p class="gv-more-l"><a href="#councils?gv=councils&f_o=">كل المجالس بالنوع ←</a></p>' : ''}`;
}

function termsHtml(store, council, { can, mi, fold }) {
  const panel = termPanel(store, council, { can });
  const about = council.description_ar ? `<p class="gv-about">${esc(council.description_ar)}</p>` : '';
  const last = mi ? `<p data-gv-mi>آخر اجتماع مسجّل: <b>${esc(mi.title || 'اجتماع')}</b>${mi.started_at ? ` · ${esc(dualDate(mi.started_at))}` : ''}</p>` : '';
  return panel || about || last ? fold('terms', 'الدورات والتفويض والسجل', '', about + last + panel) : '';
}

function bind(page, { store, router, council, card, again, can, decisions, id, st, F }) {
  const on = (sel, fn) => page.querySelectorAll(sel).forEach(el => el.addEventListener('click', (e) => fn(el, e)));
  page.querySelectorAll('details[data-gv-sec]').forEach(d => d.addEventListener('toggle', () => { st.sec[d.dataset.gvSec] = d.open; }));
  page.querySelectorAll('details[data-gv-node]').forEach(d => d.addEventListener('toggle', () => {
    st.nodes = new Set([...page.querySelectorAll('details[data-gv-node][open]')].map(x => x.dataset.gvNode));
  }));
  /* «⋯» واحدة مفتوحة في كل مرة، وتُغلق بـEsc أو بالضغط خارجها */
  const shut = (keep) => page.querySelectorAll('.gv-more[open]').forEach(d => { if (d !== keep) d.open = false; });
  page.addEventListener('click', (e) => shut(e.target.closest('.gv-more')));
  page.addEventListener('keydown', (e) => { const d = e.key === 'Escape' && e.target.closest('.gv-more[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });
  on('[data-jump]', (el, e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); jumpTo(page, id, el.dataset.jump); });
  on('[data-gv-gear]', (el) => openObjectSheet({ store, router, kind: 'council', id: council.id, anchor: el, onDone: () => router.refresh() }));
  on('[data-gv-decide]', (el) => {
    const w = decisions.find(x => S(x.id) === el.dataset.gvDecide), row = findWorkRow(store.full, w?.id), box = el.parentElement.querySelector('.gv-form');
    if (!row) return;
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = decideFormHtml(w.sub);
    bindDecideForm(box.querySelector('form'), store, { tb: row.table, raw: row.row, name: row.row.name }, { onDone: again, onCancel: () => { box.hidden = true; box.innerHTML = ''; el.focus(); } });
  });
  if (F) bindCouncilTasks(page, store, council, F, { again });   /* من أُسندت إليه ينجز ولو لم يكن محرراً */
  if (!can) return;
  on('[data-gv-request]', () => requestCompletionFor(store, [council], { after: again }));
  on('[data-gv-schedule]', () => scheduleMeeting(store, card, { after: again }));
  bindTerms(page, store, council, again);
  if (!F) on('[data-gv-done]', (el) => finishWithToast(store, el.dataset.gvDone, again));
  on('[data-gv-link]', () => openLinkPicker(store, { title: `أي عمل يخدم «${nm(council.name_ar)}»؟`, onPick: (key) => {
    const m = /^item:(.+)$/.exec(S(key)), w = m && findWorkRow(store.full, m[1])?.row;
    if (!w) { toastError('اختر عملاً (منتجاً أو مبادرة أو مشروعاً)'); return; }
    if (!canLink(store, w)) { toastError('لا تملك حق ربط هذا العمل'); return; }
    openForm({ title: `ربط «${w.name || w.name_ar || ''}»`, confirmLabel: 'اربط',
      fields: [{ name: 'role', label: `صلته بـ«${nm(council.name_ar)}»`, type: 'select', value: 'serves', options: Object.entries(LINK_ROLES).map(([value, r]) => ({ value, label: r.ar })) }],
      confirm: async (d) => ((await addLink(store, w, 'council', id, d.role, { after: again })) ? undefined : false) });
  } }));
}
