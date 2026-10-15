/**
 * plan-normalize.js (v6.30)
 * تحويل خطة مُخطِّط بصيرة إلى الشكل الذي تقرؤه طاولة العمل — دوال نقية.
 * نسخة مطابقة في supabase/functions/planner-sync/ يحرسها اختبار.
 *
 * المخطِّط يحفظ المدد والتبعيات ويحسب التواريخ عند الفتح (_start و_finish)،
 * ويكتب ملخصاً محسوباً بجدولته الحقيقية في planner_plan_summaries.
 * مصدر التواريخ بالأولوية:
 *   stored   تواريخ محفوظة في المهام (start/finish أو _start/_finish)
 *   summary  مراحل الملخص الذي كتبه المخطِّط نفسه (أدق من حسابنا)
 *   computed جدولة مبسطة هنا: تبعيات «انتهاء ← بدء» وأيام العمل
 *   none     لا تواريخ
 */

const DAY = 86400000;
const RIYADH = 3 * 3600000;

/* تاريخ ISO قصير؛ الطوابع الزمنية تُقرأ بتوقيت الرياض (منتصف الليل المحلي = 21:00 UTC) */
export function isoDay(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = typeof v === 'number' ? v : Date.parse(v);
  if (!Number.isFinite(t)) return null;
  return new Date(t + RIYADH).toISOString().slice(0, 10);
}

const pct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
const isSummaryAt = (tasks, i) => !!(tasks[i + 1] && (tasks[i + 1].level || 0) > (tasks[i].level || 0));

/* ─── أيام العمل ─── */
function calendar(doc) {
  const c = doc?.calendar || {};
  const weekend = new Set(Array.isArray(c.weekendDays) ? c.weekendDays : [5, 6]);
  const holidays = new Set((c.holidays || []).map(h => isoDay(typeof h === 'object' ? h?.date : h)).filter(Boolean));
  const off = (d) => weekend.has(new Date(d + 'T00:00:00Z').getUTCDay()) || holidays.has(d);
  const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const firstWork = (d) => { let x = d, g = 0; while (off(x) && g++ < 400) x = add(x, 1); return x; };
  /* بعد n يوم عمل (n=0: اليوم نفسه إن كان يوم عمل) */
  const addWork = (d, n) => { let x = firstWork(d), left = n, g = 0; while (left > 0 && g++ < 5000) { x = add(x, 1); if (!off(x)) left--; } return x; };
  return { off, add, firstWork, addWork };
}

/* جدولة مبسطة للمهام بلا تواريخ */
function schedule(doc, tasks) {
  const cal = calendar(doc);
  const start0 = isoDay(doc?.projectStart) || isoDay(Date.now());
  const byId = new Map(tasks.map(t => [String(t.id), t]));
  const leafIdx = tasks.map((_, i) => !isSummaryAt(tasks, i));
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    tasks.forEach((t, i) => {
      if (!leafIdx[i]) return;
      let s = cal.firstWork(isoDay(t.manualStart) || start0);
      for (const d of t.deps || []) {
        const p = byId.get(String(d?.id ?? d));
        if (!p?.start) continue;
        const lag = Number(d?.lag) || 0;
        const type = String(d?.type || 'FS').toUpperCase();
        const cand = type === 'SS' ? cal.addWork(p.start, lag) : cal.addWork(p.finish, 1 + lag);
        if (cand > s) s = cand;
      }
      const dur = Math.max(0, Math.round(Number(t.duration) || 0));
      const f = t.milestone || dur === 0 ? s : cal.addWork(s, dur - 1);
      if (t.start !== s || t.finish !== f) { t.start = s; t.finish = f; changed = true; }
    });
    if (!changed) break;
  }
  rollUp(tasks);
}

