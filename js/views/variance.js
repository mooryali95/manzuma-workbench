/**
 * views/variance.js  (v6.88، م4 «المالية والانحراف» — docs/BASELINE_CONCEPT.md §4)
 * قسم «الانحراف» داخل المقارنة (#compare): الاستثناءات، وSPI(t) التقديري لكل عمل (للجميع، بلا مبالغ)،
 * والمؤشرات المالية من أرقام «رؤية» المختومة لمن يملك «المالية» وحده (القناع في الخادم: wb_snap_fin_rows).
 * لكل طرف ختم «المصدر: رؤية · بتاريخ» وشارة «بيانات قديمة». العتبات من wb_variance_tolerance، وتعديلها للمالك.
 * لا طلب إلى «رؤية»: القراءة من النسخة المحلية المختومة وحدها.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { earnedScheduleByItem, finVariance, finRollup, exceptions, tolFor, levelOfScope, indexTone, slipTone, validateTol,
  TONE_LABEL, EXC_LABEL, TOL_LEVEL_LABEL } from '../variance-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, riyadhDay, riyadhToday, dayDiff } from '../dates.js';
import { fmtSAR } from '../finance-model.js';
import { toastSuccess, toastWarn, toastFail } from '../components/toast.js';

const CHIP_TONE = { green: 'good', amber: 'amber', red: 'red' };
const fmtIdx = (v) => (v == null ? '—' : Number(v).toFixed(2));
const chip = (tone, text, extra = '') => (tone
  ? `<span class="fin-chip" data-tone="${CHIP_TONE[tone]}" data-var-tone="${tone}"${extra}>${esc(text)} <small>${esc(TONE_LABEL[tone])}</small></span>`
  : `<span class="var-na">${esc(text)}</span>`);
const stamp = (asOf, stale) => (asOf
  ? `<span class="var-src" data-var-src>رؤية · ${esc(dualDate(riyadhDay(asOf)))}${stale ? ' <span class="fin-chip" data-tone="amber" data-var-stale title="مضى أكثر من ساعة على المزامنة وقت الختم">بيانات قديمة</span>' : ''}</span>`
  : '—');

/* صفوف المالية الحية للأعمال المرتبطة في «ب» (مرآة شرط الختم: ربط «مرتبط» بالمشروع نفسه) */
export function liveFin(store, members) {
  const ids = new Set(members.filter(m => m.entity === 'item').map(m => String(m.row_id)));
  const links = new Map((store.full?.fin_links || []).filter(l => l.status === 'linked' && l.ruya_project_id).map(l => [String(l.item_id), String(l.ruya_project_id)]));
  return (store.full?.fin_snapshot || []).filter(f => ids.has(String(f.item_id)) && links.get(String(f.item_id)) === String(f.ruya_project_id));
}

/**
 * loadVariance({ store, a, b, bIsLive, ra, rb, sv }) → Promise<html>
 *  a/b رأسا اللقطتين (b = null للحالي)؛ ra/rb الأعضاء؛ sv نتيجة scheduleVariance.
 */
