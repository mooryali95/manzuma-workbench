/**
 * views/brands.js  (v6.12، أُعيد تصميمها v6.41)
 *  v6.41: البراند هو المنتج. لا يُضاف البراند منفصلاً: تُختار المنتجات التي تكون براندات من قائمة اختيار،
 *         ولكل براند خطة احترافية مستقلة من المخطِّط، ومعرض يُظهر البراندات كلها بخطتها وتطبيقاتها.
 *  - إلغاء اختيار المنتج يُخفي براندَه ولا يمسح وسومه ولا خطته (وإعادة اختياره تُرجعه كما كان)
 *  - براند + جهة = مبادرة «البراند – الجهة» (إنشاء جديد أو تحويل عنصر قائم)
 *  - وسم عنصر قائم بالبراند، ومهام البراند
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { groupByEntity } from '../entity-group-model.js';
import { entityGroupsHtml, isOwnerOf, atTopLevel } from '../components/entity-groups.js';
import { crumbsOf } from '../components/crumbs.js';   /* S3 */
import { LEVEL, pathOf, nodeLabel, isUnder, taskKey, brandInitiativeName, canNest } from '../tasks-model.js';
import { openForm, confirm as confirmDialog } from '../components/modal.js';
import { gearHtml, wireGears } from '../components/gear.js';
import { toastSuccess, toastFail, toastUndo } from '../components/toast.js';
import { offerUndo, offerUndoConvert } from '../components/undo.js';   /* P1b */
import { uid } from '../models.js';
import { workBadgesFor } from '../components/work-badges.js';   /* V3 */
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { hubTabsHtml } from '../components/hub-tabs.js';
import { renderPlanView } from '../components/planner-view.js';
import { HEALTH, norm } from '../plan-pick.js';
import { icon } from '../icons.js';
import { journeyHtml, wireJourney } from './brand-journey-ui.js';   /* U5 */
import { brandsOfOrg, brandLiveOrgs } from '../level-model.js';   /* V2 */

const TABLE_OF = { product: 'products', initiative: 'initiatives', project: 'projects' };
let pickQuery = '';

