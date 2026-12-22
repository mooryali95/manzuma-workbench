/**
 * components/change-orders.js  (v6.76 · RD-2)
 * قسم «أوامر التغيير من رؤية» في تبويب المالية للعمل المربوط:
 *  • القائمة من الذاكرة المؤقتة wb_ruya_change_orders (يملؤها ruya-sync): الوصف، النوع، أثر المدة، حالة «رؤية»،
 *    وحالة قرار الحوكمة ونتيجة إرساله (wb_ruya_decision_push). لا مبالغ إلا إن فُعّلت المبالغ ومعها «المالية».
 *  • «اعتماد» / «رفض» لمن يكتب على مجلس العمل، بتأكيد، عبر wb_record_change_decision؛ يُرسل المعتمد في المزامنة التالية.
 *  • دون اتصال: الأزرار معطّلة برسالة (القرار يُرسل إلى «رؤية» فلا يُطابَر).
 *  • ختم «المصدر: رؤية · بتاريخ …» وشارة «بيانات قديمة» بعد ساعة.
 * المنطق في ruya-model.js، والتواريخ من dates.js، والألوان من tokens.css (css/finance.css).
 */
import { CO_TYPE_LABEL, CO_STATUS_LABEL, DECISION_RESULT_LABEL, isStale } from '../ruya-model.js';
import { AMOUNTS_ENABLED, fmtSAR } from '../finance-model.js';
import { dateTime, dualDate } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { confirm as confirmModal } from './modal.js';
import { toastSuccess, toastError } from './toast.js';
import { errorAr } from '../error-ar.js';

const PHASE = {
  pending:  { tone: 'amber', text: 'بانتظار قرار المجلس' },
  sending:  { tone: 'amber', text: 'اعتُمد — يُرسل إلى «رؤية» في المزامنة التالية' },
  recorded: { tone: 'good',  text: 'اعتُمد' },
  refused:  { tone: 'red',   text: 'اعتُمد' },
  rejected: { tone: 'red',   text: 'رُفض' }
};
const days = (n) => (n == null ? '—' : n === 0 ? 'بلا أثر' : `${n > 0 ? '+' : '−'}${Math.abs(n)} يوم`);

export function changeOrdersHtml(store, item, { readOnly = false, now = Date.now() } = {}) {
  if (!store?.changeOrdersEnabled || store.finLink?.(item.id)?.status !== 'linked') return '';
  const cos = store.changeOrdersOf(item.id);
  const canDecide = !readOnly && store.canWriteItem(item);
  const online = store.online !== false;
  const showAmt = AMOUNTS_ENABLED && store.canFinance;
  const asOf = cos.map(c => c.as_of).filter(Boolean).sort().at(-1) || null;
  const rows = cos.map(co => {
    const st = store.changeOrderState(co);
    const ph = PHASE[st.phase];
    const res = st.result ? DECISION_RESULT_LABEL[st.result] || st.result : '';
    const act = st.canDecide && canDecide ? `
        <button class="btn sm primary" type="button" data-co-act="approved" data-co="${attr(co.id)}" ${online ? '' : 'disabled'}>اعتماد</button>
        <button class="btn sm ghost" type="button" data-co-act="rejected" data-co="${attr(co.id)}" ${online ? '' : 'disabled'}>رفض</button>` : '';
    return `<tr data-co-row="${attr(co.id)}" data-co-phase="${attr(st.phase)}">
      <td data-th="الوصف" class="fin-td-title">${esc(co.description || '—')}<br><small class="it-muted">${co.created_at ? esc(dualDate(co.created_at)) : ''}</small></td>
      <td data-th="النوع">${esc(CO_TYPE_LABEL[co.change_type] || co.change_type || '—')}</td>
      <td data-th="أثر المدة" class="tnum">${esc(days(co.duration_impact))}</td>
      ${showAmt ? `<td data-th="أثر المبلغ" class="tnum">${esc(fmtSAR(co.amount_impact))}</td>` : ''}
      <td data-th="في «رؤية»">${esc(CO_STATUS_LABEL[co.status] || co.status || '—')}</td>
      <td data-th="قرار الحوكمة"><span class="fin-chip" data-tone="${ph.tone}" data-co-state>${esc(ph.text)}</span>
        ${res ? `<br><small class="${st.phase === 'refused' ? 'fin-miss' : 'it-muted'}" data-co-push>${esc(res)}</small>` : ''}</td>
      <td class="fin-td-act">${act}</td>
    </tr>`;
  }).join('');
  const stale = asOf && isStale(asOf, now);
  return `<section class="card fin-card co-card" data-fin="change-orders">
    <h3 class="fin-h">أوامر التغيير من رؤية <small>(Change orders)</small></h3>
    ${!canDecide ? `<p class="fin-note" data-co-readonly>${store.canWriteItem(item) ? 'العمل مؤرشف: لا قرار على أوامره.' : 'للاطلاع فقط: القرار لمن يكتب على مجلس هذا العمل.'}</p>`
      : !online ? '<p class="fin-note" data-co-offline role="status">القرار يحتاج اتصالاً (يُرسَل إلى «رؤية»).</p>' : ''}
    ${cos.length ? `<div class="fin-table-wrap"><table class="fin-table co-table">
      <thead><tr><th>الوصف</th><th>النوع</th><th>أثر المدة</th>${showAmt ? '<th>أثر المبلغ (SAR)</th>' : ''}<th>في «رؤية»</th><th>قرار الحوكمة</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<p class="it-muted">لا أوامر تغيير من «رؤية» لهذا العمل.</p>'}
    ${asOf ? `<p class="ruya-src" data-co-src>المصدر: رؤية · بتاريخ ${esc(dateTime(asOf))}
      ${stale ? '<span class="fin-chip" data-tone="amber" data-co-stale role="status" title="مضى أكثر من ساعة على آخر مزامنة">بيانات قديمة</span>' : ''}</p>` : ''}
  </section>`;
}

export function wireChangeOrders(el, store, item, redraw) {
  el.querySelectorAll('[data-co-act]').forEach(b => b.addEventListener('click', () => {
    const verdict = b.dataset.coAct;
    const co = store.changeOrdersOf(item.id).find(c => String(c.id) === b.dataset.co);
    if (!co) return;
    const approve = verdict === 'approved';
    confirmModal({
      title: approve ? 'اعتماد أمر التغيير' : 'رفض أمر التغيير',
      message: `${co.description || ''}\n${approve ? 'يُسجَّل القرار في سجل المجلس ويُرسل إلى «رؤية» في المزامنة التالية؛ لا يُعدَّل بعدها إلا بقرار جديد.' : 'يُسجَّل الرفض في سجل المجلس ولا يُرسل إلى «رؤية».'}`,
      confirmLabel: approve ? 'اعتماد' : 'رفض', danger: !approve,
      onConfirm: async () => {
        try {
          await store.recordChangeDecision(item, co.id, verdict, `${approve ? 'اعتماد' : 'رفض'} أمر تغيير من «رؤية»: ${String(co.description || co.id).slice(0, 200)}`);
          toastSuccess(approve ? 'اعتُمد أمر التغيير' : 'رُفض أمر التغيير');
        } catch (e) { toastError(errorAr(e)); }
        redraw?.();
      }
    });
  }));
}
