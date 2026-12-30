/**
 * plan-deck-model.js  (المرحلة 1 · «خطة 2027» بلغة العرض)
 * دوال نقية بلا DOM تبني صفحة الخطة من سجلات المنصة نفسها:
 *  - targetState / deckTargets: مستهدفات السنة بحالة الاعتماد (معتمد · مقترح · يُحدَّد) وقراءة «اليوم».
 *  - stageTrack: موضع كل منتج اليوم وفي نهاية السنة على مسار التصميم ← البناء ← التشغيل.
 *  - designLoad: طاقة التصميم مقابل الحد.
 *  - panorama: المحافظ الثلاث بما تحتها.
 * لا نسخة مستقلة من الخطة: القراءة من annual_targets وصفوف overviewOf.
 */

import { measurement } from './annual-model.js';
import { inPlan } from './council-board-model.js';

const S = (v) => (v == null ? '' : String(v));

export const TARGET_STATES = {
  approved: { label: 'معتمد', tone: 'teal' },
  proposed: { label: 'مقترح', tone: 'gold' },
  tbd:      { label: 'يُحدَّد', tone: 'rose' }
};
export const STATE_KEYS = Object.keys(TARGET_STATES);
export const DESIGN_LIMIT = 4;
export const TRACK = ['design', 'build', 'operate'];
export const TRACK_LABEL = { design: 'التصميم', build: 'البناء', operate: 'التشغيل' };

/* مستهدف بلا رقم يُعرض «يُحدَّد» مهما كانت حالته المحفوظة */
export function targetState(t) {
  const hasGoal = t?.goal != null && t.goal !== '' && Number(t.goal) > 0;
  if (!hasGoal) return 'tbd';
  return t.state === 'approved' || t.state === 'proposed' ? t.state : 'proposed';
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/**
 * deckTargets(targets) ← بطاقات مرتبة: { id, title, unit, state, goalText, todayText, percent, itemId }
 * «اليوم»: آخر قراءة ربعية مدخلة. الفراغ «—» (غياب قياس) والصفر قراءة صريحة.
 */
export function deckTargets(targets = []) {
  return [...targets]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || S(a.title).localeCompare(S(b.title), 'ar'))
    .map(t => {
      const state = targetState(t);
      const pct = /[%٪]/.test(S(t.unit));
      const m = state === 'tbd' ? lastReading(t) : measurement(t);
      return { id: S(t.id), title: S(t.title), unit: S(t.unit), note: S(t.note), state, itemId: t.item_id || null,
        goalText: state === 'tbd' ? '؟' : fmt(Number(t.goal)) + (pct ? '%' : ''),
        todayText: m ? fmt(m.actual) + (pct ? '%' : '') : '—',
        percent: state === 'tbd' || !m ? null : Math.max(0, Math.min(100, m.percent)) };
    });
}
function lastReading(t) {
  const k = ['q4', 'q3', 'q2', 'q1'].find(q => t[q] != null && t[q] !== '');
  return k ? { actual: Number(t[k]) } : null;
}

/* النوع الأبعد على المسار بين مراحل متزامنة (تشغيل يغلب البناء، والبناء يغلب التصميم) */
function furthest(kinds) {
  let best = null;
  for (const k of kinds) if (TRACK.includes(k) && (best == null || TRACK.indexOf(k) > TRACK.indexOf(best))) best = k;
  return best;
}

/**
 * stageTrack(rows, { year, today }) ← صف لكل منتج:
 *   { id, name, code, href, state, today, end, spans:{design,build,operate}, partner }
 * today: نوع المرحلة التي تغطي اليوم؛ قبل أول مرحلة = أول نوع مجدول، وبعد آخر مرحلة = آخر نوع.
 * end: نوع آخر مرحلة تغطيها الخطة داخل السنة (row.end من overviewOf).
 */
export function stageTrack(rows = [], { today = '', partnerOf = () => '' } = {}) {
  return rows.filter(r => r.kind === 'product').map(r => {
    const ph = (r.phases || []).filter(p => TRACK.includes(p.kind));
    const spans = Object.fromEntries(TRACK.map(k => [k, ph.some(p => p.kind === k)]));
    let now = furthest(ph.filter(p => p.start <= today && p.end >= today).map(p => p.kind));
    const active = !!now;   /* مرحلة تغطي اليوم فعلاً؛ وإلا فالموضع أقرب مرحلة ولا يُحسب في الطاقة */
    if (!now && ph.length) {
      const past = ph.filter(p => p.end < today).sort((a, b) => S(a.end).localeCompare(S(b.end)));
      const next = ph.filter(p => p.start > today).sort((a, b) => S(a.start).localeCompare(S(b.start)));
      now = past.length ? past[past.length - 1].kind : next[0]?.kind || null;
    }
    const end = furthest((r.end || []).map(p => p.kind));
    return { id: S(r.id), name: r.name, code: S(r.raw?.ref_code), href: r.href, state: r.state, today: now, active, end, spans,
      partner: S(partnerOf(r.raw)) };
  });
}

