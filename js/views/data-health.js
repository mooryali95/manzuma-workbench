/**
 * views/data-health.js  (v6.61)
 * «صحة البيانات» للمالك: تشخيص فقط بلا أفعال مدمّرة في هذه المرحلة.
 */
import { dataHealth, duplicateAdvice, fixesFor } from '../data-health-model.js';
import { INTEGRITY_LABEL } from '../governance-model.js';
import { count } from '../ar.js';
import { dualDate } from '../dates.js';
import { councilTarget } from '../nav-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const hrefOf = (store, id) => {
  const [v, p] = councilTarget(store, id);
  const qs = new URLSearchParams(p).toString();
  return '#' + v + (qs ? '?' + qs : '');
};

/* v6.65: الرابط القديم #data-health يُحوَّل إلى «الإدارة ← البيانات»؛ تبقى للاستدعاء المباشر */
export function renderDataHealth(root, store, router) {
  root.innerHTML = '<div class="dh-host"></div>';
  renderDataHealthPanel(root.querySelector('.dh-host'), store, router, { fixes: false });
}

/* v6.65: لوحة صحة البيانات داخل تبويب «البيانات»؛ fixes=true (المالك) تضيف أزرار الإصلاح لكل ملاحظة */
export function renderDataHealthPanel(root, store, router = null, { fixes = false } = {}) {
  const h = dataHealth(store);
  const fixBtns = (type, kind, id) => !fixes ? '' : fixesFor({ type, kind, id }).map(f =>
    ` <button type="button" class="btn sm ghost dh-fix" data-fix="${attr(f.id)}" data-kind="${attr(kind)}" data-id="${attr(id)}">${esc(f.label)}</button>`).join('');
  const link = (id, name) => `<a href="${attr(hrefOf(store, id))}">${esc(name || id)}</a>`;
  const when = (d) => d ? dualDate(d) : 'تاريخ غير معروف';
  const section = (title, n, body, advice) => `<section class="card dh-sec">
    <h3>${esc(title)} <span class="tnum">(${n})</span></h3>
    ${advice ? `<p class="muted">${esc(advice)}</p>` : ''}
    ${n ? body : '<p class="muted">لا شيء هنا — سليم.</p>'}
  </section>`;
  const nameRow = (type) => (x) => `<li>${x.kind === 'council' ? 'مجلس' : 'محفظة'}: ${x.kind === 'council' ? link(x.id, x.name) : `<a href="#portfolio?pf=${attr(encodeURIComponent(x.id))}">${esc(x.name)}</a>`}${fixBtns(type, x.kind, x.id)}</li>`;

  root.innerHTML = `<section class="dh-head"><h3 class="tk-h">صحة البيانات</h3>
      <p class="muted">${fixes ? 'كل إصلاح يمر بمعاينة الأثر أو منتقي الدمج، ويُتراجع عنه.' : 'تشخيص للقراءة فقط: الإصلاح للمالك.'}</p></section>
    ${section('مجالس مكررة', h.duplicateCouncils.length, `<ul>${h.duplicateCouncils.map(g => `<li><b>${esc(duplicateAdvice(g))}</b><ul>${g.members.map(m =>
      `<li>${link(m.id, m.name)} — ${esc(count(m.portfolios, 'portfolio'))} — أُنشئ ${esc(when(m.created_at))}${fixBtns('duplicate', 'council', m.id)}</li>`).join('')}</ul></li>`).join('')}</ul>`,
      'الأسماء تُقارن بعد حذف المسافات والتطويل والتشكيل وتوحيد الألف والياء والتاء المربوطة.')}
    ${section('أسماء بحروف متباعدة', h.spacedNames.length, `<ul>${h.spacedNames.map(nameRow('spaced')).join('')}</ul>`, 'صحّح الاسم بحروف متصلة؛ غالباً له نظير مكرر.')}
    ${section('أسماء لاتينية', h.latinNames.length, `<ul>${h.latinNames.map(nameRow('latin')).join('')}</ul>`, 'أضف الاسم العربي، واجعل الإنجليزي بين قوسين.')}
    ${section('مجالس فارغة', h.emptyCouncils.length, `<ul>${h.emptyCouncils.map(m => `<li>${link(m.id, m.name)} — أُنشئ ${esc(when(m.created_at))}${fixBtns('empty', 'council', m.id)}</li>`).join('')}</ul>`, 'بلا محافظ: أرشفتها آمنة إن لم تكن قيد الإعداد.')}
    ${section('عناصر يتيمة', h.orphanItems.length, `<ul>${h.orphanItems.map(i => `<li><a href="#item?id=${attr(encodeURIComponent(i.id))}">${esc(i.name || i.id)}</a>${fixBtns('orphan', 'work', i.id)}</li>`).join('')}</ul>`, 'أبوها غير موجود: انقلها إلى مفهوم أو محفظة.')}
    ${h.contractedUnlinked ? section('متعاقد بلا ربط', h.contractedUnlinked.length, `<ul data-dh="ruya-unlinked">${h.contractedUnlinked.map(i => `<li><a href="#item?id=${attr(encodeURIComponent(i.id))}&tab=finance">${esc(i.name)}</a>${fixes ? ' <a class="btn sm ghost" href="#admin?tab=ruya">اربط</a>' : ''}</li>`).join('')}</ul>`,
      'أعمال متعاقدة أو في كيان له مالية، بلا ربط بمشروع في «رؤية» ولا قرار «بلا مالية».') : ''}
    ${h.decisionIssues ? section('سلامة سجل القرارات', h.decisionIssues.length, `<ul data-dh="decisions-integrity">${h.decisionIssues.map(x => `<li><b>${esc(INTEGRITY_LABEL[x.code] || x.code)}</b>: ${esc(x.text)} <code>${esc(x.id)}</code></li>`).join('')}</ul>`,
      'القرار لا يُحذف أبداً؛ التصحيح بقرار لاحق والإبطال بسبب. أي خلل هنا يستحق المراجعة في «السجل».') : ''}
    <section class="card dh-sec"><h3>مشاريع بلا خطة</h3><p>${esc(count(h.itemsWithoutPlan, 'project'))} بلا خطة مربوطة.</p></section>`;
  if (fixes && !root._dhWired) { root._dhWired = true; wireFixes(root, store, router); }
}

function wireFixes(root, store, router) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fix]');
    if (!b) return;
    const { fix, kind, id } = b.dataset;
    const again = () => renderDataHealthPanel(root, store, router, { fixes: true });
    if (fix === 'merge' || fix === 'archive') {
      const { confirmImpact } = await import('../components/impact-dialog.js');
      return confirmImpact({ store, router, kind, ids: [id], action: fix, onDone: again });
    }
    /* «انقل» و«صحّح الاسم»: ورقة الإجراءات (تعديل العمل يغيّر أباه، وتعديل الكائن يصحّح اسمه) */
    const { openObjectSheet } = await import('../components/object-sheet.js');
    openObjectSheet({ store, router, kind, id, anchor: b, onDone: again });
  });
}
