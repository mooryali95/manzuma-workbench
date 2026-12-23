/**
 * components/org-admin.js (v6.71)
 * داخل «الإدارة ← الهيكل» (للمالك): الكيانات (إنشاء بالقالب القياسي وتعديل)، والأنواع
 * (أنواع المجالس والمحافظ: الاسم واللون من رموز tokens.css والترتيب والقرين)، ومعالج الهيكل
 * (يقترح الكيانات من المجالس الحالية، يؤكد المالك، يُطبَّق دفعة واحدة مع تراجع، ولا يُحذف شيء).
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { bindReview, reviewSection } from './home-review.js';
import { openBuilder } from './structure-builder.js';
import { icon } from '../icons.js';
import { proposeOrgs, planSize, reassign } from '../structure-wizard-model.js';
import { financeSource } from '../finance-model.js';
import { ORG_KIND_LABEL } from '../org-model.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { openForm } from './modal.js';
import { toastSuccess, toastError, toastUndo } from './toast.js';
import { creatorLine, creatorOptions } from '../data-setup-model.js';   /* S4 */
import { isLiveOrg } from '../level-model.js';   /* S4 */
import { orgHref } from '../created-by-model.js';

/* ألوان الأنواع: أسماء رموز من tokens.css فقط */
export const KIND_COLORS = [
  { value: 'accent', label: 'ذهبي' }, { value: 'good', label: 'أخضر' }, { value: 'warn', label: 'كهرماني' },
  { value: 'info', label: 'أزرق' }, { value: 'danger', label: 'أحمر' }, { value: 'decision', label: 'بنفسجي' }, { value: 'idle', label: 'رمادي' }
];

const dot = (c) => c ? `<i class="kind-${attr(c)}" aria-hidden="true"></i>` : '';

