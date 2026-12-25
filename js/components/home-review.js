import { homeReview } from '../structure-plan.js';
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText as esc } from '../utils.js';

export const reviewSection = store => `<section class="card og-card" data-home-review>
  <header class="og-head"><h3>مراجعة موطن الأعمال</h3>
  <button class="btn sm" type="button" data-review-homes>فحص الاتساق</button></header>
  <p class="it-muted">${store.full.features?.governance ? 'قارن جهة احتساب كل عمل بمجلس المفهوم واكشف الأعمال التي تحتاج مراجعة.' :
    'تتوفر المقارنة المحلية. تتطلب الدورات وربط الأشخاص تفعيل ترحيل 106، وتتطلب مقارنة سجل القاعدة ترحيل 107.'}</p>
  <div data-review-result role="status"></div></section>`;

const reasons = { override: 'محفظة العمل', product_override: 'محفظة المنتج الأم', concept: 'محفظة المفهوم',
  direct: 'ربط مباشر', product: 'المنتج الأم', inherited: 'العمل الأب', concept_council: 'مجلس المفهوم' };

export function bindReview(host, store) {
  const button = host.querySelector('[data-review-homes]');
  if (!button) return;
  button.onclick = async () => {
    const target = host.querySelector('[data-review-result]');
    button.disabled = true;
    target.textContent = 'جارٍ الفحص…';
    try {
      const history = store.full.features?.governance ? await store.adapter.homeHistory() : null;
      if (!target.isConnected) return;
      const report = homeReview(store.full, history);
      const name = id => esc(nm((store.councils || []).find(c => c.id === id)?.name_ar) || 'غير محدد');
      const group = (title, rows) => rows.length ? `<details><summary>${title} · ${rows.length}</summary>
        <ul>${rows.map(r => `<li><a href="#item?id=${encodeURIComponent(r.id)}">${esc(nm(r.name))}</a>
          <small>${name(r.previous)} ← ${name(r.current)} · ${reasons[r.source] || 'يحتاج مراجعة'}</small></li>`).join('')}</ul></details>` : '';
      target.innerHTML = `<p>${history ? 'تمت المقارنة مع سجل القاعدة' : 'مقارنة محلية فقط'} · ${report.matched} متطابقة مع مجلس المفهوم · ${report.mismatch.length + report.unresolved.length} للمراجعة</p>
        ${group('موطن غير محسوم', report.unresolved)}${group('فرق مع سجل القاعدة', report.mismatch)}${group('اختلاف عن مجلس المفهوم', report.changed)}`;
    } catch { target.textContent = 'تعذّر جلب سجل الموطن كاملاً. تحقق من تطبيق ترحيل 107 والاتصال قبل اعتماد النتائج.'; }
    finally { button.disabled = false; }
  };
}
