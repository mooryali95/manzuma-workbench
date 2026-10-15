/**
 * views/archive.js (v6.41)
 * 🗄 الأرشيف: المفاهيم المؤرشفة في المجلس الحالي، بمحتواها ومحفظتها وتاريخ أرشفتها.
 * الاستعادة تعيد المفهوم وما تحته إلى الصفحات كما كان؛ والحذف بتحذير يعرض ما فيه.
 */

import { hubTabsHtml } from '../components/hub-tabs.js';
import { unarchiveConcept, deleteConceptSafely } from '../components/concept-actions.js';
import { conceptContents, conceptSummary } from '../concept-model.js';
import { escapeText as esc, escapeAttr as attr, timeAgo } from '../utils.js';
import { norm } from '../plan-pick.js';

let q = '';

export function renderArchive(root, store, router) {
  const canWrite = store.canWrite && !store.isProposer;
  const all = store.archivedConcepts();
  const nq = norm(q);
  const list = nq ? all.filter(c => norm(c.name).includes(nq)) : all;
  const pfName = (id) => (store.full.portfolios || []).find(p => String(p.id) === String(id))?.name_ar || 'غير مصنف';
  const icon = { product: '📦', initiative: '🚀', project: '🏗' };

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="tk-hero">
      <div><h2 class="tk-h">🗄 الأرشيف</h2>
        <p class="tk-sub">المفاهيم المؤرشفة ومحتواها: غائبة عن الهيكل والمحافظ والخطة الشاملة، ومحفوظة كاملة. استعدها بضغطة.</p></div>
      <span class="bx-count tnum"><b>${all.length}</b> ${all.length === 1 ? 'مفهوم مؤرشف' : 'مفاهيم مؤرشفة'}</span>
    </section>
    ${!store.conceptArchiveEnabled ? '<div class="tk-setup">لتفعيل الأرشفة طبّق ترحيل <code>supabase/migrations/v6_41_brands_archive.sql</code> ثم أعد التحميل.</div>' : ''}
    ${all.length > 4 ? `<label class="sx-search bx-search"><span aria-hidden="true">🔍</span><input type="search" placeholder="ابحث في الأرشيف" value="${attr(q)}" aria-label="ابحث في الأرشيف"></label>` : ''}
    ${!all.length ? `<div class="tk-empty">الأرشيف فارغ. أرشِف مفهوماً من صفحته أو من قائمة ⋯ على بطاقته في «المحافظ»، فيظهر هنا.</div>`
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
            <button class="btn ghost danger sm" type="button" data-ar="delete" data-id="${attr(c.id)}">حذف…</button>
          </div>` : ''}
        </article>`;
      }).join('')}</div>`}`;

  root.querySelector('.ar-list')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ar]');
    if (!b) return;
    const c = all.find(x => String(x.id) === b.dataset.id);
    if (!c) return;
    const again = () => renderArchive(root, store, router);
    if (b.dataset.ar === 'restore') { b.disabled = true; unarchiveConcept(store, c, again); }
    else deleteConceptSafely(store, c, again);
  });
  const inp = root.querySelector('.bx-search input');
  let t;
  inp?.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { q = inp.value; const at = inp.selectionStart; renderArchive(root, store, router);
      const n = root.querySelector('.bx-search input'); n?.focus(); n?.setSelectionRange(at, at); }, 200);
  });
}