export function renderOrgAdmin(host, store, { onChange = () => {} } = {}) {
  if (!host) return;
  if (!store.orgsEnabled) {
    host.innerHTML = '<p class="adm-extra muted">لتفعيل طبقة الكيانات طبّق ترحيل <code>supabase/migrations/v6_71_orgs.sql</code> مرة واحدة.</p>';
    return;
  }
  const st = { plan: null };
  const draw = () => {
    const orgs = store.allOrgs;
    const cCount = (oid) => (store.full?.councils || []).filter(c => !c.deleted_at && String(c.org_id ?? '') === String(oid)).length;
    const plan = st.plan;
    host.innerHTML = `
    <section class="card og-card adm-orgs" data-sec="orgs" aria-label="الكيانات">
      <header class="og-head"><h3>${icon('org')} الكيانات <small class="tnum">${orgs.length}</small></h3>
        ${store.full.features?.councilSeats ? '<button type="button" class="btn sm" data-start-builder>بناء هيكل مخصص</button>' : ''}
        <button type="button" class="btn sm primary" data-org-new>＋ كيان</button></header>
      ${orgs.length ? `<ul>${orgs.map(o => { const fs = financeSource(o); return `<li data-org="${attr(o.id)}">
        <a href="${attr(orgHref(o.id))}">${esc(nm(o.name_ar))}</a>
        <span class="kind-chip">${esc(ORG_KIND_LABEL[o.kind] || o.kind || '')}</span>
        <small class="it-muted">${esc(count(cCount(o.id), 'council'))}</small>
        <span class="og-fin" title="${attr(fs.label)}">${esc(fs.badge)}</span>
        ${creatorLine(store.full, o) ? `<small class="og-creator" data-creator>${esc(creatorLine(store.full, o))}</small>` : ''}
        ${isLiveOrg(store.full, o) ? '' : '<small class="kind-chip" data-org-off>معطّل</small>'}
        <button type="button" class="btn ghost sm" data-org-edit="${attr(o.id)}" aria-label="تعديل ${attr(o.name_ar)}">تعديل</button></li>`; }).join('')}</ul>`
        : '<p class="it-muted">لا كيانات بعد. ابدأ بمعالج الهيكل أدناه، أو أنشئ كياناً بالقالب القياسي.</p>'}
    </section>

    <section class="card og-card" data-builder hidden></section>
    ${reviewSection(store)}
    <section class="card og-card adm-kinds"  data-sec="kinds" aria-label="الأنواع">
      <h3>الأنواع <small>(Kinds)</small></h3>
      <div class="og-grid">
        ${kindList('أنواع المجالس', 'council_kinds', store.councilKinds, store)}
        ${kindList('المسارات (أنواع المحافظ)', 'portfolio_kinds', store.portfolioKinds, store)}
      </div>
    </section>

    <section class="card og-card adm-wizard" data-sec="wizard" aria-label="معالج الهيكل">
      <header class="og-head"><h3>🧭 معالج الهيكل</h3>
        <button type="button" class="btn sm" data-wiz-propose>اقترح من المجالس الحالية</button></header>
      <p class="it-muted">يقترح الكيانات من المجالس الحالية. لا يُحذف شيء، والروابط القديمة تبقى تعمل، والتطبيق دفعة واحدة مع «تراجع».</p>
      ${plan ? wizardHtml(store, plan) : ''}
    </section>`;
    wire();
  };

  const wire = () => {
    bindReview(host, store);
    host.querySelector('[data-start-builder]')?.addEventListener('click', () =>
      openBuilder(host.querySelector('[data-builder]'), store, () => { draw(); onChange(); }));
    host.querySelector('[data-org-new]')?.addEventListener('click', () => orgForm(store, null, () => { draw(); onChange(); }));
    host.querySelectorAll('[data-org-edit]').forEach(b => b.addEventListener('click', () =>
      orgForm(store, store.orgById(b.dataset.orgEdit), () => { draw(); onChange(); })));
    host.querySelectorAll('[data-kind-add]').forEach(b => b.addEventListener('click', () => kindForm(store, b.dataset.kindAdd, null, draw)));
    host.querySelectorAll('[data-kind-edit]').forEach(b => b.addEventListener('click', () => {
      const [tb, id] = b.dataset.kindEdit.split('|');
      kindForm(store, tb, (store.full?.[tb] || []).find(k => String(k.id) === id), draw);
    }));
    host.querySelector('[data-wiz-propose]')?.addEventListener('click', () => {
      st.plan = proposeOrgs({ councils: store.full?.councils || [], portfolios: store.full?.portfolios || [],
        brands: store.full?.brands || [], orgs: store.full?.orgs || [], portfolioKinds: store.portfolioKinds });
      draw();
    });
    host.querySelectorAll('[data-wiz-org]').forEach(s => s.addEventListener('change', () => {
      st.plan = reassign(st.plan, s.dataset.wizOrg, s.value); draw();
    }));
    host.querySelector('[data-wiz-cancel]')?.addEventListener('click', () => { st.plan = null; draw(); });
    host.querySelector('[data-wiz-apply]')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        const res = await store.applyStructure(st.plan);
        const n = st.plan.orgsToCreate.length;
        st.plan = null;
        draw(); onChange();
        if (res) toastUndo(`طُبّق الهيكل: أُنشئ ${count(n, 'org')}`, async () => {
          try { await store.undoStructure(res); toastSuccess('تُراجع عن الهيكل'); draw(); onChange(); }
          catch (err) { toastError('تعذّر التراجع: ' + err.message); }
        });
      } catch (err) { toastError('تعذّر التطبيق: ' + err.message); draw(); }
    });
  };
  draw();
}

