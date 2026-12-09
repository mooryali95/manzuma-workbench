/**
 * variance-model.js  (v6.88، م4 «المالية والانحراف» — docs/BASELINE_CONCEPT.md §4)
 * دوال نقية بلا DOM ولا شبكة (مختبرة في tests/variance-model.test.mjs):
 *  • عتبات التسامح لكل مستوى (مرآة wb_variance_tolerance) ونغمة المؤشر (أخضر/كهرماني/أحمر).
 *  • SPI(t) الزمني (Earned Schedule) من مراحل الخط والحالي — «تقديري»، وnull إن غابت التواريخ (مبدأ الأمانة).
 *  • المؤشرات المالية من أرقام «رؤية» المختومة: SV = EV − PV، SPI = EV ÷ PV، CPI كما ورد، VAC = BAC(الخط) − EAC(الحالي).
 *    لا يُعاد احتساب ما أرسلته «رؤية»؛ ولكل طرف ختم as_of وشارة «بيانات قديمة» (القاعدة نفسها في ruya-model).
 *  • التجميع المالي مرجّح بـ BAC، والاستثناءات (تجاوز الأحمر أو الانزياح) لكل عمل.
 */

import { STALE_MS } from './ruya-model.js';

export const TOL_LEVELS = ['org', 'council', 'portfolio', 'project'];
export const TOL_LEVEL_LABEL = { org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', project: 'العمل' };
export const DEFAULT_TOL = Object.freeze({ green: 0.95, red: 0.85, slip_pct: 10, slip_days: 30 });
export const TONE_LABEL = { green: 'ضمن الخطة', amber: 'تنبيه', red: 'تجاوز' };
export const EXC_LABEL = { spi: 'SPI مالي', cpi: 'CPI', spit: 'SPI(t) تقديري', slip: 'انزياح الموعد', ms: 'معلم' };

const DAY = 86_400_000;
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
const t = (d) => (d ? Date.parse(String(d).slice(0, 10) + 'T00:00:00Z') : NaN);
const S = (v) => (v == null ? null : String(v));

/* ─── العتبات ─── */
/* tolFor(rows, level): صف المستوى من wb_variance_tolerance أو الافتراض */
export function tolFor(rows = [], level = 'project') {
  const r = (rows || []).find(x => x.level === level);
  return r ? { green: Number(r.green), red: Number(r.red), slip_pct: Number(r.slip_pct), slip_days: Number(r.slip_days) } : { ...DEFAULT_TOL };
}
/* مستوى العتبة من نطاق اللقطة */
export const levelOfScope = (scopeType) => (TOL_LEVELS.includes(scopeType) ? scopeType : 'project');

export function validateTol({ green, red, slip_pct, slip_days } = {}) {
  const g = num(green), r = num(red), p = num(slip_pct), d = num(slip_days);
  if (g === null || r === null || r <= 0 || g > 1.5 || r >= g) return 'العتبة الحمراء يجب أن تكون أصغر من الخضراء';
  if (p === null || p <= 0 || p > 100 || d === null || !Number.isInteger(d) || d < 1 || d > 365) return 'حد الانزياح خارج المدى';
  return null;
}

/* نغمة مؤشر نسبي (SPI/CPI/SPI(t)): ≥ الأخضر أخضر، < الأحمر أحمر، وما بينهما كهرماني؛ null بلا قيمة */
export function indexTone(v, tol = DEFAULT_TOL) {
  const x = num(v);
  if (x === null) return null;
  return x >= tol.green ? 'green' : x < tol.red ? 'red' : 'amber';
}
/* نغمة الانزياح (أيام موجبة = تأخر): أحمر إن تجاوز slip_days أو slip_pct% من مدة الخط، كهرماني لأي تأخر أقل */
export function slipTone(days, baseDurationDays = null, tol = DEFAULT_TOL) {
  const d = num(days);
  if (d === null) return null;
  if (d <= 0) return 'green';
  const dur = num(baseDurationDays);
  if (d > tol.slip_days || (dur && dur > 0 && (d / dur) * 100 > tol.slip_pct)) return 'red';
  return 'amber';
}

/* ─── SPI(t) الزمني (Earned Schedule) ─── */
/* المراحل بشكل الأعضاء (wb_snap_rows أو buildMembers): { row_id, parent_id|parent_key, data:{ start_date, end_date, progress, status } } */
const phaseOf = (m) => {
  const d = m?.data || m || {};
  return { id: S(m.row_id), start: d.start_date ? String(d.start_date).slice(0, 10) : null, end: d.end_date ? String(d.end_date).slice(0, 10) : null,
    progress: d.status === 'completed' ? 100 : num(d.progress) };
};
const itemOfPhase = (m) => S(m.parent_id ?? (m.parent_key == null ? null : String(m.parent_key).slice(String(m.parent_key).indexOf(':') + 1)));

/**
 * earnedSchedule(basePhases, curPhases, today) → { es, at, spit, planned, earned, estimated: true } أو null
 *  الخطة: كل مرحلة من الخط تتقدم خطياً بين بدايتها ونهايتها، ووزنها مدتها (مراحل بلا مدة لا تدخل).
 *  المُنجز: تقدّم المرحلة نفسها في الحالي (المكتملة 100)، بأوزان الخط. ES = أول زمن تبلغ فيه الخطة المُنجز.
 *  AT = اليوم − بداية الخط. لا يُحسب إن غابت التواريخ أو لم يبدأ الخط بعد.
 */
export function earnedSchedule(basePhases = [], curPhases = [], today) {
  const base = basePhases.map(phaseOf).filter(p => p.start && p.end && t(p.end) > t(p.start));
  if (!base.length || !today) return null;
  const cur = new Map(curPhases.map(phaseOf).map(p => [p.id, p]));
  const t0 = Math.min(...base.map(p => t(p.start))), t1 = Math.max(...base.map(p => t(p.end)));
  const now = t(today);
  if (!Number.isFinite(now) || now <= t0) return null;
  const W = base.reduce((a, p) => a + (t(p.end) - t(p.start)), 0);
  const planned = (x) => base.reduce((a, p) => {
    const s = t(p.start), e = t(p.end), w = (e - s) / W;
    return a + w * Math.min(1, Math.max(0, (x - s) / (e - s)));
  }, 0);
  let missing = 0;
  const earned = base.reduce((a, p) => {
    const c = cur.get(p.id);
    const pr = c ? c.progress : null;
    if (pr === null) missing++;
    return a + ((t(p.end) - t(p.start)) / W) * (Math.min(100, Math.max(0, pr ?? 0)) / 100);
  }, 0);
  if (missing === base.length) return null;   /* لا تقدّم معروف في الحالي */
  let es;
  if (earned >= 1 - 1e-9) es = t1 - t0;
  else {
    let lo = t0, hi = t1;
    for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2; if (planned(mid) >= earned) hi = mid; else lo = mid; }
    es = hi - t0;
  }
  const at = now - t0;
  return { es: Math.round(es / DAY), at: Math.round(at / DAY), spit: r2(es / at), planned: r3(planned(now)), earned: r3(earned), estimated: true };
}

