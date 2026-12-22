/**
 * components/finance-tab.js  (v6.70)
 * تبويب «المالية والمخاطر» في صفحة العمل:
 *  • الميزانية والصرف (SAR): المبالغ لمن يملك «المالية»، والنسبة فقط لغيره.
 *  • القيمة: مبلغ أو مستوى نوعي + مؤشر أثر (KPI) اختياري.
 *  • سجل المخاطر: الاحتمال × الأثر، والأحمر ≥ 15.
 * الحساب في finance-model.js، والتواريخ من dates.js، والألوان من tokens.css.
 */

import {
  spendPct, budgetTone, spendAhead, riskTone, needsMitigation, reviewDue, kpiPct,
  fmtSAR, fmtPct, LEVELS, RISK_STATUS, RED_SCORE, riskScore, AMOUNTS_ENABLED, FINANCE_PLACEHOLDER
} from '../finance-model.js';
import { ruyaCardHtml, wireRuyaCard } from '../ruya-link.js';   /* المرحلة 2 */
import { changeOrdersHtml, wireChangeOrders } from './change-orders.js';   /* v6.76 (RD-2) */
import { progressOf, rollupProgress, storeCtx, kindOf } from '../progress-model.js';
import { healthWarnings } from '../health-model.js';
import { dualDate, dateTime, riyadhToday } from '../dates.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openForm, confirm as confirmModal } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

const n = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

export function progressPctOf(store, item, today = riyadhToday()) {
  const ctx = storeCtx(store, today);
  if (kindOf(item) === 'product') return rollupProgress(store.childrenOf?.(item.id) || [], ctx).pct;
  const p = progressOf(item, ctx);
  return p.covered ? p.pct : null;
}

export function barHtml(pct, { label = '' } = {}) {
  const tone = budgetTone(pct);
  const w = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  return `<div class="fin-bar" data-tone="${tone}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct ?? 0}" aria-label="${attr(label || 'نسبة الصرف')}">
    <span class="fin-bar-fill" style="width:${w}%"></span>${pct != null && pct > 100 ? '<span class="fin-bar-over" title="تجاوز الميزانية"></span>' : ''}
  </div>`;
}

/* معرّف من حدّث الصرف (uuid على الخادم) لا يُعرض خاماً: يُذكر فقط إن كان المستخدم الحالي */
function byMe(store, who) {
  const u = store?.auth?.user;
  return !!who && !!u && (String(who) === String(u.id) || String(who) === String(u.email));
}

