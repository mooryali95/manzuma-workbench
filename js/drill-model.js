/**
 * drill-model.js (R4 «التفصيل في درج جانبي»)
 * في «القيادة» لا ينتقل النقر على رقم كبير أو خلية أو بطاقة محفظة أو عمل إلى صفحة تشغيل، بل يفتح درجاً
 * جانبياً (يمين الشاشة في RTL، وورقة سفلية على 390px). حالة الدرج في الرابط (dr=…) فيعمل الرجوع والتقدم
 * وإعادة التحميل. نموذج نقي بلا DOM.
 *
 *  dr=n:late|risk|need        رقم كبير في المستوى (قائمته = pulseRows من قمرة القيادة، العدد = الصفوف)
 *  dr=cell:<نوع>|<مجلس>       خلية شبكة الكيان (cellWorks من entity-grid-model)
 *  dr=k:<نوع>                 بطاقة نوع المحافظ (تأسيس/نمو/رؤية) في المستوى
 *  dr=pf:<محفظة>              بطاقة محفظة
 *  dr=w:<عمل>                 عمل: تفاصيله وشريط رحلته
 */
import { resolveKind } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { latePhases } from './metrics.js';
import { healthBucket, WORK_KIND_LABEL } from './lenses-model.js';
import { pulseHref, PULSE_KEYS } from './cockpit-model.js';

const S = (v) => (v == null ? '' : String(v));
export const DR_TYPES = ['n', 'cell', 'k', 'pf', 'w'];
export const DR_TITLE = { late: 'الأعمال المتأخرة', risk: 'الأعمال المعرّضة للخطر', need: 'ما ينتظر قراري' };
const KIND_LABEL = { founding: 'تأسيس', growth: 'نمو', vision: 'رؤية' };

/* «n:late» ← { type:'n', a:'late', b:'' }؛ قيمة غير صالحة ← null */
export function parseDr(v) {
  const s = S(v);
  const i = s.indexOf(':');
  if (i < 1) return null;
  const type = s.slice(0, i), rest = s.slice(i + 1);
  if (!DR_TYPES.includes(type) || !rest) return null;
  const [a, b = ''] = rest.split('|');
  if (type === 'n' && !PULSE_KEYS.includes(a)) return null;
  if (type === 'cell' && (!a || !b)) return null;
  return { type, a, b };
}
export const drValue = (spec) => (spec ? `${spec.type}:${spec.a}${spec.b ? '|' + spec.b : ''}` : '');

/* الرابط نفسه بدرج مفتوح (value) أو مغلق (''): يحفظ ترتيب المعاملات الأخرى */
export function withDr(hash = '', value = '') {
  const [v, qs = ''] = S(hash).replace(/^#/, '').split('?');
  const q = new URLSearchParams(qs);
  if (value) q.set('dr', value); else q.delete('dr');
  const s = q.toString();
  return '#' + v + (s ? '?' + s : '');
}

/* وجهة «افتح في التشغيل»: صفحة التشغيل التي تعرض القائمة نفسها بالمستوى نفسه */
export function opsHref(spec, level = {}, { pfIds = [] } = {}) {
  const lv = { f_o: S(level?.orgId || ''), ...(level?.brandId ? { f_b: S(level.brandId) } : {}) };
  const q = (o) => new URLSearchParams(o).toString();
  if (!spec) return '#today';
  if (spec.type === 'n') return pulseHref(spec.a, level || {});
  if (spec.type === 'w') return '#item?id=' + encodeURIComponent(spec.a);
  if (spec.type === 'pf') return '#portfolio?pf=' + encodeURIComponent(spec.a);
  if (spec.type === 'cell') return '#board?' + q({ ...lv, f_c: spec.b, ...(pfIds.length ? { f_pf: pfIds.join(',') } : {}) });
  if (spec.type === 'k') return '#board?' + q({ ...lv, ...(pfIds.length ? { f_pf: pfIds.join(',') } : {}) });
  return '#today';
}

/* صف عمل موحّد (شكل صفوف «المنظورات» نفسه، فيُرسم بالمكوّن الواحد work-rows.js) */
export function workRow(full, raw, { table = '', healthOf = () => 'noplan', statusOf = () => 'active', today = '' } = {}) {
  const t = table || ['products', 'initiatives', 'projects'].find(x => (full?.[x] || []).some(r => S(r.id) === S(raw?.id))) || 'projects';
  const ph = (full?.project_phases || []).filter(p => !p.deleted_at && S(p.item_id) === S(raw.id));
  const starts = ph.map(p => S(p.start_date).slice(0, 10)).filter(Boolean).sort();
  const ends = ph.map(p => S(p.end_date).slice(0, 10)).filter(Boolean).sort();
  const health = healthOf(raw);
  return { id: S(raw.id), table: t, name: raw.name || raw.name_ar || '', kindLabel: raw.entity_type || WORK_KIND_LABEL[t],
    health, bucket: healthBucket(health), status: statusOf(raw, t), start: starts[0] || '', end: ends[ends.length - 1] || '',
    overdue: today ? latePhases(ph, today).length : 0, linked: false, home: '' };
}

/* نوع محفظة موطن العمل */
export function workKind(full, raw, portfolioKinds = []) {
  const h = resolveHome(raw, full);
  const pf = h.portfolioId != null ? (full?.portfolios || []).find(p => S(p.id) === S(h.portfolioId)) : null;
  if (!pf) return { kind: '', pfId: '' };
  const council = (full?.councils || []).find(c => S(c.id) === S(pf.council_id)) || null;
  return { kind: resolveKind('portfolio', pf, { kinds: portfolioKinds, council }), pfId: S(pf.id) };
}

/* أعمال المستوى المعدودة التي في نوع محفظة (بطاقة النوع) أو محفظة بعينها */
export function worksOfKind(full, works = [], kind = '', portfolioKinds = []) {
  return (works || []).filter(w => workKind(full, w, portfolioKinds).kind === S(kind));
}
export function worksOfPortfolio(full, works = [], pfId = '') {
  return (works || []).filter(w => S(resolveHome(w, full).portfolioId) === S(pfId));
}

/* عنوان الدرج */
export function drTitle(spec, { full = {}, grid = null } = {}) {
  if (!spec) return '';
  if (spec.type === 'n') return DR_TITLE[spec.a] || '';
  if (spec.type === 'k') return `محافظ ${KIND_LABEL[spec.a] || spec.a}`;
  if (spec.type === 'cell') {
    const col = grid?.cols?.find(c => c.id === spec.b);
    const cn = col?.name || (full?.councils || []).find(c => S(c.id) === spec.b)?.name_ar || '';
    return `${KIND_LABEL[spec.a] || spec.a} · ${cn}`;
  }
  if (spec.type === 'pf') { const p = (full?.portfolios || []).find(x => S(x.id) === spec.a); return p ? (p.name_ar || p.name || '') : 'محفظة'; }
  if (spec.type === 'w') {
    for (const t of ['products', 'initiatives', 'projects']) { const r = (full?.[t] || []).find(x => S(x.id) === spec.a); if (r) return r.name || r.name_ar || ''; }
    return 'عمل';
  }
  return '';
}
