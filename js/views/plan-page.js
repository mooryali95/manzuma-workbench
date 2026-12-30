/**
 * views/plan-page.js (Q3 «الخطة صفحة واحدة»)
 * #roadmap?pv=year|board|gantt — صفحة «الخطة» الواحدة: ترويسة ثابتة (components/plan-head.js) ثم العرض:
 *   السنة: المحافظ الثلاث ومسار المنتجات والطاقة (plan-deck)، وشرائحها ys=formation (التأسيس والتنفيذ)
 *          وys=annual (الخطط والمستهدفات المشتركة).
 *   اللوحة: لوحة المجلس كما هي (council-board) بفلاترها bl/bk/bs/bh/bq/qt وطباعتها وCSV والاعتماد.
 *   الجانت: الخطة الشاملة (roadmap).
 *   البطاقات: من يحدّث ماذا، وما ينتظر تأكيد المكتب (plan-cards، v6_118).
 * كل عرض يرسم في جسم الصفحة ويعيد رسم نفسه فيه؛ الترويسة لا تتكرر في الطباعة.
 */
import { planHeadModel, planHeadHtml, bindPlanHead } from '../components/plan-head.js';
import { isLeadView } from '../components/hub-tabs.js';   /* R2 */
import { observeLeadReadOnly } from '../components/lead-page.js';
import { viewAccess, unfilteredNote } from '../components/cockpit.js';
import { levelTally } from '../health-model.js';
import { resolveLevel, TOP } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { leadTallyLine } from '../exec-summary-model.js';
import { escapeText as esc } from '../utils.js';

/* tx (المستهدفات الموسّعة) حالٌ للترويسة يبدّلها النقر بلا إعادة رسم؛ فالرابط الحي مرجعه لا params المرسومة */
export const liveTx = () => { try { return new URLSearchParams(location.hash.split('?')[1] || '').get('tx') === '1'; } catch { return false; } };
export const withLiveTx = (p = {}) => { const o = { ...p }; if (liveTx()) o.tx = '1'; else delete o.tx; return o; };
/* موجّه للأجسام المضمّنة: كل تنقّل يحمل tx الحي (والكتابة على currentRoute تمر إلى الأصل) */
const txRouter = (router) => new Proxy(router, { get(t, k) { return k === 'navigate' ? (v, p) => t.navigate(v, withLiveTx(p)) : Reflect.get(t, k); } });

/* R2: ملخص «القيادة» أعلى الخطة: عدّاد المستوى الواحد (levelTally) بلا أدوات */
function leadPlanSummary(store, params) {
  let level = TOP;
  try { if (store.orgsEnabled) level = resolveLevel('roadmap', effectiveParams(params), store.full); } catch { level = TOP; }
  const t = levelTally(store, { level, access: viewAccess(store) });
  return `<section class="lead-plan" data-lead-summary data-one-works="${t.n}" data-one-late="${t.late}">
    <p class="lead-summary">${esc(leadTallyLine(t))}</p>
    <p class="it-muted">القيادة للقراءة والاعتماد؛ التحرير والإضافة في «التشغيل».</p>
  </section>`;
}

let planObserver = null;
export function renderPlanPage(root, store, router, params = {}, opts = {}) {
  const m = planHeadModel(store, params);
  const lead = isLeadView(opts), held = root.querySelector('[data-pu-body]')?.offsetHeight || 0;   /* إعادة الرسم لا تقفز: الجسم الكسول يحفظ ارتفاعه حتى يُرسم */
  root.innerHTML = `<div class="pu${lead ? ' lead-page' : ''}" data-pu="${m.pv}"${m.ys ? ` data-pu-ys="${m.ys}"` : ''}${lead ? ' data-lead-page="plan"' : ''}>
    ${planHeadHtml(m)}
    ${lead ? leadPlanSummary(store, params) : ''}
    ${unfilteredNote('فلتر الشريط العلوي يصفّي أرقام الملخص وحدها؛ وصفوف الخطة أدناه تُصفّى من فلاتر الصفحة.')}
    <div class="pu-body" data-pu-body></div>
  </div>`;
  bindPlanHead(root, router);
  const body = root.querySelector('[data-pu-body]'); if (held) body.style.minHeight = held + 'px';
  if (planObserver) { planObserver.disconnect(); planObserver = null; }   /* R2: رسم جديد يفصل مراقب الرسم السابق */
  if (lead) planObserver = observeLeadReadOnly(body);   /* R2: أجسام الخطة بلا أدوات تشغيل في «القيادة» */
  /* الأجسام كسولة: «السنة» لا تحمّل الجانت ولا اللوحة. تُرسم إن بقيت الصفحة نفسها معروضة */
  const draw = (load, fn, ...extra) => load().then(mod => { if (body.isConnected) { mod[fn](body, store, txRouter(router), params, ...extra); body.style.minHeight = ''; } });
  const mo = { mode: lead ? 'lead' : 'ops' };
  if (m.pv === 'board') return draw(() => import('./council-board.js'), 'renderCouncilBoard');
  if (m.pv === 'cards') return draw(() => import('./plan-cards.js'), 'renderPlanCards', mo);
  if (m.pv === 'gantt') return draw(() => import('./roadmap.js'), 'renderRoadmap');
  if (m.ys === 'formation') return draw(() => import('./foundation.js'), 'renderFoundation', mo);
  if (m.ys === 'annual') return draw(() => import('./annual.js'), 'renderAnnual', mo);
  return draw(() => import('./plan-deck.js'), 'renderPlanDeck', { embedded: true, ...mo });
}
