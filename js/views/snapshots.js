/**
 * views/snapshots.js  (v6.85، م1 «الأساس الآمن» — docs/BASELINE_CONCEPT.md §6)
 * «مكتبة اللقطات» (Snapshots): قائمة زمنية (الأحدث أولاً) مجمّعة بالشهر، وزر «التقاط لقطة» للنطاق المختار.
 *  - النطاق (الكيان، المجلس، المحفظة) من الرابط عبر parseScoped ويرافق التنقل؛ الفلترة بمكوّن واحد (filter-panel عبر filters.js)
 *  - الالتقاط والقراءة والتحقق عبر المحوّل (wb_snap_capture · wb_snap_rows · wb_snap_verify)، والصلاحية يحسمها الخادم
 *  - «تحقّق من البصمة» يعيد حساب البصمات: «✓ مختومة» أو «⚠ لم تُطابق البصمة»
 *  - التواريخ من dates.js (ميلادي ثم هجري)، ولا مبالغ مالية (المالية في م4)
 * #snapshots?f_o=…&f_c=…&f_pf=…
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { parseScoped, serializeFilters, filterBarHtml, bindFilterBar } from '../filters.js';
import { captureScopeFrom, buildMembers, groupByMonth, validateCapture, SNAP_SCOPE_LABEL, SNAP_KIND_LABEL, snapCause, NAME_MAX,
  BL_REASONS, BL_STATE, blLabel, baselineBySnap, activeBaseline, validateProposal, validateReject } from '../baseline-model.js';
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
  if (type === 'council') return nm(find(F.councils)) || null;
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
  const isOwner = store.auth ? !!store.auth.isOwner : (typeof ad?._blApprover === 'function' ? ad._blApprover() : false);
  const canMigrate = supported && isOwner && typeof ad.importLegacyBaselines === 'function' && (store.full?.baselines?.length || 0) > 0;   /* v6.105: يختفي بلا خطوط قديمة */   /* v6.90 (م6) */
  const nav = (nf) => router.navigate('snapshots', serializeFilters(nf));
  const refresh = () => renderSnapshots(root, store, router, params);

  root.innerHTML = `<section class="snp">
    <header class="rk-hero snp-hero">
      <div><h2 class="rk-h">مكتبة اللقطات <small>(Snapshots)</small></h2>
        <p class="rk-sub" data-snp-scope>${scope ? `النطاق: ${esc(scopeText(store, scope.scope_type, scope.scope_id))}` : 'اختر كياناً أو مجلساً أو محفظة واحدة من الشريط لالتقاط لقطة لها.'}</p></div>
      <div class="snp-hero-acts">${canMigrate ? '<button class="btn" data-snp="migrate" title="خطوط الأساس القديمة (wb_baselines) ← لقطات «مُرحَّلة» لكل مجلس، والمالية من سجلها">ترحيل الخطوط القديمة</button>' : ''}
      ${canCapture ? `<button class="btn primary" data-snp="capture"${scope ? '' : ' disabled aria-disabled="true"'}>التقاط لقطة</button>` : ''}</div>
    </header>
    ${filterBarHtml(store, f, { fields: ['o', 'c', 'pf'], search: false })}
    <div class="snp-body" aria-live="polite" aria-busy="true"><p class="rk-empty">جارٍ التحميل…</p></div>
  </section>`;
  bindFilterBar(root, f, nav);
  root.querySelector('[data-snp="capture"]')?.addEventListener('click', () => openCapture(store, scope, refresh));
  root.querySelector('[data-snp="migrate"]')?.addEventListener('click', (ev) => migrateLegacy(store, ev.currentTarget, refresh));

  const body = root.querySelector('.snp-body');
  if (!supported) { body.removeAttribute('aria-busy'); body.innerHTML = '<p class="rk-empty">اللقطات غير متاحة في هذا الوضع.</p>'; return; }
  const blP = typeof ad.listSnapBaselines === 'function' ? ad.listSnapBaselines(scope || {}).catch(() => []) : Promise.resolve([]);
  Promise.all([ad.listSnapshots(scope || {}), blP]).then(([list, bls]) => {
    if (!root.isConnected || !body.isConnected) return;
    body.removeAttribute('aria-busy');
    const rejBySnap = new Map(bls.filter(b => b.state === 'rejected').sort((a, b) => a.seq - b.seq).map(b => [String(b.snap_id), b]));
    const ctx = { bySnap: baselineBySnap(bls), rejBySnap, bls, canPropose: canCapture && typeof ad.proposeBaseline === 'function',
      canApprove: typeof ad.approveBaseline === 'function'
        && (store.auth ? !!store.auth.isOwner : (typeof ad._blApprover === 'function' ? ad._blApprover() : true)) };   /* baseline.approve للمالك؛ الخادم يحسم */
    body.innerHTML = activeHtml(store, bls, scope) + listHtml(store, list, scope, canCapture, ctx);
    body.querySelector('[data-snp="capture-first"]')?.addEventListener('click', () => openCapture(store, scope, refresh));
    body.addEventListener('click', async (ev) => {
      const act = ev.target.closest('[data-bl-a]');
      if (act) { blAction(store, act.dataset.blA, act.dataset.id, refresh); return; }
      const b = ev.target.closest('[data-snp-verify]');
      if (!b) return;
      const id = b.dataset.snpVerify;
      b.disabled = true;
      try {
        const [r0, f] = await Promise.all([ad.verifySnapshot(id),
          typeof ad.verifySnapshotFin === 'function' ? ad.verifySnapshotFin(id).catch(() => null) : null]);
        /* v6.88 (م4): المالية المختومة ببصمتها المنفصلة تدخل الحكم إن خُتمت */
        const r = { ...r0, ok: !!r0?.ok && (!f?.sealed || !!f.ok) };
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

/* v6.90 (م6): الترحيل متكرر بأمان (ما رُحّل يُتخطّى)، ثم استكمال المالية من السجل للقطات بلا ختم */
async function migrateLegacy(store, btn, done) {
  const ad = store.adapter;
  btn.disabled = true;
  try {
    const r = await ad.importLegacyBaselines();
    const f = typeof ad.backfillSnapFin === 'function' ? await ad.backfillSnapFin().catch(() => null) : null;
    const parts = [`رُحّل ${count(r?.imported || 0, ['خط', 'خطان', 'خطوط', 'خطاً'])}`];
    if (r?.skipped) parts.push(`وتُخطّي ما رُحّل سلفاً (${r.skipped})`);
    if (f?.snaps) parts.push(`واستُكملت مالية ${count(f.snaps, ['لقطة', 'لقطتين', 'لقطات', 'لقطة'])} من السجل`);
    if (!r?.legacy) toastInfo('لا خطوط أساس قديمة للترحيل');
    else toastSuccess(parts.join('، '));
    done();
  } catch (e) { toastFail('الترحيل', e); }
  finally { btn.disabled = false; }
}

function sealHtml(id) {
  const v = verified.get(id);
  if (!v) return `<span class="snp-seal" data-snp-seal="${attr(id)}" hidden></span>`;
  return v.ok ? `<span class="snp-seal ok" data-snp-seal="${attr(id)}">✓ مختومة</span>`
    : `<span class="snp-seal bad" data-snp-seal="${attr(id)}">⚠ لم تُطابق البصمة</span>`;
}

function listHtml(store, list, scope, canCapture, ctx = {}) {
  if (!list.length) return `<div class="snp-empty"><p class="rk-empty">${scope ? 'لا لقطات بعد لهذا النطاق.' : 'لا لقطات بعد.'}</p>
    ${canCapture && scope ? '<button class="btn primary" data-snp="capture-first">التقط أول لقطة</button>' : ''}</div>`;
  const groups = groupByMonth(list, s => riyadhDay(s.taken_at).slice(0, 7));
  return groups.map(g => `<h3 class="snp-month">${esc(monthTitle(g.month))}</h3>
    <ul class="snp-list">${g.snaps.map(s => cardHtml(store, s, ctx)).join('')}</ul>`).join('');
}

function cardHtml(store, s, ctx = {}) {
  const bl = ctx.bySnap?.get(String(s.id));
  const rej = bl ? null : ctx.rejBySnap?.get(String(s.id));   /* المرفوض يُعرض للتاريخ، ويبقى الاقتراح متاحاً */
  const r = s.rollup || {};
  const late = r.phases_late ? ` (${count(r.phases_late, ['متأخرة', 'متأخرتان', 'متأخرة', 'متأخرة'], { zero: false })})` : '';
  const hash = String(s.content_hash || '');
  return `<li class="snp-card" data-snap="${attr(s.id)}">
    <div class="snp-top"><b class="snp-name">${esc(nm(s.name))}</b>
      <span class="snp-kind" data-snp-kind="${attr(s.kind || '')}">${esc(SNAP_KIND_LABEL[s.kind] || s.kind || '')}${snapCause(s) ? ` · ${esc(snapCause(s))}` : ''}</span>${sealHtml(s.id)}${bl ? blBadge(bl) : rej ? blBadge(rej) : ''}</div>
    ${bl ? blLine(bl) : rej ? blLine(rej) : ''}
    <div class="snp-meta">${esc(scopeText(store, s.scope_type, s.scope_id))} · <time datetime="${attr(s.taken_at)}">${esc(stampTime(s.taken_at))}</time></div>
    <div class="snp-counts">${esc(count(s.row_count || 0, ['عنصر', 'عنصران', 'عناصر', 'عنصراً']))} · ${esc(count(r.items || 0, ['عمل', 'عملان', 'أعمال', 'عملاً']))} · ${esc(count(r.phases || 0, ['مرحلة', 'مرحلتان', 'مراحل', 'مرحلة']))}${esc(late)}</div>
    ${s.note ? `<p class="snp-note">${esc(s.note)}</p>` : ''}
    <div class="snp-foot"><code class="snp-hash" title="بصمة SHA-256">${esc(hash.slice(0, 12))}</code>
      ${s.prev_hash && s.prev_hash === hash ? '<span class="snp-same">بلا تغيير عن السابقة</span>' : ''}
      <a class="btn sm" href="#snapshot?snap=${attr(encodeURIComponent(s.id))}" aria-label="عرض اللقطة: ${attr(s.name)}">عرض</a>
      <a class="btn sm" href="#compare?cmp=${attr(encodeURIComponent(s.id + '..live'))}" aria-label="قارن بالحالي: ${attr(s.name)}">قارن بالحالي</a>
      ${blButtons(s, bl, ctx)}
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
        if (r?.queued) toastInfo('دون اتصال: حُفظ الطلب، وستُلتقط الحالة في الخادم عند عودة الاتصال');   /* v6.90 (م6) */
        else toastSuccess(r?.unchanged ? 'التُقطت اللقطة (بلا تغيير عن السابقة)' : 'التُقطت اللقطة');
        if (!r?.queued && r?.id) import('../health-seal.js').then(m => m.sealSnapshot(store, r.id))   /* v6.105 (م7): ختم الحكم */
          .catch(e => console.warn('health seal skipped:', e?.message || e));
        done?.();
      } catch (e) { toastFail('الالتقاط', e); return false; }
    }
  });
}

/* ─── v6.87 (م3): خطوط الأساس ─── */
function blBadge(b) {
  return `<span class="bl-badge bl-${attr(b.state)}" data-bl-state="${attr(b.state)}">★ ${esc(blLabel(b.seq))} ${esc(BL_STATE[b.state] || b.state)}</span>`;
}
function blLine(b) {
  const parts = [`${esc(BL_REASONS[b.reason_code] || b.reason_code)}: ${esc(b.reason)}`];
  if (b.state === 'approved' && b.self_approved) parts.push('اعتماد ذاتي');
  if (b.state === 'rejected' && b.reject_reason) parts.push(`سبب الرفض: ${esc(b.reject_reason)}`);
  return `<p class="snp-note bl-line">${parts.join(' · ')}</p>`;
}
function blButtons(s, b, ctx) {
  if (b?.state === 'proposed' && ctx.canApprove)
    return `<button class="btn sm primary" data-bl-a="approve" data-id="${attr(b.id)}">اعتماد ${esc(blLabel(b.seq))}</button>
      <button class="btn sm" data-bl-a="reject" data-id="${attr(b.id)}">رفض</button>`;
  if (!b && ctx.canPropose) return `<button class="btn sm" data-bl-a="propose" data-id="${attr(s.id)}" aria-label="اقترح كخط أساس: ${attr(s.name)}">اقترح كخط أساس</button>`;
  return '';
}
function activeHtml(store, bls, scope) {
  if (!scope) return '';
  const a = activeBaseline(bls, scope.scope_type, scope.scope_id);
  if (!a) return '<p class="rk-sub bl-none" data-bl-active="none">لا خط أساس ساري لهذا النطاق بعد.</p>';
  return `<div class="bl-active" data-bl-active="${attr(a.id)}"><span>الخط الساري: <b>${esc(blLabel(a.seq))}</b></span>
    <a class="btn sm primary" href="#compare?cmp=${attr(encodeURIComponent(a.snap_id + '..live'))}">الحالي مقابل الخط الساري</a></div>`;
}
function blAction(store, kind, id, done) {
  const ad = store.adapter;
  if (kind === 'approve') {
    openForm({ title: 'اعتماد خط الأساس', confirmLabel: 'اعتماد',
      intro: '<p>يصبح هذا الخط الساري للنطاق، ويُستبدَل السابق (يبقى قابلاً للمقارنة). تُعاد مطابقة البصمة قبل الاعتماد.</p>',
      fields: [{ name: 'decision', label: 'معرّف القرار المرتبط (اختياري)', help: 'قرار قائم في سجل القرارات' }],
      confirm: async (d) => {
        try { const r = await ad.approveBaseline(id, String(d.decision || '').trim() || null);
          toastSuccess(r?.self_approved ? 'اعتُمد الخط (اعتماد ذاتي مسجَّل)' : 'اعتُمد الخط');
          store.loadCmp?.().catch(() => {});   /* v6.90: «التغييرات منذ خط الأساس» تتبع الخط الجديد */
          done?.(); }
        catch (e) { toastFail('الاعتماد', e); return false; }
      } });
    return;
  }
  if (kind === 'reject') {
    openForm({ title: 'رفض الاقتراح', confirmLabel: 'رفض',
      fields: [{ name: 'reason', label: 'سبب الرفض', type: 'textarea', required: true }],
      confirm: async (d) => {
        const bad = validateReject(d.reason); if (bad) { toastInfo(bad); return false; }
        try { await ad.rejectBaseline(id, String(d.reason).trim()); toastSuccess('رُفض الاقتراح'); done?.(); }
        catch (e) { toastFail('الرفض', e); return false; }
      } });
    return;
  }
  openForm({ title: 'اقتراح خط أساس', confirmLabel: 'اقتراح',
    intro: '<p>تصبح هذه اللقطة خطاً مقترحاً للنطاق حتى يُعتمد أو يُرفض. السبب إلزامي.</p>',
    fields: [
      { name: 'reason_code', label: 'سبب الاقتراح', type: 'select', required: true, value: 'initial',
        options: Object.entries(BL_REASONS).map(([value, label]) => ({ value, label })) },
      { name: 'reason', label: 'التفصيل', type: 'textarea', required: true }
    ],
    confirm: async (d) => {
      const bad = validateProposal({ reason_code: d.reason_code, reason: d.reason }); if (bad) { toastInfo(bad); return false; }
      try { const r = await ad.proposeBaseline(id, d.reason_code, String(d.reason).trim()); toastSuccess(`اقتُرح ${blLabel(r?.seq)}`); done?.(); }
      catch (e) { toastFail('الاقتراح', e); return false; }
    } });
}
