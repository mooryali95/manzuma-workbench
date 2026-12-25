/**
 * components/close-work.js (C1 «إغلاق المشروع»)
 * «✅ أغلق المشروع» من رأس صفحة العمل: ورقة معاينة بتاريخ الإغلاق (اليوم افتراضياً) وملاحظة اختيارية،
 * ومهام الخطة المفتوحة إن كان العمل مربوطاً بالمخطِّط.
 *
 *  • مربوط ومعه صلاحية تعديل في المخطِّط (plan-edit load ← owner/edit): خيار صريح
 *    «أكمل المهام المفتوحة في المخطِّط أيضاً» (مؤشَّر افتراضياً). التأكيد يرسل percent=100 عبر plan-edit save،
 *    ثم يُغلق هنا close_sync='synced'. فشل أو تعارض ← لا إغلاق صامت: «أغلق هنا وعلّمه بانتظار المخطِّط» أو إلغاء.
 *  • مربوط بلا صلاحية، أو دون اتصال، أو أُزيل الخيار: close_sync='pending_planner' مع رسالة الفرق.
 *  • غير مربوط: close_sync='local'.
 * لا كتابة في المخطِّط إلا بالخيار المؤشَّر، ولا plan-edit دون اتصال. الإغلاق المحلي يمر من actUpdate
 * (فيصطف في طابور الكتابة دون اتصال كأي تعديل). «تراجع» يمسح حقول الإغلاق ولا يعيد نسب المخطِّط.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { openInfoSheet, closeObjectSheet } from './object-sheet.js';
import { toastUndo, toastError } from './toast.js';
import { errorAr, errorArDetail } from '../error-ar.js';
import { isOwnerHere } from './graduation-wizard.js';
import { dualDate, riyadhToday } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { findWorkRow } from '../links-model.js';
import { isDone as statusDone } from '../metrics.js';
import { navMode } from './hub-tabs.js';
import { openPlanTasks, completeOps, closePatch, reopenPatch, syncFor, PENDING_NOTE, isClosed, isCancelled, closeStateOf } from '../close-model.js';
import { guardEdit } from './edit-guard.js';
import { plannerWrite, writeAllowed } from '../write-gate.js';
import { canWriteCouncil, proposesIn, councilOfRow, writeRow } from '../queue-actions.js';

const doneStatus = (r) => statusDone(r?.status);
/* D1: الملغى منجز في العدّ، لكنه يُعرض «ملغى» محايداً لا «مكتمل» */
export { isCancelled };
const tableOf = (store, item) => ['initiatives', 'projects', 'products'].find(t => (store.full?.[t] || []).some(r => String(r.id) === String(item.id))) || 'projects';
const whoAmI = (store) => store.auth?.user?.email || store.auth?.profile?.name || '';
/* اليوم بتوقيت الرياض → طابع منتصف النهار (يبقى اليوم نفسه في أي منطقة زمنية) */
const stampOf = (day) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T12:00:00+03:00` : new Date().toISOString());

/* تنفيذ الإغلاق المحلي مع «تراجع» */
async function closeLocal(store, item, { day, note, sync, plannerDone = 0 }, after) {
  const table = tableOf(store, item);
  const patch = closePatch({ at: stampOf(day), by: whoAmI(store), note, sync });
  writeRow(store, table, item.id);
  await store.actUpdate(table, item.id, patch, `إغلاق «${item.name}»`);
  try { await store.logAudit?.({ action: 'close_work', entity_type: table, entity_id: String(item.id), summary_ar: `أُغلق «${item.name}» (${sync})` }); } catch { /* السجل اختياري */ }
  after?.();
  const msg = `أُغلق «${item.name}»` + (sync === 'pending_planner' ? ` · ${PENDING_NOTE}` : '')
    + (plannerDone ? ` · أُكملت ${plannerDone} مهمة في المخطِّط (التراجع لا يعيدها)` : '');
  toastUndo(msg, async () => {
    writeRow(store, table, item.id);
    await store.actUpdate(table, item.id, reopenPatch(), `تراجع عن إغلاق «${item.name}»`);
    after?.();
  }, { ms: 10000 });
}

/* الصلاحية الواحدة للإغلاق وإعادة الفتح (صفحة العمل والطابور): عمل لا منتج، يعدّله المستخدم في مجلسه لا في المجلس الحالي،
   ليس مقترِحاً فيه، وخارج «وضع القيادة» (قراءة فقط) */
export function canCloseWork(store, item, { anyMode = false } = {}) {
  if (!item || item.entity_type === 'منتج' || (store?.full?.products || []).some(p => String(p.id) === String(item.id))) return false;
  const home = store?.full ? councilOfRow(store, tableOf(store, item), item.id) : null;
  if (!store || proposesIn(store, home)) return false;
  if (!anyMode && navMode() === 'lead') return false;   /* anyMode: عدّ الطابور بالصلاحية وحدها */
  return (home == null ? !!store.canWrite : canWriteCouncil(store, home)) || !!store.isPmOf?.(item.id);
}
export const closeDenyReason = (store) => navMode() === 'lead' ? 'الإغلاق من «التشغيل»: «القيادة» قراءة فقط'
  : store?.isProposer ? 'المقترِح لا يُغلق الأعمال' : 'لا صلاحية تعديل لك على هذا العمل';

/* «أعد فتح» على عمل مغلق، مع «تراجع» يعيد الحقول كما كانت */
export async function reopenWork(store, item, after) {
  if (!isClosed(item)) return;
  const table = tableOf(store, item);
  const back = { closed_at: item.closed_at, closed_by: item.closed_by ?? null, close_note: item.close_note ?? null, close_sync: item.close_sync ?? null };
  try {
    writeRow(store, table, item.id);
    await store.actUpdate(table, item.id, reopenPatch(), `إعادة فتح «${item.name}»`);
  } catch (e) { toastError(errorArDetail(e, 'تعذّرت إعادة الفتح', { owner: isOwnerHere(store) })); return; }
  after?.();
  toastUndo(`أُعيد فتح «${item.name}»`, async () => { writeRow(store, table, item.id); await store.actUpdate(table, item.id, back, `تراجع عن إعادة فتح «${item.name}»`); after?.(); });
}

/**
 * openCloseSheet(store, item, after)
 * after(): يعيد رسم الصفحة بعد الإغلاق أو التراجع.
 */
export async function openCloseSheet(store, item, after) {
  if (!item || isClosed(item)) return;
  const linked = !!item.planner_project_id;
  const online = !!store.online;
  const today = riyadhToday();
  const st = { day: today, note: '', tasks: [], canPlanner: false, why: '', loading: linked && online, busy: false, failed: '', wantPlanner: true, plannerWritten: false, plannerDone: 0, planKnown: false };

  /* المهام المفتوحة: من الخطة المحمّلة أولاً، ثم من plan-edit load (أحدث، ويعطي الصلاحية) */
  /* planKnown: قرأنا الخطة فعلاً (المحمّلة أو plan-edit)؛ المجهول لا يصير «متزامن» أبداً */
  const loaded = linked ? store.planDataOf?.(item) : null;
  if (loaded?.tasks?.length) st.tasks = openPlanTasks(loaded);   /* للعرض فقط؛ المعروف = قراءة plan-edit الناجحة */
  if (linked && !online) st.why = 'دون اتصال: لا كتابة في المخطِّط الآن';
  else if (linked && !store.adapter?.loadPlanForEdit) st.why = 'تعديل المخطِّط غير متاح هنا';

  const el = openInfoSheet({ title: `أغلق «${item.name}»`, kicker: '✅ إغلاق المشروع', cls: 'cw-sheet', html: '<div data-cw></div>' });
  const host = el.querySelector('[data-cw]');
  /* كُتب في المخطِّط ولم يُغلق هنا بعد، أو فيه ملاحظة: لا يُغلق بتبديل الوضع */
  guardEdit(el, { close: closeObjectSheet, dirty: () => st.busy || st.plannerWritten || !!st.note.trim() || st.day !== today });
  let base = null;   /* updated من load، لكشف التعارض */

  const confirmLabel = () => {
    if (st.busy) return 'جارٍ الإغلاق…';
    if (st.plannerWritten) return '↻ أعد محاولة الإغلاق هنا';
    if (st.wantPlanner && st.canPlanner && st.planKnown && st.tasks.length) return `✅ أغلق وأكمل ${st.tasks.length} ${st.tasks.length === 1 ? 'مهمة' : 'مهام'} في المخطِّط`;
    return '✅ أغلق';
  };
  const render = () => {
    const planBox = linked ? `
      <div class="cw-plan" data-cw-plan>
        ${st.loading ? '<p class="it-muted" data-cw-loading>جارٍ قراءة الخطة من المخطِّط…</p>' : ''}
        ${!st.loading && st.canPlanner && st.tasks.length ? `<label class="cw-check"><input type="checkbox" data-cw-planner${st.wantPlanner ? ' checked' : ''}>
            <span>أكمل المهام المفتوحة في المخطِّط أيضاً <small class="it-muted">(${st.tasks.length})</small></span></label>` : ''}
        ${!st.loading && st.tasks.length ? `<ul class="cw-tasks" data-cw-tasks role="list">${st.tasks.slice(0, 50).map(t => `<li data-cw-task="${attr(t.id)}"><span>${esc(nm(t.name || '—'))}</span> <small class="tnum">${t.percent}%</small></li>`).join('')}
            ${st.tasks.length > 50 ? `<li class="it-muted">و${st.tasks.length - 50} أخرى</li>` : ''}</ul>` : ''}
        ${!st.loading && !st.tasks.length && st.planKnown ? '<p class="it-muted" data-cw-alldone>لا مهام مفتوحة في خطته ✓</p>' : ''}
        ${!st.loading && !st.planKnown ? `<p class="cw-note is-warn" data-cw-unknown>⚠ تعذّرت قراءة الخطة${st.why ? ' (' + esc(st.why) + ')' : ''}. ${PENDING_NOTE}.</p>` : ''}
        ${!st.loading && st.planKnown && st.tasks.length && !st.canPlanner ? `<p class="cw-note is-warn" data-cw-pending-note>⚠ ${esc(st.why ? st.why + '. ' : '')}${PENDING_NOTE}.</p>` : ''}
      </div>` : '<p class="it-muted" data-cw-local>لا خطة مربوطة: يُغلق هنا فقط.</p>';
    host.innerHTML = `
      <label class="cw-field"><span>تاريخ الإغلاق</span>
        <input type="date" data-cw-day value="${attr(st.day)}" max="${attr(today)}"></label>
      <p class="it-muted cw-dual" data-cw-dual>${esc(dualDate(st.day))}</p>
      <label class="cw-field"><span>ملاحظة الإغلاق <small class="it-muted">(اختيارية)</small></span>
        <textarea data-cw-note rows="2" maxlength="2000">${esc(st.note)}</textarea></label>
      ${planBox}
      ${st.plannerWritten ? '<p class="cw-note is-warn" role="alert" data-cw-written>أُكملت المهام في المخطِّط، لكن تعذّر الإغلاق هنا — أعد المحاولة</p>' : ''}
      ${st.failed ? `<div class="cw-fail" role="alert" data-cw-failed><p>⚠ ${esc(st.failed)}</p>
          <p class="it-muted">لم يُغلق شيء بعد.</p>
          <div class="cw-acts"><button class="btn primary" type="button" data-cw-pending>أغلق هنا وعلّمه بانتظار المخطِّط</button>
          <button class="btn ghost" type="button" data-cw-cancel>إلغاء</button></div></div>`
        : `<div class="cw-acts"><button class="btn primary" type="button" data-cw-confirm ${st.loading || st.busy ? 'disabled' : ''}>${esc(confirmLabel())}</button>
          <button class="btn ghost" type="button" data-cw-cancel>إلغاء</button></div>`}`;
    host.querySelector('[data-cw-day]').addEventListener('change', (e) => { st.day = e.target.value || today; host.querySelector('[data-cw-dual]').textContent = dualDate(st.day); });
    host.querySelector('[data-cw-note]').addEventListener('input', (e) => { st.note = e.target.value; });
    host.querySelector('[data-cw-cancel]')?.addEventListener('click', () => closeObjectSheet());
    host.querySelector('[data-cw-planner]')?.addEventListener('change', (e) => { st.wantPlanner = e.target.checked; const b = host.querySelector('[data-cw-confirm]'); if (b) b.textContent = confirmLabel(); });
    host.querySelector('[data-cw-confirm]')?.addEventListener('click', confirm);
    host.querySelector('[data-cw-pending]')?.addEventListener('click', () => finish('pending_planner', 0));
  };

  const finish = async (sync, plannerDone) => {
    st.busy = true;
    try {
      await closeLocal(store, item, { day: st.day, note: st.note, sync, plannerDone }, after);
      closeObjectSheet();
    } catch (e) {
      st.busy = false;
      if (st.plannerWritten) st.failed = '';
      render();
      toastError(errorArDetail(e, 'تعذّر الإغلاق', { owner: isOwnerHere(store) }));
    }
  };

  async function confirm() {
    if (st.busy || !writeAllowed()) return;   /* P1b: البوابة قبل أي كتابة في المخطِّط، فلا إغلاق ناقص */
    if (!linked) return finish('local', 0);
    /* كُتب في المخطِّط وتعذّر الإغلاق هنا: إعادة المحاولة محلياً فقط، بلا إعادة إرسال العمليات */
    if (st.plannerWritten) return finish('synced', st.plannerDone);
    const wantPlanner = !!(st.wantPlanner && st.canPlanner && st.planKnown && st.tasks.length);
    if (!wantPlanner) return finish(syncFor({ linked: true, plannerDone: st.planKnown && !st.tasks.length }), 0);
    if (!store.online) { st.failed = 'انقطع الاتصال: لا كتابة في المخطِّط دون اتصال'; render(); return; }
    st.busy = true; render();
    const r = await plannerWrite(() => store.adapter.savePlanOps(item.planner_project_id, base, completeOps(st.tasks))).catch(e => ({ ok: false, error: errorAr(e) }));
    st.busy = false;
    if (r?.ok) {
      st.plannerWritten = true; st.plannerDone = st.tasks.length;
      try { await store.loadPlanData?.(true); if (store.adapter?.listPlans) await store.loadPlans?.(); } catch { /* تُحدَّث لاحقاً */ }
      return finish('synced', st.tasks.length);
    }
    st.failed = r?.conflicts?.length
      ? `تغيّرت ${r.conflicts.length} من المهام في المخطِّط أثناء الإغلاق (تعارض)، فلم يُكتب فيه شيء`
      : 'تعذّر إكمال المهام في المخطِّط: ' + errorAr(r?.errors?.[0] || r?.error || '', 'خطأ غير معروف');
    render();
  }

  render();
  if (st.loading) {
    const res = await store.adapter.loadPlanForEdit(item.planner_project_id).catch(e => ({ ok: false, error: errorAr(e) }));
    st.loading = false;
    if (res?.ok) {
      base = res.plan?.updated ?? null;
      st.tasks = openPlanTasks({ tasks: res.tasks || [] });
      st.planKnown = true;
      st.canPlanner = !!res.canEdit && ['owner', 'edit'].includes(res.role);
      if (!st.canPlanner) st.why = res.note || 'لا صلاحية تعديل لك في هذه الخطة في المخطِّط';
    } else st.why = 'تعذّرت قراءة الخطة من المخطِّط';
    if (host.isConnected) render();
  }
}

/* شارة الرأس: «مكتمل ✓» أو «مكتمل · بانتظار المخطِّط ⚠» */
export function closeBadgeHtml(state, item) {
  if (state === 'closed') return `<span class="it-chip is-good cw-badge" data-close-badge="closed" title="${attr(item?.closed_at ? 'أُغلق ' + dualDate(String(item.closed_at).slice(0, 10)) : '')}">مكتمل ✓</span>`;
  if (state === 'closed_pending') return '<span class="it-chip is-warn cw-badge" data-close-badge="closed_pending" title="أُغلق هنا وما زالت مهام مفتوحة في المخطِّط">مكتمل · بانتظار المخطِّط ⚠</span>';
  if (state === 'ready') return '<span class="it-chip cw-badge" data-close-badge="ready">جاهز للإغلاق</span>';
  return '';
}

/* شارة مدمجة في صفوف القوائم (لوحة المجلس، جدول الأعمال) بالمعرّف أو بالصف؛ فارغة للمفتوح */
export function closeChipFor(store, idOrRow) {
  const raw = typeof idOrRow === 'object' ? idOrRow : findWorkRow(store?.full || {}, idOrRow)?.row;
  if (!raw || !isClosed(raw)) return '';
  const st = closeStateOf(store, raw);
  return st === 'closed_pending'
    ? '<span class="cw-chip is-warn" data-close-chip="closed_pending">مكتمل · بانتظار المخطِّط ⚠</span>'
    : '<span class="cw-chip is-good" data-close-chip="closed">مكتمل ✓</span>';
}

/* شارة أي عمل منجز في قائمة: المغلق رسمياً، والملغى، والمكتمل بالحالة القديمة */
export const doneChipHtml = (store, r) => (isClosed(r) ? closeChipFor(store, r) : isCancelled(r) ? '<span class="cw-chip is-muted" data-close-chip="cancelled">ملغى</span>'
  : '<span class="cw-chip is-good" data-close-chip="completed">مكتمل</span>');

/* القسم المطوي «المكتملة (n)» بتاريخ الإغلاق: لقوائم المحفظة والمفهوم وجدول الأعمال */
export function closedSectionHtml(store, rows = [], { label = 'المكتملة' } = {}) {
  /* D1: المكتمل بالحالة القديمة بلا إغلاق رسمي يدخل أيضاً (المرسِل يصفّي بـhealth-model.isDone) */
  const list = (rows || []).filter(r => isClosed(r) || doneStatus(r)).sort((a, b) => String(b.closed_at || '').localeCompare(String(a.closed_at || '')));
  if (!list.length) return '';
  return `<details class="cw-closed" data-closed-section data-n="${list.length}">
    <summary>${esc(list.some(r => !isClosed(r) && isCancelled(r)) && label === 'المكتملة' ? 'المكتملة والملغاة' : label)} <span class="tnum">(${list.length})</span></summary>
    <ul class="cw-closed-list" role="list">${list.map(r => `<li data-closed-row="${attr(r.id)}">
      <a href="#item?id=${attr(encodeURIComponent(r.id))}">${esc(nm(r.name || r.name_ar || '—'))}</a>
      ${doneChipHtml(store, r)}
      ${isClosed(r) ? `<span class="cw-closed-date">أُغلق ${esc(dualDate(String(r.closed_at).slice(0, 10)))}</span>`
        : isCancelled(r) ? '' : '<span class="cw-closed-date" data-closed-informal>لم يُغلق رسمياً بعد</span>'}</li>`).join('')}</ul>
  </details>`;
}
