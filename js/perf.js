/* v6.74 (الأداء): قياس الإقلاع — علامات performance ومُلخّص في window.__mwPerf.
   لا يعتمد على DOM؛ يعمل في Node للاختبار. */
import { count } from './ar.js';

const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
const marks = {};

export function mark(name) {
  marks[name] = now();
  try { globalThis.performance?.mark?.('mw:' + name); } catch {}
  return marks[name];
}

export function since(from, to) {
  if (marks[from] == null) return null;
  return Math.round(((to != null ? marks[to] : now()) ?? now()) - marks[from]);
}

/* ملخص الإقلاع: زمن جلب البيانات، أول عرض، وعدد الصفوف */
export function summary(extra = {}) {
  const out = { data_ms: since('boot-start', 'boot-data'), first_render_ms: since('boot-start', 'first-render'), ...extra };
  try { globalThis.__mwPerf = out; } catch {}
  return out;
}

/* نص التقدّم في شريط الاتصال: «تحميل البيانات… 1200 سجل» — العدد والمعدود من ar.js */
export function progressText(n) {
  return n > 0 ? `تحميل البيانات… ${count(n, 'record')}` : 'تحميل البيانات…';
}

export function _reset() { for (const k of Object.keys(marks)) delete marks[k]; }
