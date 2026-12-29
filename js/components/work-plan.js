/**
 * components/work-plan.js (P3): «الجاهز، المتبقي، المتأخر» وسطر المهمة السريع وخطة العمل العامة، لصفحة العمل (views/item.js).
 * النموذج في work-page-model.js، والإنجاز في task-done.js، وكتابة المراحل في views/project.js.
 * المهام ما يحق للناظر رؤيته منها (task-core: visibleTasksOn): يعدّلها كاتبها وحده، وينجزها من تصل إليه. والمراحل مشتركة بصلاحية مجلس العمل. «القيادة» قراءة: لا سطر إضافة ولا خانات ولا أزرار.
 */
import { nameText as nm } from '../terms.js';
import { reportedOpen, waitPill } from '../cards-model.js';   /* v6_118 */
import { workSlots, generalPhases, emptyText, plannerText, plannerStateOf, shownRows, phaseRow, taskRow, planRow, KIND_WORD } from '../work-page-model.js';
import { planSplit } from '../plan-phases.js';
import { visibleTasksOn, worksUnder, isOpenTask, myTasks, mayEdit, mayFinish, sharingOn } from '../task-core.js';
import { createWorkTask, editWorkTask, removeTaskWithUndo, assigneeOf } from '../task-actions.js';
import { shareField } from './share-field.js';
import { openTaskForm, ensurePeopleList, phaseOptions } from './task-form.js';
import { sharableOn, openShareTasks } from './work-people.js';
import { fixCouncilName } from '../terms.js';
import { planAccess, enterPlan } from '../queue-actions.js';
import { focusKey, uniqueEl } from '../auto-refresh.js';
import { isDone } from '../health-model.js';
import { count } from '../ar.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { addPhaseModal, addMilestoneModal, editPhaseModal, deletePhase, donePhase } from '../views/project.js';
import { finishWithToast, reopenWithToast, tooSoon, dropRepeat } from './task-done.js';
import { offerUndo } from './undo.js';
import { toastFail, toastSuccess, toastSticky, friendlyError } from './toast.js';
import { openForm } from './modal.js';
import { ensureOwnersList } from './decisions-ui.js';
import { renderGantt } from './gantt.js';
import { renderPlanStatus } from './plan-status.js';
import { openInPlanner } from './planner-view.js';
import { isLeadView } from './hub-tabs.js';

const THIS = { product: 'هذا المنتج', initiative: 'هذه المبادرة', project: 'هذا المشروع' };
const SLOTS = { ready: ['✅', 'الجاهز', 'جاهز'], left: ['⏳', 'المتبقي', 'متبقٍّ'], late: ['🔴', 'المتأخر', 'متأخر'] };
const mq = globalThis.matchMedia?.('(max-width: 760px)');
const narrow = () => !!mq?.matches;

/* ما يجب أن يبقى بعد إعادة الرسم (auto-refresh): المسودة، وما فُتح أو طُوي، وما أُضيف في هذه الزيارة */
const MEM = new Map();
const hasDraft = (d) => !!(d.title || d.who || d.due || d.phase);
function memOf(id) {
  for (const [k, m] of MEM) if (k !== id) { if (hasDraft(m.draft)) MEM.set(k, { draft: m.draft, open: {}, added: [] }); else MEM.delete(k); }
  if (!MEM.has(id)) MEM.set(id, { draft: {}, open: {}, added: [] });
  return MEM.get(id);
}

/* الصفحة المعروضة: الكتابة قد تنتهي بعد أن أعاد الموجّه رسمها، فيُعاد رسم ما هو معروض الآن لا ما كان */
let current = null;
const repaint = (id) => { if (current?.id === id) current.paint(); };
mq?.addEventListener?.('change', () => current?.paint());
/* بعد الحفظ أو الحذف أو «تراجع» قد يزول العنصر المركَّز: التركيز إلى أول ما بقي من keys، لا إلى أعلى الصفحة.
   بمهلة قصيرة: النافذة والإشعار يُغلقان بعد إعادة الرسم. own: مفتاح العنصر الذي ضُغط، فالبقاء عليه ليس انتقالاً */