export function renderBrands(root, store, router, params = {}) {
  if (!store.brandsEnabled) {
    root.innerHTML = `${hubTabsHtml(store)}<section class="tk-hero"><div><h2 class="tk-h">◆ البراندات</h2></div></section>
      <div class="tk-setup">لتفعيل البراندات طبّق ترحيل <code>supabase/migrations/v6_10_brands_tasks.sql</code> ثم أعد التحميل.</div>`;
    return;
  }
  /* V2: داخل كيان (f_o) يعرض تبويب «البراندات» براندات الكيان (الأساس والمرتبطة)؛ الاختيار يرى الكل */
  const lvOrg = String(params.f_o || '').split(',').filter(Boolean);
  const inOrg = !params.pick && lvOrg.length === 1 && store.orgsEnabled ? new Set(brandsOfOrg(store.full, lvOrg[0]).map(x => x.id)) : null;
  const brands = inOrg ? store.brands.filter(x => inOrg.has(String(x.id))) : store.brands;
  const egTop = !inOrg && atTopLevel(store);   /* S3 (R2): البراندات تحت كياناتها في «منظومة قيمة» */
  const H = store.hierarchy;
  const canWrite = store.canWrite;
  /* اختيار البراندات ينشئ براندات ويحدّث المنتجات مباشرة، فهو للمحرر لا للمقترِح */
  const canPick = canWrite && !store.isProposer;
  const picking = canPick && !!params.pick;
  const b = brands.find(x => String(x.id) === String(params.b)) || brands.find(x => String(x.id) === String(params.f_b || '')) || brands[0] || null;
  const entities = (store.full.entities || []).slice().sort((x, y) => String(x.name_ar).localeCompare(String(y.name_ar), 'ar'));
  const entName = (id) => entities.find(e => String(e.id) === String(id))?.name_ar || '—';
  const go = (patch) => router.navigate('brands', { ...(params.b && b ? { b: b.id } : {}), ...(picking ? { pick: 1 } : {}), ...patch });

  const apps = b ? H.list.filter(n => n.level === 'item' && String(n.brandId) === String(b.id)) : [];
  const usedEnts = new Set(apps.map(n => String(n.entityId)).filter(x => x !== 'null'));
  const freeEnts = entities.filter(e => !usedEnts.has(String(e.id)));
  const parents = H.list.filter(n => n.kind === 'concept' || n.kind === 'product');
  const untagged = H.list.filter(n => n.level === 'item' && !n.brandId);
  const bTasks = b ? store.tasks.filter(t => !t.done && isUnder(H.nodes, taskKey(t), 'brand:' + b.id)) : [];
  const origin = b ? store.brandOrigin(b.id) : null;
  const originNode = origin ? H.nodes.get('item:' + origin.id) : null;
  /* v6.56: في المسطّح المفهوم مخفي خارج المسار ← من lineId */
  const conceptNode = originNode ? (pathOf(H.nodes, originNode.key).find(x => x.kind === 'concept') || H.nodes.get('concept:' + originNode.lineId) || null) : null;
  const pctOf = (n) => { const pl = store.planOf(n.raw); return pl ? Math.round(Number(pl.overall_pct) || 0) : null; };
  const apps2 = apps.filter(n => n.key !== originNode?.key);
  const withEnt = apps2.filter(n => n.entityId);
  const outputs = apps2.filter(n => pctOf(n) >= 100);

  /* بطاقة كل براند في المعرض: منتجه ومفهومه ومحفظته، وخطته، وتطبيقاته */
  const brandCard = (x) => {
    const o = store.brandOrigin(x.id);
    const on = H.nodes.get('item:' + o?.id);
    const path = on ? pathOf(H.nodes, on.key) : [];
    const concept = path.find(n => n.kind === 'concept') || (on ? H.nodes.get('concept:' + on.lineId) : null), pf = path.find(n => n.kind === 'portfolio');
    const plan = x.planner_project_id ? store.planOf(x) : null;
    const pct = plan && Number.isFinite(Number(plan.overall_pct)) && plan.overall_pct !== null && plan.overall_pct !== '' ? Math.round(Number(plan.overall_pct)) : null;
    const h = HEALTH[plan?.health];
    const nApps = H.list.filter(n => n.level === 'item' && String(n.brandId) === String(x.id) && n.key !== on?.key).length;
    return `<a class="bx-card${b && x.id === b.id ? ' on' : ''}" href="#brands?b=${attr(x.id)}" style="--br:${attr(x.color || '#8A6D2F')}"${b && x.id === b.id ? ' aria-current="true"' : ''}>
      <span class="bx-top"><b class="bx-name">◆ ${esc(nm(x.name))}</b>${!o ? '<span class="bx-tag">بلا منتج</span>' : ''}</span>
      <span class="bx-path">${concept ? `💡 ${esc(nm(concept.name))}` : ''}${pf ? ` <i>·</i> 🗂 ${esc(nm(pf.name))}` : ''}${!concept && !pf ? (o && store.life.isLive('products', o) ? `📦 ${esc(nm(o.name))}` : 'براند قديم بلا منتج أصل') : ''}</span>
      <span class="bx-plan">${x.planner_project_id
        ? `<span class="bx-bar"><i style="width:${pct ?? 0}%"></i></span><span class="tnum">${pct !== null ? pct + '%' : '—'}</span>${h ? `<span class="pp-h ${h.cls}">${h.label}</span>` : ''}`
        : '<span class="bx-noplan">بلا خطة بعد</span>'}</span>
      <span class="bx-meta tnum">${nApps ? `${nApps} ${nApps === 1 ? 'تطبيق' : nApps === 2 ? 'تطبيقان' : 'تطبيقات'}` : 'لا تطبيقات بعد'}</span>
    </a>`;
  };

  /* قائمة اختيار البراندات: منتجات المجلس الحالي مجمّعة بمفاهيمها */
  const pickerHtml = () => {
    const prods = (store.state.products || []).filter(p => p.is_active !== false);
    const nq = norm(pickQuery);
    const concepts = new Map((store.state.concepts || []).map(c => [String(c.id), c]));
    const groups = new Map();
    for (const p of prods) {
      const c = concepts.get(String(p.parent_id));
      if (nq && !norm(p.name).includes(nq) && !norm(c?.name || '').includes(nq)) continue;
      const k = c ? String(c.id) : '';
      if (!groups.has(k)) groups.set(k, { name: c?.name || 'بلا مفهوم', items: [] });
      groups.get(k).items.push(p);
    }
    const chosen = prods.filter(p => store.productBrand(p)).length;
    const sorted = [...groups.values()].sort((x, y) => x.name.localeCompare(y.name, 'ar'));
    return `<section class="bx-pick" aria-label="اختيار البراندات">
      <div class="bx-pick-head">
        <div><h3 class="tk-gh">☑ اختر البراندات من منتجاتك</h3>
          <p class="tk-sub">كل منتج قابل لأن يكون برانداً. أشّر على ما يحمل هوية مستقلة ويستحق خطته الخاصة. إلغاء التأشير يُخفي البراند ولا يحذف شيئاً.</p></div>
        <span class="bx-count tnum"><b>${chosen}</b> براند من ${prods.length} منتج</span>
      </div>
      <label class="sx-search bx-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="ابحث باسم منتج أو مفهوم" value="${attr(pickQuery)}" aria-label="ابحث في المنتجات"></label>
      ${sorted.length ? sorted.map(g => `<fieldset class="bx-group"><legend>💡 ${esc(nm(g.name))}</legend>
        ${g.items.sort((x, y) => String(x.name).localeCompare(String(y.name), 'ar')).map(p => {
          const pb = store.productBrand(p);
          const other = !pb && p.brand_id ? brands.find(x => String(x.id) === String(p.brand_id)) : null;
          const fp = pb ? store.brandFootprint(pb.id) : null;
          return `<label class="bx-row${pb ? ' on' : ''}">
            <input type="checkbox" data-prod="${attr(p.id)}"${pb ? ' checked' : ''}>
            <span class="bx-row-main"><b>📦 ${esc(nm(p.name))}</b>
              <small>${pb ? `◆ براند${fp.plan ? ' · له خطة' : ''}${fp.tagged.length ? ` · ${fp.tagged.length} تطبيق` : ''}` : other ? `يحمل وسم ◆ ${esc(nm(other.name))}` : 'منتج'}</small></span>
          </label>`;
        }).join('')}</fieldset>`).join('')
        : `<div class="tk-empty sm">${prods.length ? 'لا منتج يطابق البحث.' : 'لا منتجات في هذا المجلس بعد. أضف منتجاً من «＋ إضافة».'}</div>`}
      <div class="bx-pick-foot"><button class="btn primary sm" type="button" data-a="pick-done">تم</button></div>
    </section>`;
  };

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="tk-hero">
      <div><h2 class="tk-h">◆ البراندات</h2>
        <p class="tk-sub">البراند منتج اخترته ليحمل هوية مستقلة. لكل براند خطته، وتطبيقه لكل جهة مبادرة باسم «البراند – الجهة».</p></div>
      <div class="tk-hero-actions">
        ${canPick ? `<button class="btn ${picking ? '' : 'primary'}" type="button" data-a="pick" aria-pressed="${picking}">☑ ${picking ? 'إخفاء قائمة الاختيار' : 'اختر البراندات'}</button>` : ''}
      </div>
    </section>
    ${picking ? pickerHtml() : ''}

    ${brands.length ? `<section class="bx-gallery${egTop ? ' eg-flow' : ''}" aria-label="كل البراندات">${egTop
      ? entityGroupsHtml(groupByEntity(brands, () => null, store.full, { kindType: null, getOrgId: x => brandLiveOrgs(store.full, (store.full?.brands || []).find(r => String(r.id) === String(x.id)) || x)[0] ?? null }), (arr) => arr.map(brandCard).join(''), { isOwner: isOwnerOf(store), orgTag: 'h3', showKinds: false })
      : brands.map(brandCard).join('')}</section>`
      : `<div class="tk-empty">لا براندات بعد. ${canPick ? 'اختر من منتجاتك ما يكون برانداً من «☑ اختر البراندات».' : 'يختارها المحرر من المنتجات.'}</div>`}

    ${b ? `
    ${crumbsOf(store, { kind: 'brand', id: b.id })}
    <section class="br-head" style="--br:${attr(b.color || 'var(--brand-gold-deep)')}">
      <div>
        <h3 class="br-name">◆ ${esc(nm(b.name))}</h3>
        ${b.description ? `<p class="tk-sub">${esc(b.description)}</p>` : ''}
        ${brandCardHtml(b, store)}
      </div>
      <div class="tk-hero-actions">
        ${originNode ? `<a class="btn sm" href="#item?id=${attr(encodeURIComponent(originNode.id))}">${icon('archive')} صفحة المنتج</a>` : ''}
        <a class="btn sm" href="#tasks?node=${attr(encodeURIComponent('brand:' + b.id))}">مهام البراند (${bTasks.length})</a>
        ${canWrite ? gearHtml([
          { a: 'edit', icon: icon('workbench'), label: 'تعديل الاسم واللون' },
          canPick && { a: 'pick', icon: icon('tasks'), label: 'اختيار البراندات…' },
          canPick && { sep: true },
          canPick && { a: 'drop', label: 'إلغاء البراند…', danger: true, hint: 'يُلغى كبراند ولا يُحذف المنتج' }
        ], b.name, { id: b.id }) : ''}
      </div>
    </section>

    ${journeyHtml(store, b, origin?.id ?? null)}

    <section class="br-card bx-plancard" aria-label="خطة البراند">
      <h3 class="tk-gh">📋 خطة البراند<span class="tk-sub-inline">مستقلة عن خطة المنتج، من مُخطِّط بصيرة</span></h3>
      ${store.brandPlansEnabled ? '<div id="bx-plan"></div>'
        : '<div class="tk-setup">لربط خطة بكل براند طبّق ترحيل <code>supabase/migrations/v6_41_brands_archive.sql</code> ثم أعد التحميل.</div>'}
    </section>

    <section class="br-journey" aria-label="رحلة البراند">
      <div class="br-stats">
        <div><b class="tnum">${withEnt.length}</b><span>جهات مطبَّق لها</span></div>
        <div><b class="tnum">${outputs.length}</b><span>تطبيقات اكتملت</span></div>
        <div><b class="tnum">${bTasks.length}</b><span>مهام مفتوحة</span></div>
      </div>
      <ol class="br-steps">
        <li class="${conceptNode ? 'on' : ''}"><span class="br-step-ic">◇</span><div><small>المفهوم</small>
          <b>${conceptNode ? esc(nm(conceptNode.name)) : '—'}</b></div></li>
        <li class="${originNode ? 'on' : ''}"><span class="br-step-ic">●</span><div><small>المنتج الأصل</small>
          <b>${originNode ? `<a href="#tasks?node=${attr(encodeURIComponent(originNode.key))}">${esc(nm(originNode.name))}</a>` : 'لم يُحدَّد'}</b>
          ${originNode && pctOf(originNode) != null ? `<em>${pctOf(originNode)}% من خطته</em>` : ''}</div></li>
        <li class="${apps2.length ? 'on' : ''}"><span class="br-step-ic">⟡</span><div><small>التطبيقات</small>
          <b>${apps2.length ? apps2.map(n => `<a class="br-pill" href="#tasks?node=${attr(encodeURIComponent(n.key))}" title="${attr(nm(n.name))}">${esc(n.entityId ? entName(n.entityId) : n.name)}${pctOf(n) != null ? ` · ${pctOf(n)}%` : ''}</a>`).join('') : 'لا تطبيقات بعد'}</b></div></li>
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
                <span class="tk-lv">${LEVEL[n.kind].icon}</span>${pathOf(H.nodes, n.key).map(x => esc(nm(nodeLabel(x)))).join('<i class="tk-sep">›</i>')}</a>
              ${workBadgesFor(store.full, n.id)}
              <div class="br-ent">${n.key === originNode?.key ? '<span class="idle">المنتج الذي تُطبَّق منه نسخ البراند</span>' : n.entityId ? `الجهة: <b>${esc(entName(n.entityId))}</b>` : '<span class="idle">بلا جهة بعد</span>'}</div>
            </div>
            ${n.key === originNode?.key ? '<span class="br-origin">الأصل</span>' : ''}
            ${canWrite && !n.entityId && n.key !== originNode?.key && freeEnts.length ? `
              <select class="br-sel" data-convert="${attr(n.key)}" aria-label="اربط بجهة">
                <option value="">اربط بجهة…</option>
                ${freeEnts.map(e => `<option value="${attr(e.id)}">${esc(nm(e.name_ar))}</option>`).join('')}
              </select>` : ''}
          </li>`).join('')}</ul>` : '<p class="tk-sub">لا تطبيقات بعد. طبّقه على جهة أو اوسم عنصراً قائماً.</p>'}
      </section>

      ${canWrite ? `
      <section class="br-card">
        <h3 class="tk-gh">طبّق على جهة جديدة</h3>
        <p class="tk-sub">تُنشأ مبادرة باسم «${esc(nm(b.name))} – الجهة» تحت المفهوم أو المنتج الذي تختاره.</p>
        <div class="br-form">
          <label class="field-lbl">الجهة
            <select id="br-ent">${freeEnts.length ? '<option value="">اختر الجهة…</option>' + freeEnts.map(e => `<option value="${attr(e.id)}">${esc(nm(e.name_ar))}</option>`).join('')
              : '<option value="">كل الجهات مطبَّق لها هذا البراند</option>'}</select></label>
          <label class="field-lbl">تحت
            <select id="br-par">${parents.map(n => `<option value="${attr(n.key)}" ${n.key === originNode?.key ? 'selected' : ''}>${esc(pathOf(H.nodes, n.key).map(n => nm(nodeLabel(n))).join(' › '))}</option>`).join('')}</select></label>
          <button class="btn primary sm" id="br-apply" ${freeEnts.length && parents.length ? '' : 'disabled'}>أنشئ المبادرة</button>
        </div>
        <p class="tk-sub sm">الجهات تُدار من «الورشة» ← الكيانات.</p>
      </section>

      <section class="br-card">
        <h3 class="tk-gh">وسم عنصر قائم</h3>
        <div class="br-form">
          <select id="br-tag-item" aria-label="العنصر">
            <option value="">اختر منتجاً أو مبادرة أو مشروعاً…</option>
            ${untagged.map(n => `<option value="${attr(n.key)}">${esc(pathOf(H.nodes, n.key).map(n => nm(nodeLabel(n))).join(' › '))}</option>`).join('')}
          </select>
          <button class="btn sm" id="br-tag">اوسمه بـ «${esc(nm(b.name))}»</button>
        </div>
      </section>` : ''}
    </div>` : ''}
  `;

  /* ─── v6.41: قائمة الاختيار ─── */
  root.querySelector('[data-a="pick"]')?.addEventListener('click', () => go({ pick: picking ? undefined : 1 }));
  root.querySelector('[data-a="pick-done"]')?.addEventListener('click', () => go({ pick: undefined }));
  const pin = root.querySelector('.bx-search input');
  let timer;
  pin?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      pickQuery = pin.value; const at = pin.selectionStart;
      renderBrands(root, store, router, params);
      const n = root.querySelector('.bx-search input'); n?.focus(); n?.setSelectionRange(at, at);
    }, 200);
  });
  root.querySelectorAll('[data-prod]').forEach(cb => cb.addEventListener('change', async () => {
    const p = (store.full.products || []).find(r => String(r.id) === cb.dataset.prod);
    if (!p) return;
    const on = cb.checked;
    const apply = async () => {
      cb.disabled = true;
      try {
        const br = await store.setProductBrand(p, on);
        await store.logAudit({ action: on ? 'brand_choose' : 'brand_unchoose', entity_type: 'brand', entity_id: String(br?.id || ''),
          summary_ar: on ? `اختيار «${p.name}» برانداً` : `إلغاء «${p.name}» كبراند` });
        toastSuccess(on ? `◆ «${p.name}» صار برانداً` : `أُلغي «${p.name}» كبراند`);
        const scroll = window.scrollY, before = location.hash;
        router.navigate('brands', { ...(on && br ? { b: br.id } : b && String(b.id) !== String(br?.id) ? { b: b.id } : {}), pick: 1 });
        if (location.hash === before) router.refresh();
        requestAnimationFrame(() => window.scrollTo(0, scroll));
      } catch (err) { cb.checked = !on; cb.disabled = false; if (err.code !== 'PROPOSAL_SUBMITTED') toastFail(on ? 'اختيار البراند' : 'إلغاء البراند', err); }
    };
    if (on) return apply();
    /* الإلغاء: تحذير إن كان للبراند تطبيقات أو خطة أو مهام */
    const pb = store.productBrand(p);
    const fp = pb ? store.brandFootprint(pb.id) : null;
    const bits = fp ? [fp.tagged.length && `${fp.tagged.length} تطبيق أو عنصر موسوم`, fp.plan && 'خطة مربوطة', fp.tasks.length && `${fp.tasks.length} مهمة مفتوحة`].filter(Boolean) : [];
    if (!bits.length) return apply();
    cb.checked = true;
    confirmDialog({
      title: `إلغاء «${p.name}» كبراند`,
      message: `لهذا البراند: ${bits.join('، ')}.\nسيختفي من البراندات ومن تصفيتها، ولن يُحذف شيء: الوسوم والخطة والمهام تبقى، وإعادة اختياره تُرجعه كما كان.`,
      confirmLabel: 'إلغاء البراند', cancelLabel: 'إبقاؤه', danger: true,
      onConfirm: () => { cb.checked = false; return apply(); }
    });
  }));

  /* ─── v6.41: خطة البراند المستقلة ─── */
  const planBox = root.querySelector('#bx-plan');
  if (b && planBox) renderPlanView(planBox, store, b, { kind: 'brand', onChange: () => router.refresh() });

  if (b) wireJourney(root, store, router, b, origin?.id ?? null);   /* U5 */

  const head = root.querySelector('.br-head');
  if (head) wireGears(head, (a) => {
    if (a === 'edit') brandForm(store, router, b);
    else if (a === 'pick') go({ pick: 1 });
    else if (a === 'drop') dropBrand();
  });
  /* v6.48: إلغاء البراند من صفحته مباشرة. براند منتج: يُلغى اختياره (يُعاد كما كان بإعادة اختياره).
     براند بلا منتج أصل (قديم): يُحذف إلى المحذوفات */
  function dropBrand() {
    const origin = store.brandOrigin(b.id);
    const fp = store.brandFootprint(b.id);
    const bits = [fp.tagged.length && `${fp.tagged.length} تطبيق أو عنصر موسوم`, fp.plan && 'خطة مربوطة', fp.tasks.length && `${fp.tasks.length} مهمة مفتوحة`].filter(Boolean);
    confirmDialog({
      title: `إلغاء «${b.name}» كبراند`,
      message: origin
        ? `${bits.length ? `لهذا البراند: ${bits.join('، ')}.\n` : ''}يبقى المنتج «${origin.name}» كما هو، ويختفي البراند من القائمة. الوسوم والخطة والمهام تبقى، وتُرجعه باختيار المنتج من «☑ اختر البراندات».`
        : `${bits.length ? `لهذا البراند: ${bits.join('، ')}.\n` : ''}${store.trashNote}`,
      confirmLabel: 'إلغاء البراند', cancelLabel: 'إبقاؤه', danger: true,
      onConfirm: async () => {
        try {
          if (origin) await store.setProductBrand(origin, false);
          else await store.actRemove('brands', b.id);
          await store.logAudit({ action: 'brand_unchoose', entity_type: 'brand', entity_id: String(b.id), summary_ar: `إلغاء «${b.name}» كبراند` });
          toastUndo(`أُلغي «${b.name}» كبراند`, async () => {
            if (origin) await store.setProductBrand(origin, true);
            else { const t = (store.full.trash || []).find(x => x._tb === 'brands' && String(x.id) === String(b.id)); if (t) await store.restoreTrash(t); }
            router.navigate('brands', { b: b.id });
          });
          router.navigate('brands', {});
        } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('إلغاء البراند', err); }
      }
    });
  }

  root.querySelector('#br-apply')?.addEventListener('click', async () => {
    const entId = root.querySelector('#br-ent').value;
    const par = H.nodes.get(root.querySelector('#br-par').value);
    if (!entId) { toastFail('الإنشاء', { message: 'اختر الجهة أولاً' }); return; }
    const conceptKey = par.kind === 'concept' ? par.key
      : (pathOf(H.nodes, par.key).find(x => x.kind === 'concept')?.key || (H.nodes.has('concept:' + par.lineId) ? 'concept:' + par.lineId : null));   /* v6.56 */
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
    const before = { ...(n.raw || {}), id: n.id, name: n.raw?.name ?? n.name };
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
      const was = { name: before.name, entity_id: before.entity_id ?? null, parent_item_id: before.parent_item_id ?? null };
      if (n.kind !== 'initiative') offerUndoConvert(store, { before, from: n.kind, to: 'initiative', was, message: `تحوّل إلى مبادرة: ${name}`, after: () => router.refresh() });   /* P1b (nav-10) */
      else offerUndo(`رُبط بجهة: ${name}`, () => store.actUpdate('initiatives', n.id, was), () => router.refresh());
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

/* v6_109: بطاقة العلامة — تظهر الحقول المكتوبة فقط */
function brandCardHtml(b, store) {
  const owner = b.owner_individual_id ? (store.full?.individuals || []).find(p => String(p.id) === String(b.owner_individual_id))?.name_ar : '';
  const rows = [['الرؤية', b.vision], ['الجمهور', b.audience], ['الوعد', b.promise], ['المالك', owner]].filter(([, v]) => String(v || '').trim());
  return rows.length ? `<dl class="id-card" data-brand-card>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '';
}

