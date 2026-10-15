/**
 * plan-events.js (v6.43) · أحداث الخطط للإشعارات — دوال نقية
 *
 * المخطِّط يكتب في كل بند سجلاً (activity) وتعليقات (comments) بكاتبها ووقتها.
 * هنا نستخرج منها ما وقع بعد لحظة معيّنة، فتصير صفوفاً في wb_plan_events
 * يقرؤها جرس الإشعارات في اللوحة. نسخة في supabase/functions/_shared/ يحرسها اختبار.
 */

const fill = (text, vars) => {
  const s = text == null ? '' : String(text);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m)) : s;
};
const ANON = 'هذا الجهاز';
const clip = (s, n) => String(s ?? '').slice(0, n);

/**
 * eventsSince(doc, since, { planId, via, max }) ← صفوف wb_plan_events
 * since: طابع زمني بالمللي ثانية؛ ما قبله أو عنده لا يُعاد.
 */
export function eventsSince(doc, since, opts = {}) {
  const from = Number(since) || 0;
  const out = [];
  for (const t of Array.isArray(doc?.tasks) ? doc.tasks : []) {
    if (!t) continue;
    for (const a of t.activity || []) {
      if (!a || !(Number(a.at) > from)) continue;
      out.push({ kind: 'change', at: Number(a.at), by: a.by || ANON, task_id: String(t.id), task_name: clip(t.name, 200),
        label: clip(a.label || a.field, 80), from_txt: clip(fill(a.from, a.fromVars), 200), to_txt: clip(fill(a.to, a.toVars), 200) });
    }
    for (const c of t.comments || []) {
      if (!c || !(Number(c.at) > from)) continue;
      out.push({ kind: 'comment', at: Number(c.at), by: c.by || ANON, task_id: String(t.id), task_name: clip(t.name, 200),
        label: 'تعليق', from_txt: '', to_txt: clip(c.text, 500) });
    }
  }
  out.sort((a, b) => b.at - a.at);
  return out.slice(0, opts.max || 200).map(e => ({
    ...e, plan_id: String(opts.planId ?? doc?.id ?? ''), via: opts.via || 'planner', at: new Date(e.at).toISOString(),
  }));
}

/* أحداث البنية من محرر اللوحة: الإضافة والحذف لا تُسجَّل في سجل البند */
export function structureEvents(r, opts = {}) {
  const at = new Date(opts.at || Date.now()).toISOString();
  const base = { plan_id: String(opts.planId || ''), via: 'dash', by: opts.by || ANON, at, task_id: '', from_txt: '', to_txt: '' };
  return [
    ...(r?.added || []).map(n => ({ ...base, kind: 'add', task_name: clip(n, 200), label: 'إضافة بند' })),
    ...(r?.removed || []).map(n => ({ ...base, kind: 'remove', task_name: clip(n, 200), label: 'حذف بند' })),
  ];
}

/* سطر عربي واحد للحدث */
export function eventLine(e) {
  const who = String(e.by || ANON).split('@')[0];
  const task = e.task_name ? `«${e.task_name}»` : '';
  if (e.kind === 'comment') return `${who} علّق على ${task}: ${e.to_txt}`;
  if (e.kind === 'add') return `${who} أضاف ${task}`;
  if (e.kind === 'remove') return `${who} حذف ${task}`;
  const move = e.from_txt || e.to_txt ? ` من ${e.from_txt || '—'} إلى ${e.to_txt || '—'}` : '';
  return `${who} غيّر ${e.label} في ${task}${move}`;
}

/* ما لم يره هذا القارئ، بلا ما صنعه بنفسه */
export function unseen(events, seenIso, me) {
  const s = Date.parse(seenIso || 0) || 0;
  const mine = String(me || '').toLowerCase();
  return (events || []).filter(e => Date.parse(e.at) > s && String(e.by || '').toLowerCase() !== mine);
}
