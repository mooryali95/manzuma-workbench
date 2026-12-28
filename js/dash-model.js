/**
 * dash-model.js  (Lane H، بند X1 في خارطة الطريق)
 * «لوحة المؤشرات» أعلى صفحة «اليوم»: دوال نقية بلا DOM (tests/dash-parity.test.mjs).
 * لا منطق جديد: كل رقم يُحسب بالمسند نفسه الذي تعرضه الصفحة المفلترة التي يفتحها رابطه:
 *  • المتأخر والمعرّض للخطر ← قائمة أعمال الملخص (#structure?fh=…) عبر healthWorks: أعمال المستوى المعدودة بالحكم الواحد.
 *  • القرارات المعلّقة ← تعريف kpi-model (قرار منتظر على عمل حي + خطة السنة بانتظار الاعتماد)، وقائمتها المدار أو لوحة الخطة.
 *  • الخطر الأحمر وبلا معالجة ← سجل المخاطر (#risks?rf=…) عبر riskRegister.
 * النطاق من parseScoped (الكيان، المجلس، المحفظة، البراند، الجهة). بلا أي مبالغ.
 */

import { matchItem, rawMatcher, serializeFilters } from './filters.js';
import { riskRegister } from './exec-model.js';
import { riyadhToday } from './dates.js';
import { isRedOpen, needsMitigation } from './finance-model.js';
import { WEEK_MS, countWas, wasRed, wasNomit, wasDecisionPending, dashTrend, countHealthWas } from './trend-model.js';   /* X3 */
import { worksAtLevel, verdictOf, rejudged } from './health-model.js';   /* L1: الحكم الموحّد */
import { isPendingDecision } from './kpi-model.js';
import { HEALTH_LIST } from './cockpit-model.js';
import { ctxHref } from './context-model.js';
import { seesPortfolios } from './visible-works.js';

const SCOPE = ['o', 'c', 'pf', 'b', 'e'];
export const DASH_OPEN_KEY = 'mi_dash_open';

/* نطاق فقط (بلا نوع ولا حالة ولا بحث)، مع إبقاء علم المجالس المشتقة من الكيان */
export function scopeOnly(f) {
  const s = { o: [], c: [], pf: [], b: [], e: [], k: [], s: [], q: '' };
  for (const k of SCOPE) s[k] = [...(f?.[k] || [])].map(String);
  if (f?._cFromO) Object.defineProperty(s, '_cFromO', { value: true, enumerable: false, configurable: true });
  return s;
}

/* معاملات الرابط للنطاق؛ نطاق فارغ يُكتب صريحاً (f_c=) فتعني الصفحة الهدف «الكل» لا نطاقاً محفوظاً آخر */
export function scopeParams(f) {
  const p = serializeFilters(scopeOnly(f));
  if (!SCOPE.some(k => ('f_' + k) in p)) p.f_c = '';
  return p;
}
const href = (view, f, extra = {}) => '#' + view + '?' + new URLSearchParams({ ...scopeParams(f), ...extra }).toString();

/* عُقد الأعمال المطابقة للنطاق — المسند نفسه لصفوف المصفوفة (views/matrix.js) */
export function itemsInScope(store, f, today = riyadhToday(), extra = () => true) {
  const H = store?.hierarchy;
  if (!H) return [];
  const on = !!f && (SCOPE.some(k => f[k]?.length) || f.k?.length || f.s?.length || f.q);
  return H.list.filter(n => n.level === 'item' && extra(n) && (!on || matchItem(store, H, n, f, today)));
}

/* P1a: ما هو أضيق من المستوى (مجلس صريح، محفظة، جهة، أو أكثر من كيان أو براند) ← مسند على الصف الخام، أو null */
export function narrowMatcher(store, f) {
  const s = scopeOnly(f);
  return rawMatcher(store, { ...s, o: s.o.length > 1 ? s.o : [], c: f?._cFromO ? [] : s.c, b: s.b.length > 1 ? s.b : [] });
}
/* أعمال النطاق المعدودة (health-model.worksAtLevel: حيّ غير منجز، وبمرشّح السياق النشط) */
export function healthWorks(store, f, { access = null } = {}) {
  const one = (a) => (a?.length === 1 ? String(a[0]) : null);
  const narrow = narrowMatcher(store, f);
  const rows = worksAtLevel(store, { orgId: one(f?.o), brandId: one(f?.b) }, access);
  return narrow ? rows.filter(narrow) : rows;
}
/* رابط قائمة رقم الصحة: قائمة الملخص نفسها بالنطاق نفسه */
export const healthListHref = (verdict, f) => ctxHref('#structure?' + new URLSearchParams({ fh: HEALTH_LIST[verdict] || 'late', f_o: '', ...scopeParams(f) }).toString());