const HEADS = { task: ['[data-wp-head="tasks"]', '[data-wp-sum="left"]', '[data-wp-sum="late"]'], phase: ['[data-wp-head="stages"]', '[data-wp-sum="left"]', '[data-wp-sum="late"]'] };
const settle = (keys, own = null) => setTimeout(() => {
  const a = document.activeElement;
  if (a && a !== document.body && !a.closest('.toast') && !(own && a.matches(own))) return;   /* انتقل المستخدم بنفسه */
  for (const k of keys) { const el = uniqueEl(document, k); el?.focus({ preventScroll: true }); if (el && document.activeElement === el) return; }
}, 60);
const sel = (name, v) => `[data-${name}="${CSS.escape(String(v))}"]`;
/* مفتاح الزر نفسه في الصف التالي، وإلا السابق */
function besideKey(name, id) {
  const all = [...document.querySelectorAll(`[data-${name}]`)], i = all.findIndex(b => b.getAttribute('data-' + name) === String(id)), b = all[i + 1] || all[i - 1];
  return b ? [sel(name, b.getAttribute('data-' + name))] : [];
}

/**
 * workPage(store, router, item, kind) → أدوات صفحة العمل: slots(host) وline(host) وadd(host) وplan(host) وproject(host).
 * كل قطعة تُرسم في مضيفها ويُعاد رسمها وحدها بعد كل كتابة، ويبقى سطر الإضافة كما هو (التركيز فيه).
 */
export function workPage(store, router, item, kind) {
  const id = String(item.id), lead = isLeadView(), finished = isDone(item), acc = planAccess(store, item);
  const p = {
    store, router, item, kind, id, lead, finished, mem: memOf(id), painters: [],
    mayTask: store.tasksEnabled && !lead, mayPlan: acc.write && !lead, mayStage: (acc.write || acc.propose) && !lead,
    model: () => (p.m ??= workSlots(store, item, { added: p.mem.added })),
    paint() {
      const a = document.activeElement, key = p.painters.some(([h]) => h.contains(a)) ? focusKey(a) : null;
      p.m = null;
      for (const [host, draw] of p.painters) if (host.isConnected) draw(host);
      if (key && !a.isConnected) uniqueEl(document, key)?.focus({ preventScroll: true });
    }
  };
  current = p;
  const mount = (draw) => (host) => { p.painters.push([host, draw]); draw(host); wire(p, host); };
  p.slots = mount((h) => { h.innerHTML = slotsHtml(p); });
  p.line = mount((h) => { h.innerHTML = lineHtml(p); });
  p.add = (h) => { if (p.mayTask && !finished) addLine(p, h); };
  p.stages = mount((h) => { h.innerHTML = stagesHtml(p); });
  p.tasks = mount((h) => { h.innerHTML = tasksHtml(p); });
  p.planLate = mount((h) => { h.innerHTML = planLateHtml(p); });
  p.plan = (h) => planPanel(p, h);
  p.addStage = () => addPhaseModal(store, item, { onDone: () => router.refresh() });
  /* سطر المخطِّط في الترويسة يقود إلى مجموعته في «المتأخر»، أو إلى «خطة المخطِّط» إن لم يفت فيها موعد. يعيد true إن كان الهدف في هذا التبويب */
  p.showPlanner = (tab) => {
    const late = !!p.model().late.plan.length;
    p.mem.open[late ? 'late' : 'part:planner'] = true;
    if (tab !== (late ? 'overview' : 'plan')) return false;
    if (late) p.paint();
    const part = late ? null : document.querySelector('[data-wp-part="planner"]'), g = late ? document.getElementById('wp-plan-late') : part?.firstElementChild;
    if (part) part.open = true;
    g?.scrollIntoView({ block: 'center' }); g?.focus({ preventScroll: true });
    return !!g;
  };
  p.project = (h) => {
    if (store.tasksEnabled) { const s = section(h, 'data-wp-mine'); s.innerHTML = tasksHead(p); p.add(s.appendChild(div())); p.tasks(s.appendChild(div())); }
    p.planLate(h.appendChild(div()));
  };
  return p;
}
const div = () => document.createElement('div');
function section(host, name) { const s = document.createElement('section'); s.className = 'card wp-card'; s.setAttribute(name, ''); return host.appendChild(s); }

