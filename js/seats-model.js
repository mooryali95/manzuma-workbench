/**
 * seats-model.js (U3 «مقاعد المجلس»، v6.119)
 * لكل مجلس عدد مقاعد (seat_count، 6 افتراضياً)، ولكل مقعد حالة: شاغر ← مقترح ← مدعو ← مثبت.
 * المقعد يُشغَل بفرد (wb_individuals = المورد)، وللفرد انتماء: داخلي أو خارجي؛ التثبيت يجعله داخلياً.
 * نموذج نقي: يقرأ full ولا يكتب.
 */

export const SEAT_STATES = {
  vacant:    { ar: 'شاغر',  icon: '○', order: 0 },
  proposed:  { ar: 'مقترح', icon: '◐', order: 1 },
  invited:   { ar: 'مدعو',  icon: '◑', order: 2 },
  confirmed: { ar: 'مثبت',  icon: '●', order: 3 }
};
export const STATE_KEYS = Object.keys(SEAT_STATES);
import { affiliationIn } from './governance-model.js';
import { AFFILIATION, affKey, affLabel } from './resources-model.js';
export { AFFILIATION, affKey, affLabel };
export const DEFAULT_SEATS = 6;
export const MAX_SEATS = 30;

const byId = (rows, id) => (rows || []).find(r => String(r.id) === String(id)) || null;
export const seatCount = (council) => {
  const n = Number(council?.seat_count);
  return Number.isInteger(n) && n >= 1 && n <= MAX_SEATS ? n : DEFAULT_SEATS;
};
export const seatsOn = (store) => !!store?.full?.features?.councilSeats;

/* المقاعد مرتبة 1..N؛ ما فوق العدد ومشغول يظهر «زائداً» حتى يُفرَّغ */
export function seatsOf(full, council) {
  const cid = String(council?.id ?? '');
  const rows = (full?.council_seats || []).filter(s => !s.deleted_at && String(s.council_id) === cid);
  const bySeat = new Map(rows.map(s => [Number(s.seat_no), s]));
  const n = seatCount(council);
  const out = [];
  const mk = (no, row, over = false) => {
    const person = row?.individual_id ? byId(full?.individuals, row.individual_id) : null;
    const live = person && !person.deleted_at ? person : null;
    const status = live && row && STATE_KEYS.includes(row.status) && row.status !== 'vacant' ? row.status : 'vacant';
    return { no, row: row || null, status, state_ar: SEAT_STATES[status].ar, person: status === 'vacant' ? null : live,
      title: row?.title || '', over, affiliation: status === 'vacant' ? null : affiliationIn(full, live, council.org_id) };
  };
  for (let i = 1; i <= n; i++) out.push(mk(i, bySeat.get(i) || null));
  for (const s of rows) if (Number(s.seat_no) > n) { const x = mk(Number(s.seat_no), s, true); if (x.status !== 'vacant') out.push(x); }
  return out.sort((a, b) => a.no - b.no);
}

/* الملخّص والحكم */
export function seatSummary(seats) {
  const base = seats.filter(s => !s.over);
  const c = { total: base.length, vacant: 0, proposed: 0, invited: 0, confirmed: 0, over: seats.length - base.length };
  for (const s of base) c[s.status]++;
  const complete = c.total > 0 && c.confirmed === c.total;
  const missing = c.total - c.confirmed;
  return { ...c, complete, missing, pct: c.total ? Math.round(c.confirmed / c.total * 100) : 0,
    verdict: complete ? { key: 'complete', ar: 'مكتمل' } : c.vacant ? { key: 'needs', ar: 'يحتاج إكمال' } : { key: 'pending', ar: 'بانتظار التثبيت' },
    line: `مثبت ${c.confirmed} من ${c.total}` + (c.invited ? ` · مدعو ${c.invited}` : '') + (c.proposed ? ` · مقترح ${c.proposed}` : '') + (c.vacant ? ` · شاغر ${c.vacant}` : '') };
}

/* مواقع المقاعد على قوس (نصف دائرة من اليمين إلى اليسار) داخل مربع w×h */
export function arcPoints(n, w = 200, h = 110, pad = 16) {
  const cx = w / 2, cy = h - pad / 2, r = Math.min(w / 2 - pad, h - pad);
  if (n === 1) return [{ x: cx, y: cy - r }];
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI * (i / (n - 1));          /* 0 ← يمين، π ← يسار (المقعد 1 على اليمين) */
    return { x: +(cx + r * Math.cos(a)).toFixed(1), y: +(cy - r * Math.sin(a)).toFixed(1) };
  });
}