export async function loadVariance({ store, a, b, bIsLive, ra, rb, sv }) {
  const ad = store.adapter;
  const has = (m) => typeof ad?.[m] === 'function';
  const [tolRows, finA, metaA, finB] = await Promise.all([
    has('listVarianceTolerance') ? ad.listVarianceTolerance().catch(() => []) : [],
    has('getSnapshotFin') ? ad.getSnapshotFin(a.id).catch(() => []) : [],
    has('snapshotFinMeta') ? ad.snapshotFinMeta(a.id).catch(() => null) : null,
    bIsLive ? liveFin(store, rb) : (has('getSnapshotFin') ? ad.getSnapshotFin(b.id).catch(() => []) : [])]);
  const level = levelOfScope(a.scope_type);
  const tol = tolFor(tolRows, level);
  const today = bIsLive ? riyadhToday() : riyadhDay(b.taken_at);
  const names = new Map([...ra, ...rb].filter(m => m.entity === 'item').map(m => [String(m.row_id), m.data?.name ?? m.data?.name_ar ?? String(m.row_id)]));
  const spit = earnedScheduleByItem(ra, rb, today);
  const canFin = store.canFinance && (metaA?.can_finance ?? true);
  const fin = canFin ? finVariance(finA, finB, { baseRef: a.taken_at, curRef: bIsLive ? Date.now() : b.taken_at }) : [];
  const ex = exceptions({ fin, spit, slips: sv, tol, names });
  return `<section class="var" data-var aria-labelledby="var-h">
    <h3 class="snp-month" id="var-h">الانحراف <small>(Variance)</small></h3>
    <p class="rk-sub">العتبات (${esc(TOL_LEVEL_LABEL[level])}): أخضر ≥ ${tol.green} · أحمر &lt; ${tol.red} · انزياح &gt; ${tol.slip_pct}% أو &gt; ${tol.slip_days} يوماً</p>
    ${exceptionsHtml(ex)}
    ${spitHtml(spit, names, tol, sv)}
    ${finHtml({ canFin, metaA, fin, names, tol })}
    ${tolEditorHtml(store, level, tol)}
  </section>`;
}

function exceptionsHtml(ex) {
  if (!ex.length) return '<p class="var-ok" data-var-exc="0">لا استثناءات: لا مؤشر تحت الحد الأحمر ولا انزياح فوق الحد.</p>';
  const val = (r) => (r.kind === 'slip' ? `${r.value} يوماً` : fmtIdx(r.value));
  return `<div class="var-exc" data-var-exc="${ex.length}" role="status"><b>استثناءات (${ex.length})</b>
    <ul>${ex.map(e => `<li data-var-exc-item="${attr(e.item_id)}"><b>${esc(nm(e.name))}</b>: ${e.reasons.map(r =>
      `<span class="fin-chip" data-tone="red">${esc(EXC_LABEL[r.kind])} ${esc(val(r))}</span>`).join(' ')}
      <span class="var-hint">يقترح قراراً أو إعادة تأسيس</span></li>`).join('')}</ul></div>`;
}

function spitHtml(spit, names, tol, sv) {
  const slip = new Map(sv.filter(s => s.entity === 'item').map(s => [String(s.row_id), s]));
  const ids = [...spit.keys()];
  if (!ids.length) return '<p class="rk-empty" data-var-spit="0">SPI(t): لا تواريخ مراحل كافية في الخط (—).</p>';
  return `<table class="rk-table var-table" data-var-spit="${ids.length}"><caption>الأداء الزمني <small>(SPI(t)، Earned Schedule)</small> — تقديري</caption>
    <thead><tr><th scope="col">العمل</th><th scope="col">SPI(t)</th><th scope="col">المُنجز / المخطط</th><th scope="col">الانزياح</th></tr></thead>
    <tbody>${ids.map(id => {
      const es = spit.get(id), s = slip.get(id);
      const dur = s?.base?.start && s?.base?.end ? dayDiff(s.base.start, s.base.end) : null;
      return `<tr data-var-row="${attr(id)}"><th scope="row">${esc(names.get(id) || id)}</th>
        <td>${chip(indexTone(es.spit, tol), fmtIdx(es.spit))} <small class="var-est">تقديري</small></td>
        <td>${Math.round(es.earned * 100)}% / ${Math.round(es.planned * 100)}%</td>
        <td>${s?.finish_var == null ? '—' : chip(slipTone(s.finish_var, dur, tol), `${s.finish_var} يوماً`)}</td></tr>`;
    }).join('')}</tbody></table>`;
}