/* المهام التجميعية: من أول بداية لآخر نهاية تحتها، وإنجاز موزون بالمدة */
function rollUp(tasks) {
  for (let i = tasks.length - 1; i >= 0; i--) {
    if (!isSummaryAt(tasks, i)) continue;
    const lv = tasks[i].level || 0;
    const kids = [];
    for (let j = i + 1; j < tasks.length && (tasks[j].level || 0) > lv; j++) if ((tasks[j].level || 0) === lv + 1) kids.push(tasks[j]);
    const st = kids.map(k => k.start).filter(Boolean).sort();
    const fn = kids.map(k => k.finish).filter(Boolean).sort();
    if (st.length && !tasks[i].start) tasks[i].start = st[0];
    if (fn.length && !tasks[i].finish) tasks[i].finish = fn[fn.length - 1];
    let n = 0, d = 0;
    for (const k of kids) { if (k.milestone) continue; const w = Math.max(1, Number(k.duration) || 1); n += pct(k.percent) * w; d += w; }
    if (d && !tasks[i]._pctFixed) tasks[i].percent = Math.round(n / d);
  }
}

/* مهام من مراحل الملخص (حين لا تحمل المهام تواريخ) */
function fromSummary(summary) {
  const out = [];
  const phases = [...(summary?.phases || [])].filter(p => p && (p.start || p.finish)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  for (const p of phases) out.push({ id: 'ph-' + p.id, name: p.name || '—', level: 0, start: isoDay(p.start), finish: isoDay(p.finish), percent: pct(p.pct), milestone: false, critical: false });
  const ms = [...(summary?.milestones || [])].filter(m => m && m.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  /* كل مَعلَم بعد المرحلة التي يقع في مداها (planToPhases يلحقه بها) */
  for (const m of ms) {
    const d = isoDay(m.date);
    let at = out.length;
    for (let i = out.length - 1; i >= 0; i--) if (!out[i].milestone && out[i].start && out[i].start <= d) { at = i + 1; while (out[at]?.milestone) at++; break; }
    out.splice(at, 0, { id: 'ms-' + m.id, name: m.name || '—', level: 0, start: d, finish: d, percent: m.done ? 100 : 0, milestone: true, critical: false });
  }
  return out;
}

/**
 * normalizePlan(doc, summary) ← { id, name, projectStart, tasks, summary, dates, task_count, overall_pct, health }
 * tasks: [{ id, name, level, start, finish, percent, duration, milestone, critical, owner }]
 * @param {any} doc      وثيقة الخطة من planner_projects.data
 * @param {any} [summary] الملخص من planner_plan_summaries.summary
 */
export function normalizePlan(doc, summary = null) {
  const raw = Array.isArray(doc?.tasks) ? doc.tasks.filter(Boolean) : [];
  let tasks = raw.map(t => ({
    id: t.id != null ? String(t.id) : null,
    name: String(t.name || '—'),
    level: Math.max(0, Number(t.level) || 0),
    start: isoDay(t.start ?? t._start),
    finish: isoDay(t.finish ?? t._finish),
    percent: pct(t.percent ?? t.pct),
    duration: Number(t.duration) || 0,
    milestone: !!t.milestone,
    critical: !!(t.critical ?? t._critical),
    owner: t.owner || t.resource || null,
    deps: Array.isArray(t.deps) ? t.deps : [],
    manualStart: t.manualStart || null
  }));

  let dates = 'none';
  const stored = tasks.filter((t, i) => !isSummaryAt(tasks, i) && t.start && t.finish).length;
  const leaves = tasks.filter((t, i) => !isSummaryAt(tasks, i)).length;
  if (leaves && stored >= Math.ceil(leaves / 2)) { dates = 'stored'; rollUp(tasks); }
  else if (summary?.phases?.some(p => p?.start)) { tasks = fromSummary(summary); dates = 'summary'; }
  else if (tasks.length) { schedule(doc, tasks); dates = tasks.some(t => t.start) ? 'computed' : 'none'; }

  const work = tasks.filter((t, i) => !isSummaryAt(tasks, i) && !t.milestone);
  let n = 0, d = 0;
  for (const t of work) { const w = Math.max(1, t.duration || 1); n += t.percent * w; d += w; }
  const overall = summary && Number.isFinite(Number(summary.pct)) ? pct(summary.pct) : (d ? Math.round(n / d) : 0);

  return {
    id: doc?.id != null ? String(doc.id) : null,
    name: String(doc?.name || summary?.name || ''),
    projectStart: isoDay(doc?.projectStart),
    tasks: tasks.map(({ deps, manualStart, _pctFixed, ...t }) => t),
    summary: summary || null,
    dates,
    task_count: Number(summary?.taskCount) || work.length + tasks.filter(t => t.milestone).length,
    overall_pct: overall,
    health: summary?.health || null
  };
}
