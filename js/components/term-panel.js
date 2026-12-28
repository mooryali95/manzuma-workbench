import { termsOf, termPlan } from '../governance-model.js';
import { seatCount, SEAT_STATES } from '../seats-model.js';
import { uid } from '../models.js';
import { riyadhToday, dualDate } from '../dates.js';
import { escapeText as esc } from '../utils.js';
import { openForm, confirm } from './modal.js';
import { sharingOn } from '../task-core.js';
import { toastError, toastSuccess } from './toast.js';

const owner = store => store.canWrite && !store.isProposer && (store.auth ? store.auth.isOwner : store.adapter?.localIsOwner?.() !== false);

/* can=false (القيادة): قراءة بلا أزرار */
export function termPanel(store, council, { can = true } = {}) {
  if (!store.full.features?.governance) return '';
  const terms = termsOf(store.full, council.id);
  const planned = terms.find(t => t.state === 'planned');
  const active = terms.find(t => t.state === 'active');
  const closed = terms.filter(t => t.state === 'closed');
  const summary = t => esc(t.starts_on ? dualDate(t.starts_on) : 'الدورة الأولى') + ' · ' + Number(t.seat_count) + ' مقاعد' +
    (t.delegation ? ' · ' + esc(t.delegation) : '');
  return `<section class="rs-sec" data-terms>
    <h3 class="rs-h3">دورات المجلس والتفويض</h3>
    ${active ? `<p>الحالية · ${summary({ ...active, seat_count: seatCount(council) })}</p>` : ''}
    ${planned ? `<p data-next-term>المقبلة · ${summary(planned)}</p>` : ''}
    ${can && owner(store) ? `<div class="st-acts"><button class="btn ghost sm" data-plan-term data-mut>${planned ? 'تعديل الدورة المقبلة' : 'تخطيط دورة'}</button>
    ${planned && planned.starts_on <= riyadhToday() ? '<button class="btn primary sm" data-start-term data-mut>بدء الدورة</button>' : ''}</div>` : ''}
    ${closed.map(t => `<details data-past-term><summary>${summary(t)} · حتى ${esc(dualDate(t.ends_on))} · مثبت ${t.roster.filter(r => r.status === 'confirmed' && r.seat_no <= t.seat_count).length}</summary>
      <ul>${t.roster.map(r => `<li>${Number(r.seat_no)} · ${esc(r.title || 'عضو')} · ${esc(store.full.individuals?.find(p => p.id === r.individual_id)?.name_ar || (r.individual_id ? 'عضو سابق' : 'شاغر'))} · ${esc(SEAT_STATES[r.status]?.ar || '')}</li>`).join('')}</ul></details>`).join('')}
    </section>`;
}

export function bindTerms(root, store, council, draw) {
  if (!store.full.features?.governance || !owner(store)) return;
  const plan = termsOf(store.full, council.id).find(t => t.state === 'planned');
  root.querySelector('[data-plan-term]')?.addEventListener('click', () => openForm({
    title: 'الدورة المقبلة',
    intro: 'تستمر الدورة الحالية حتى تؤكد بدء الجديدة. التفويض يوضح اختصاص المجلس ولا يمنح صلاحيات في المنصة.',
    fields: [
      { name: 'starts_on', label: 'تاريخ البدء المخطط', type: 'date', value: plan?.starts_on || riyadhToday(), required: true },
      { name: 'seat_count', label: 'عدد المقاعد', type: 'number', min: 1, max: 30, value: plan?.seat_count || seatCount(council) },
      { name: 'delegation', label: 'حدود التفويض والقرارات المخوّل بها', type: 'textarea', value: plan?.delegation || '' }
    ], confirm: async fields => {
      try {
        store.assertOnline('الدورات');
        const data = termPlan(store.full, council, fields);
        if (plan) await store.actUpdate('council_terms', plan.id, data);
        else await store.actCreate('council_terms', { id: uid('term'), council_id: council.id, state: 'planned', ...data });
        draw();
      } catch (error) { toastError(error.message); return false; }
    }
  }));
  root.querySelector('[data-start-term]')?.addEventListener('click', () => confirm({
    title: 'بدء دورة جديدة', danger: true, confirmLabel: 'احفظ السابقة وابدأ',
    message: 'سيُحفظ سجل المقاعد السابقة للقراءة فقط وتبدأ دورة اليوم بـ' + plan.seat_count + ' مقاعد شاغرة.' + (sharingOn(store.full) ? ' ينتهي انتماء من ثبّته المقعد وحده حتى يُثبَّت من جديد.' : '') + ' لا يمكن التراجع عن بدء الدورة.',
    onConfirm: async () => {
      try {
        store.assertOnline('الدورات');
        if (store.pendingWrites) throw new Error('انتظر اكتمال المزامنة قبل بدء الدورة');
        await store.adapter.startTerm(plan.id);
        try { await store.reload(); }
        catch { toastError('بدأت الدورة. أعد تحميل الصفحة لقراءة سجلها الجديد'); return; }
        draw();
        toastSuccess('بدأت الدورة وحُفظ السجل السابق');
      } catch (error) { toastError(error.message); }
    }
  }));
}