/* ─── الصفوف ─── */
const busy = new Map();   /* ما يُحفظ الآن وما ستصير إليه خانته: تبقى كذلك وإن أُعيد الرسم */
const tickHtml = (r, label, checked = false) => `<label class="wp-tick"><input type="checkbox" data-wt-tick="${attr(r.key)}"${busy.get(r.key) ?? checked ? ' checked' : ''} aria-label="${attr(label)}"></label>`;
const tickLabel = (r) => `أنجزت: ${KIND_WORD[r.kind]} «${nm(r.name)}»`;
const mayTick = (p, r) => !r.plan && r.slot !== 'ready' && (r.kind === 'task' ? p.mayTask && mayFinish(p.store, r.raw) : ['phase', 'milestone', 'action'].includes(r.kind) && p.mayPlan);
const lockHtml = '<span class="wp-lock" role="img" aria-label="لك وحدك" title="لك وحدك">🔒</span>';
function rowHtml(p, r) {
  const name = r.key.startsWith('work:') ? `<a href="#item?id=${attr(encodeURIComponent(r.id))}"${r.title ? ` title="${attr(r.title)}"` : ''}>${esc(nm(r.name))}</a>` : esc(nm(r.name));
  return `<li class="wp-row" data-wp-row="${attr(r.key)}"${r.slot === 'late' ? ' data-late' : ''}>${mayTick(p, r) ? tickHtml(r, tickLabel(r)) : ''}
    <span class="wp-main"><span class="wp-name">${KIND_WORD[r.kind]}: ${name}${r.own && r.lock ? ' ' + lockHtml : ''}</span><small${r.title ? ` title="${attr(r.title)}"` : ''}>${esc(nm(r.small))}</small></span></li>`;
}
/* قائمة بحدّها، والباقي ينكشف في مكانه */
function listHtml(p, rows, slot, group) {
  const key = `${slot}:${group}`, all = !!p.mem.open['all:' + key], shown = shownRows(rows, slot, { narrow: narrow(), all }), rest = rows.length - shown.length;
  return `<ul class="wp-list">${shown.map(r => rowHtml(p, r)).join('')}</ul>${rest || all ? `<button type="button" class="btn sm wp-more" data-wp-all="${key}" aria-expanded="${all}">${all ? 'أظهر أقل' : `أظهر الباقي (${rest})`}</button>` : ''}`;
}
const planFoot = '<p class="wp-foot">تُنجَز في خطتها في المخطِّط. <button type="button" class="wp-link" data-wp-open-plan>افتح الخطة ↗</button></p>';
function planGroupHtml(p, s, slot) {
  if (!s.plan.length) return '';
  const title = `في خطة المخطِّط · ${s.plan.length}`, body = listHtml(p, s.plan, slot, 'plan') + planFoot;
  if (slot === 'late' || !s.rows.length) return `<div data-wp-plan="${slot}"><p class="wp-group" id="wp-plan-${slot}" tabindex="-1">${title}</p>${body}</div>`;
  const key = 'plan:' + slot;
  return `<details class="wp-fold" data-wp-plan="${slot}"${p.mem.open[key] ? ' open' : ''}><summary data-wp-sum="${key}">${title}</summary>${body}</details>`;
}

/* ─── القوائم الثلاث ─── */
function slotsHtml(p) {
  const m = p.model(), thin = narrow(), order = thin ? ['late', 'left', 'ready'] : ['ready', 'left', 'late'];
  if (m.cancelled) return '';
  if (m.empty) {
    if (p.lead || p.finished) return `<div class="wp-empty" data-wp-empty><p><b>لا خطة عامة ولا مهام بعد.</b></p></div>`;
    return `<div class="wp-empty" data-wp-empty><p><b>لا خطة ولا مهام بعد</b></p><p>${p.mayStage ? 'اكتب أول مهمة هنا، أو أضف أول مرحلة بموعدها.' : 'اكتب أول مهمة هنا.'}</p>${p.mayStage ? '<button type="button" class="btn" data-wp-stage="phase">＋ مرحلة</button>' : ''}</div>`;
  }
  const first = order.find(k => m[k].n !== 0);
  const slot = (k) => {
    const s = m[k], [icon, title] = SLOTS[k], open = p.mem.open[k] ?? (!thin || k === first), wait = k === 'late' ? plannerText(m.planner) : '';
    const heads = k === 'late' && s.rows.length && s.plan.length;
    return `<details class="wp-slot" data-slot="${k}"${open ? ' open' : ''}><summary data-wp-sum="${k}"><span aria-hidden="true">${icon}</span> ${title} <b class="tnum" data-wp-n="${s.n ?? ''}">${s.n ?? '…'}</b></summary>
      ${k === 'late' && m.note ? `<p class="wp-note" data-wp-note>${m.note}</p>` : ''}
      ${heads ? `<p class="wp-group">في الخطة العامة · ${s.rows.length}</p>` : ''}${s.rows.length ? listHtml(p, s.rows, k, 'own') : ''}
      ${planGroupHtml(p, s, k)}
      ${s.n || (s.n === null && wait) ? '' : `<p class="wp-none">${esc(emptyText(k, m))}</p>`}
      ${wait ? `<p class="wp-none" data-wp-wait>${wait}</p>` : ''}</details>`;
  };
  return `<div class="wp-slots">${order.map(slot).join('')}</div>${p.lead && m.tasks ? `<p class="wp-private">منها ${m.tasks} من مهامك، ولا يراها غيرك.</p>` : ''}${shareLineHtml(p)}`;
}
/* v6_115: مهام كتبتُها قبل أن يتابع العمل مجلس. تُشارك باختيار كاتبها وحده */
function shareLineHtml(p) {
  const n = p.mayTask ? sharableOn(p.store, p.item).length : 0;
  return n ? `<p class="wp-foot"><button type="button" class="wp-link" data-wp-share data-mut>شارك مهامك القائمة هنا (${n})…</button></p>` : '';
}
/* على بقية التبويبات: سطر واحد يعيد إلى «نظرة» */
function lineHtml(p) {
  const m = p.model();
  if (m.cancelled || m.empty) return '';
  return `<p class="wp-line" data-wp-line>${['ready', 'left', 'late'].map(k => `<a href="#item?id=${attr(encodeURIComponent(p.id))}"><span aria-hidden="true">${SLOTS[k][0]}</span> <span class="tnum">${m[k].n ?? '…'}</span> ${SLOTS[k][2]}</a>`).join('')}</p>`;
}

