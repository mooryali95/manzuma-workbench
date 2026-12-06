/**
 * views/snapshots.js  (v6.85، م1 «الأساس الآمن» — docs/BASELINE_CONCEPT.md §6)
 * «مكتبة اللقطات» (Snapshots): قائمة زمنية (الأحدث أولاً) مجمّعة بالشهر، وزر «التقاط لقطة» للنطاق المختار.
 *  - النطاق (الكيان، المجلس، المحفظة) من الرابط عبر parseScoped ويرافق التنقل؛ الفلترة بمكوّن واحد (filter-panel عبر filters.js)
 *  - الالتقاط والقراءة والتحقق عبر المحوّل (wb_snap_capture · wb_snap_rows · wb_snap_verify)، والصلاحية يحسمها الخادم
 *  - «تحقّق من البصمة» يعيد حساب البصمات: «✓ مختومة» أو «⚠ لم تُطابق البصمة»
 *  - التواريخ من dates.js (ميلادي ثم هجري)، ولا مبالغ مالية (المالية في م4)
 * #snapshots?f_o=…&f_c=…&f_pf=…
 */

import { parseScoped, serializeFilters, filterBarHtml, bindFilterBar } from '../filters.js';
import { captureScopeFrom, buildMembers, groupByMonth, validateCapture, SNAP_SCOPE_LABEL, SNAP_KIND_LABEL, NAME_MAX } from '../baseline-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, stampTime, riyadhDay, riyadhToday, gregorian, hijri } from '../dates.js';
import { count } from '../ar.js';
import { toastSuccess, toastInfo, toastFail } from '../components/toast.js';
import { openForm } from '../components/modal.js';

const verified = new Map();   /* id → {ok} للجلسة */

const nameOf = (store, type, id) => {
  const F = store.full || {};
  const find = (arr, k = 'name_ar') => { const r = (arr || []).find(x => String(x.id) === String(id)); return r ? (r[k] || r.name || r.name_ar) : null; };
  if (type === 'org') return find(F.orgs);
  if (type === 'council') return find(F.councils);
  if (type === 'portfolio') return find(F.portfolios);
  if (type === 'project') return find([...(F.products || []), ...(F.initiatives || []), ...(F.projects || [])], 'name');
  return null;
};
const scopeText = (store, t, id) => `${SNAP_SCOPE_LABEL[t] || t}: ${nameOf(store, t, id) || id}`;
const monthTitle = (ym) => { const d = ym + '-15'; return `${gregorian(d).replace(/^\d+\s*/, '')} · ${hijri(d).replace(/^\d+\s*/, '')}`; };

export function renderSnapshots(root, store, router, params = {}) {
  const f = parseScoped(params);
  const scope = captureScopeFrom(f);
  const ad = store.adapter;
  const supported = typeof ad?.listSnapshots === 'function';
  const canCapture = supported && typeof ad.captureSnapshot === 'function' && store.canWrite !== false;
  const nav = (nf) => router.navigate('snapshots', serializeFilters(nf));
  const refresh = () => renderSnapshots(root, store, router, params);

  root.innerHTML = `<section class="snp">
    <header class="rk-hero snp-hero">
      <div><h2 class="rk-h">مكتبة اللقطات <small>(Snapshots)</small></h2>
        <p class="rk-sub" data-snp-scope>${scope ? `النطاق: ${esc(scopeText(store, scope.scope_type, scope.scope_id))}` : 'اختر كياناً أو مجلساً أو محفظة واحدة من الشريط لالتقاط لقطة لها.'}</p></div>
      ${canCapture ? `<button class="btn primary" data-snp="capture"${scope ? '' : ' disabled aria-disabled="true"'}>التقاط لقطة</button>` : ''}
    </header>
    ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf'], search: false })}
    <div class="snp-body" aria-live="polite" aria-busy="true"><p class="rk-empty">جارٍ التحميل…</p></div>
  </section>`;
  bindFilterBar(root, f, nav);
  root.querySelector('[data-snp="capture"]')?.addEventListener('click', () => openCapture(store, scope, refresh));

  const body = root.querySelector('.snp-body');
  if (!supported) { body.removeAttribute('aria-busy'); body.innerHTML = '<p class="rk-empty">اللقطات غير متاحة في هذا الوضع.</p>'; return; }
  ad.listSnapshots(scope || {}).then(list => {
    if (!root.isConnected || !body.isConnected) return;
    body.removeAttribute('aria-busy');
    body.innerHTML = listHtml(store, list, scope, canCapture);
    body.querySelector('[data-snp="capture-first"]')?.addEventListener('click', () => openCapture(store, scope, refresh));
    body.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-snp-verify]');
      if (!b) return;
      const id = b.dataset.snpVerify;
      b.disabled = true;
      try {
        const r = await ad.verifySnapshot(id);
        verified.set(id, { ok: !!r?.ok });
        const slot = body.querySelector(`[data-snp-seal="${CSS.escape(id)}"]`);
        if (slot) slot.outerHTML = sealHtml(id);
        if (r?.ok) toastSuccess('البصمة مطابقة: اللقطة مختومة'); else toastInfo('⚠ لم تُطابق البصمة');
      } catch (e) { toastFail('التحقق', e); }
      finally { b.disabled = false; }
    });
  }).catch(e => {
    if (!body.isConnected) return;
    body.removeAttribute('aria-busy');
    body.innerHTML = '<p class="rk-empty">تعذّر تحميل اللقطات.</p>';
    toastFail('تحميل اللقطات', e);
  });
}

