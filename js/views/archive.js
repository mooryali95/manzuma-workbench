/**
 * views/archive.js (v6.41 · v6.48 · v6.64)
 * 🗄 الأرشيف بقسمين:
 *  • المؤرشف (الافتراضي): كل ما أُرشف عمداً (مجلس، محفظة، خط، عمل، براند، تشكيل) مجمّعاً بالنوع،
 *    ويُستعاد بضغطة مع ما أُرشف معه في الدفعة نفسها، وأبناؤه يعودون كما كانوا.
 *  • 🗑 المحذوفات: كل ما حُذف (محفظة، مفهوم، منتج، عمل، براند، تشكيل، فرد، كيان) مرتباً بالأحدث،
 *    بمن حذفه ومتى ومن أين، والأيام الباقية قبل حذفه نهائياً (30 أو 90 يوماً)، واستعادة أو حذف نهائي.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { hubTabsHtml } from '../components/hub-tabs.js';
import { confirmImpact } from '../components/impact-dialog.js';
import { confirm as confirmDialog } from '../components/modal.js';
import { toastSuccess, toastError, toastInfo } from '../components/toast.js';
import { conceptContents, conceptSummary } from '../concept-model.js';
import { TRASH_KINDS, RETENTION_OPTIONS, trashList, kindCounts, daysLeft, batchOf, originOf, nameOf, groupBatches } from '../trash-model.js';
import { gregorian, hijri } from '../dates.js';
import { count } from '../ar.js';
import { STATUS_LABEL } from '../lifecycle-model.js';
import { authOf, OWNER_REASON } from '../admin-model.js';
import { escapeText as esc, escapeAttr as attr, timeAgo } from '../utils.js';
import { norm } from '../plan-pick.js';
import { icon as svgIcon } from '../icons.js';
import { renderLibrary } from '../components/library-panel.js';
import { libraryEntries } from '../library-model.js';
import { askUndo, findWork, mayUndo, runOf } from '../components/work-merge-dialog.js';   /* v6_120 */

let q = '', kind = null;

/* v6.65: الرابط القديم #archive يُحوَّل إلى «الإدارة ← الأرشيف والمحذوفات» (app.js)؛ تبقى للاستدعاء المباشر */
export function renderArchive(root, store, router, params = {}) {
  root.innerHTML = `${hubTabsHtml(store)}<div class="ar-host"></div>`;
  renderArchivePanel(root.querySelector('.ar-host'), store, router, { sub: params.sub || (params.tab === 'trash' ? 'trash' : 'archived') });
}

/* v6.65: محتوى الأرشيف داخل تبويب «الأرشيف والمحذوفات» في مركز الإدارة. params.sub = archived|trash */
export function renderArchivePanel(root, store, router, params = {}, auth = store.auth) {
  /* v6.64: «المؤرشف» هو التبويب الافتراضي */
  /* N4: «الوارد من MI» انتقل إلى قسم «الورش» (#workshops?sub=mi)؛ الرابط القديم يُحوَّل في route-redirects.js */
  const tab = params.sub === 'trash' ? 'trash' : params.sub === 'library' ? 'library' : 'archived';
  const canWrite = store.canWrite && !store.isProposer;
  const archivedN = store.archived().length, trashN = store.trash().length, libN = libraryEntries(store.full || {}).length;
  const scope = {};
  for (const k of ['c', 'council', 'pf', 'brand', 'entity']) if (params[k]) scope[k] = params[k];
  const go = (p) => router.navigate('admin', { tab: 'archive', ...scope, sub: tab, ...p });

  root.innerHTML = `
    <p class="tk-sub ar-lead">ما أرشفته محفوظ كاملاً حتى تستعيده. وما حذفته يبقى في المحذوفات ${store.trashEnabled ? `${count(store.retentionDays, 'day')} (والمحافظ والمجالس ${count(store.retentionOf('portfolios'), 'day')})` : ''} ثم يُحذف نهائياً.</p>
    <div class="it-tabs ar-tabs" role="tablist">
      <button class="it-tab${tab === 'archived' ? ' on' : ''}" role="tab" aria-selected="${tab === 'archived'}" data-tab="archived">🗄 المؤرشف <i class="hub-n tnum">${archivedN}</i></button>
      <button class="it-tab${tab === 'library' ? ' on' : ''}" role="tab" aria-selected="${tab === 'library'}" data-tab="library">📚 مكتبة الأرشيف <i class="hub-n tnum">${libN}</i></button>
      <button class="it-tab${tab === 'trash' ? ' on' : ''}" role="tab" aria-selected="${tab === 'trash'}" data-tab="trash">🗑 المحذوفات <i class="hub-n tnum">${trashN}</i></button>
    </div>
    <div class="ar-panel"></div>`;

  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { q = ''; kind = null; router.navigate('admin', { tab: 'archive', ...scope, sub: b.dataset.tab }); }));
  const panel = root.querySelector('.ar-panel');
  const again = () => renderArchivePanel(root, store, router, { ...params, sub: tab }, auth);
  if (tab === 'library') renderLibrary(panel, store, router, params, scope);
  else if (tab === 'trash') trashPanel(panel, store, canWrite, again, go);
  else archivedPanel(panel, store, canWrite, again);
}