/* ─── سطر المهمة السريع ─── */
const lockLine = (who) => `🔒 ما تكتبه هنا تراه أنت وحدك${who ? `، ولن تصل المهمة إلى ${who}` : ''}.`;
function addLine(p, host) {
  const d = p.mem.draft, label = `مهمة جديدة على ${THIS[p.kind]}`, on = sharingOn(p.store.full), phases = on ? phaseOptions(p.store, p.id, d.phase) : '';
  host.innerHTML = `<form class="wp-add" data-wp-add novalidate>
    <div class="wp-add-row"><input type="text" data-wp-title name="title" maxlength="300" autocomplete="off" placeholder="${label}" aria-label="${label}"><button type="submit" class="btn primary" data-wp-submit>أضف</button></div>
    <div class="wp-add-more" hidden><label>من ينفّذها؟<input type="text" data-wp-who name="who" list="dc-owners" maxlength="80" autocomplete="off"></label><label>الموعد<input type="date" data-wp-due name="due"></label>${phases ? `<label>المرحلة<select data-wp-phase name="phase">${phases}</select></label>` : ''}</div>
    ${on ? '<div data-wp-reach></div>' : '<p class="wp-private" data-wp-private></p>'}</form>`;
  const f = host.firstElementChild, el = f.elements, id = p.id;
  if (on) el.who.setAttribute('list', ensurePeopleList(p.store)); else ensureOwnersList(p.store);
  const share = shareField(on ? f.querySelector('[data-wp-reach]') : null, p.store, () => ({ link_level: 'item', link_id: id, ...assigneeOf(p.store, d.who) }), { mem: p.mem.share ??= {} });
  const sync = () => {
    f.querySelector('.wp-add-more').hidden = !hasDraft(d);
    if (on) share.sync(); else f.querySelector('[data-wp-private]').textContent = lockLine(String(d.who || '').trim());
  };
  const fill = () => { for (const k of ['title', 'who', 'due', 'phase']) if (el[k]) el[k].value = d[k] || ''; sync(); };
  p.fillAdd = fill;
  const clear = () => { d.title = d.who = d.due = d.phase = ''; fill(); };
  fill();
  f.addEventListener('input', (e) => { d.title = el.title.value; d.who = el.who.value; d.due = el.due.value; d.phase = el.phase?.value || ''; if (e.target.closest('[data-wp-reach]')) return; sync(); });
  f.addEventListener('keydown', (e) => { if (e.key === 'Escape' && hasDraft(d)) { e.stopPropagation(); clear(); el.title.focus(); } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = { title: String(d.title || '').trim(), assignee: String(d.who || '').trim(), due: d.due || '', ...(on ? { phase: d.phase || '', share: share.patch() } : {}) };
    el.title.focus();
    if (!v.title) return;
    clear();   /* يُفرَّغ فوراً: تُكتب التالية والأولى تُحفظ */
    save(v);
  });
  async function save(v) {
    try {
      const t = await createWorkTask(p.store, p.item, v), y = f.getBoundingClientRect().top;
      p.mem.added.push(String(t.id));
      p.mem.open[taskRow(t, riyadhToday()).slot] = true;
      repaint(id);
      if (f.isConnected) window.scrollBy(0, f.getBoundingClientRect().top - y);   /* الحقل في مكانه وإن طالت القائمة فوقه */
      offerUndo('أُضيفت المهمة', () => p.store.taskRemove(t.id), () => { repaint(id); settle(HEADS.task); });
    } catch (err) {
      /* المرفوضة لا تضيع: تعود إلى مسودة هذا العمل وإن غادره، فإن بُدئت غيرها ففي إشعار باسمها */
      if (!MEM.has(id)) MEM.set(id, { draft: {}, open: {}, added: [] });
      const now = MEM.get(id).draft;
      if (hasDraft(now)) { toastSticky(`تعذّر حفظ المهمة «${v.title}»: ${friendlyError(err?.message || '')}`, { retry: () => save(v) }); return; }
      toastFail('حفظ المهمة', err);
      Object.assign(now, { title: v.title, who: v.assignee, due: v.due, phase: v.phase || '' });
      if (current?.id === id) current.fillAdd?.();
    }
  }
}

