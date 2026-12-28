/**
 * components/graduation-wizard.js  (N3 «تخرّج المنتج إلى كيان»)
 * معالج بثلاث خطوات ثم معاينة: (1) الاسم والعلاقة (2) الهيكل (3) ما ينتقل ← معاينة ← تطبيق ← «تراجع».
 * المنطق كله في graduation-model.js؛ التطبيق دفعة واحدة عبر store.applySetupOps (للمالك، يرفض دون اتصال)،
 * والتراجع store.undoStructure.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { writtenTasks, visibleTasksOn, isWriter, sharingOn } from '../task-core.js';
import { planGraduation, candidates, foundingCandidate, isGraduated, RELATIONS, RELATION_LABEL } from '../graduation-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { toastUndo, toastFail, toastError } from './toast.js';
import { dualDate } from '../dates.js';
import { prefs } from '../prefs.js';
import { guardEdit } from './edit-guard.js';
import { orgHref } from '../created-by-model.js';

const S = (v) => (v == null ? '' : String(v));
/* الوضع المحلي بلا مصادقة: مرآة الدور من mw-local-access (كما في brand-journey-actions) */
function localRole() { try { return JSON.parse(prefs.get('mw-local-access') || 'null')?.role || 'owner'; } catch { return 'owner'; } }
/* C3: هل المستخدم الحالي مالك؟ (الحساب، وإلا مرآة الدور المحلي) */
export const isOwnerHere = (store) => (store?.auth ? !!store.auth.isOwner : localRole() === 'owner');

/* هل يظهر الزر؟ ميزة الترحيل، والمالك (إنشاء الكيانات للمالك)، والمنتج لم يتخرّج */
export function canGraduate(store, product) {
  if (!store?.full?.features?.graduation || !store.orgsEnabled) return false;
  if (store.auth ? !store.auth.isOwner : localRole() !== 'owner') return false;
  if (store.canWrite === false) return false;
  return !!product && !isGraduated(store.full, product);
}

export function graduatedBadgeHtml(store, product) {
  const o = (store?.full?.orgs || []).find(x => S(x.id) === S(product?.graduated_to_org_id) && !x.deleted_at);
  return o ? `<a class="it-chip is-good" data-graduated href="${attr(orgHref(o.id))}">🎓 تخرّج إلى ${esc(nm(o.name_ar))}</a>` : '';
}