/* خانات اللوحة: { key, n, label, tone, href }؛ plans: خطة السنة بانتظار الاعتماد (kpi.decisionParts.plans) ورابطها */
export function dashTiles(store, f, { today = riyadhToday(), now = Date.now(), access = null, plans = 0, planHref = '' } = {}) {
  const sc = scopeOnly(f);
  const works = healthWorks(store, sc, { access });
  const nOf = (v) => works.filter(w => verdictOf(store, w, today) === v).length;
  const dec = works.filter(isPendingDecision).length, pl = narrowMatcher(store, sc) ? 0 : Number(plans) || 0;
  /* P1a: بلا «المحافظ» لا أعمال مرئية ولا صفحة تفتحها الخانات (القائمة وسجل المخاطر محجوبان): لا «0» ولا رابط ميت */
  if (!seesPortfolios(access)) return [];
  const tiles = [
    { key: 'late', n: nOf('late'), label: 'متأخر', tone: 'bad', href: healthListHref('late', sc) },
    { key: 'at_risk', n: nOf('at_risk'), label: 'معرّض للخطر', tone: 'warn', href: healthListHref('at_risk', sc) },
    { key: 'decisions', n: dec + pl, label: 'قرارات معلّقة', tone: 'decision', href: !dec && pl && planHref ? planHref : ctxHref(href('orbit', sc)) }
  ];
  if (store?.risksEnabled && Array.isArray(store?.full?.risks)) {
    const R = riskRegister(store, sc, { today });
    tiles.push({ key: 'red', n: R.counts.red, label: 'مخاطر حمراء مفتوحة', tone: 'bad', href: href('risks', sc, { rf: 'red' }) });
    tiles.push({ key: 'nomit', n: R.counts.nomit, label: 'حمراء بلا معالجة', tone: 'bad', href: href('risks', sc, { rf: 'nomit' }) });
  }
  const prev = prevCounts(store, sc, tiles, now, today, works, dec);
  for (const t of tiles) t.trend = dashTrend(t.key, t.n, prev[t.key] ?? null);
  return tiles;
}

/* X3: القيمة قبل أسبوع لكل خانة يمكن اشتقاقها بأمانة من صفوف المخزن (trend-model.js)؛ غيرها null فلا سهم.
   حارس: إن لم يطابق عدُّ «الآن» من الصفوف نفسها رقمَ الخانة فالعالمان مختلفان ← null */
function prevCounts(store, sc, tiles, now, today, works, dec) {
  const w = now - WEEK_MS;
  const out = {};
  const n = (k) => tiles.find(t => t.key === k)?.n;
  const items = itemsInScope(store, sc, today).map(x => x.raw).filter(Boolean);
  const pendNow = items.filter(r => String(r.orbit_decision || '').trim()).length;
  out.decisions = pendNow === dec && n('decisions') === dec ? countWas(items, wasDecisionPending, w) : null;
  /* v6.105 (م7): «متأخر» و«معرّض للخطر» من الحكم المختوم قبل أسبوع (store.healthPrev) لأعمال النطاق الآن */
  for (const key of ['late', 'at_risk']) out[key] = store?.healthPrev ? countHealthWas(works, key, store.healthPrev, (r) => rejudged(store, r)) : null;
  if (n('red') !== undefined) {
    const ids = new Set(items.map(r => String(r.id)));
    const live = riskRegister(store, sc, { today }).rows.map(x => x.raw);
    const gone = (store.full.risks || []).filter(r => r?.deleted_at && ids.has(String(r.item_id)));
    const rows = live.concat(gone);
    out.red = live.filter(isRedOpen).length === n('red') ? countWas(rows, wasRed, w) : null;
    out.nomit = live.filter(needsMitigation).length === n('nomit') ? countWas(rows, wasNomit, w) : null;
  }
  return out;
}

/* وصف النطاق بأسماء عناصره، أو «كل المحافظ» */
export function scopeLabel(store, f) {
  const H = store?.hierarchy;
  const names = [];
  if (f?.o?.length) for (const id of f.o) { const o = store.orgById?.(id); if (o) names.push(o.name_ar); }
  const pick = (k, lvl) => { if (f?.[k]?.length && !(k === 'c' && f._cFromO)) for (const id of f[k]) { const n = H?.nodes.get(lvl + ':' + id); if (n) names.push(n.name); } };
  pick('c', 'council'); pick('pf', 'portfolio');
  return names.length ? names.join('، ') : 'كل المحافظ';
}

/* حالة الطي لكل متصفح: مفتوحة افتراضياً، وأي خطأ في التخزين يُبقيها مفتوحة */
export function readDashOpen(storage) {
  try { return storage?.getItem(DASH_OPEN_KEY) !== '0'; } catch { return true; }
}
export function writeDashOpen(storage, open) {
  try { storage?.setItem(DASH_OPEN_KEY, open ? '1' : '0'); } catch { /* التخزين محجوب: لا تذكّر */ }
}
