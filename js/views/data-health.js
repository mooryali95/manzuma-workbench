/**
 * views/data-health.js  (v6.61)
 * «صحة البيانات» للمالك: تشخيص فقط بلا أفعال مدمّرة في هذه المرحلة.
 */
import { dataHealth, duplicateAdvice } from '../data-health-model.js';
import { count } from '../ar.js';
import { dualDate } from '../dates.js';
import { councilTarget } from '../nav-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const hrefOf = (store, id) => {
  const [v, p] = councilTarget(store, id);
  const qs = new URLSearchParams(p).toString();
  return '#' + v + (qs ? '?' + qs : '');
};

export function renderDataHealth(root, store) {
  const h = dataHealth(store);
  const link = (id, name) => `<a href="${attr(hrefOf(store, id))}">${esc(name || id)}</a>`;
  const when = (d) => d ? dualDate(d) : 'تاريخ غير معروف';
  const section = (title, n, body, advice) => `<section class="card dh-sec">
    <h3>${esc(title)} <span class="tnum">(${n})</span></h3>
    ${advice ? `<p class="muted">${esc(advice)}</p>` : ''}
    ${n ? body : '<p class="muted">لا شيء هنا — سليم.</p>'}
  </section>`;
  const nameRow = (x) => `<li>${x.kind === 'council' ? 'مجلس' : 'محفظة'}: ${x.kind === 'council' ? link(x.id, x.name) : `<a href="#portfolio?pf=${attr(encodeURIComponent(x.id))}">${esc(x.name)}</a>`}</li>`;

  root.innerHTML = `<section class="tk-hero"><div><h2 class="tk-h">صحة البيانات</h2>
      <p class="muted">تشخيص للقراءة فقط: لا يُحذف ولا يُدمج شيء من هنا.</p></div></section>
    ${section('مجالس مكررة', h.duplicateCouncils.length, `<ul>${h.duplicateCouncils.map(g => `<li><b>${esc(duplicateAdvice(g))}</b><ul>${g.members.map(m =>
      `<li>${link(m.id, m.name)} — ${esc(count(m.portfolios, 'portfolio'))} — أُنشئ ${esc(when(m.created_at))}</li>`).join('')}</ul></li>`).join('')}</ul>`,
      'الأسماء تُقارن بعد حذف المسافات والتطويل والتشكيل وتوحيد الألف والياء والتاء المربوطة.')}
    ${section('أسماء بحروف متباعدة', h.spacedNames.length, `<ul>${h.spacedNames.map(nameRow).join('')}</ul>`, 'صحّح الاسم بحروف متصلة؛ غالباً له نظير مكرر.')}
    ${section('أسماء لاتينية', h.latinNames.length, `<ul>${h.latinNames.map(nameRow).join('')}</ul>`, 'أضف الاسم العربي، واجعل الإنجليزي بين قوسين.')}
    ${section('مجالس فارغة', h.emptyCouncils.length, `<ul>${h.emptyCouncils.map(m => `<li>${link(m.id, m.name)} — أُنشئ ${esc(when(m.created_at))}</li>`).join('')}</ul>`, 'بلا محافظ: أرشفتها آمنة إن لم تكن قيد الإعداد.')}
    ${section('عناصر يتيمة', h.orphanItems.length, `<ul>${h.orphanItems.map(i => `<li><a href="#item?id=${attr(encodeURIComponent(i.id))}">${esc(i.name || i.id)}</a></li>`).join('')}</ul>`, 'أبوها غير موجود: انقلها إلى مفهوم أو محفظة.')}
    <section class="card dh-sec"><h3>مشاريع بلا خطة</h3><p>${esc(count(h.itemsWithoutPlan, 'project'))} بلا خطة مربوطة.</p></section>`;
}