function finHtml({ canFin, metaA, fin, names, tol }) {
  if (!canFin) return '<p class="var-masked" data-var-masked role="note">المؤشرات المالية محجوبة: تتطلب صلاحية «المالية».</p>';
  if (metaA && !metaA.sealed) return '<p class="rk-empty" data-var-fin="0">لم تُختم مالية في لقطة «أ» (التُقطت قبل م4 أو بلا ربط بـ«رؤية»).</p>';
  if (!fin.length) return '<p class="rk-empty" data-var-fin="0">لا أعمال مرتبطة بـ«رؤية» في الطرفين.</p>';
  const R = finRollup(fin);
  return `<table class="rk-table var-table" data-var-fin="${fin.length}"><caption>المؤشرات المالية من «رؤية» (كما وردت، دون إعادة احتساب)</caption>
    <thead><tr><th scope="col">العمل</th><th scope="col">SV</th><th scope="col">SPI</th><th scope="col">CPI</th><th scope="col">VAC</th><th scope="col">«أ» بتاريخ</th><th scope="col">«ب» بتاريخ</th></tr></thead>
    <tbody>${fin.map(r => `<tr data-var-fin-row="${attr(r.item_id)}"><th scope="row">${esc(names.get(r.item_id) || r.item_id)}</th>
      <td>${esc(fmtSAR(r.sv))}</td><td>${chip(indexTone(r.spi, tol), fmtIdx(r.spi))}</td><td>${chip(indexTone(r.cpi, tol), fmtIdx(r.cpi))}</td>
      <td>${esc(fmtSAR(r.vac))}</td><td>${stamp(r.base?.as_of, r.base?.stale)}</td><td>${stamp(r.cur?.as_of, r.cur?.stale)}</td></tr>`).join('')}</tbody>
    <tfoot><tr data-var-rollup><th scope="row">المجموع <small>(مرجّح بـ BAC، ${R.items})</small></th><td>${esc(fmtSAR(R.sv))}</td>
      <td>${chip(indexTone(R.spi, tol), fmtIdx(R.spi))}</td><td>${chip(indexTone(R.cpi, tol), fmtIdx(R.cpi))}</td><td>${esc(fmtSAR(R.vac))}</td><td colspan="2"></td></tr></tfoot></table>`;
}

function tolEditorHtml(store, level, tol) {
  const owner = store.auth ? !!store.auth.isOwner : (typeof store.adapter?._blApprover === 'function' ? store.adapter._blApprover() : true);
  if (!owner || typeof store.adapter?.setVarianceTolerance !== 'function') return '';
  const f = (k, label, step, min, max) => `<label>${esc(label)} <input type="number" data-tol="${k}" value="${attr(tol[k])}" step="${step}" min="${min}" max="${max}" required></label>`;
  return `<details class="var-tol"><summary>عتبات التسامح لمستوى ${esc(TOL_LEVEL_LABEL[level])} (للمالك)</summary>
    <form class="var-tol-form" data-tol-form="${attr(level)}">${f('green', 'أخضر من', '0.01', '0.01', '1.5')}${f('red', 'أحمر تحت', '0.01', '0.01', '1.5')}
      ${f('slip_pct', 'انزياح %', '0.5', '0.5', '100')}${f('slip_days', 'انزياح بالأيام', '1', '1', '365')}
      <button type="submit" class="btn sm primary">حفظ العتبات</button></form></details>`;
}

/* ربط نموذج العتبات؛ onSaved لإعادة الرسم */
export function bindVariance(body, store, onSaved) {
  const form = body.querySelector('[data-tol-form]');
  if (!form) return;
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = Object.fromEntries([...form.querySelectorAll('[data-tol]')].map(i => [i.dataset.tol, Number(i.value)]));
    const bad = validateTol(v);
    if (bad) { toastWarn(bad); return; }
    try { await store.adapter.setVarianceTolerance(form.dataset.tolForm, v); toastSuccess('حُفظت العتبات'); onSaved?.(); }
    catch (e) { toastFail('تعذّر حفظ العتبات', e); }
  });
}