/* SPI(t) لكل عمل في الطرفين: A الخط، B الحالي أو لقطة */
export function earnedScheduleByItem(A = [], B = [], today) {
  const group = (rows) => {
    const m = new Map();
    for (const r of rows) if (r.entity === 'phase') { const k = itemOfPhase(r); if (k) (m.get(k) || m.set(k, []).get(k)).push(r); }
    return m;
  };
  const ga = group(A), gb = group(B);
  const out = new Map();
  for (const [item, phases] of ga) { const es = earnedSchedule(phases, gb.get(item) || [], today); if (es) out.set(item, es); }
  return out;
}

/* ─── المالية ─── */
/* القِدم: طرف اللقطة نسبةً إلى وقت التقاطها، والحالي نسبةً إلى الآن */
export function finStale(asOf, ref = Date.now(), ms = STALE_MS) {
  const a = Date.parse(asOf || ''), r = typeof ref === 'number' ? ref : Date.parse(ref || '');
  return Number.isFinite(a) && Number.isFinite(r) ? r - a > ms : false;
}

/**
 * finVariance(baseRows, curRows, { baseRef, curRef }) → صفوف لكل عمل في أي طرف:
 *  { item_id, base:{bac,eac,as_of,stale}, cur:{bac,eac,ev,pv,cpi,as_of,stale,flags}, sv, spi, cpi, vac }
 *  المؤشرات من «ب» (الحالي أو اللقطة الأحدث)، وVAC من BAC «أ» وEAC «ب». ما لا يُعرف null.
 */
