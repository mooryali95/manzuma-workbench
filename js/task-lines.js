/**
 * task-lines.js (v6_115): سطر المهمة ومكانها كما يُعرضان في صفحة الفرد و«يتابعها المجلس» والاجتماع. نقي بلا DOM.
 */
import { isLateTask, dueOf, isLoose } from './task-core.js';
import { taskKey } from './tasks-model.js';
import { linkedWork } from './task-share.js';
import { dayDiff, dualDate, riyadhToday } from './dates.js';
import { forDays } from './ar.js';
import { fixCouncilName, nameText as nm, TOP_NAME } from './terms.js';

const S = (v) => (v == null ? '' : String(v));
const find = (rows, id) => (rows || []).find(r => S(r.id) === S(id) && !r.deleted_at) || null;

/* مكان المهمة للعرض: لا معرّف خام ولا اسم لا يظهر للناظر */
export function placeOf(full, t) {
  if (isLoose(t)) return { key: 'none', name: t.link_level === 'cmo' ? TOP_NAME : 'بلا ربط', href: null };
  const w = linkedWork(full, t);
  if (w) return { key: 'item:' + w.row.id, name: nm(w.row.name || ''), href: `#item?id=${encodeURIComponent(w.row.id)}` };
  const row = { council: full.councils, portfolio: full.portfolios, concept: full.concepts, org: full.orgs, brand: full.brands }[t.link_level];
  const r = row && find(row, t.link_id);
  return r ? { key: taskKey(t), name: t.link_level === 'council' ? fixCouncilName(r.name_ar) : nm(r.name_ar || r.name || ''), href: t.link_level === 'council' ? `#council?id=${encodeURIComponent(r.id)}` : null }
    : { key: 'hidden', name: 'أعمال لا تظهر لك', href: null };
}

export function taskLine(full, t, today = riyadhToday()) {
  const due = dueOf(t), late = isLateTask(t, today), place = placeOf(full, t);
  return { task: t, id: S(t.id), late, days: late ? dayDiff(due, today) : 0, place, byName: !t.assignee_individual_id,
    when: t.done ? 'أُنجزت' : late ? `متأخرة ${forDays(dayDiff(due, today))}` : due ? dualDate(due) : 'بلا موعد', date: late ? dualDate(due) : '' };
}
/* المتأخرة أولاً (الأقدم)، ثم الأقرب موعداً، ثم ما بلا موعد */
export const byUrgency = (a, b) => Number(b.late) - Number(a.late) || b.days - a.days || (dueOf(a.task) || '9').localeCompare(dueOf(b.task) || '9');
