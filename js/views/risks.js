/**
 * views/risks.js  (v6.74, WP12a)
 * «سجل المخاطر» (Risk register) على مستوى المحافظ كلها، بلا أي مبالغ.
 *  - النطاق (الكيان، المجلس، المحفظة، البراند، الجهة) من الرابط عبر parseScoped ويرافق التنقل
 *  - الفلترة بمكوّن واحد (filter-panel عبر filters.js) مع مفاتيح سريعة: أحمر، بلا معالجة، حان موعد مراجعته، مفتوح
 *  - تصدير CSV لما يظهر (Export CSV)
 * #risks?f_o=…&f_c=…&f_pf=…&rf=red,nomit&rq=نص
 */

import { parseScoped, serializeFilters, filterBarHtml, bindFilterBar } from '../filters.js';
import { riskRegister, riskCsv } from '../exec-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday, dualDate } from '../dates.js';
import { count } from '../ar.js';
import { toastInfo } from '../components/toast.js';

const FLAG_LABEL = { red: 'أحمر (≥ 15)', nomit: 'أحمر بلا معالجة', due: 'حان موعد مراجعته', open: 'غير مغلق' };

export function renderRisks(root, store, router, params = {}) {
  const f = parseScoped(params);
  const today = riyadhToday();
  const flags = Object.fromEntries(String(params.rf || '').split(',').filter(k => k in FLAG_LABEL).map(k => [k, true]));
  const rq = String(params.rq || '');
  const keep = (st) => ({ rf: Object.keys(st.flags || {}).filter(k => st.flags[k] && k in FLAG_LABEL).join(','), rq: (st.q || '').trim() });
  let page = { q: rq, sets: {}, flags };
  const nav = (nf) => router.navigate('risks', { ...serializeFilters(nf), ...keep(page) });

  if (!store.risksEnabled) {
    root.innerHTML = `<section class="rk"><header class="rk-hero"><h2 class="rk-h">سجل المخاطر <small>(Risk register)</small></h2></header>
      <p class="rk-empty">سجل المخاطر غير مفعّل بعد في هذه القاعدة (ترحيل v6_70).</p></section>`;
    return;
  }
  const R = riskRegister(store, f, { flags, q: rq, today });

  const row = (r) => `<tr class="rk-row rk-${attr(r.tone)}${r.status === 'closed' ? ' rk-closed' : ''}">
    <td class="rk-score"><b class="tnum rk-badge rk-${attr(r.tone)}" title="الاحتمال ${r.likelihood} × الأثر ${r.impact}">${r.score}</b></td>
    <td class="rk-title"><span>${esc(r.title)}</span>${r.mitigation ? `<small class="rk-mit">${esc(r.mitigation)}</small>` : (r.tone === 'red' && r.status !== 'closed' ? '<small class="rk-flag">بلا معالجة</small>' : '')}</td>
    <td><a href="#item?id=${attr(r.itemId)}&tab=finance">${esc(r.item)}</a></td>
    <td class="rk-where">${esc([r.org, r.council, r.portfolio].filter(Boolean).join(' · '))}</td>
    <td>${esc(r.statusLabel)}</td>
    <td>${esc(r.owner || '—')}</td>
    <td class="rk-date${r.review_date && r.review_date <= today && r.status !== 'closed' ? ' late' : ''}">${r.review_date ? esc(dualDate(r.review_date, { year: false })) : '—'}</td>
  </tr>`;

  root.innerHTML = `
    <section class="rk">
      <header class="rk-hero">
        <div>
          <h2 class="rk-h">سجل المخاطر <small>(Risk register)</small></h2>
          <p class="rk-sub">${esc(count(R.total, 'risk'))} في النطاق · ${esc(count(R.counts.red, ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر']))} · ${R.counts.nomit} بلا معالجة · ${R.counts.due} حان موعد مراجعتها</p>
        </div>
        <button class="btn" id="rk-csv" ${R.rows.length ? '' : 'disabled'}>⇩ تصدير <span lang="en">(CSV)</span></button>
      </header>
      ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf', 'b', 'e'], count: R.rows.length, total: R.total, search: false })}
      ${R.rows.length ? `<div class="rk-wrap"><table class="rk-table">
        <thead><tr><th>الدرجة</th><th>الخطر</th><th>العمل</th><th>الكيان · المجلس · المحفظة</th><th>الحالة</th><th>المسؤول</th><th>المراجعة</th></tr></thead>
        <tbody>${R.rows.map(row).join('')}</tbody></table></div>`
        : `<p class="rk-empty">${R.total ? 'لا مخاطر تطابق الفلتر.' : '✓ لا مخاطر مسجلة في هذا النطاق.'}</p>`}
    </section>`;

  bindFilterBar(root, f, (nf) => nav(nf), {
    id: 'risks', state: page, noun: 'خطراً', count: R.rows.length, total: R.total,
    search: { placeholder: 'بحث في الخطر أو العمل أو المسؤول…' },
    flags: Object.entries(FLAG_LABEL).map(([key, label]) => ({ key, label, count: R.counts[key], tone: key === 'open' ? '' : 'bad' })),
    onChange: (st) => { page = st; }
  });

  root.querySelector('#rk-csv')?.addEventListener('click', () => {
    try {
      const blob = new Blob([riskCsv(R.rows)], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `risk-register-${today}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { toastInfo('تعذّر التصدير في هذا المتصفح'); }
  });
}
