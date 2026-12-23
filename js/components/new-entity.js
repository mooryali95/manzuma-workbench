/**
 * components/new-entity.js (C3 «🏛 كيان جديد» من «＋ إضافة»)
 * للمالك وحده: الاسم، والعلاقة بكيان آخر اختيارية (نشأ من · تابع لـ · بدعم من)، والقالب القياسي
 * (3 مجالس + 3 محافظ) من templateOps نفسها في graduation-model. معاينة قبل الإنشاء، و«تراجع» بعده
 * (applySetupOps ← undoStructure، ولا يعمل دون اتصال).
 * من صفحة منتج: يُقترح معالج التخرّج القائم بدلاً منه (ينقل الأعمال والمهام ويحفظ الأصل).
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { planNewEntity, RELATIONS } from '../graduation-model.js';
import { canGraduate, openGraduationWizard, isOwnerHere } from './graduation-wizard.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { toastUndo, toastError } from './toast.js';
import { errorArDetail } from '../error-ar.js';
import { guardEdit } from './edit-guard.js';

const S = (v) => (v == null ? '' : String(v));

export function openNewEntity(store, router, { fromProductId = '' } = {}) {
  if (!isOwnerHere(store)) { toastError('إنشاء الكيانات للمالك وحده'); return; }
  const full = store.full || {};
  const product = fromProductId ? (full.products || []).find(p => S(p.id) === S(fromProductId) && !p.deleted_at) : null;
  const gradOk = !!product && canGraduate(store, product);
  const orgs = (full.orgs || []).filter(o => !o.deleted_at && o.status !== 'archived');
  const st = { name: '', relation: '', parent: '' };
  const relOn = !!full.features?.graduation;   /* العلاقة تحتاج v6_111 */

  const back = document.createElement('div'); back.className = 'backdrop'; back.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal ne-modal'; m.dataset.open = 'true'; m.dataset.newEntity = '';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'ne-title');
  const prevFocus = document.activeElement;
  const close = () => { back.remove(); m.remove(); document.removeEventListener('keydown', onKey); if (prevFocus?.isConnected) prevFocus.focus?.(); };
  const onKey = (e) => {
    if (m !== [...document.querySelectorAll('.modal[data-open="true"]')].pop()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const fs = [...m.querySelectorAll('button:not([disabled]), input, select')];
    if (!fs.length) return;
    const first = fs[0], last = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', close);

  const plan = () => planNewEntity(full, { name: st.name, relation: st.parent && relOn ? (st.relation || 'born_from') : '', graduation: relOn, parentOrgId: st.parent });
  const previewHtml = () => {
    const p = plan();
    if (!p.ok) return `<p class="it-muted" data-ne-hint>${esc(p.error)}</p>`;
    return `<ul class="gw-preview" data-ne-preview>${p.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      <p class="it-muted">يُنشأ دفعة واحدة، و«تراجع» يزيله كله.</p>`;
  };
  m.innerHTML = `<div class="modal-head"><h3 id="ne-title">🏛 كيان جديد</h3><button class="btn sm ghost" type="button" data-ne-x aria-label="إغلاق">✕</button></div>
    <div class="modal-body">
      ${gradOk ? `<div class="it-next" data-ne-grad><b>هذا منتج</b><span>لتحويل «${esc(nm(product.name || ''))}» إلى كيان بأعماله ومهامه وحفظ أصله، استعمل معالج التخرّج.</span>
        <span class="it-next-acts"><button class="btn sm primary" type="button" data-ne-graduate>🎓 معالج التخرّج…</button></span></div>` : ''}
      <div class="field"><label for="ne-name">اسم الكيان <span aria-hidden="true">*</span></label><input id="ne-name" type="text" data-ne-name maxlength="80" required></div>
      <div class="field"><label for="ne-parent">مرتبط بكيان (اختياري)</label>
        <select id="ne-parent" data-ne-parent><option value="">— مستقل —</option>${orgs.map(o => `<option value="${attr(o.id)}">${esc(nm(o.name_ar))}</option>`).join('')}</select></div>
      <fieldset class="gw-rel" data-ne-rel hidden><legend>العلاقة</legend>
        ${RELATIONS.map((r, i) => `<label><input type="radio" name="ne-rel" value="${attr(r.id)}" ${i === 0 ? 'checked' : ''}> ${esc(r.id === 'powered_by' ? 'بدعم من (Powered by)' : r.label)}</label>`).join('')}
      </fieldset>
      <h4>المعاينة</h4>
      <div data-ne-prev aria-live="polite">${previewHtml()}</div>
    </div>
    <div class="modal-foot"><button class="btn" type="button" data-ne-x>إلغاء</button><button class="btn primary" type="button" data-ne-apply>🏛 أنشئ الكيان</button></div>`;
  document.body.append(back, m);
  guardEdit(m, { close: () => close() });
  const refresh = () => { m.querySelector('[data-ne-prev]').innerHTML = previewHtml(); m.querySelector('[data-ne-rel]').hidden = !st.parent || !relOn; };
  m.querySelectorAll('[data-ne-x]').forEach(b => b.addEventListener('click', close));
  m.querySelector('[data-ne-name]').addEventListener('input', (e) => { st.name = e.target.value; refresh(); });
  m.querySelector('[data-ne-parent]').addEventListener('change', (e) => { st.parent = e.target.value; refresh(); });
  m.querySelectorAll('input[name="ne-rel"]').forEach(r => r.addEventListener('change', () => { st.relation = r.value; refresh(); }));
  m.querySelector('[data-ne-graduate]')?.addEventListener('click', () => { close(); openGraduationWizard(store, product, () => router?.navigate?.('item', { id: product.id })); });
  let busy = false;
  m.querySelector('[data-ne-apply]').addEventListener('click', async () => {
    if (busy) return;
    const p = plan();
    if (!p.ok) { toastError(p.error); m.querySelector('[data-ne-name]').focus(); return; }
    if (store.online === false) { toastError(`إنشاء كيان لا يعمل دون اتصال — ${store.offlineReason?.('setup') || ''}`); return; }
    busy = true;
    try {
      const snap = await store.applySetupOps(p.ops, 'org_create');
      close();
      const nm = st.name.trim();
      toastUndo(`🏛 أُنشئ الكيان «${nm}» بالقالب القياسي`, async () => { await store.undoStructure(snap); router?.navigate?.('councils', { f_o: '' }); });
      router?.navigate?.('org', { o: p.orgId, f_o: p.orgId });
    } catch (err) { toastError(errorArDetail(err, 'تعذّر إنشاء الكيان', { owner: true })); }
    finally { busy = false; }
  });
  m.querySelector(gradOk ? '[data-ne-graduate]' : '[data-ne-name]')?.focus();
}