export function finVariance(baseRows = [], curRows = [], { baseRef = Date.now(), curRef = Date.now() } = {}) {
  const pick = (r) => (r?.data && typeof r.data === 'object' ? { ...r.data, as_of: r.data.as_of ?? r.as_of } : r);
  const A = new Map(baseRows.map(r => [S(r.item_id), pick(r)])), B = new Map(curRows.map(r => [S(r.item_id), pick(r)]));
  const ids = [...new Set([...A.keys(), ...B.keys()])].sort();
  return ids.map(id => {
    const a = A.get(id) || null, b = B.get(id) || null;
    const ev = num(b?.ev), pv = num(b?.pv), cpi = num(b?.cpi), bacA = num(a?.bac), eacB = num(b?.eac);
    return {
      item_id: id,
      base: a ? { bac: bacA, eac: num(a.eac), as_of: a.as_of ?? null, stale: finStale(a.as_of, baseRef) } : null,
      cur: b ? { bac: num(b.bac), eac: eacB, ev, pv, cpi, as_of: b.as_of ?? null, stale: finStale(b.as_of, curRef),
        flags: [...(b.data_quality_flags || [])] } : null,
      sv: ev !== null && pv !== null ? r2(ev - pv) : null,
      spi: ev !== null && pv ? r3(ev / pv) : null,
      cpi: cpi === null ? null : r3(cpi),
      vac: bacA !== null && eacB !== null ? r2(bacA - eacB) : null,
    };
  });
}

/* التجميع مرجّحاً بـ BAC (BAC «ب» وإلا «أ»): متوسط SPI وCPI، ومجموع SV وVAC؛ يُعرض الأسلوب صراحة */
export function finRollup(rows = []) {
  let w = 0, ws = 0, wc = 0, wsN = 0, wcN = 0, sv = null, vac = null, n = 0;
  for (const r of rows) {
    const bac = num(r.cur?.bac) ?? num(r.base?.bac);
    if (r.sv !== null) sv = (sv ?? 0) + r.sv;
    if (r.vac !== null) vac = (vac ?? 0) + r.vac;
    if (!bac || bac <= 0) continue;
    n++; w += bac;
    if (r.spi !== null) { ws += r.spi * bac; wsN += bac; }
    if (r.cpi !== null) { wc += r.cpi * bac; wcN += bac; }
  }
  return { method: 'bac', items: n, bac: w || null, spi: wsN ? r3(ws / wsN) : null, cpi: wcN ? r3(wc / wcN) : null, sv: r2(sv), vac: r2(vac) };
}

/* ─── الاستثناءات ─── */
/**
 * exceptions({ fin, spit, slips, tol, names }) → [{ item_id, name, worst, reasons:[{ kind, value, tone }] }]
 *  fin: صفوف finVariance؛ spit: Map item → earnedSchedule؛ slips: صفوف scheduleVariance (الأعمال فقط تُعتمد).
 *  الاستثناء = سبب أحمر واحد على الأقل؛ الكهرماني تنبيه يظهر في الجدول لا في القائمة. مرتّبة بعدد الأسباب الحمراء.
 */
export function exceptions({ fin = [], spit = new Map(), slips = [], tol = DEFAULT_TOL, names = new Map(), ms = [] } = {}) {
  const by = new Map();
  const add = (id, kind, value, tone) => {
    if (tone !== 'red') return;
    const e = by.get(id) || { item_id: id, name: names.get(id) || id, reasons: [] };
    e.reasons.push({ kind, value, tone });
    by.set(id, e);
  };
  for (const r of fin) { add(r.item_id, 'spi', r.spi, indexTone(r.spi, tol)); add(r.item_id, 'cpi', r.cpi, indexTone(r.cpi, tol)); }
  for (const [id, es] of spit) add(id, 'spit', es.spit, indexTone(es.spit, tol));
  for (const s of slips) {
    if (s.entity !== 'item') continue;
    const dur = s.base?.start && s.base?.end ? Math.round((t(s.base.end) - t(s.base.start)) / DAY) : null;
    add(S(s.row_id), 'slip', s.finish_var, slipTone(s.finish_var, dur, tol));
  }
  /* S6: المعالم الحمراء (انزياح فوق slip_days أو متأخر) — القيمة نص «الاسم: الانزياح» من gates-model */
  for (const m of ms) add(S(m.item_id), 'ms', m.text ?? m.name, m.tone);
  return [...by.values()].map(e => ({ ...e, worst: 'red' }))
    .sort((a, b) => b.reasons.length - a.reasons.length || String(a.name).localeCompare(String(b.name), 'ar'));
}