/* ─── الأفعال ─── */
function wire(p, host) {
  host.addEventListener('click', (e) => {
    const sum = e.target.closest('[data-wp-sum]');
    if (sum) { p.mem.open[sum.dataset.wpSum] = !sum.parentElement.open; return; }   /* قبل أن يتبدّل */
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, near = d.wpDel ? besideKey('wp-del', d.wpDel) : [];
    /* يُستدعى بعد الكتابة وبعد «تراجع»: إلى الصف نفسه إن وُجد، وإلا جاره */
    const done = { onDone: () => { p.router.refresh(); settle([...(d.wpEdit || d.wpDel ? [sel(d.wpEdit ? 'wp-edit' : 'wp-del', d.wpEdit || d.wpDel)] : []), ...near, ...HEADS.phase]); } };
    if (d.wpOpenPlan !== undefined) openInPlanner(p.item.planner_project_id);
    else if (d.wpAll) { const k = 'all:' + d.wpAll; p.mem.open[k] = !p.mem.open[k]; p.paint(); }
    else if (d.wpShare !== undefined) openShareTasks(p.store, sharableOn(p.store, p.item), 'work', { council: followName(p), after: () => { repaint(p.id); settle(HEADS.task); } });
    else if (d.wpStage === 'phase') addPhaseModal(p.store, p.item, done);
    else if (d.wpStage === 'milestone') addMilestoneModal(p.store, p.item, done);
    else if (d.wpEdit || d.wpDel) { const x = phaseOf(p, d.wpEdit || d.wpDel); if (x) (d.wpEdit ? editPhaseModal : deletePhase)(p.store, p.item, x, done); }
    else if (d.wtEdit || d.wtDel) { const t = taskOf(p, d.wtEdit || d.wtDel); if (t) (d.wtEdit ? editTask : deleteTask)(p, t); }
  });
  host.addEventListener('change', (e) => { if (e.target.dataset?.wtTick) tick(p, e.target); });
  host.addEventListener('keydown', (e) => { if (e.target.dataset?.wtTick) dropRepeat(p.store, e); });
}
const followName = (p) => nm(fixCouncilName((p.store.full.councils || []).find(c => String(c.id) === String(p.item.follow_council_id))?.name_ar || 'مجلسه'));
const phaseOf = (p, id) => generalPhases(p.store, p.id).find(x => String(x.id) === String(id));
const taskOf = (p, id) => (p.store.full?.tasks || []).find(t => String(t.id) === String(id));