/* طاقة التصميم: المنتجات التي موضعها اليوم «التصميم» مقابل الحد */
export function designLoad(track = [], limit = DESIGN_LIMIT) {
  const count = track.filter(t => t.active && t.today === 'design').length;
  return { count, limit, full: count >= limit, over: count > limit };
}

/**
 * panorama(groups, kindOf, portfolios) ← أعمدة المحافظ بترتيب ثابت (تأسيس ← نمو ← رؤية ← كل محفظة بلا نوع في عمودها ← «بلا محفظة»)
 *   [{ key, kind, portfolios:[{ id, name, council, councilId, rows }], count }]؛ ولعمود «بلا محفظة» (kind: 'none') صفوفه في rows
 */
const KIND_ORDER = ['founding', 'growth', 'vision'];
export const KIND_TITLE = { founding: 'محفظة التأسيس', growth: 'محفظة النمو', vision: 'محفظة الرؤية', other: 'محافظ أخرى' };
export function panorama(groups = [], kindOf = () => null, portfolios = null) {
  const cols = new Map(KIND_ORDER.map(k => [k, { key: k, kind: k, portfolios: [], count: 0 }]));
  const by = new Map((portfolios || []).map(p => [S(p.id), { portfolio: p, council: '', rows: [] }]));   /* محافظ النطاق كلها: الفارغة وجهة أيضاً */
  const loose = { key: 'none', kind: 'none', portfolios: [], count: 0, rows: [] };
  for (const g of groups) {
    if (!g.portfolio) { loose.rows.push(...g.rows); loose.count += g.rows.length; continue; }
    const id = S(g.portfolio.id); if (by.has(id)) { by.get(id).rows.push(...g.rows); by.get(id).council ||= g.council; } else by.set(id, { ...g, rows: [...g.rows] });
  }
  for (const g of by.values()) {
    const kind = kindOf(g.portfolio), known = KIND_ORDER.includes(kind), k = known ? kind : 'pf:' + S(g.portfolio.id);
    if (!cols.has(k)) cols.set(k, { key: k, kind: 'other', portfolios: [], count: 0 });
    const col = cols.get(k);
    col.portfolios.push({ id: S(g.portfolio.id), name: g.portfolio.name_ar || g.portfolio.name || '', council: g.council || '', councilId: S(g.portfolio.council_id), rows: g.rows });
    col.count += g.rows.length;
  }
  if (loose.count) cols.set('none', loose);
  return [...cols.values()];
}
/**
 * planStateOf(row, phases) ← 'approved' | 'proposed' | 'unset' | 'outside'
 * مصدر واحد لحالة الاعتماد، تقرؤه شارة البطاقة ومعاينة النقل معاً: المكتوبة على العمل، وإلا من مراحله وبواباته الحية
 * (بوابة مقترحة واحدة تُبقيه مقترحاً)، وما ليس في الخطة «خارج الخطة» لا «غير محدد».
 */
export function planStateOf(row, phases = []) {
  if (row?.plan_state === 'approved' || row?.plan_state === 'proposed') return row.plan_state;
  if (!inPlan(row)) return 'outside';
  const st = phases.filter(p => !p.deleted_at).map(p => p.plan_state).filter(Boolean);
  return st.includes('proposed') ? 'proposed' : st.length ? 'approved' : 'unset';
}

/* خطة المستوى الأعلى في النطاق: خطة الكيان المختار، وإلا خطة المجموعة، وإلا أول خطة كيان لها مستهدفات */
export function topPlan(model, f = {}) {
  const scopes = [...(model?.scopes?.values?.() || [])];
  const org = (f.o || []).length === 1 ? scopes.find(s => S(s.ref.org_id) === S(f.o[0])) : null;
  if (org?.plan) return org;
  const all = scopes.find(s => s.key === 'all');
  if (all?.plan) return all;
  return scopes.find(s => s.ref.org_id && s.plan) || org || all || null;
}
