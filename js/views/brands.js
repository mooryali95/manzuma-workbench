/**
 * views/brands.js  (v6.12)
 *  v6.12: كل منتج براند — المنتج أصل البراند، ورحلة البراند من المفهوم إلى المخرجات
 * البراندات: وسم عابر للسلسلة (مثل «بناء الأهلية»).
 *  - تطبيقات البراند عبر كل المجالس، وجهة كل تطبيق
 *  - براند + جهة = مبادرة «البراند – الجهة» (إنشاء جديد أو تحويل عنصر قائم)
 *  - وسم عنصر قائم بالبراند، ومهام البراند
 */

import { LEVEL, pathOf, nodeLabel, isUnder, taskKey, brandInitiativeName, canNest } from '../tasks-model.js';
import { openForm } from '../components/modal.js';
import { toastSuccess, toastFail } from '../components/toast.js';
import { uid } from '../models.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const TABLE_OF = { product: 'products', initiative: 'initiatives', project: 'projects' };

export function renderBrands(root, store, router, params = {}) {
  if (!store.brandsEnabled) {
    root.innerHTML = `<section class="tk-hero"><div><h2 class="tk-h">البراندات</h2></div></section>
      <div class="tk-setup">لتفعيل البراندات طبّق ترحيل <code>supabase/migrations/v6_10_brands_tasks.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  const brands = store.brands;
  const H = store.hierarchy;
  const canWrite = store.canWrite;
  const b = brands.find(x => String(x.id) === String(params.b)) || brands[0] || null;
  const entities = (store.full.entities || []).slice().sort((x, y) => String(x.name_ar).localeCompare(String(y.name_ar), 'ar'));
  const entName = (id) => entities.find(e => String(e.id) === String(id))?.name_ar || '—';

  const apps = b ? H.list.filter(n => n.level === 'item' && String(n.brandId) === String(b.id)) : [];
  const usedEnts = new Set(apps.map(n => String(n.entityId)).filter(x => x !== 'null'));
  const freeEnts = entities.filter(e => !usedEnts.has(String(e.id)));
  const parents = H.list.filter(n => n.kind === 'concept' || n.kind === 'product');
  const untagged = H.list.filter(n => n.level === 'item' && !n.brandId);
  const bTasks = b ? store.tasks.filter(t => !t.done && isUnder(H.nodes, taskKey(t), 'brand:' + b.id)) : [];
  const origin = b ? store.brandOrigin(b.id) : null;
  const originNode = origin ? H.nodes.get('item:' + origin.id) : null;
  const conceptNode = originNode ? pathOf(H.nodes, originNode.key).find(x => x.kind === 'concept') : null;
  const unbranded = (store.full.products || []).filter(p => p.is_active !== false && !p.brand_id);
  const pctOf = (n) => { const pl = store.planOf(n.raw); return pl ? Math.round(Number(pl.overall_pct) || 0) : null; };
  const apps2 = apps.filter(n => n.key !== originNode?.key);
  const withEnt = apps2.filter(n => n.entityId);
  const outputs = apps2.filter(n => pctOf(n) >= 100);

  root.innerHTML = `
    <section class="tk-hero">
      <div><h2 class="tk-h">البراندات</h2>
        <p class="tk-sub">كل منتج براند. المنتج أصله، وتطبيقه لكل جهة مبادرة باسم «البراند – الجهة».</p></div>
      ${canWrite ? '<button class="btn primary" id="br-new">+ براند جديد</button>' : ''}
    </section>
    ${canWrite && unbranded.length ? `
    <div class="br-backfill">
      <span>${unbranded.length === 1 ? 'منتج واحد' : unbranded.length === 2 ? 'منتجان' : unbranded.length + (unbranded.length <= 10 ? ' منتجات' : ' منتجاً')} بلا براند، أُنشئ قبل تفعيل «كل منتج براند».</span>
      <button class="btn sm primary" id="br-backfill">أنشئ براندها الآن</button>
    </div>` : ''}

    ${brands.length ? `<nav class="br-tabs" aria-label="البراندات">${brands.map(x => `
      <a class="br-tab${b && x.id === b.id ? ' on' : ''}" href="#brands?b=${attr(x.id)}" style="--br:${attr(x.color || 'var(--brand-gold-deep)')}">
        ◆ ${esc(x.name)}<span class="tk-count">${H.list.filter(n => String(n.brandId) === String(x.id)).length}</span></a>`).join('')}</nav>`
      : '<div class="tk-empty">لا براندات بعد. أنشئ أول براند، مثل «بناء الأهلية».</div>'}

    ${b ? `
    <section class="br-head" style="--br:${attr(b.color || 'var(--brand-gold-deep)')}">
      <div>
        <h3 class="br-name">◆ ${esc(b.name)}</h3>
        ${b.description ? `<p class="tk-sub">${esc(b.description)}</p>` : ''}
      </div>
      <div class="tk-hero-actions">
        <a class="btn sm" href="#tasks?node=${attr(encodeURIComponent('brand:' + b.id))}">مهام البراند (${bTasks.length})</a>
        ${canWrite ? `<button class="btn sm" id="br-edit">تعديل</button>` : ''}
      </div>
    </section>


    <section class="br-journey" aria-label="رحلة البراند">
      <div class="br-stats">
        <div><b class="tnum">${withEnt.length}</b><span>جهات مطبَّق لها</span></div>
        <div><b class="tnum">${outputs.length}</b><span>تطبيقات اكتملت</span></div>
        <div><b class="tnum">${bTasks.length}</b><span>مهام مفتوحة</span></div>
      </div>
      <ol class="br-steps">
        <li class="${conceptNode ? 'on' : ''}"><span class="br-step-ic">◇</span><div><small>المفهوم</small>
          <b>${conceptNode ? esc(conceptNode.name) : '—'}</b></div></li>
        <li class="${originNode ? 'on' : ''}"><span class="br-step-ic">●</span><div><small>المنتج الأصل</small>
          <b>${originNode ? `<a href="#tasks?node=${attr(encodeURIComponent(originNode.key))}">${esc(originNode.name)}</a>` : 'لم يُحدَّد'}</b>
          ${originNode && pctOf(originNode) != null ? `<em>${pctOf(originNode)}% من خطته</em>` : ''}</div></li>
        <li class="${apps2.length ? 'on' : ''}"><span class="br-step-ic">⟡</span><div><small>التطبيقات</small>
          <b>${apps2.length ? apps2.map(n => `<a class="br-pill" href="#tasks?node=${attr(encodeURIComponent(n.key))}" title="${attr(n.name)}">${esc(n.entityId ? entName(n.entityId) : n.name)}${pctOf(n) != null ? ` · ${pctOf(n)}%` : ''}</a>`).join('') : 'لا تطبيقات بعد'}</b></div></li>
        <li class="${outputs.length ? 'on' : ''}"><span class="br-step-ic">✓</span><div><small>المخرجات</small>
          <b>${outputs.length ? outputs.map(n => esc(n.entityId ? entName(n.entityId) : n.name)).join('، ') : 'لم يكتمل تطبيق بعد'}</b></div></li>
      </ol>
      <a class="tk-act" href="#matrix?b=${attr(b.id)}">مصفوفة البراند ←</a>
    </section>
    <div class="br-grid">
      <section class="br-card">
        <h3 class="tk-gh">التطبيقات<span class="tk-count">${apps.length}</span></h3>
        ${apps.length ? `<ul class="br-apps">${apps.map(n => `
          <li>
            <div class="br-app-main">
              <a class="tk-path" href="#tasks?node=${attr(encodeURIComponent(n.key))}">
                <span class="tk-lv">${LEVEL[n.kind].icon}</span>${pathOf(H.nodes, n.key).map(x => esc(nodeLabel(x))).join('<i class="tk-sep">›</i>')}</a>
              <div class="br-ent">${n.key === originNode?.key ? '<span class="idle">المنتج الذي تُطبَّق منه نسخ البراند</span>' : n.entityId ? `الجهة: <b>${esc(entName(n.entityId))}</b>` : '<span class="idle">بلا جهة بعد</span>'}</div>
            </div>
            ${n.key === originNode?.key ? '<span class="br-origin">الأصل</span>' : ''}
            ${canWrite && !n.entityId && n.key !== originNode?.key && freeEnts.length ? `
              <select class="br-sel" data-convert="${attr(n.key)}" aria-label="اربط بجهة">
                <option value="">اربط بجهة…</option>
                ${freeEnts.map(e => `<option value="${attr(e.id)}">${esc(e.name_ar)}</option>`).join('')}
              </select>` : ''}
          </li>`).join('')}</ul>` : '<p class="tk-sub">لا تطبيقات بعد. طبّقه على جهة أو اوسم عنصراً قائماً.</p>'}
      </section>

      ${canWrite ? `
      <section class="br-card">
        <h3 class="tk-gh">طبّق على جهة جديدة</h3>
        <p class="tk-sub">تُنشأ مبادرة باسم «${esc(b.name)} – الجهة» تحت المفهوم أو المنتج الذي تختاره.</p>
        <div class="br-form">
          <label class="field-lbl">الجهة
            <select id="br-ent">${freeEnts.length ? '<option value="">اختر الجهة…</option>' + freeEnts.map(e => `<option value="${attr(e.id)}">${esc(e.name_ar)}</option>`).join('')
              : '<option value="">كل الجهات مطبَّق لها هذا البراند</option>'}</select></label>
          <label class="field-lbl">تحت
            <select id="br-par">${parents.map(n => `<option value="${attr(n.key)}" ${n.key === originNode?.key ? 'selected' : ''}>${esc(pathOf(H.nodes, n.key).map(nodeLabel).join(' › '))}</option>`).join('')}</select></label>
          <button class="btn primary sm" id="br-apply" ${freeEnts.length && parents.length ? '' : 'disabled'}>أنشئ المبادرة</button>
        </div>
        <p class="tk-sub sm">الجهات تُدار من «الورشة» ← الكيانات.</p>
      </section>

      <section class="br-card">
        <h3 class="tk-gh">وسم عنصر قائم</h3>
        <div class="br-form">
          <select id="br-tag-item" aria-label="العنصر">
            <option value="">اختر منتجاً أو مبادرة أو مشروعاً…</option>
            ${untagged.map(n => `<option value="${attr(n.key)}">${esc(pathOf(H.nodes, n.key).map(nodeLabel).join(' › '))}</option>`).join('')}
          </select>
          <button class="btn sm" id="br-tag">اوسمه بـ «${esc(b.name)}»</button>
        </div>
      </section>` : ''}
    </div>` : ''}
  `;

  root.querySelector('#br-backfill')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'جارٍ الإنشاء…';
    let n = 0;
    for (const p of unbranded) { if (await store.ensureProductBrand(p)) n++; }
    await store.logAudit({ action: 'brand_backfill', entity_type: 'brand', summary_ar: `إنشاء براند لـ ${n} منتجات قائمة` });
    toastSuccess(`أُنشئ براند لـ ${n} من ${unbranded.length}`);
    router.refresh();
  });
  root.querySelector('#br-new')?.addEventListener('click', () => brandForm(store, router));
  root.querySelector('#br-edit')?.addEventListener('click', () => brandForm(store, router, b));

  root.querySelector('#br-apply')?.addEventListener('click', async () => {
    const entId = root.querySelector('#br-ent').value;
    const par = H.nodes.get(root.querySelector('#br-par').value);
    if (!entId) { toastFail('الإنشاء', { message: 'اختر الجهة أولاً' }); return; }
    const conceptKey = par.kind === 'concept' ? par.key : pathOf(H.nodes, par.key).find(x => x.kind === 'concept')?.key;
    const name = brandInitiativeName(b.name, entName(entId));
    try {
      const row = await store.actCreate('initiatives', {
        id: uid('ini'), name, parent_id: conceptKey ? H.nodes.get(conceptKey).id : null,
        parent_item_id: par.kind === 'product' ? par.id : null,
        brand_id: b.id, entity_id: entId, sort_order: 0, is_active: true
      }, `مبادرة من براند: ${name}`);
      if (!row) return;
      await store.logAudit({ action: 'brand_apply', entity_type: 'initiative', entity_id: String(row.id),
        summary_ar: `تطبيق براند «${b.name}» على «${entName(entId)}»: ${name}` });
      toastSuccess(`أُنشئت مبادرة «${name}»`);
      router.refresh();
    } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('إنشاء المبادرة', err); }
  });

  /* عنصر يحمل البراند بلا جهة: ربطه بجهة يحوّله مبادرة باسم «البراند – الجهة» */
  root.querySelectorAll('[data-convert]').forEach(sel => sel.addEventListener('change', async () => {
    const n = H.nodes.get(sel.dataset.convert);
    const entId = sel.value;
    if (!n || !entId) return;
    const name = brandInitiativeName(b.name, entName(entId));
    try {
      if (n.kind !== 'initiative') {
        /* المبادرة لا تقع تحت مبادرة/مشروع: يُفك الأب العنصري إن خالف الترتيب */
        const parentItem = n.parentKey && H.nodes.get(n.parentKey);
        if (parentItem?.level === 'item' && !canNest(parentItem.kind, 'initiative')) {
          await store.actUpdate(TABLE_OF[n.kind], n.id, { parent_item_id: null });
        }
        await store.convertItemKind(n.raw, n.kind, 'initiative');
      }
      await store.actUpdate('initiatives', n.id, { name, entity_id: entId });
      await store.logAudit({ action: 'brand_apply', entity_type: 'initiative', entity_id: String(n.id),
        summary_ar: `ربط «${n.name}» بجهة «${entName(entId)}» وتحويله مبادرة: ${name}` });
      toastSuccess(`تحوّل إلى مبادرة: ${name}`);
      router.refresh();
    } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('التحويل', err); router.refresh(); }
  }));

  root.querySelector('#br-tag')?.addEventListener('click', async () => {
    const n = H.nodes.get(root.querySelector('#br-tag-item').value);
    if (!n) return;
    try {
      await store.actUpdate(n.table, n.id, { brand_id: b.id }, `وسم «${n.name}» ببراند ${b.name}`);
      toastSuccess(`وُسم «${n.name}» بـ ${b.name}`);
      router.refresh();
    } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('الوسم', err); }
  });
}

function brandForm(store, router, brand = null) {
  openForm({
    title: brand ? `تعديل «${brand.name}»` : 'براند جديد',
    fields: [
      { name: 'name', label: 'اسم البراند', required: true, value: brand?.name || '', placeholder: 'مثل: بناء الأهلية' },
      { name: 'description', label: 'الوصف', type: 'textarea', value: brand?.description || '' },
      { name: 'color', label: 'اللون', type: 'select', value: brand?.color || '#8A6D2F', options: [
        { value: '#8A6D2F', label: 'ذهبي' }, { value: '#163A2C', label: 'أخضر' }, { value: '#3C3489', label: 'بنفسجي' },
        { value: '#8A2C2C', label: 'عنابي' }, { value: '#1F4E79', label: 'أزرق' } ] }
    ],
    confirmLabel: brand ? 'حفظ' : 'إنشاء',
    confirm: async (d) => {
      if (!d.name?.trim()) return false;
      try {
        if (brand) await store.actUpdate('brands', brand.id, { name: d.name.trim(), description: d.description || null, color: d.color });
        else {
          const row = await store.actCreate('brands', { id: uid('brand'), name: d.name.trim(), description: d.description || null,
            color: d.color, sort_order: store.brands.length + 1, is_active: true });
          if (row) router.navigate('brands', { b: row.id });
        }
        toastSuccess('تم الحفظ');
        router.refresh();
      } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('حفظ البراند', err); }
    }
  });
}