async function tick(p, box) {
  const key = box.dataset.wtTick, [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  if (busy.has(key)) { box.checked = !box.checked; return; }
  if (tooSoon(p.store, box)) return;
  /* بعد الإنجاز ينتقل التركيز إلى الخانة التالية، وإلا إلى عنوان القائمة */
  const all = [...box.closest('ul').querySelectorAll('[data-wt-tick]')], i = all.indexOf(box), next = (all[i + 1] || all[i - 1])?.dataset.wtTick;
  const own = sel('wt-tick', key), head = focusKey(box.closest('details, section')?.querySelector('summary, [data-wp-head]'));
  const move = () => settle([...(next ? [sel('wt-tick', next)] : []), head], own), back = () => settle([own, head]);
  if (kind === 'phase') {
    const x = phaseOf(p, id);
    if (!x) return;
    if (x.is_milestone) box.checked = false;   /* يسأل أولاً، ويُعلَّم بعد الحفظ */
    let first = true;
    busy.set(key, true);   /* حفظ بطيء ونقرة ثانية: كتابة واحدة وسطر سجل واحد */
    let ok = false;
    try { ok = await donePhase(p.store, p.item, x, { onDone: () => { p.router.refresh(); first ? move() : back(); first = false; } }); }
    finally { busy.delete(key); if (!ok && !x.is_milestone) repaint(p.id); }
    return;
  }
  busy.set(key, box.checked);
  let first = true;
  const after = () => { repaint(p.id); if (!first) back(); first = false; };   /* الثانية بعد «تراجع» */
  try {
    if (kind === 'task' && !box.checked) { if (await reopenWithToast(p.store, id)) toastSuccess('عادت المهمة مفتوحة'); }
    else if (kind === 'task') await finishWithToast(p.store, id, after);
    else { await doneAction(p, id, back); }
  } catch (err) { toastFail(kind === 'task' ? 'تحديث المهمة' : 'إنجاز التكليف', err); }
  finally { busy.delete(key); }
  repaint(p.id); move();
}
/* التكليف على القرار سجل المجلس: بوابته قبل كل كتابة، و«تراجع» منها */
async function doneAction(p, id, back) {
  const set = async (v) => { enterPlan(p.store, p.item); await p.store.setActionDone(id, v); };
  await set(true);
  offerUndo('أُنجز التكليف', () => set(false), () => { repaint(p.id); back(); });
}
function editTask(p, t) {
  if (sharingOn(p.store.full)) return openTaskForm(p.store, { title: 'تعديل المهمة', task: t, after: () => { repaint(p.id); settle([sel('wt-edit', t.id), ...HEADS.task]); } });
  openForm({ title: 'تعديل المهمة', fields: [
    { name: 'title', label: 'المهمة', required: true, value: t.title || '' },
    { name: 'assignee', label: 'من ينفّذها؟', value: t.assignee || '', help: 'المهمة تراها أنت وحدك، ولا تصل إليه.' },
    { name: 'due', label: 'الموعد', type: 'date', value: String(t.due_date || '').slice(0, 10) }
  ], confirm: async (v) => {
    try {
      const undo = await editWorkTask(p.store, t, v);
      if (!undo) return;   /* لم يتغيّر شيء */
      repaint(p.id);
      offerUndo('حُفظت المهمة', undo, () => { repaint(p.id); settle([sel('wt-edit', t.id), ...HEADS.task]); });
    } catch (e) { toastFail('حفظ المهمة', e); return false; }
  } });
  ensureOwnersList(p.store);
  document.querySelector('#modal-body [data-name="assignee"]')?.setAttribute('list', 'dc-owners');
}
async function deleteTask(p, t) {
  const near = besideKey('wt-del', t.id);
  try {
    const undo = await removeTaskWithUndo(p.store, t);
    repaint(p.id); settle([...near, ...HEADS.task]);
    offerUndo('حُذفت المهمة', undo, () => { repaint(p.id); settle([sel('wt-del', t.id), ...HEADS.task]); });
  } catch (e) { toastFail('حذف المهمة', e); }
}

/* ─── «المهام والخطة» ─── */
function planPanel(p, host) {
  const { store, item } = p;
  p.add(host.appendChild(div()));
  p.stages(section(host, 'data-wp-stages'));
  if (store.tasksEnabled) p.tasks(section(host, 'data-wp-mine'));
  const phases = generalPhases(store, p.id);
  if (phases.length) fold(host, 'gantt', 'الجدول الزمني', !narrow(), (h) => renderGantt(h, phases, p.mayStage ? { onPhaseClick: (x) => editPhaseModal(store, item, x, { onDone: () => p.router.refresh() }) } : {}));
  fold(host, 'planner', 'خطة المخطِّط', !phases.length, (h) => plannerPlan(p, h));

  /* المحتوى يُرسم عند الفتح: الجانت يقيس عرضه */
  function fold(root, key, title, open, draw) {
    const d = document.createElement('details');
    d.className = 'card wp-card wp-part'; d.dataset.wpPart = key;
    d.innerHTML = `<summary data-wp-sum="part:${key}">${title}</summary><div></div>`;
    d.open = p.mem.open['part:' + key] ?? open;
    root.appendChild(d);
    let drawn = false;
    const fill = () => { if (d.open && !drawn) { drawn = true; draw(d.lastElementChild); } };
    d.firstElementChild.addEventListener('click', () => { p.mem.open['part:' + key] = !d.open; });
    d.addEventListener('toggle', fill);
    fill();
  }
}
function plannerPlan(p, h) {
  const { store, item } = p, phases = store.planPhasesOf(item);
  if (phases) return renderPlanStatus(h, store, item, phases);
  if (item.planner_project_id) { h.innerHTML = `<p class="wp-none">${plannerText(p.model().planner) || 'خطته في المخطِّط بلا مهام بعد.'}</p><button type="button" class="btn sm" data-a="open-plan">افتح الخطة ↗</button>`; return; }
  h.innerHTML = `<p class="wp-none">لا خطة مربوطة في المخطِّط.</p>${store.canWrite && !store.isProposer && !p.lead && !p.finished
    ? `<div class="wp-acts"><button type="button" class="btn sm" data-a="link-plan">🔗 ربط خطة</button><button type="button" class="btn sm" data-a="create-plan">＋ أنشئ خطة ل${THIS[p.kind]}</button></div>` : ''}`;
}
function stagesHtml(p) {
  const today = riyadhToday(), all = generalPhases(p.store, p.id), byId = new Map(all.map(x => [String(x.id), x]));
  const rows = all.map(x => {
    const r = phaseRow(x, today), dep = byId.get(String(x.depends_on_phase_id ?? '')), name = nm(r.name), done = r.slot === 'ready';
    const dates = x.is_milestone ? r.title || 'بلا موعد' : `${x.start_date ? dualDate(String(x.start_date).slice(0, 10)) : '—'} ← ${x.end_date ? dualDate(String(x.end_date).slice(0, 10)) : '—'}`;
    const state = done ? (x.is_milestone ? 'تحقّق' : 'اكتملت') : r.slot === 'late' ? '' : x.is_milestone ? 'لم يتحقق' : { in_progress: 'جارية', blocked: 'متعثرة' }[x.status] || 'لم تبدأ';
    return `<li class="wp-row" data-wp-row="${attr(r.key)}">${mayTick(p, r) ? tickHtml(r, tickLabel(r)) : ''}
      <span class="wp-main"><span class="wp-name">${x.is_milestone ? '<span aria-hidden="true">◆</span> معلم: ' : 'مرحلة: '}${esc(name)}</span><small>${esc(dates)}${dep ? ` · بعد «${esc(nm(dep.name_ar))}»` : ''}</small></span>
      <span class="wp-state">${r.slot === 'late' ? `<b data-phase-late>${esc(r.small)}</b>${reportedOpen(x) ? ` ${waitPill}` : ''}` : reportedOpen(x) ? waitPill : esc([state, !done && !x.is_milestone && Number(x.progress) > 0 && `${x.progress}%`, x.plan_state === 'proposed' && 'مقترح'].filter(Boolean).join(' · '))}</span>
      ${p.mayStage ? `<span class="wp-acts"><button type="button" class="wp-ico" data-wp-edit="${attr(x.id)}" aria-label="${attr(`عدّل ${KIND_WORD[r.kind]} «${name}»`)}">✎</button>${p.mayPlan ? `<button type="button" class="wp-ico" data-wp-del="${attr(x.id)}" aria-label="${attr(`احذف ${KIND_WORD[r.kind]} «${name}»`)}">×</button>` : ''}</span>` : ''}</li>`;
  }).join('');
  return `<div class="wp-head"><h3 class="it-h3" data-wp-head="stages" tabindex="-1">المراحل والمعالم</h3>${p.mayStage && !p.finished ? '<span class="wp-acts"><button type="button" class="btn sm" data-wp-stage="phase">＋ مرحلة</button><button type="button" class="btn sm" data-wp-stage="milestone"><span aria-hidden="true">◆</span> معلم</button></span>' : ''}</div>
    ${rows ? `<ul class="wp-list" id="phase-rows">${rows}</ul>` : '<p class="wp-none">لا مراحل بعد. المرحلة لها بداية ونهاية، والمعلم موعد واحد.</p>'}`;
}
/* مهام غيرك قد تظهر هنا: يتابعه مجلس، أو وصلتك منها مهمة */
const othersHere = (p) => sharingOn(p.store.full) && (p.item.follow_council_id != null || visibleTasksOn(p.store.full, p.id, p.store.myUserId).some(t => !mayEdit(p.store, t)));
const tasksHead = (p) => `<h3 class="it-h3" data-wp-head="tasks" tabindex="-1">${othersHere(p) ? 'المهام' : 'مهامك'} على ${THIS[p.kind]}</h3>`;
function tasksHtml(p) {
  const { store, id } = p, today = riyadhToday(), on = sharingOn(store.full), rows = visibleTasksOn(store.full, id, store.myUserId).map(t => taskRow(t, today, { full: store.full, me: store.myUserId }));
  const rank = { late: 0, left: 1 }, fresh = (r) => p.mem.added.indexOf(r.id);   /* ما أُضيف في هذه الزيارة أولاً، والأحدث قبله */
  const open = rows.filter(r => r.slot !== 'ready').sort((a, b) => fresh(b) - fresh(a) || rank[a.slot] - rank[b.slot] || b.days - a.days || String(a.at || '9').localeCompare(String(b.at || '9')));
  const done = rows.filter(r => r.slot === 'ready').sort((a, b) => String(b.raw.done_at || '').localeCompare(String(a.raw.done_at || '')));
  const row = (r) => `<li class="wp-row" data-wp-row="${attr(r.key)}"${r.slot === 'late' ? ' data-late' : ''}>${p.mayTask && mayFinish(store, r.raw) ? tickHtml(r, r.slot === 'ready' ? `أعد فتح: مهمة «${nm(r.name)}»` : tickLabel(r), r.slot === 'ready') : ''}
      <span class="wp-main"><span class="wp-name">${esc(nm(r.name))}${on && r.lock ? ' ' + lockHtml : ''}</span><small${r.title ? ` title="${attr(r.title)}"` : ''}>${esc(nm(r.small))}</small></span>
      ${p.mayTask && mayEdit(store, r.raw) ? `<span class="wp-acts"><button type="button" class="wp-ico" data-wt-edit="${attr(r.id)}" aria-label="${attr(`عدّل مهمة «${nm(r.name)}»`)}">عدّل</button><button type="button" class="wp-ico" data-wt-del="${attr(r.id)}" aria-label="${attr(`احذف مهمة «${nm(r.name)}»`)}">احذف</button></span>` : ''}</li>`;
  let below = 0;
  if (p.kind === 'product') { const under = worksUnder(store.full, id); under.delete(id); below = myTasks(store).filter(t => isOpenTask(t) && t.link_level === 'item' && under.has(String(t.link_id))).length; }
  return `${p.kind === 'project' ? '' : tasksHead(p)}
    ${open.length ? `<ul class="wp-list">${open.map(row).join('')}</ul>` : `<p class="wp-none">لا مهام ${othersHere(p) ? '' : 'لك '}هنا بعد.</p>`}
    ${done.length ? `<details class="wp-fold"${p.mem.open.done ? ' open' : ''}><summary data-wp-sum="done">المنجزة (${done.length})</summary><ul class="wp-list">${done.map(row).join('')}</ul></details>` : ''}
    ${below ? `<p class="wp-foot"><a href="#tasks?node=${attr(encodeURIComponent('item:' + id))}">ومن أعماله: ${below === 1 ? 'مهمة مفتوحة واحدة' : below === 2 ? 'مهمتان مفتوحتان' : `${count(below, 'task')} مفتوحة`} ←</a></p>` : ''}${shareLineHtml(p)}`;
}
/* المشروع: متأخرات خطته بأسمائها */
function planLateHtml(p) {
  const data = p.store.planDataOf(p.item), wait = data || p.finished ? '' : plannerText(plannerStateOf(p.store, p.item));
  if (wait) return `<section class="card wp-card" data-wp-plan-late><h3 class="it-h3">متأخر في خطة المخطِّط</h3><p class="wp-none" data-wp-wait>${wait}</p></section>`;   /* الغياب ليس «لا متأخر» */
  const rows = data && !p.finished ? planSplit(data, riyadhToday()).late.map(t => planRow(t, 'late')) : [];
  return rows.length ? `<section class="card wp-card" data-wp-plan-late><h3 class="it-h3">متأخر في خطة المخطِّط · ${rows.length}</h3>${listHtml(p, rows, 'late', 'plan')}${planFoot}</section>` : '';
}
