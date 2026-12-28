/**
 * components/fresh-start.js (H0)
 * «البداية الجديدة» في «الإدارة ← البيانات» للمالك:
 *   1) لقطة مختومة لكل مجلس حي (مرجع للقراءة) 2) ملف احتياطي كامل 3) أرشفة كل المحتوى بدفعة واحدة.
 *   لا حذف. «استرجع كل شيء» يعيد الدفعة خلال UNDO_DAYS. دون اتصال: الزر معطّل.
 */
import { openForm } from './modal.js';
import { toastError, toastSuccess, toastInfo } from './toast.js';
import { confirmDiff } from './impact-dialog.js';
import { exportBackup } from './data-tools.js';
import { riyadhToday, dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { myTasks } from '../task-core.js';
import { freshPlan, freshSummary, freshBatches, confirmFresh, FRESH_WORD, UNDO_DAYS } from '../fresh-start-model.js';
import { ownStatus } from '../lifecycle-model.js';
import { freshStart } from '../fresh-actions.js';

const isOwnerOf = (store) => store.auth ? !!store.auth.isOwner : true;
export const refName = (today) => `مرجع ما قبل البداية الجديدة · ${dualDate(today)}`;

export function freshStartHtml(store) {
  if (!isOwnerOf(store)) return '';
  const today = riyadhToday();
  const plan = freshPlan(store.full || {}, { tasks: myTasks(store) });
  const batches = freshBatches(store.full || {}, today);
  const off = !store.online;
  const life = store.lifecycleEnabled;
  return `<section class="card fs-card" data-fs="card">
    <h3>🌱 البداية الجديدة</h3>
    <p class="muted">تحفظ مرجعاً كاملاً لكل ما في المنصة، ثم تُفرَّغ المساحة لتبدأ من جديد. <b>لا يُحذف شيء</b>: المحتوى يُنقل إلى «مكتبة الأرشيف» وتستورد منه ما تشاء لاحقاً. يبقى الهيكل (الكيانات والمجالس والمحافظ) والمستخدمون والصلاحيات.</p>
    <p class="fs-sum" data-fs="summary">${esc(freshSummary(plan))}</p>
    ${!life ? '<p class="tk-setup">يحتاج ترحيل دورة الحياة <code>v6_64</code>.</p>' : ''}
    <div class="fs-actions">
      <button type="button" class="btn danger" data-fs="start" ${plan.empty || off || !life ? 'disabled' : ''}>احفظ مرجعاً وابدأ من جديد…</button>
      <a class="btn ghost" href="#admin?tab=archive&sub=library">📚 مكتبة الأرشيف</a>
      ${off ? '<span class="muted" data-fs="offline">يحتاج اتصالاً.</span>' : ''}
    </div>
    ${batches.length ? `<ul class="fs-batches" data-fs="batches">${batches.map(b => `<li data-batch="${attr(b.batch)}">
      <span>بداية جديدة في ${esc(dualDate(b.date))} · ${b.n} عنصراً في الأرشيف</span>
      ${b.daysLeft > 0 ? `<button type="button" class="btn sm" data-fs="restore" data-batch="${attr(b.batch)}" ${off ? 'disabled' : ''}>استرجع كل شيء</button>
      <span class="muted tnum">يبقى ${b.daysLeft} يوماً</span>` : '<span class="muted">انتهت مدة الاسترجاع الجماعي؛ استورد ما تحتاجه من المكتبة.</span>'}</li>`).join('')}</ul>` : ''}
  </section>`;
}

/* أفعال البطاقة؛ again() يعيد رسم اللوحة */
export function wireFreshStart(root, store, again) {
  root.querySelector('[data-fs="start"]')?.addEventListener('click', () => startFlow(store, again));
  root.querySelectorAll('[data-fs="restore"]').forEach(b => b.addEventListener('click', () => restoreFlow(store, b.dataset.batch, again)));
}

function startFlow(store, again) {
  const plan = freshPlan(store.full || {}, { tasks: myTasks(store) });
  if (plan.empty) return;
  openForm({ title: 'البداية الجديدة', danger: true, confirmLabel: 'معاينة الأثر…',
    intro: `<p>${esc(freshSummary(plan))}</p><ol class="fs-steps"><li>لقطة مختومة لكل مجلس (مرجع للقراءة في «اللقطات»).</li><li>ملف احتياطي كامل يُنزَّل إلى جهازك.</li><li>أرشفة المحتوى في دفعة واحدة، تُسترجع كاملة خلال ${UNDO_DAYS} يوماً.</li></ol>`,
    fields: [{ name: 'word', label: `اكتب «${FRESH_WORD}» للتأكيد`, type: 'text', required: true }],
    confirm: (d) => {
      if (!confirmFresh(d.word)) { toastError(`اكتب «${FRESH_WORD}» حرفياً للتأكيد`); return false; }
      setTimeout(() => run(store, plan, again), 60); return true;
    } });
}

async function run(store, plan, again) {
  const c = plan.counts;
  const ok = await confirmDiff({ title: 'أثر البداية الجديدة', summary: freshSummary(plan), confirmLabel: 'ابدأ من جديد', danger: true,
    items: [c.concepts && { head: `${c.concepts} مفهوماً`, minus: ['إلى الأرشيف'] }, c.works && { head: `${c.works} عملاً`, minus: ['إلى الأرشيف'] },
      { head: 'الكيانات والمجالس والمحافظ والمستخدمون والصلاحيات', plus: ['تبقى كما هي'] }].filter(Boolean),
    note: `بعد التنفيذ: «استرجع كل شيء» متاح ${UNDO_DAYS} يوماً من هذه البطاقة، والمحتوى في «مكتبة الأرشيف».` });
  if (!ok) return;
  const today = riyadhToday();
  /* 1) اللقطات المرجعية: فشلها يوقف البداية (لا تفريغ بلا مرجع) */
  const ad = store.adapter || {};
  const councils = (store.full?.councils || []).filter(x => !x.deleted_at && ownStatus(x) !== 'archived');
  let snaps = 0;
  if (typeof ad.captureSnapshot === 'function') {
    try {
      for (const k of councils) {
        const s = await ad.captureSnapshot('council', k.id, refName(today), 'مرجع قبل البداية الجديدة');
        if (s?.id) { snaps++; import('../health-seal.js').then(m => m.sealSnapshot(store, s.id)).catch(() => {}); }
      }
    } catch (e) { toastError('تعذّر حفظ اللقطات المرجعية، فلم يُفرَّغ شيء: ' + (e?.message || e)); return; }
  }
  /* 2) الملف الاحتياطي */
  exportBackup(store);
  /* 3) الأرشفة */
  let res = null;
  try { res = await freshStart(store, today); }
  catch (e) { toastError('توقّفت البداية الجديدة: ' + (e?.message || e) + ' — ما أُرشف يُسترجع من هذه البطاقة'); again(); return; }
  again();
  if (res) toastSuccess(`بدأت من جديد: ${snaps} لقطة مرجعية وملف احتياطي، والمحتوى في «مكتبة الأرشيف»`);
  else toastInfo('لا محتوى لأرشفته');
}

async function restoreFlow(store, batch, again) {
  const n = freshBatches(store.full || {}, riyadhToday()).find(b => b.batch === batch)?.n || 0;
  const ok = await confirmDiff({ title: 'استرجاع كل شيء', summary: `يعود ${n} عنصراً إلى أماكنهم كما كانوا قبل البداية الجديدة.`, confirmLabel: 'استرجع',
    items: [], note: 'ما أضفته بعد البداية الجديدة (ومنه المستورد من المكتبة) يبقى كما هو.' });
  if (!ok) return;
  try { const k = await store.restoreArchived(batch); toastSuccess(`استُرجع ${k} عنصراً`); }
  catch (e) { toastError('تعذّر الاسترجاع: ' + (e?.message || e)); }
  again();
}
