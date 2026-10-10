/**
 * filter-model.js  (v6.14)
 * طبقة الفلاتر الموحّدة — دوال نقية تُختبر في tests/filter-model.test.mjs.
 *
 * حالة الفلتر شكل واحد في كل الصفحات:
 *   { q: 'نص', sets: { key: ['v1','v2'] }, flags: { key: true } }
 *   - sets: اختيار متعدد داخل المجموعة (أو)، وبين المجموعات (و)
 *   - flags: مفاتيح سريعة، كل مفتاح مفعّل يضيّق النتيجة (و)
 * البحث يتسامح مع الهمزات والتاء المربوطة والألف المقصورة.
 */

import { normalizeAr } from './tasks-match.js';
import { ageBand } from './orbit-model.js';
import { todayISO } from './tasks-model.js';

export const emptyFilter = () => ({ q: '', sets: {}, flags: {} });

export function activeCount(f) {
  if (!f) return 0;
  return (f.q && f.q.trim() ? 1 : 0)
    + Object.values(f.sets || {}).filter(v => v && v.length).length
    + Object.values(f.flags || {}).filter(Boolean).length;
}

export const isActive = (f) => activeCount(f) > 0;

/* هل يحتوي أي من النصوص على كل كلمات البحث؟ */
export function textMatch(q, ...texts) {
  const words = normalizeAr(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = normalizeAr(texts.filter(Boolean).join(' '));
  return words.every(w => hay.includes(w));
}

const inSet = (f, key, value) => {
  const s = f.sets?.[key];
  return !s || !s.length || s.includes(String(value));
};

/* ─── المدار: مبادرة من buildOrbit ─────────────────────────────── */
export function orbitPredicate(f) {
  if (!isActive(f)) return null;
  const fl = f.flags || {};
  return (it) => {
    if (!textMatch(f.q, it.name, it.decision, it.raw?.orbit_owner, it.portfolio?.name_ar, it.concept?.name, it.council?.name_ar)) return false;
    if (!inSet(f, 'importance', it.importance)) return false;
    if (!inSet(f, 'stage', it.stage)) return false;
    if (!inSet(f, 'kind', it.tb)) return false;
    if (!inSet(f, 'brand', it.raw?.brand_id || '_none')) return false;
    if (!inSet(f, 'owner', it.raw?.orbit_owner || '_none')) return false;   /* v6.22 */
    if (fl.decision && !it.decision) return false;
    if (fl.late && (it.decision || ageBand(it.days) !== 'late')) return false;
    if (fl.critical && !it.criticalLate) return false;
    if (fl.estimated && !it.estimated) return false;
    if (fl.noPlan && it.planId) return false;
    return true;
  };
}

/* ─── الشجرة: عقدة عنصر { item, status, overdue, plan } ───────── */
export function treePredicate(f) {
  const structural = { ...f, q: '' };
  if (!isActive(structural)) return null;
  const fl = f.flags || {};
  return (n) => {
    if (!inSet(f, 'kind', n.item._kind)) return false;
    if (!inSet(f, 'status', n.status)) return false;
    if (!inSet(f, 'brand', n.item.brand_id || '_none')) return false;
    if (!inSet(f, 'owner', n.item.orbit_owner || '_none')) return false;   /* v6.22 */
    if (fl.late && !n.overdue) return false;
    if (fl.plan && !n.plan) return false;
    if (fl.noPlan && n.plan) return false;
    if (fl.decision && !(n.item.orbit_decision || '').trim()) return false;
    return true;
  };
}

/* ─── مهامي ─────────────────────────────────────────────────────── */
/* نافذة الموعد: overdue · today · week (خلال ٧ أيام) · undated */
export function dueWindow(due, now = Date.now()) {
  if (!due) return 'undated';
  const t0 = todayISO(now);
  if (due < t0) return 'overdue';
  if (due === t0) return 'today';
  return due <= todayISO(now + 7 * 86400000) ? 'week' : 'later';
}

/* ctx.councilOf(task) → id المجلس أو null، ctx.pathText(task) → نص المسار للبحث */
export function taskPredicate(f, ctx = {}, now = Date.now()) {
  if (!isActive(f)) return null;
  const fl = f.flags || {};
  return (t) => {
    if (!textMatch(f.q, t.title, t.assignee, ctx.pathText?.(t))) return false;
    if (!inSet(f, 'council', ctx.councilOf?.(t) || '_none')) return false;
    if (!inSet(f, 'source', t.source || 'manual')) return false;
    if (!inSet(f, 'assignee', t.assignee || '_none')) return false;
    if (!inSet(f, 'priority', Number(t.priority) || 2)) return false;   /* v6.22 */
    if (fl.recur && !t.recur) return false;
    if (f.sets?.due?.length) {
      const w = dueWindow(t.due_date, now);
      const ok = f.sets.due.some(d => d === w || (d === 'week' && (w === 'today' || w === 'overdue')));
      if (!ok) return false;
    }
    if (fl.unsure && t.confidence !== 'low' && t.link_level) return false;
    if (fl.mine && t.assignee) return false;
    return true;
  };
}

/* ─── الداشبورد: صف مجلس { c, st, h } ─────────────────────────── */
export const HEALTH_RANK = { danger: 0, warn: 1, idle: 2, good: 3 };

export function sortCouncils(rows, by = 'risk') {
  const out = rows.slice();
  if (by === 'name') return out.sort((a, b) => String(a.c.name_ar).localeCompare(String(b.c.name_ar), 'ar'));
  if (by === 'progress') return out.sort((a, b) => b.st.avg - a.st.avg);
  if (by === 'order') return out.sort((a, b) => (a.c.sort_order ?? 0) - (b.c.sort_order ?? 0));
  return out.sort((a, b) => HEALTH_RANK[a.h.key] - HEALTH_RANK[b.h.key]
    || (b.st.overdue + b.st.decisions) - (a.st.overdue + a.st.decisions)
    || a.st.avg - b.st.avg);
}

/* ─── حفظ الحالة لكل صفحة خلال الجلسة ──────────────────────────── */
export function loadFilter(key) {
  try {
    const raw = sessionStorage.getItem('flt_' + key);
    if (raw) { const f = JSON.parse(raw); return { q: f.q || '', sets: f.sets || {}, flags: f.flags || {} }; }
  } catch {}
  return emptyFilter();
}
export function saveFilter(key, f) {
  try { sessionStorage.setItem('flt_' + key, JSON.stringify(f)); } catch {}
}

/* نسخة واحدة حيّة لكل صفحة: الصفحة تقرؤها، والداشبورد يضبطها مسبقاً قبل الانتقال */
const live = new Map();
export function getFilter(key) {
  if (!live.has(key)) live.set(key, loadFilter(key));
  return live.get(key);
}
export function presetFilter(key, f) {
  const cur = getFilter(key);
  cur.q = f.q || ''; cur.sets = { ...(f.sets || {}) }; cur.flags = { ...(f.flags || {}) };
  saveFilter(key, cur);
  return cur;
}
