/**
 * views/archive.js (v6.41 · v6.48)
 * 🗄 الأرشيف بقسمين:
 *  • المؤرشف: المفاهيم التي أُرشفت عمداً، بمحتواها، وتُستعاد بضغطة.
 *  • 🗑 المحذوفات: كل ما حُذف (محفظة، مفهوم، منتج، عمل، براند، تشكيل، فرد، كيان) مرتباً بالأحدث،
 *    بمن حذفه ومتى ومن أين، والأيام الباقية قبل حذفه نهائياً (30 أو 90 يوماً)، واستعادة أو حذف نهائي.
 */

import { hubTabsHtml } from '../components/hub-tabs.js';
import { unarchiveConcept, deleteConceptSafely } from '../components/concept-actions.js';
import { confirm as confirmDialog } from '../components/modal.js';
import { toastSuccess, toastError, toastInfo } from '../components/toast.js';
import { conceptContents, conceptSummary } from '../concept-model.js';
import { TRASH_KINDS, RETENTION_OPTIONS, trashList, kindCounts, daysLeft, batchOf, originOf, nameOf, groupBatches } from '../trash-model.js';
import { escapeText as esc, escapeAttr as attr, timeAgo } from '../utils.js';
import { norm } from '../plan-pick.js';

let q = '', kind = null;