/* v6.41: البراند لا يُنشأ هنا (يُختار من المنتجات)؛ يُعدَّل وصفه ولونه واسمه فقط */
export function brandForm(store, router, brand) {
  const card = !!store.full?.features?.planDeck;
  const people = (store.full?.individuals || []).filter(p => p && !p.deleted_at).sort((x, y) => String(x.name_ar).localeCompare(String(y.name_ar), 'ar'));
  const clip = (v, n) => (String(v || '').trim().slice(0, n) || null);
  openForm({
    title: `تعديل «${brand.name}»`,
    fields: [
      { name: 'name', label: 'اسم البراند', required: true, value: brand.name || '' },
      { name: 'description', label: 'الوصف', type: 'textarea', value: brand.description || '' },
      /* v6_109: بطاقة العلامة (الرؤية، الجمهور، الوعد، المالك) */
      ...(card ? [{ name: 'vision', label: 'الرؤية', type: 'textarea', value: brand.vision || '' },
        { name: 'audience', label: 'الجمهور', value: brand.audience || '' },
        { name: 'promise', label: 'الوعد', value: brand.promise || '' },
        { name: 'owner_individual_id', label: 'مالك العلامة', type: 'select', value: brand.owner_individual_id || '',
          options: [{ value: '', label: '— غير محدد' }, ...people.map(p => ({ value: p.id, label: p.name_ar }))] }] : []),
      { name: 'color', label: 'اللون', type: 'select', value: brand.color || '#8A6D2F', options: [
        { value: '#8A6D2F', label: 'ذهبي' }, { value: '#163A2C', label: 'أخضر' }, { value: '#3C3489', label: 'بنفسجي' },
        { value: '#8A2C2C', label: 'عنابي' }, { value: '#1F4E79', label: 'أزرق' } ] },
      /* v6.71: البراند يتبع الكيان */
      ...(store.orgsEnabled && (!store.auth || store.auth.isOwner) ? [{ name: 'org_id', label: 'الكيان', type: 'select', value: brand.org_id || '',
        options: [{ value: '', label: '— بلا كيان' }, ...store.orgs.map(o => ({ value: o.id, label: o.name_ar }))] }] : [])
    ],
    confirmLabel: 'حفظ',
    confirm: async (d) => {
      if (!d.name?.trim()) return false;
      try {
        await store.actUpdate('brands', brand.id, { name: d.name.trim(), description: d.description || null, color: d.color, ...('org_id' in d ? { org_id: d.org_id || null } : {}),
          ...(card ? { vision: clip(d.vision, 600), audience: clip(d.audience, 400), promise: clip(d.promise, 400), owner_individual_id: d.owner_individual_id || null } : {}) });
        toastSuccess('تم الحفظ');
        router.refresh();
      } catch (err) { if (err.code !== 'PROPOSAL_SUBMITTED') toastFail('حفظ البراند', err); }
    }
  });
}