export function renderFinanceTab(el, store, item, { readOnly: archived = false, lead = false } = {}) {
  const readOnly = archived || lead;   /* P1b: «القيادة» قراءة */
  const draw = () => renderFinanceTab(el, store, item, { readOnly: archived, lead });
  if (!store.financeEnabled && !store.risksEnabled) {
    el.innerHTML = '<div class="it-empty">فعّل ترحيل v6_70 (التكلفة والقيمة والمخاطر) لتظهر المالية والمخاطر هنا.</div>';
    return;
  }
  const canFin = store.canFinance;
  const canWrite = store.canWrite && !store.isProposer && !readOnly;
  const fin = store.getFinance(item.id) || null;
  const pct = spendPct(fin);
  const prog = progressPctOf(store, item);
  const ahead = prog != null && spendAhead(pct, prog);
  const risks = store.risksOf(item.id).slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const today = riyadhToday();
  const warns = healthWarnings(store, item, today);
  const editFin = canFin && canWrite;

  /* v6.71: المبالغ مصدرها «رؤية»: لا إدخال ولا عرض في الحوكمة (البيانات باقية في قاعدتها) */
  const ruyaCard = ruyaCardHtml(store, item);   /* المرحلة 2: الأرقام من «رؤية» حيث رُبط العمل */
  const budgetCard = !store.financeEnabled && !ruyaCard ? '' : !AMOUNTS_ENABLED ? ruyaCard || `
    <section class="card fin-card fin-ph" data-fin="budget" data-fin-placeholder>
      <h3 class="fin-h">الميزانية والصرف</h3>
      <p class="fin-note">${esc(FINANCE_PLACEHOLDER)}</p>
    </section>` : `
    <section class="card fin-card" data-fin="budget">
      <h3 class="fin-h">الميزانية والصرف <small>(SAR)</small></h3>
      ${editFin ? `<div class="fin-grid">
          <label class="field"><span>الميزانية (Budget)</span><input type="number" min="0" step="1000" inputmode="decimal" data-f="budget" value="${attr(fin?.budget ?? '')}" dir="ltr"></label>
          <label class="field"><span>الصرف الفعلي (Actual spend)</span><input type="number" min="0" step="1000" inputmode="decimal" data-f="spent" value="${attr(fin?.spent ?? '')}" dir="ltr"></label>
        </div>` : canFin ? `<dl class="fin-dl"><div><dt>الميزانية</dt><dd>${esc(fmtSAR(fin?.budget))}</dd></div><div><dt>الصرف</dt><dd>${esc(fmtSAR(fin?.spent))}</dd></div></dl>`
        : '<p class="fin-note">المبالغ لمن يملك صلاحية المالية؛ تظهر لك النسبة فقط.</p>'}
      <div class="fin-meter">
        ${barHtml(pct)}
        <span class="fin-pct tnum" data-pct>${esc(fmtPct(pct))}</span>
      </div>
      <p class="fin-sub">${pct == null ? 'لا ميزانية بعد.' : `من الميزانية · الإنجاز ${prog == null ? '—' : prog + '%'}`}
        ${fin?.spent_updated_at ? ` · آخر تحديث للصرف ${esc(dateTime(fin.spent_updated_at))}${canFin && byMe(store, fin.spent_updated_by) ? ' — بواسطتك' : ''}` : ''}</p>
      ${ahead ? '<span class="fin-chip" data-tone="red" data-alert="spend-ahead">⚠ صرف يسبق الإنجاز</span>' : ''}
    </section>`;

  const kind = !AMOUNTS_ENABLED ? 'level' : fin?.value_kind || (canFin ? 'level' : null);
  const kp = kpiPct(fin);
  const valueCard = !store.financeEnabled ? '' : `
    <section class="card fin-card" data-fin="value">
      <h3 class="fin-h">القيمة المتوقعة <small>(Value)</small></h3>
      ${editFin ? `${AMOUNTS_ENABLED ? `
        <div class="fin-toggle" role="radiogroup" aria-label="نوع القيمة">
          <label><input type="radio" name="fin-vk" value="level" ${kind !== 'amount' ? 'checked' : ''}> مستوى</label>
          <label><input type="radio" name="fin-vk" value="amount" ${kind === 'amount' ? 'checked' : ''}> مبلغ (SAR)</label>
        </div>` : ''}
        ${kind === 'amount'
          ? `<label class="field"><span>القيمة (SAR)</span><input type="number" min="0" step="1000" data-f="value_amount" value="${attr(fin?.value_amount ?? '')}" dir="ltr"></label>`
          : `<label class="field"><span>المستوى</span><select data-f="value_level"><option value="">—</option>${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}" ${fin?.value_level === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`}
        <div class="fin-grid fin-kpi">
          <label class="field"><span>مؤشر الأثر (KPI)</span><input type="text" data-f="kpi_name" value="${attr(fin?.kpi_name ?? '')}" placeholder="مثل: عدد المستفيدين"></label>
          <label class="field"><span>المستهدف</span><input type="number" data-f="kpi_target" value="${attr(fin?.kpi_target ?? '')}" dir="ltr"></label>
          <label class="field"><span>الفعلي</span><input type="number" data-f="kpi_actual" value="${attr(fin?.kpi_actual ?? '')}" dir="ltr"></label>
          <label class="field"><span>الوحدة</span><input type="text" data-f="kpi_unit" value="${attr(fin?.kpi_unit ?? '')}"></label>
        </div>`
      : `<p class="fin-value" data-value>${fin?.value_kind === 'amount'
          ? (AMOUNTS_ENABLED && canFin ? esc(fmtSAR(fin.value_amount)) : AMOUNTS_ENABLED ? 'قيمة مالية — مخفية' : esc(FINANCE_PLACEHOLDER))
          : fin?.value_level ? esc(LEVELS[fin.value_level]) : '—'}</p>`}
      ${fin?.kpi_name ? `<div class="fin-kpi-view" data-kpi>
          <span>${esc(fin.kpi_name)}: <b class="tnum">${esc(fin.kpi_actual ?? '—')}</b> من <span class="tnum">${esc(fin.kpi_target ?? '—')}</span> ${esc(fin.kpi_unit || '')}</span>
          ${kp != null ? `<span class="fin-kpi-bar"><span style="width:${Math.min(100, kp)}%"></span></span><span class="tnum">${kp}%</span>` : ''}
        </div>` : ''}
      ${editFin ? '<div class="fin-actions"><button class="btn primary sm" type="button" data-a="fin-save">حفظ المالية</button></div>' : ''}
    </section>`;

  const riskRows = risks.map(r => {
    const s = Number(r.score ?? riskScore(r.likelihood, r.impact));
    const due = reviewDue(r, today);
    return `<tr data-risk="${attr(r.id)}" class="${needsMitigation(r) ? 'is-unmitigated' : ''}">
      <td data-th="الخطر" class="fin-td-title">${esc(r.title)}${r.source === 'ruya' ? ` <small class="it-muted" data-risk-src="ruya" title="${attr(r.imported_at ? 'استُورد ' + dualDate(r.imported_at) : 'مستورد')}">(من رؤية)</small>` : ''}</td><td data-th="الاحتمال" class="tnum">${esc(r.likelihood)}</td><td data-th="الأثر" class="tnum">${esc(r.impact)}</td>
      <td data-th="الدرجة"><span class="fin-score" data-tone="${riskTone(s)}">${s}</span></td>
      <td data-th="المسؤول">${esc(r.owner_name || '—')}</td>
      <td data-th="المعالجة">${r.mitigation ? esc(r.mitigation) : '<span class="fin-miss">بلا معالجة</span>'}</td>
      <td data-th="المراجعة" class="${due ? 'fin-due' : ''}">${r.review_date ? esc(dualDate(r.review_date)) : '—'}</td>
      <td data-th="الحالة">${esc(RISK_STATUS[r.status] || r.status)}</td>
      <td class="fin-td-act">${canWrite ? `<button class="btn ghost sm" type="button" data-a="risk-edit" data-id="${attr(r.id)}" aria-label="تعديل الخطر">تعديل</button>
        <button class="btn ghost sm" type="button" data-a="risk-del" data-id="${attr(r.id)}" aria-label="حذف الخطر">حذف</button>` : ''}</td>
    </tr>`;
  }).join('');
  const redN = risks.filter(r => Number(r.score) >= RED_SCORE && r.status !== 'closed').length;
  const riskCard = !store.risksEnabled ? '' : `
    <section class="card fin-card fin-risks" data-fin="risks">
      <div class="fin-risks-head">
        <h3 class="fin-h">سجل المخاطر <small>(Risk register)</small> ${redN ? `<span class="fin-chip" data-tone="red">${esc(count(redN, ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر']))}</span>` : ''}</h3>
        ${canWrite ? '<button class="btn sm primary" type="button" data-a="risk-add">＋ خطر</button>' : ''}
      </div>
      ${risks.length ? `<div class="fin-table-wrap"><table class="fin-table">
        <thead><tr><th>الخطر</th><th title="الاحتمال">ح</th><th title="الأثر">أ</th><th>الدرجة</th><th>المسؤول</th><th>المعالجة</th><th>المراجعة</th><th>الحالة</th><th></th></tr></thead>
        <tbody>${riskRows}</tbody></table></div>` : '<p class="it-muted">لا مخاطر مسجلة.</p>'}
    </section>`;

  el.innerHTML = `
    ${warns.length ? `<div class="fin-warns">${warns.map(w => `<span class="fin-chip" data-tone="${w.key === 'risk_unmitigated' ? 'red' : 'amber'}" data-warn="${w.key}">⚠ ${esc(w.text)}</span>`).join('')}</div>` : ''}
    ${archived ? '<p class="fin-note">العمل مؤرشف: للقراءة فقط.</p>' : ''}
    <div class="fin-cards">${budgetCard}${valueCard}</div>
    ${changeOrdersHtml(store, item, { readOnly: archived })   /* P1b: قرار المجلس باقٍ في «القيادة» */}
    ${riskCard}`;

  /* ─── الأفعال ─── */
  wireRuyaCard(el, store, draw);
  wireChangeOrders(el, store, item, draw);
  el.querySelectorAll('input[name="fin-vk"]').forEach(r => r.addEventListener('change', async () => {
    try { await store.saveFinance(item.id, { value_kind: r.value }); draw(); } catch (e) { toastError(e.message); }
  }));
  el.onclick = async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'fin-save') {
      const patch = {};
      el.querySelectorAll('[data-f]').forEach(i => {
        const f = i.dataset.f;
        patch[f] = ['kpi_name', 'kpi_unit', 'value_level'].includes(f) ? (i.value.trim() || null) : n(i.value);
      });
      if (!patch.value_kind) patch.value_kind = el.querySelector('input[name="fin-vk"]:checked')?.value || (AMOUNTS_ENABLED ? null : 'level');
      if (!AMOUNTS_ENABLED) for (const k of ['budget', 'spent', 'value_amount']) delete patch[k];   /* v6.71: لا مبلغ يُكتب */
      if ([patch.budget, patch.spent, patch.value_amount].some(v => v != null && v < 0)) { toastError('المبالغ لا تكون سالبة'); return; }
      try { await store.saveFinance(item.id, patch); toastSuccess('حُفظت المالية'); draw(); }
      catch (err) { toastError('تعذّر الحفظ: ' + err.message); }
    } else if (a === 'risk-add' || a === 'risk-edit') {
      openRiskForm(store, a === 'risk-edit' ? risks.find(r => String(r.id) === b.dataset.id) : null, item, draw);
    } else if (a === 'risk-del') {
      const r = risks.find(x => String(x.id) === b.dataset.id);
      confirmModal({ title: 'حذف الخطر', message: `حذف «${r?.title || ''}» من السجل؟`, confirmLabel: 'احذف', danger: true,
        onConfirm: async () => { try { await store.deleteRisk(b.dataset.id); toastSuccess('حُذف الخطر'); draw(); } catch (err) { toastError(err.message); } } });
    }
  };
  /* حفظ بالضغط على Enter داخل حقل مالي */
  el.querySelectorAll('[data-f]').forEach(i => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-a="fin-save"]')?.click(); }));
}

const SCALE = [1, 2, 3, 4, 5].map(v => ({ value: String(v), label: String(v) }));
function openRiskForm(store, risk, item, done) {
  openForm({
    title: risk ? `تعديل «${risk.title}»` : 'خطر جديد',
    edit: !!risk, confirmLabel: risk ? 'حفظ التعديلات' : 'إضافة',
    fields: [
      { name: 'title', label: 'الخطر', required: true, value: risk?.title || '' },
      { name: 'likelihood', label: 'الاحتمال (Likelihood) 1–5', type: 'select', options: SCALE, value: String(risk?.likelihood ?? 3) },
      { name: 'impact', label: 'الأثر (Impact) 1–5', type: 'select', options: SCALE, value: String(risk?.impact ?? 3) },
      { name: 'owner_name', label: 'المسؤول', value: risk?.owner_name || '' },
      { name: 'mitigation', label: 'المعالجة (Mitigation)', type: 'textarea', value: risk?.mitigation || '' },
      { name: 'review_date', label: 'موعد المراجعة', type: 'date', value: risk?.review_date || '' },
      { name: 'status', label: 'الحالة', type: 'select', value: risk?.status || 'open', options: Object.entries(RISK_STATUS).map(([value, label]) => ({ value, label })) }
    ],
    confirm: async (d) => {
      if (!String(d.title || '').trim()) return false;
      const row = {
        ...(risk ? { id: risk.id } : { item_id: String(item.id) }),
        title: d.title.trim(), likelihood: Number(d.likelihood), impact: Number(d.impact),
        owner_name: d.owner_name?.trim() || null, mitigation: d.mitigation?.trim() || null,
        review_date: d.review_date || null, status: d.status || 'open'
      };
      try { await store.saveRisk(row); toastSuccess(risk ? 'حُفظ الخطر' : 'أُضيف الخطر'); done(); }
      catch (e) { toastError('تعذّر الحفظ: ' + e.message); return false; }
    }
  });
}