/* الانتقال المسموح بين الحالات (والتفريغ من أي حالة) */
export function nextStates(status) {
  return { vacant: ['proposed'], proposed: ['invited', 'confirmed'], invited: ['confirmed', 'proposed'], confirmed: ['invited'] }[status] || [];
}

/* هل الفرد مشغول بمقعد آخر في المجلس نفسه؟ */
export function personSeatIn(full, councilId, individualId, exceptNo = null) {
  return (full?.council_seats || []).find(s => !s.deleted_at && String(s.council_id) === String(councilId)
    && String(s.individual_id) === String(individualId) && s.status !== 'vacant' && Number(s.seat_no) !== Number(exceptNo)) || null;
}

/* مقاعد فرد عبر المجالس (لصفحته وللمقترح) */
export function seatsOfPerson(full, individualId) {
  return (full?.council_seats || []).filter(s => !s.deleted_at && String(s.individual_id) === String(individualId) && s.status !== 'vacant')
    .map(s => ({ ...s, council: byId(full?.councils, s.council_id) })).filter(s => s.council);
}

/* عنوان مهمة «أكمل المجلس» */
export function completionTask(council, seats) {
  const S = seatSummary(seats);
  const open = seats.filter(s => !s.over && s.status !== 'confirmed');
  const list = open.map(s => `${s.no}${s.title ? ` (${s.title})` : ''}: ${s.state_ar}${s.person ? ` · ${s.person.name_ar || ''}` : ''}`).join('، ');
  const title = `أكمل مقاعد «${council?.name_ar || ''}»: ${S.missing} من ${S.total} غير مثبتة — ${list}`;
  return title.length > 300 ? title.slice(0, 297) + '…' : title;
}

/* مهمة «اطلب إكمال المجلس» الواحدة: السجل نفسه من صفحة المقاعد ومن «الطابور» (لا انحراف بين المسارين) */
export function completionTaskRec(full, council, { assignee = '', assignee_individual_id = null, due_date = null } = {}) {
  const tracked = !!full?.features?.governance;
  return { ...(tracked ? { seat_gap_id: String(council.id), assignee_individual_id: assignee_individual_id || null } : {}),
    title: completionTask(council, seatsOf(full, council)), link_level: 'council', link_id: String(council.id),
    assignee: String(assignee || '').trim() || null, due_date: due_date || null };
}
/* مهمة إكمال مفتوحة للمجلس؟ seat_gap_id (كصفحة المقاعد وreflectSeatCompletion)، أو بادئة العنوان الثابتة
   («أكمل مقاعد «…»» من هنا، و«أكمل مجلس «…»» من بطاقة المجلس) لما أُنشئ بلا حوكمة */
export function openCompletionTask(full, council) {
  const id = String(council?.id ?? ''), name = council?.name_ar || '';
  return (full?.tasks || []).find(t => !t.done && !t.deleted_at && (String(t.seat_gap_id ?? '') === id
    || (String(t.link_level) === 'council' && String(t.link_id) === id
      && (String(t.title || '').startsWith(`أكمل مقاعد «${name}»`) || String(t.title || '').startsWith(`أكمل مجلس «${name}»`))))) || null;
}

/* نظرة على كل المجالس: الأحوج أولاً */
export function councilsSeatBoard(full, councils) {
  return (councils || []).map(c => { const seats = seatsOf(full, c); return { council: c, seats, sum: seatSummary(seats) }; })
    .sort((a, b) => Number(a.sum.complete) - Number(b.sum.complete) || a.sum.pct - b.sum.pct || String(a.council.name_ar || '').localeCompare(String(b.council.name_ar || ''), 'ar'));
}

/* مرآة مشغّل قاعدة البيانات بعد نجاح الحفظ، بما في ذلك الكتابة في التبويب نفسه. */
export const autoClosed = new Map();   /* مهام أغلقتها المنصة في هذه الجلسة لا شخص (المشغّل أو completion-sync) ← هل قيل ذلك؟ وحدها يجوز فتحها */
export function reflectSeatCompletion(full, table, row) {
  const id = table === 'councils' ? row?.id : table === 'council_seats' ? row?.council_id : null;
  if (!id || !full.tasks?.some(t => t.seat_gap_id === id && !t.done)) return;
  const council = full.councils?.find(c => c.id === id);
  if (!council || !seatSummary(seatsOf(full, council)).complete) return;
  for (const task of full.tasks) if (task.seat_gap_id === id && !task.done) { Object.assign(task, { done: true, done_at: new Date().toISOString() }); autoClosed.set(String(task.id), false); }
}