function kindList(title, tb, kinds, store) {
  const pairOf = (k) => k.paired_council_kind ? (store.councilKinds.find(x => x.id === k.paired_council_kind)?.label_ar || '') : '';
  return `<div class="og-kind" data-kinds="${tb}"><h4>${esc(title)} <small class="tnum">${kinds.length}</small></h4>
    <ul>${kinds.map(k => `<li data-kind="${attr(k.id)}"><span class="kind-chip">${dot(k.color)}${esc(k.label_ar)}</span>
      ${k.label_en ? `<small class="it-muted" dir="ltr">(${esc(k.label_en)})</small>` : ''}
      ${tb === 'portfolio_kinds' && pairOf(k) ? `<small class="it-muted">قرين: ${esc(pairOf(k))}</small>` : ''}
      <button type="button" class="btn ghost sm" data-kind-edit="${tb}|${attr(k.id)}" aria-label="تعديل ${attr(k.label_ar)}">تعديل</button></li>`).join('')}</ul>
    <button type="button" class="btn ghost sm" data-kind-add="${tb}">＋ نوع</button></div>`;
}

function wizardHtml(store, plan) {
  if (!planSize(plan)) return '<p class="adm-extra" data-wiz-empty>لا شيء يُقترح: كل مجلس مربوط بكيان.</p>';
  const opts = [...store.allOrgs.map(o => ({ id: o.id, name: o.name_ar })), ...plan.orgsToCreate.map(o => ({ id: o.id, name: o.name_ar + ' (جديد)' }))];
  const ck = (id) => store.councilKinds.find(k => k.id === id)?.label_ar || id;
  return `<div class="sw-wrap"><table class="sw-table" data-wiz-plan>
    <thead><tr><th>المجلس</th><th>الكيان المقترح</th><th>نوع المجلس</th><th>ملاحظة</th></tr></thead>
    <tbody>${plan.rows.map(r => `<tr data-wiz-row="${attr(r.councilId)}">
      <td>${esc(nm(r.councilName))}</td>
      <td><select data-wiz-org="${attr(r.councilId)}" aria-label="كيان ${attr(r.councilName)}">${opts.map(o => `<option value="${attr(o.id)}"${String(o.id) === String(r.orgId) ? ' selected' : ''}>${esc(nm(o.name))}</option>`).join('')}</select></td>
      <td>${esc(ck(r.kind))}</td><td>${r.note ? `<span class="kind-chip">${esc(r.note)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="it-muted" data-wiz-sum>${esc([count(plan.orgsToCreate.length, 'org') + ' جديدة',
      plan.brandsToCreate.length ? `براند جديد: ${plan.brandsToCreate.map(b => b.name).join('، ')}` : '',
      plan.brandPatches.length ? count(plan.brandPatches.length, 'brand') + ' تُلحق بكياناتها' : '',
      plan.portfolioPatches.length ? count(plan.portfolioPatches.length, 'portfolio') + ' يُحدَّد نوعها' : ''].filter(Boolean).join(' · '))}</p>
    <div class="acc-actions"><span class="acc-spacer"></span>
      <button type="button" class="btn" data-wiz-cancel>إلغاء</button>
      <button type="button" class="btn primary" data-wiz-apply>تأكيد وتطبيق</button></div>`;
}

export function orgForm(store, org, done) {
  openForm({
    title: org ? `تعديل «${org.name_ar}»` : 'كيان جديد',
    confirmLabel: org ? 'حفظ' : 'إنشاء',
    fields: [
      { name: 'name_ar', label: 'اسم الكيان', required: true, value: org?.name_ar || '' },
      { name: 'name_en', label: 'الاسم (English)', value: org?.name_en || '' },
      { name: 'kind', label: 'النوع', type: 'select', value: org?.kind || 'company', options: Object.entries(ORG_KIND_LABEL).map(([value, label]) => ({ value, label })) },
      { name: 'has_finance', label: 'له مالية', type: 'select', value: org?.has_finance ? '1' : '0', options: [{ value: '0', label: 'لا (بلا مالية)' }, { value: '1', label: 'نعم' }] },
      { name: 'sort_order', label: 'الترتيب', type: 'number', min: 0, value: org?.sort_order ?? (store.allOrgs.length + 1) },
      ...(org ? [{ name: 'created_by_org_id', label: '🌱 أنشأه', type: 'select', value: org.created_by_org_id || '',
        options: [{ value: '', label: '— لا أحد (مستقل منذ البداية)' }, ...creatorOptions(store.full, org.id).map(o => ({ value: o.id, label: o.name }))] },
        { name: 'is_active', label: 'الحالة', type: 'select', value: org.is_active === false ? '0' : '1', options: [{ value: '1', label: 'مفعّل' }, { value: '0', label: 'معطّل (يبقى هنا لإعادة التفعيل)' }] }] : []),
      ...(org ? [] : [{ name: 'template', label: 'القالب القياسي', type: 'select', value: '1',
        options: [{ value: '1', label: 'نعم: ثلاثة مجالس (تنفيذي، تأسيس، أمناء) وثلاث محافظ (نمو، تأسيس، رؤية)' }, { value: '0', label: 'لا: كيان فارغ' }] }])
    ],
    help: 'معرّف الشركة في «رؤية» يُربط في المرحلة 2.',
    confirm: async (d) => {
      const name = String(d.name_ar || '').trim();
      if (!name) return false;
      try {
        if (org) {
          await store.actUpdate('orgs', org.id, { name_ar: name, name_en: d.name_en?.trim() || null, kind: d.kind,
            has_finance: d.has_finance === '1', sort_order: Number(d.sort_order) || 0, ...(d.is_active === '0' ? { is_active: false } : org.is_active === false ? { is_active: true } : {}) });
          if (String(d.created_by_org_id || '') !== String(org.created_by_org_id || '')) await store.setOrgCreator(org.id, d.created_by_org_id || null);   /* S4 */
          toastSuccess('حُفظ الكيان');
        } else {
          const res = await store.createOrg({ name_ar: name, name_en: d.name_en?.trim() || null, kind: d.kind,
            has_finance: d.has_finance === '1', template: d.template !== '0', sort_order: Number(d.sort_order) || null });
          toastUndo(`أُنشئ الكيان «${name}»`, async () => {
            try { await store.undoStructure(res); toastSuccess('تُراجع عن الإنشاء'); done?.(); } catch (e) { toastError(e.message); }
          });
        }
        done?.();
      } catch (e) { if (e.code !== 'PROPOSAL_SUBMITTED') { toastError('تعذّر الحفظ: ' + e.message); return false; } }
    }
  });
}

function kindForm(store, tb, kind, done) {
  openForm({
    title: kind ? `تعديل «${kind.label_ar}»` : (tb === 'council_kinds' ? 'نوع مجلس جديد' : 'نوع محفظة جديد'),
    confirmLabel: kind ? 'حفظ' : 'إضافة',
    fields: [
      ...(kind ? [] : [{ name: 'id', label: 'المعرّف (English)', required: true, value: '', placeholder: 'مثل: advisory' }]),
      { name: 'label_ar', label: 'الاسم', required: true, value: kind?.label_ar || '' },
      { name: 'label_en', label: 'الاسم (English)', value: kind?.label_en || '' },
      { name: 'color', label: 'اللون', type: 'select', value: kind?.color || 'accent', options: KIND_COLORS },
      { name: 'sort_order', label: 'الترتيب', type: 'number', min: 0, value: kind?.sort_order ?? ((store.full?.[tb] || []).length + 1) },
      ...(tb === 'portfolio_kinds' ? [{ name: 'paired_council_kind', label: 'قرين نوع المجلس', type: 'select', value: kind?.paired_council_kind || '',
        options: [{ value: '', label: '—' }, ...store.councilKinds.map(k => ({ value: k.id, label: k.label_ar }))] }] : [])
    ],
    confirm: async (d) => {
      const id = kind ? kind.id : String(d.id || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      if (!id || !String(d.label_ar || '').trim()) return false;
      const row = { id, label_ar: d.label_ar.trim(), label_en: d.label_en?.trim() || null, color: d.color, sort_order: Number(d.sort_order) || 0,
        ...(tb === 'portfolio_kinds' ? { paired_council_kind: d.paired_council_kind || null } : {}) };
      try { await store.saveKind(tb, row); toastSuccess('حُفظ النوع'); done?.(); }
      catch (e) { toastError('تعذّر الحفظ: ' + e.message); return false; }
    }
  });
}
