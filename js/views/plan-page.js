/**
 * views/plan-page.js (Q3 «الخطة صفحة واحدة»)
 * #roadmap?pv=year|board|gantt — صفحة «الخطة» الواحدة: ترويسة ثابتة (components/plan-head.js) ثم العرض:
 *   السنة: المحافظ الثلاث ومسار المنتجات والطاقة (plan-deck)، وشرائحها ys=formation (التأسيس والتنفيذ)
 *          وys=annual (الخطط والمستهدفات المشتركة).
 *   اللوحة: لوحة المجلس كما هي (council-board) بفلاترها bl/bk/bs/bh/bq/qt وطباعتها وCSV والاعتماد.
 *   الجانت: الخطة الشاملة (roadmap).
 * كل عرض يرسم في جسم الصفحة ويعيد رسم نفسه فيه؛ الترويسة لا تتكرر في الطباعة.
 */
import { planHeadModel, planHeadHtml, bindPlanHead } from '../components/plan-head.js';

/* tx (المستهدفات الموسّعة) حالٌ للترويسة يبدّلها النقر بلا إعادة رسم؛ فالرابط الحي مرجعه لا params المرسومة */
export const liveTx = () => { try { return new URLSearchParams(location.hash.split('?')[1] || '').get('tx') === '1'; } catch { return false; } };
export const withLiveTx = (p = {}) => { const o = { ...p }; if (liveTx()) o.tx = '1'; else delete o.tx; return o; };
/* موجّه للأجسام المضمّنة: كل تنقّل يحمل tx الحي (والكتابة على currentRoute تمر إلى الأصل) */
const txRouter = (router) => new Proxy(router, { get(t, k) { return k === 'navigate' ? (v, p) => t.navigate(v, withLiveTx(p)) : Reflect.get(t, k); } });

export function renderPlanPage(root, store, router, params = {}) {
  const m = planHeadModel(store, params);
  root.innerHTML = `<div class="pu" data-pu="${m.pv}"${m.ys ? ` data-pu-ys="${m.ys}"` : ''}>
    ${planHeadHtml(m)}
    <div class="pu-body" data-pu-body></div>
  </div>`;
  bindPlanHead(root, router);
  const body = root.querySelector('[data-pu-body]');
  /* الأجسام كسولة: «السنة» لا تحمّل الجانت ولا اللوحة. تُرسم إن بقيت الصفحة نفسها معروضة */
  const draw = (load, fn, ...extra) => load().then(mod => { if (body.isConnected) mod[fn](body, store, txRouter(router), params, ...extra); });
  if (m.pv === 'board') return draw(() => import('./council-board.js'), 'renderCouncilBoard');
  if (m.pv === 'gantt') return draw(() => import('./roadmap.js'), 'renderRoadmap');
  if (m.ys === 'formation') return draw(() => import('./foundation.js'), 'renderFoundation');
  if (m.ys === 'annual') return draw(() => import('./annual.js'), 'renderAnnual');
  return draw(() => import('./plan-deck.js'), 'renderPlanDeck', { embedded: true });
}
