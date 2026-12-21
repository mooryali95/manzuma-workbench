/**
 * views/council-exc.js  (v6.105، م7 — docs/BASELINE_CONCEPT.md §14)
 * بطاقة «خارج التسامح» في «لوحة المؤشرات»: أعمال المجلس الحالي التي تجاوزت عتبات wb_variance_tolerance
 * مقارنةً بخط الأساس الساري للمجلس (store.cmp)، بالحساب نفسه في قسم «الانحراف» داخل المقارنة (variance-model.js).
 *  - الجدول (الانزياح وSPI(t) التقديري) للجميع، بلا مبالغ.
 *  - SPI/CPI المالية لمن يملك «المالية» وحده؛ القناع في الخادم (wb_snap_fin_rows) والعميل لا يطلبها بدونها.
 *  - كل عمل رابط إلى المقارنة (الخط ← الحالي). بلا خط ساري: لا بطاقة.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { buildMembers, scheduleVariance, cmpParam, blLabel } from '../baseline-model.js';
import { earnedScheduleByItem, finVariance, exceptions, tolFor, EXC_LABEL } from '../variance-model.js';
import { liveFin } from './variance.js';
import { milestoneVariance, slipText } from '../gates-model.js';
import { riyadhToday, dualDate, riyadhDay } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const fmtIdx = (v) => (v == null ? '—' : Number(v).toFixed(2));
const val = (r) => (r.kind === 'slip' ? `${r.value} يوماً` : r.kind === 'ms' ? String(r.value) : fmtIdx(r.value));

/* الاستثناءات للمجلس الحالي مقابل خطه الساري؛ null بلا خط */
export async function councilExceptions(store) {
  const cmp = store?.cmp;
  if (!cmp || cmp.councilId !== store.councilId || !cmp.baseline?.snap_id) return null;
  const ad = store.adapter;
  const ra = cmp.rows || [];
  const rb = buildMembers(store.full || {}, 'council', store.councilId, { defaultCouncil: 'council_manzuma' }) || [];
  const today = riyadhToday();
  const sv = scheduleVariance(ra, rb);
  const spit = earnedScheduleByItem(ra, rb, today);
  const tolRows = typeof ad?.listVarianceTolerance === 'function' ? await ad.listVarianceTolerance().catch(() => []) : [];
  const tol = tolFor(tolRows, 'council');
  let fin = [];
  if (store.canFinance && typeof ad?.getSnapshotFin === 'function') {
    const [finA, heads] = await Promise.all([ad.getSnapshotFin(cmp.baseline.snap_id).catch(() => []),
      typeof ad.listSnapshots === 'function' ? ad.listSnapshots({ scope_type: 'council', scope_id: store.councilId }).catch(() => []) : []]);
    const takenAt = (heads || []).find(h => h.id === cmp.baseline.snap_id)?.taken_at || cmp.baseline.approved_at;   /* «بيانات قديمة» بوقت اللقطة */
    fin = finVariance(finA, liveFin(store, rb), { baseRef: takenAt, curRef: Date.now() });
  }
  const names = new Map([...ra, ...rb].filter(m => m.entity === 'item').map(m => [String(m.row_id), m.data?.name ?? m.data?.name_ar ?? String(m.row_id)]));
  /* S6: المعالم مقابل الخط نفسه، بعتبة الجدول القائمة (slip_days) */
  const live = rb.filter(m => m.entity === 'phase').map(m => m.data || {});
  const ms = milestoneVariance(ra, live, { today, tol, names }).filter(m => m.tone === 'red').map(m => ({ ...m, text: `«${m.name}» ${slipText(m)}` }));
  return { baseline: cmp.baseline, tol, ex: exceptions({ fin, spit, slips: sv, tol, names, ms }) };
}

export function councilExcHtml(r, { max = 5 } = {}) {
  if (!r) return '';
  const b = r.baseline;
  const href = `#compare?cmp=${encodeURIComponent(cmpParam(b.snap_id, 'live'))}`;
  const when = b.approved_at || b.proposed_at;
  const head = `<h4 class="td-exc-h" id="td-exc-h">خارج التسامح <small>مقابل ${esc(blLabel(b.seq))}${when ? ` · ${esc(dualDate(riyadhDay(when)))}` : ''}</small></h4>`;
  if (!r.ex.length) return `<section class="td-exc" data-dash-exc="0" aria-labelledby="td-exc-h">${head}
    <p class="td-exc-ok">✓ لا عمل خارج التسامح في هذا المجلس. <a href="${attr(href)}">المقارنة ←</a></p></section>`;
  const shown = r.ex.slice(0, max);
  return `<section class="td-exc" data-dash-exc="${r.ex.length}" aria-labelledby="td-exc-h">${head}
    <ul class="td-exc-list" role="list">${shown.map(e => `<li data-dash-exc-item="${attr(e.item_id)}"><a href="${attr(href)}">
      <b>${esc(nm(e.name))}</b> ${e.reasons.map(x => `<span class="fin-chip" data-tone="red">${esc(EXC_LABEL[x.kind])} ${esc(val(x))}</span>`).join(' ')}</a></li>`).join('')}</ul>
    ${r.ex.length > max ? `<a class="td-exc-more" href="${attr(href)}">و${r.ex.length - max} غيرها في المقارنة ←</a>` : ''}
  </section>`;
}

/* يملأ الحاضن بعد العرض (غير حاجب) */
export function fillCouncilExc(host, store) {
  if (!host || !store?.cmp) return;
  councilExceptions(store).then(r => { if (host.isConnected) host.innerHTML = councilExcHtml(r); })
    .catch(e => console.warn('council exceptions skipped:', e?.message || e));
}