export function openGraduationWizard(store, product, after) {
  const full = store.full;
  const cand = candidates(full, product.id, { tasks: writtenTasks(store) });
  const foundingId = foundingCandidate(full, product);
  const founding = (full.councils || []).find(c => S(c.id) === S(foundingId));
  const st = { step: 1, name: '', relation: 'born_from', template: true, moveFounding: false,
    works: new Set(cand.works.filter(w => !w.done).map(w => w.id)), tasks: new Set(cand.tasks.filter(t => !t.done).map(t => t.id)) };
  const orgTasks = !!full.features?.orgTasks;

  const back = document.createElement('div'); back.className = 'backdrop'; back.dataset.open = 'true';
  const m = document.createElement('div');
  m.className = 'modal gw-modal'; m.dataset.open = 'true';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'gw-title');
  document.body.append(back, m);
  guardEdit(m, { close: () => close() });
  const prevFocus = document.activeElement;
  const close = () => { back.remove(); m.remove(); document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const topmost = () => m === [...document.querySelectorAll('.modal[data-open="true"]')].pop();
  const onKey = (e) => {
    if (!topmost()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;   /* حبس التركيز داخل المعالج */
    const fs = [...m.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]')];
    if (!fs.length) return;
    const first = fs[0], last = fs[fs.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', close);

  const plan = () => planGraduation(full, product.id, { name: st.name, relation: st.relation, template: st.template,
    foundingCouncilId: st.moveFounding ? foundingId : null, moveWorkIds: [...st.works], moveTaskIds: [...st.tasks], orgTasks, tasks: writtenTasks(store) });

  const steps = ['الاسم والعلاقة', 'الهيكل', 'ما ينتقل', 'المعاينة'];
  function body() {
    if (st.step === 1) return `
      <label class="field"><span>اسم الكيان الجديد</span><input type="text" data-gw-name value="${attr(st.name)}" placeholder="مثلاً: ${attr(product.name || '')}" required></label>
      <fieldset class="gw-rel"><legend>العلاقة بالكيان الأم</legend>
        ${RELATIONS.map(r => `<label><input type="radio" name="gw-rel" value="${attr(r.id)}" ${st.relation === r.id ? 'checked' : ''}> ${esc(r.label)}</label>`).join('')}
      </fieldset>`;
    if (st.step === 2) return `
      <label class="gw-row"><input type="checkbox" data-gw-template ${st.template ? 'checked' : ''}> القالب القياسي: ثلاثة مجالس (تنفيذي، تأسيس، أمناء) لكل منها محفظة (نمو، تأسيس، رؤية)</label>
      ${founding ? `<label class="gw-row"><input type="checkbox" data-gw-founding ${st.moveFounding ? 'checked' : ''}> انقل «${esc(nm(founding.name_ar || founding.name || ''))}» مجلساً تأسيسياً للكيان الجديد — ينتقل كاملاً بكل ما فيه، والمنتج نفسه معه</label>` : '<p class="it-muted">لا مجلس تأسيسي للمنتج؛ يُنشأ من القالب.</p>'}`;
    if (st.step === 3) return `
      <h4>الأعمال <small class="tnum">${cand.works.length}</small></h4>
      ${cand.works.length ? `<ul class="gw-list">${cand.works.map(w => `<li><label><input type="checkbox" data-gw-work="${attr(w.id)}" ${st.works.has(w.id) ? 'checked' : ''}> ${esc(nm(w.name))}${w.done ? ' <small class="it-muted">(منجز، يبقى)</small>' : ''}</label></li>`).join('')}</ul>` : '<p class="it-muted">لا أعمال تحت المنتج.</p>'}
      <h4>المهام <small class="tnum">${cand.tasks.length}</small></h4>
      ${!orgTasks ? '<p class="it-muted">نقل المهام يحتاج الترحيل v6_110.</p>' : cand.tasks.length ? `<ul class="gw-list">${cand.tasks.map(t => `<li><label><input type="checkbox" data-gw-task="${attr(t.id)}" ${st.tasks.has(t.id) ? 'checked' : ''}> ${esc(nm(t.name))}${t.done ? ' <small class="it-muted">(منجزة، تبقى)</small>' : ''}</label></li>`).join('')}</ul>` : '<p class="it-muted">لا مهام على المنتج.</p>'}`;
    const p = plan();
    if (!p.ok) return `<p class="it-warn" role="alert">${esc(p.error)}</p>`;
    return `<ul class="gw-preview" data-gw-preview>${p.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      <p class="it-muted" data-gw-counts="${attr(JSON.stringify(p.counts))}">${esc(dualDate(new Date()))} · التطبيق دفعة واحدة، و«تراجع» يعيد كل شيء.</p>`;
  }
  function render() {
    m.innerHTML = `<div class="modal-head"><h3 id="gw-title">🎓 تخرّج «${esc(nm(product.name || ''))}» إلى كيان</h3><button class="btn sm ghost" type="button" data-gw-x aria-label="إغلاق">✕</button></div>
      <ol class="gw-steps">${steps.map((s, i) => `<li ${i + 1 === st.step ? 'aria-current="step" class="is-on"' : ''}>${i + 1}. ${esc(s)}</li>`).join('')}</ol>
      <div class="modal-body" data-gw-step="${st.step}">${body()}</div>
      <div class="modal-foot">
        ${st.step > 1 ? '<button class="btn" type="button" data-gw-back>→ السابق</button>' : '<button class="btn" type="button" data-gw-x>إلغاء</button>'}
        ${st.step < 4 ? '<button class="btn primary" type="button" data-gw-next>التالي ←</button>' : '<button class="btn primary" type="button" data-gw-apply>🎓 طبّق التخرّج</button>'}
      </div>`;
    m.querySelectorAll('[data-gw-x]').forEach(b => b.addEventListener('click', close));
    m.querySelector('[data-gw-name]')?.addEventListener('input', e => { st.name = e.target.value; });
    m.querySelectorAll('input[name="gw-rel"]').forEach(r => r.addEventListener('change', () => { st.relation = r.value; }));
    m.querySelector('[data-gw-template]')?.addEventListener('change', e => { st.template = e.target.checked; });
    m.querySelector('[data-gw-founding]')?.addEventListener('change', e => { st.moveFounding = e.target.checked; });
    m.querySelectorAll('[data-gw-work]').forEach(c => c.addEventListener('change', () => { c.checked ? st.works.add(c.dataset.gwWork) : st.works.delete(c.dataset.gwWork); }));
    m.querySelectorAll('[data-gw-task]').forEach(c => c.addEventListener('change', () => { c.checked ? st.tasks.add(c.dataset.gwTask) : st.tasks.delete(c.dataset.gwTask); }));
    m.querySelector('[data-gw-back]')?.addEventListener('click', () => { st.step--; render(); });
    m.querySelector('[data-gw-next]')?.addEventListener('click', () => {
      if (st.step === 1 && !st.name.trim()) { toastError('اسم الكيان مطلوب'); m.querySelector('[data-gw-name]')?.focus(); return; }
      st.step++; render();
    });
    m.querySelector('[data-gw-apply]')?.addEventListener('click', apply);
    (m.querySelector('[data-gw-name]') || m.querySelector('[data-gw-next], [data-gw-apply]'))?.focus();
  }
  let busy = false;
  async function apply() {
    if (busy) return;
    const p = plan();
    if (!p.ok) { toastError(p.error); return; }
    if (store.online === false) { toastError(`التخرّج لا يعمل دون اتصال — ${store.offlineReason('setup')}`); return; }
    busy = true;
    const btn = m.querySelector('[data-gw-apply]'); if (btn) btn.disabled = true;
    try {
      const others = sharingOn(store.full) && visibleTasksOn(store.full, product.id, store.myUserId).some(t => !isWriter(t, store.myUserId));
      const snap = await store.applySetupOps(p.ops, 'org_graduate');
      close();
      toastUndo(`🎓 تخرّج «${product.name || ''}» إلى «${st.name.trim()}» (${RELATION_LABEL[st.relation]})${others ? `. ${st.tasks.size ? 'انتقلت مهامك. ' : ''}مهام غيرك تبقى على المنتج.` : ''}`, async () => { await store.undoStructure(snap); after?.(); });
      after?.();
    } catch (err) { toastFail('التخرّج', err); if (btn) btn.disabled = false; }
    finally { busy = false; }
  }
  render();
}