function sealHtml(id) {
  const v = verified.get(id);
  if (!v) return `<span class="snp-seal" data-snp-seal="${attr(id)}" hidden></span>`;
  return v.ok ? `<span class="snp-seal ok" data-snp-seal="${attr(id)}">✓ مختومة</span>`
    : `<span class="snp-seal bad" data-snp-seal="${attr(id)}">⚠ لم تُطابق البصمة</span>`;
}

function listHtml(store, list, scope, canCapture) {
  if (!list.length) return `<div class="snp-empty"><p class="rk-empty">${scope ? 'لا لقطات بعد لهذا النطاق.' : 'لا لقطات بعد.'}</p>
    ${canCapture && scope ? '<button class="btn primary" data-snp="capture-first">التقط أول لقطة</button>' : ''}</div>`;
  const groups = groupByMonth(list, s => riyadhDay(s.taken_at).slice(0, 7));
  return groups.map(g => `<h3 class="snp-month">${esc(monthTitle(g.month))}</h3>
    <ul class="snp-list">${g.snaps.map(s => cardHtml(store, s)).join('')}</ul>`).join('');
}

function cardHtml(store, s) {
  const r = s.rollup || {};
  const late = r.phases_late ? ` (${count(r.phases_late, ['متأخرة', 'متأخرتان', 'متأخرة', 'متأخرة'], { zero: false })})` : '';
  const hash = String(s.content_hash || '');
  return `<li class="snp-card" data-snap="${attr(s.id)}">
    <div class="snp-top"><b class="snp-name">${esc(s.name)}</b>
      <span class="snp-kind">${esc(SNAP_KIND_LABEL[s.kind] || s.kind || '')}</span>${sealHtml(s.id)}</div>
    <div class="snp-meta">${esc(scopeText(store, s.scope_type, s.scope_id))} · <time datetime="${attr(s.taken_at)}">${esc(stampTime(s.taken_at))}</time></div>
    <div class="snp-counts">${esc(count(s.row_count || 0, ['عنصر', 'عنصران', 'عناصر', 'عنصراً']))} · ${esc(count(r.items || 0, ['عمل', 'عملان', 'أعمال', 'عملاً']))} · ${esc(count(r.phases || 0, ['مرحلة', 'مرحلتان', 'مراحل', 'مرحلة']))}${esc(late)}</div>
    ${s.note ? `<p class="snp-note">${esc(s.note)}</p>` : ''}
    <div class="snp-foot"><code class="snp-hash" title="بصمة SHA-256">${esc(hash.slice(0, 12))}</code>
      ${s.prev_hash && s.prev_hash === hash ? '<span class="snp-same">بلا تغيير عن السابقة</span>' : ''}
      <a class="btn sm" href="#snapshot?snap=${attr(encodeURIComponent(s.id))}" aria-label="عرض اللقطة: ${attr(s.name)}">عرض</a>
      <a class="btn sm" href="#compare?cmp=${attr(encodeURIComponent(s.id + '..live'))}" aria-label="قارن بالحالي: ${attr(s.name)}">قارن بالحالي</a>
      <button class="btn sm" data-snp-verify="${attr(s.id)}" aria-label="تحقّق من بصمة اللقطة: ${attr(s.name)}">تحقّق من البصمة</button></div>
  </li>`;
}

function openCapture(store, scope, done) {
  if (!scope) { toastInfo('اختر نطاقاً واحداً أولاً'); return; }
  let n = null;
  try { n = buildMembers(store.full || {}, scope.scope_type, scope.scope_id, { defaultCouncil: 'council_manzuma' })?.length ?? null; } catch { n = null; }
  const intro = `<p>${esc(scopeText(store, scope.scope_type, scope.scope_id))}${n != null ? ` · نحو ${esc(count(n, ['عنصر', 'عنصران', 'عناصر', 'عنصراً']))}` : ''}</p>
    <p class="field-help">اللقطة صورة مجمّدة لا تُعدَّل ولا تُحذف، وتُختم ببصمة (SHA-256). لا تشمل المبالغ المالية.</p>`;
  openForm({
    title: 'التقاط لقطة', confirmLabel: 'التقاط', intro,
    fields: [
      { name: 'name', label: 'اسم اللقطة', required: true, value: `لقطة ${dualDate(riyadhToday())}`, help: `حتى ${NAME_MAX} حرف` },
      { name: 'note', label: 'ملاحظة (اختياري)', type: 'textarea' }
    ],
    confirm: async (d) => {
      const bad = validateCapture({ ...scope, name: d.name, note: d.note });
      if (bad) { toastInfo(bad); return false; }
      try {
        const r = await store.adapter.captureSnapshot(scope.scope_type, scope.scope_id, String(d.name).trim(), d.note || null);
        toastSuccess(r?.unchanged ? 'التُقطت اللقطة (بلا تغيير عن السابقة)' : 'التُقطت اللقطة');
        done?.();
      } catch (e) { toastFail('الالتقاط', e); return false; }
    }
  });
}
