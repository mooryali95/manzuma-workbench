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
import { isLate } from './orbit-model.js';
import { delayOfWork, DELAY } from './metrics.js';
import { todayISO, taskSource } from './tasks-model.js';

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
/* ownerOf: المسؤول كما تعرضه الصفحة (responsible.js مع v6_115)، وإلا مسؤول المدار كما كان */
export function orbitPredicate(f, { ownerOf = (raw) => raw?.orbit_owner } = {}) {
  if (!isActive(f)) return null;
  const fl = f.flags || {};
  return (it) => {
    if (!textMatch(f.q, it.name, it.decision, ownerOf(it.raw), it.portfolio?.name_ar, it.concept?.name, it.council?.name_ar)) return false;
    if (!inSet(f, 'importance', it.importance)) return false;
    if (!inSet(f, 'stage', it.stage)) return false;
    if (!inSet(f, 'kind', it.tb)) return false;
    if (!inSet(f, 'brand', it.raw?.brand_id || '_none')) return false;
    if (!inSet(f, 'owner', ownerOf(it.raw) || '_none')) return false;   /* v6.22 */
    if (fl.decision && !it.decision) return false;
    if (fl.late && !isLate(it)) return false;   /* v6.38: متأخر عن خطته */
    if (fl.critical && !it.criticalLate) return false;
    if (fl.estimated && !it.estimated) return false;
    if (fl.noPlan && delayOfWork(it) !== DELAY.noplan) return false;   /* T1: «بلا خطة» بالحكم الموحّد (لا خطة ولا مراحل) */
    return true;
  };
}