/* ─── المؤرشف (v6.64: كل الأنواع، مجمّعة بالنوع) ─── */
const ARCH_ORDER = ['councils', 'portfolios', 'concepts', 'products', 'initiatives', 'projects', 'brands', 'formations'];
const KIND_OF_TB = { councils: 'council', portfolios: 'portfolio', concepts: 'line', products: 'work', initiatives: 'work', projects: 'work', brands: 'brand', formations: 'formation' };
const dateOf = (d) => d ? `${gregorian(d)} (${hijri(d)})` : '';
const WORKS = new Set(['products', 'initiatives', 'projects']);
/* v6_120: «وُحّد في …». والبراند يعود مع عمله، فلا زر عليه */
function unifiedName(full, r) {
  const brand = r._tb === 'brands', to = brand ? (full.brands || []).find(b => String(b.id) === String(r.unified_into)) : findWork(full, r.unified_into)?.row;
  return `${to ? `وُحّد في «${esc(nm(to.name || to.name_ar || ''))}»` : 'وُحّد في سجل آخر'}${brand ? '، ويعود مع التراجع عن توحيد عمله' : ''}`;
}
function archivedPanel(panel, store, canWrite, again) {
  /* حذف المجلس والمحفظة للمالك وحده؛ غير المالك يرى السبب بدل فراغ صامت */
  const isOwner = authOf(store).owner;
  const all = store.archived();
  const nq = norm(q);
  const list = nq ? all.filter(r => norm(nameOf(r)).includes(nq)) : all;
  const icon = { product: svgIcon('archive'), initiative: svgIcon('growth'), project: svgIcon('org') };
  const what = (r) => {
    if (r._tb === 'concepts') return conceptSummary(conceptContents(store.full, r.id));
    if (r._tb === 'portfolios') return count((store.full.concepts || []).filter(c => String(c.portfolio_id) === String(r.id) && !c.deleted_at && !c.is_default_line).length, 'line');
    if (r._tb === 'councils') return count((store.full.portfolios || []).filter(p => p.council_id === r.id && !p.deleted_at).length, 'portfolio');
    return '';
  };
  const groups = ARCH_ORDER.map(tb => ({ tb, rows: list.filter(r => r._tb === tb) })).filter(g => g.rows.length);
  const batchN = (r) => r.archived_batch ? all.filter(x => x.archived_batch === r.archived_batch).length - 1 : 0;
  panel.innerHTML = `
    ${!store.lifecycleEnabled ? '<div class="tk-setup">لأرشفة المحافظ والمجالس والأعمال طبّق ترحيل <code>supabase/migrations/v6_64_lifecycle_archive.sql</code> ثم أعد التحميل.</div>' : ''}
    ${all.length > 4 ? searchHtml('ابحث في المؤرشف') : ''}
    ${!all.length ? `<div class="tk-empty">لا شيء مؤرشف. أرشِف أي محفظة أو خط أو عمل من ورقة إجراءاته (⚙)، فيغيب عن الصفحات ويظهر هنا.</div>`
      : !list.length ? '<div class="tk-empty">لا شيء مؤرشف بهذا الاسم.</div>'
      : groups.map(g => `<section class="ar-group" data-group="${attr(g.tb)}">
        <h3 class="ar-group-h">${TRASH_KINDS[g.tb]?.icon || ''} ${esc(TRASH_KINDS[g.tb]?.group || g.tb)} <i class="hub-n tnum">${g.rows.length}</i></h3>
        <div class="ar-list">${g.rows.map(r => {
          const ct = r._tb === 'concepts' ? conceptContents(store.full, r.id) : null;
          const from = originOf(store.full, r);
          const mates = batchN(r), uni = r.unified_into ? unifiedName(store.full, r) : '';
          return `<article class="ar-card" data-arch="${attr(r._tb + ':' + r.id)}">
          <div class="ar-main">
            <h4 class="ar-name">${TRASH_KINDS[r._tb]?.icon || ''} ${esc(nameOf(r))} <span class="badge-archived">${STATUS_LABEL.archived}</span></h4>
            <p class="ar-meta">${from ? `${esc(from)} · ` : ''}أُرشف ${esc(timeAgo(r.archived_at))}${r.archived_at ? ` · ${esc(dateOf(r.archived_at))}` : ''}${r.archived_by ? ` · ${esc(r.archived_by)}` : ''}${mates && !uni ? ` · <b>أُرشف معه ${count(mates, 'item')}</b>` : ''}</p>
            ${uni ? `<p class="ar-uni">${uni}</p>` : ''}
            ${what(r) ? `<p class="ar-sum">${esc(what(r))}</p>` : ''}
            ${ct?.items.length ? `<ul class="pf-del-list">${ct.items.slice(0, 8).map(i => `<li>${icon[i._kind]} ${esc(nm(i.name))}</li>`).join('')}${ct.items.length > 8 ? `<li class="more">و${ct.items.length - 8} غيرها</li>` : ''}</ul>` : ''}
          </div>
          ${uni ? `<div class="ar-acts">${WORKS.has(r._tb) ? `<a class="btn sm" href="#item?id=${attr(encodeURIComponent(r.id))}&old=1">اعرض القديم</a>` : ''}
            ${WORKS.has(r._tb) && mayUndo(store) ? `<button class="btn sm" type="button" data-mut data-ar="unify-undo" data-k="${attr(r._tb + ':' + r.id)}">تراجع عن التوحيد</button>` : ''}</div>`
          : canWrite ? `<div class="ar-acts">
            <button class="btn primary sm" type="button" data-ar="restore" data-k="${attr(r._tb + ':' + r.id)}">↺ استعادة${mates ? ` (${mates + 1})` : ''}</button>
            ${r._tb === 'concepts' || r._tb === 'products' || r._tb === 'initiatives' || r._tb === 'projects' || r._tb === 'brands' || r._tb === 'formations'
              || isOwner ? `<button class="btn ghost danger sm" type="button" data-ar="delete" data-k="${attr(r._tb + ':' + r.id)}">🗑 حذف…</button>`
              : `<small class="ar-owner-note" title="${attr(OWNER_REASON)}">الحذف ${esc(OWNER_REASON)}</small>`}
          </div>` : ''}
        </article>`;
        }).join('')}</div></section>`).join('')}`;
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ar]');
    const r = b && all.find(x => x._tb + ':' + x.id === b.dataset.k);
    if (!r) return;
    const kind = KIND_OF_TB[r._tb];
    if (b.dataset.ar === 'unify-undo') askUndo(store, { from: r.id, run: runOf(r.id)?.run, name: nameOf(r) }, again);
    else if (b.dataset.ar === 'restore') {
      b.disabled = true;
      confirmImpact({ store, kind, ids: [r.id], action: 'restore', onDone: again })
        .catch(err => { b.disabled = false; toastError('فشل الاستعادة: ' + (err?.message || err)); });
    } else confirmImpact({ store, kind, ids: [r.id], action: 'delete', onDone: again })
      .catch(err => toastError('فشل: ' + (err?.message || err)));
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
  /* v6.64: مدة الاحتفاظ بحسب الجدول (90 للمحافظ والمجالس) */
  const ret = (t) => store.retentionOf ? store.retentionOf(t._tb) : days;
  const soon = trash.filter(t => daysLeft(t, ret(t)) <= 3).length;

  panel.innerHTML = `
    <div class="tr-bar">
      <div class="tr-info">
        <b class="tnum">${trash.length}</b> ${trash.length === 1 ? 'عنصر محذوف' : 'عناصر محذوفة'}
        ${soon ? `<span class="tr-soon">⏳ ${soon} ${soon === 1 ? 'يُحذف' : 'تُحذف'} نهائياً خلال 3 أيام</span>` : ''}
      </div>
      <div class="tr-ctl">
        <label class="tr-ret">الاحتفاظ
          <select data-ret ${canWrite ? '' : 'disabled'} aria-label="مدة الاحتفاظ بالمحذوفات">
            ${RETENTION_OPTIONS.map(d => `<option value="${d}"${d === days ? ' selected' : ''}>${esc(count(d, 'day'))}</option>`).join('')}
          </select></label>
        ${canWrite && isOwner && trash.length ? '<button class="btn ghost danger sm" type="button" data-tr="empty" data-needs-online="purge">إفراغ المحذوفات…</button>' : ''}
      </div>
    </div>
    ${kinds.length > 1 ? `<div class="tr-kinds" role="group" aria-label="تصفية بالنوع">
      <button type="button" class="tr-kind${!kind ? ' on' : ''}" data-kind="">الكل <i class="tnum">${trash.length}</i></button>
      ${kinds.map(k => `<button type="button" class="tr-kind${kind === k ? ' on' : ''}" data-kind="${k}">${TRASH_KINDS[k].icon} ${TRASH_KINDS[k].group} <i class="tnum">${counts[k]}</i></button>`).join('')}
    </div>` : ''}
    ${trash.length > 6 ? searchHtml('ابحث في المحذوفات') : ''}
    ${!trash.length ? `<div class="tk-empty">المحذوفات فارغة. كل ما تحذفه من المحافظ والمفاهيم والعناصر والبراندات والورشة يأتي هنا ${count(days, 'day')} قبل حذفه نهائياً، فتستطيع استعادته.</div>`
      : !list.length ? '<div class="tk-empty">لا محذوف بهذا الاسم.</div>'
      : `<div class="tr-list">${(kind || q ? list.map(t => ({ lead: t, mates: [] })) : groupBatches(list)).map(({ lead: t, mates: grouped }) => {
        const k = TRASH_KINDS[t._tb] || { icon: '•', label: '' };
        const left = daysLeft(t, ret(t));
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
          <div class="tr-left" title="يُحذف نهائياً بعد ${attr(count(left, 'day'))}">
            <span class="tr-days tnum">${left ? count(left, 'day') : 'اليوم'}</span>
            <span class="tr-meter"><i style="width:${Math.round(100 * left / ret(t))}%"></i></span>
          </div>
          ${canWrite ? `<div class="tr-acts">
            <button class="btn primary sm" type="button" data-tr="restore" data-k="${attr(t._tb + ':' + t.id)}">↺ استعادة${mates ? ` (${mates + 1})` : ''}</button>
            ${isOwner ? `<button class="btn ghost danger sm" type="button" data-tr="purge" data-needs-online="purge" data-k="${attr(t._tb + ':' + t.id)}" aria-label="حذف «${attr(nameOf(t))}» نهائياً">حذف نهائي</button>` : ''}
          </div>` : ''}
        </article>`;
      }).join('')}</div>`}`;

  const find = (key) => trash.find(t => t._tb + ':' + t.id === key);
  panel.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind || null; again(); }));
  panel.querySelector('[data-ret]')?.addEventListener('change', async (e) => {
    try { await store.setRetention(e.target.value); toastSuccess(`تُحفظ المحذوفات ${count(store.retentionDays, 'day')}`); again(); }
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