export function renderArchive(root, store, router, params = {}) {
  const tab = params.tab === 'trash' || (params.tab !== 'archived' && !store.archivedConcepts().length && store.trash().length) ? 'trash' : 'archived';
  const canWrite = store.canWrite && !store.isProposer;
  const archivedN = store.archivedConcepts().length, trashN = store.trash().length;
  const go = (p) => router.navigate('archive', { tab, ...p });

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="tk-hero">
      <div><h2 class="tk-h">🗄 الأرشيف والمحذوفات</h2>
        <p class="tk-sub">ما أرشفته محفوظ كاملاً حتى تستعيده. وما حذفته يبقى في المحذوفات ${store.trashEnabled ? `${store.retentionDays} يوماً` : ''} ثم يُحذف نهائياً.</p></div>
    </section>
    <div class="it-tabs ar-tabs" role="tablist">
      <button class="it-tab${tab === 'archived' ? ' on' : ''}" role="tab" aria-selected="${tab === 'archived'}" data-tab="archived">🗄 المؤرشف <i class="hub-n tnum">${archivedN}</i></button>
      <button class="it-tab${tab === 'trash' ? ' on' : ''}" role="tab" aria-selected="${tab === 'trash'}" data-tab="trash">🗑 المحذوفات <i class="hub-n tnum">${trashN}</i></button>
    </div>
    <div class="ar-panel"></div>`;

  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { q = ''; kind = null; router.navigate('archive', { tab: b.dataset.tab }); }));
  const panel = root.querySelector('.ar-panel');
  const again = () => renderArchive(root, store, router, { tab });
  if (tab === 'trash') trashPanel(panel, store, canWrite, again, go);
  else archivedPanel(panel, store, canWrite, again);
}

/* ─── المؤرشف ─── */
function archivedPanel(panel, store, canWrite, again) {
  const all = store.archivedConcepts();
  const nq = norm(q);
  const list = nq ? all.filter(c => norm(c.name).includes(nq)) : all;
  const pfName = (id) => (store.full.portfolios || []).find(p => String(p.id) === String(id))?.name_ar || 'غير مصنف';
  const icon = { product: '📦', initiative: '🚀', project: '🏗' };
  panel.innerHTML = `
    ${!store.conceptArchiveEnabled ? '<div class="tk-setup">لتفعيل الأرشفة طبّق ترحيل <code>supabase/migrations/v6_41_brands_archive.sql</code> ثم أعد التحميل.</div>' : ''}
    ${all.length > 4 ? searchHtml('ابحث في المؤرشف') : ''}
    ${!all.length ? `<div class="tk-empty">لا شيء مؤرشف. أرشِف مفهوماً من صفحته أو من زر 🗄 على بطاقته في «المحافظ»، فيظهر هنا.</div>`
      : !list.length ? '<div class="tk-empty">لا مفهوم مؤرشف بهذا الاسم.</div>'
      : `<div class="ar-list">${list.map(c => {
        const ct = conceptContents(store.full, c.id);
        return `<article class="ar-card">
          <div class="ar-main">
            <h3 class="ar-name">💡 ${esc(c.name)}</h3>
            <p class="ar-meta">🗂 ${esc(pfName(c.portfolio_id))} · أُرشف ${esc(timeAgo(c.archived_at))}${c.archived_by ? ` · ${esc(c.archived_by)}` : ''}</p>
            <p class="ar-sum">${esc(conceptSummary(ct))}</p>
            ${ct.items.length ? `<ul class="pf-del-list">${ct.items.slice(0, 8).map(i => `<li>${icon[i._kind]} ${esc(i.name)}</li>`).join('')}${ct.items.length > 8 ? `<li class="more">و${ct.items.length - 8} غيرها</li>` : ''}</ul>` : ''}
          </div>
          ${canWrite ? `<div class="ar-acts">
            <button class="btn primary sm" type="button" data-ar="restore" data-id="${attr(c.id)}">↩ استعادة</button>
            <button class="btn ghost danger sm" type="button" data-ar="delete" data-id="${attr(c.id)}">🗑 حذف…</button>
          </div>` : ''}
        </article>`;
      }).join('')}</div>`}`;
  panel.querySelector('.ar-list')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ar]');
    const c = b && all.find(x => String(x.id) === b.dataset.id);
    if (!c) return;
    if (b.dataset.ar === 'restore') { b.disabled = true; unarchiveConcept(store, c, again); }
    else deleteConceptSafely(store, c, again);
  });
  wireSearch(panel, again);
}

/* ─── 🗑 المحذوفات ─── */
function trashPanel(panel, store, canWrite, again, go) {
  /* v6.62: الحذف النهائي وإفراغ المحذوفات للمالك وحده (بلا مصادقة = الوضع المحلي = مالك) */
  const isOwner = !store.auth || !!store.auth.isOwner;
  if (!store.trashEnabled) {
    panel.innerHTML = `<div class="tk-setup">لتفعيل المحذوفات (استعادة ما يُحذف خلال 30 أو 90 يوماً) طبّق ترحيل
      <a href="https://github.com/mooryali95/manzuma-workbench/blob/main/supabase/migrations/v6_48_trash.sql" target="_blank" rel="noopener"><code>v6_48_trash.sql</code></a> ثم أعد التحميل.
      حتى ذلك الحين يبقى الحذف كما كان.</div>`;
    return;
  }
  const trash = store.trash();
  const days = store.retentionDays;
  const counts = kindCounts(trash);
  const list = trashList(trash, { kind, q, normFn: norm });
  const kinds = Object.keys(TRASH_KINDS).filter(k => counts[k]);
  const soon = trash.filter(t => daysLeft(t, days) <= 3).length;

  panel.innerHTML = `
    <div class="tr-bar">
      <div class="tr-info">
        <b class="tnum">${trash.length}</b> ${trash.length === 1 ? 'عنصر محذوف' : 'عناصر محذوفة'}
        ${soon ? `<span class="tr-soon">⏳ ${soon} ${soon === 1 ? 'يُحذف' : 'تُحذف'} نهائياً خلال 3 أيام</span>` : ''}
      </div>
      <div class="tr-ctl">
        <label class="tr-ret">الاحتفاظ
          <select data-ret ${canWrite ? '' : 'disabled'} aria-label="مدة الاحتفاظ بالمحذوفات">
            ${RETENTION_OPTIONS.map(d => `<option value="${d}"${d === days ? ' selected' : ''}>${d} يوماً</option>`).join('')}
          </select></label>
        ${canWrite && isOwner && trash.length ? '<button class="btn ghost danger sm" type="button" data-tr="empty">إفراغ المحذوفات…</button>' : ''}
      </div>
    </div>
    ${kinds.length > 1 ? `<div class="tr-kinds" role="group" aria-label="تصفية بالنوع">
      <button type="button" class="tr-kind${!kind ? ' on' : ''}" data-kind="">الكل <i class="tnum">${trash.length}</i></button>
      ${kinds.map(k => `<button type="button" class="tr-kind${kind === k ? ' on' : ''}" data-kind="${k}">${TRASH_KINDS[k].icon} ${TRASH_KINDS[k].group} <i class="tnum">${counts[k]}</i></button>`).join('')}
    </div>` : ''}
    ${trash.length > 6 ? searchHtml('ابحث في المحذوفات') : ''}
    ${!trash.length ? `<div class="tk-empty">المحذوفات فارغة. كل ما تحذفه من المحافظ والمفاهيم والعناصر والبراندات والورشة يأتي هنا ${days} يوماً قبل حذفه نهائياً، فتستطيع استعادته.</div>`
      : !list.length ? '<div class="tk-empty">لا محذوف بهذا الاسم.</div>'
      : `<div class="tr-list">${(kind || q ? list.map(t => ({ lead: t, mates: [] })) : groupBatches(list)).map(({ lead: t, mates: grouped }) => {
        const k = TRASH_KINDS[t._tb] || { icon: '•', label: '' };
        const left = daysLeft(t, days);
        const mates = batchOf(trash, t).length - 1;
        const from = originOf(store.full, t);
        const kids = grouped.length ? `<details class="tr-kids"><summary>ومعه ${grouped.length === 1 ? 'عنصر واحد' : `${grouped.length} عناصر`}</summary>
          <ul>${grouped.map(g => `<li>${(TRASH_KINDS[g._tb] || {}).icon || '•'} ${esc(nameOf(g))} <span class="tr-kind-tag">${(TRASH_KINDS[g._tb] || {}).label || ''}</span></li>`).join('')}</ul></details>` : '';
        return `<article class="tr-row${left <= 3 ? ' urgent' : ''}">
          <span class="tr-ic" aria-hidden="true">${k.icon}</span>
          <div class="tr-main">
            <h3 class="tr-name">${esc(nameOf(t))} <span class="tr-kind-tag">${k.label}</span></h3>
            <p class="tr-meta">${from ? `${esc(from)} · ` : ''}حُذف ${esc(timeAgo(t.deleted_at))}${t.deleted_by ? ` · ${esc(t.deleted_by)}` : ''}${mates && !grouped.length ? ` · <b>حُذف معه ${mates}</b>` : ''}</p>
            ${kids}
          </div>
          <div class="tr-left" title="يُحذف نهائياً بعد ${left} يوماً">
            <span class="tr-days tnum">${left ? `${left} يوماً` : 'اليوم'}</span>
            <span class="tr-meter"><i style="width:${Math.round(100 * left / days)}%"></i></span>
          </div>
          ${canWrite ? `<div class="tr-acts">
            <button class="btn primary sm" type="button" data-tr="restore" data-k="${attr(t._tb + ':' + t.id)}">↩ استعادة${mates ? ` (${mates + 1})` : ''}</button>
            ${isOwner ? `<button class="btn ghost danger sm" type="button" data-tr="purge" data-k="${attr(t._tb + ':' + t.id)}" aria-label="حذف «${attr(nameOf(t))}» نهائياً">حذف نهائي</button>` : ''}
          </div>` : ''}
        </article>`;
      }).join('')}</div>`}`;

  const find = (key) => trash.find(t => t._tb + ':' + t.id === key);
  panel.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind || null; again(); }));
  panel.querySelector('[data-ret]')?.addEventListener('change', async (e) => {
    try { await store.setRetention(e.target.value); toastSuccess(`تُحفظ المحذوفات ${store.retentionDays} يوماً`); again(); }
    catch (err) { toastError('فشل الحفظ: ' + (err?.message || err)); }
  });
  panel.querySelector('[data-tr="empty"]')?.addEventListener('click', () => confirmDialog({
    title: 'إفراغ المحذوفات',
    message: `يُحذف ${trash.length === 1 ? 'العنصر' : `${trash.length} عنصراً`} نهائياً، ولا يمكن استعادة شيء منها بعد ذلك.`,
    confirmLabel: 'احذف الكل نهائياً', danger: true,
    onConfirm: async () => {
      try { const r = await store.purgeTrash(trash); toastSuccess(`حُذف ${r.done} نهائياً`); if (r.failed) toastInfo(`تعذّر حذف ${r.failed}`); again(); }
      catch (err) { toastError('فشل: ' + (err?.message || err)); }
    }
  }));
  panel.querySelector('.tr-list')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tr]');
    const t = b && find(b.dataset.k);
    if (!t) return;
    if (b.dataset.tr === 'restore') {
      b.disabled = true;
      store.restoreTrash(t).then(n => { toastSuccess(n > 1 ? `استُعيد «${nameOf(t)}» و${n - 1} حُذفت معه` : `استُعيد «${nameOf(t)}»`); again(); })
        .catch(err => { b.disabled = false; toastError('فشل الاستعادة: ' + (err?.message || err)); });
    } else if (b.dataset.tr === 'purge' && isOwner) {
      const rows = batchOf(trash, t);
      confirmDialog({
        title: `حذف «${nameOf(t)}» نهائياً`,
        message: rows.length > 1 ? `يُحذف نهائياً مع ${rows.length - 1} حُذفت معه، ولا يمكن استعادته بعد ذلك.` : 'لا يمكن استعادته بعد ذلك.',
        confirmLabel: 'حذف نهائي', danger: true,
        onConfirm: async () => {
          try { await store.purgeTrash(rows); toastSuccess(`حُذف «${nameOf(t)}» نهائياً`); again(); }
          catch (err) { toastError('فشل: ' + (err?.message || err)); }
        }
      });
    }
  });
  wireSearch(panel, again);
}

const searchHtml = (ph) => `<label class="sx-search bx-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="${attr(ph)}" value="${attr(q)}" aria-label="${attr(ph)}"></label>`;
function wireSearch(panel, again) {
  const inp = panel.querySelector('.bx-search input');
  let t;
  inp?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { q = inp.value; const at = inp.selectionStart; again();
      const n = document.querySelector('.ar-panel .bx-search input'); n?.focus(); n?.setSelectionRange(at, at); }, 200);
  });
}