/* ─── الشجرة: عقدة عنصر { item, status, overdue, plan } ───────── */
export function treePredicate(f, { ownerOf = (raw) => raw?.orbit_owner } = {}) {
  const structural = { ...f, q: '' };
  if (!isActive(structural)) return null;
  const fl = f.flags || {};
  return (n) => {
    if (!inSet(f, 'kind', n.item._kind)) return false;
    if (!inSet(f, 'status', n.status)) return false;
    if (!inSet(f, 'brand', n.item.brand_id || '_none')) return false;
    if (!inSet(f, 'owner', ownerOf(n.item) || '_none')) return false;   /* v6.22 */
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
    if (!inSet(f, 'source', taskSource(t))) return false;
    if (!inSet(f, 'assignee', t.assignee || '_none')) return false;
    if (!inSet(f, 'priority', Number(t.priority) || 2)) return false;   /* v6.22 */
    if (ctx.pfOf && !inSet(f, 'pf', ctx.pfOf(t))) return false;   /* N1: وسم المحفظة */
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

/* ─── حالة فلاتر الصفحة في الرابط (v6.x: الرابط مصدر الحقيقة) ───────────
   fq = البحث، ff = المفاتيح (مفصولة بفواصل)، fs_<مجموعة> = اختيارات المجموعة.
   بادئات لا تتصادم مع النطاق (f_o, f_c, …) ولا مع q/pf/c/i.
   الكتابة replaceState: لا تُضاف خطوة تاريخ لكل نقرة، والرجوع إلى الصفحة يستعيد فلاترها. */
const SET_KEY = /^(?!__)[A-Za-z0-9_-]+$/;   /* أسماء المجموعات فقط؛ يمنع __proto__ وما شابه */
const P_Q = 'fq', P_F = 'ff', P_S = 'fs_';
const escV = (v) => String(v).replace(/%/g, '%25').replace(/,/g, '%2C');
const unescV = (v) => String(v).replace(/%2C/gi, ',').replace(/%25/g, '%');
const splitV = (s) => String(s || '').split(',').filter(Boolean).map(unescV);
export const isPageFilterParam = (k) => k === P_Q || k === P_F || String(k).startsWith(P_S);
export function hasPageFilter(params = {}) { return Object.keys(params || {}).some(isPageFilterParam); }

export function encodePageFilter(f) {
  const out = {};
  if (!f) return out;
  const q = String(f.q || '').trim();
  if (q) out[P_Q] = q;
  const fl = Object.keys(f.flags || {}).filter(k => f.flags[k]).sort();
  if (fl.length) out[P_F] = fl.map(escV).join(',');
  for (const k of Object.keys(f.sets || {}).sort()) {
    const v = f.sets[k];
    if (Array.isArray(v) && v.length && SET_KEY.test(k)) out[P_S + k] = v.map(escV).join(',');
  }
  return out;
}
export function decodePageFilter(params = {}) {
  const f = emptyFilter();
  for (const [k, v] of Object.entries(params || {})) {
    if (k === P_Q) f.q = String(v || '');
    else if (k === P_F) for (const x of splitV(v)) f.flags[x] = true;
    else if (k.startsWith(P_S) && SET_KEY.test(k.slice(P_S.length))) { const vals = splitV(v); if (vals.length) f.sets[k.slice(P_S.length)] = vals; }
  }
  return f;
}
/* تفكيك «view?a=1&b=2» بالطريقة نفسها التي يقرأ بها الموجّه (app.js) */
export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const i = raw.indexOf('?');
  const view = i < 0 ? raw : raw.slice(0, i);
  const params = {};
  if (i >= 0) for (const pair of raw.slice(i + 1).split('&')) {
    if (!pair) continue;
    const [k, v] = pair.split('=');
    try { params[decodeURIComponent(k)] = v !== undefined ? decodeURIComponent(v) : ''; } catch { /* جزء تالف يُهمل */ }
  }
  return { view, params };
}
/* الرابط نفسه بفلاتر الصفحة f بدل القديمة؛ بقية المعاملات وترتيبها كما هي */
export function withPageFilter(hash, f) {
  const { view, params } = parseHash(hash);
  const kept = Object.entries(params).filter(([k]) => !isPageFilterParam(k));
  const all = [...kept, ...Object.entries(encodePageFilter(f))];
  const qs = all.map(([k, v]) => v === '' ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return '#' + view + (qs ? '?' + qs : '');
}
/* معاملات رابط تفتح صفحة مفلترة مسبقاً (بديل presetFilter القديم) */
export const pageFilterParams = (f) => encodePageFilter(f);

const LEGACY = 'flt_';   /* حالة الجلسة القديمة: تُرحَّل مرة واحدة إلى الرابط ثم تُمسح */
const live = new Map();
const liveView = new Map();
const assign = (cur, f) => { cur.q = f.q || ''; cur.sets = { ...(f.sets || {}) }; cur.flags = { ...(f.flags || {}) }; return cur; };
const hasLoc = () => typeof location !== 'undefined' && typeof history !== 'undefined';

/* نسخة واحدة حيّة لكل صفحة (الصفحة تعدّلها ثم تستدعي saveFilter) */
export function getFilter(key) {
  if (!live.has(key)) live.set(key, emptyFilter());
  return live.get(key);
}
/* تُستدعى أول رسم الصفحة: الحالة من الرابط؛ وإن خلا الرابط وبقيت حالة جلسة قديمة تُطبَّق مرة ثم تُمسح */
export function syncFilter(key, hash = hasLoc() ? location.hash : '') {
  const cur = getFilter(key);
  const { view, params } = parseHash(hash);
  liveView.set(key, view);
  if (hasPageFilter(params)) return assign(cur, decodePageFilter(params));
  let legacy = null;
  try {
    const raw = sessionStorage.getItem(LEGACY + key);
    if (raw !== null) { sessionStorage.removeItem(LEGACY + key); const o = JSON.parse(raw); if (o && typeof o === 'object') legacy = decodePageFilter(encodePageFilter(o));   /* تنقية الشكل القديم */ }
  } catch {}
  assign(cur, legacy || emptyFilter());
  if (legacy && activeCount(cur)) writeHash(key, cur);
  return cur;
}
function writeHash(key, f) {
  if (!hasLoc()) return;
  /* بحث مؤجَّل يصل بعد مغادرة الصفحة لا يكتب في رابط صفحة أخرى */
  if (liveView.has(key) && parseHash(location.hash).view !== liveView.get(key)) return;
  const next = withPageFilter(location.hash, f);
  if (next === location.hash) return;
  try { history.replaceState(history.state, '', location.pathname + location.search + next); } catch {}
}
export function saveFilter(key, f) {
  const cur = getFilter(key);
  if (f !== cur) assign(cur, f);
  writeHash(key, cur);
}
