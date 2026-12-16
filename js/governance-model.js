/* لا تستنتج ملكية أو صلاحية من علاقة إشراف أو من اسم. */
import { riyadhToday } from './dates.js';

const same = (a, b) => a != null && b != null && String(a) === String(b);
export const activeOn = (row, date = riyadhToday()) => !row.deleted_at &&
  (!row.valid_from || row.valid_from <= date) && (!row.valid_until || date < row.valid_until);

export function membership(full, individualId, orgId) {
  return full.resource_orgs?.find(r => !r.deleted_at && same(r.individual_id, individualId) && same(r.org_id, orgId));
}
export function affiliationIn(full, person, orgId) {
  if (!orgId || !full.features?.governance) return person?.affiliation ?? null;
  return membership(full, person?.id, orgId)?.affiliation ?? null;
}
export function personOptions(full) {
  return (full.individuals || []).filter(p => !p.deleted_at).map(p => ({
    value: String(p.id), label: (p.name_ar || '') + ' · ' + p.id
  })).sort((a, b) => a.label.localeCompare(b.label, 'ar'));
}
export function taskIdentity(full, patch, prev = null) {
  if (!full?.features?.governance) return patch;
  if (patch.assignee_individual_id) {
    const person = full.individuals?.find(p => !p.deleted_at && same(p.id, patch.assignee_individual_id));
    if (!person) throw new Error('اختر فرداً متاحاً من الدليل');
    return { ...patch, assignee: person.name_ar };
  }
  if (prev?.assignee_individual_id && 'assignee' in patch && patch.assignee !== prev.assignee)
    return { ...patch, assignee_individual_id: null };
  return patch;
}

/* سعة الفرد هي عدد مقاعده المتزامنة في الكيان بما فيها الدعوات والترشيحات. */
export function loadIn(full, personId, orgId) {
  const ids = new Set((full.councils || []).filter(c => !c.deleted_at && c.is_active !== false && same(c.org_id, orgId)).map(c => String(c.id)));
  const used = (full.council_seats || []).filter(s => !s.deleted_at && s.status !== 'vacant' &&
    ids.has(String(s.council_id)) && same(s.individual_id, personId)).length;
  const capacity = membership(full, personId, orgId)?.capacity ?? null;
  return { used, capacity, state: capacity == null ? 'unset' : used < capacity ? 'available' : used === capacity ? 'full' : 'over' };
}

export const termsOf = (full, id) => (full.council_terms || []).filter(t => !t.deleted_at && same(t.council_id, id))
  .sort((a, b) => String(b.starts_on || '').localeCompare(a.starts_on || ''));
export function termPlan(full, council, fields, today = riyadhToday()) {
  const terms = termsOf(full, council.id);
  const previous = terms.find(t => t.state !== 'planned');
  const starts_on = String(fields.starts_on || '');
  const seat_count = Number(fields.seat_count);
  const delegation = String(fields.delegation || '').trim();
  if (!/^\d{4}-\d\d-\d\d$/.test(starts_on) || !Number.isFinite(Date.parse(starts_on)) ||
      new Date(starts_on).toISOString().slice(0, 10) !== starts_on || starts_on < today || starts_on <= (previous?.starts_on || ''))
    throw new Error('اختر تاريخاً من اليوم فصاعداً بعد بداية الدورة الحالية');
  if (!Number.isInteger(seat_count) || seat_count < 1 || seat_count > 30) throw new Error('اختر من ١ إلى ٣٠ مقعداً');
  if (delegation.length > 500) throw new Error('حد التفويض ٥٠٠ حرف');
  return { starts_on, seat_count, delegation: delegation || null };
}
export function gapActions(seats) {
  return seats.filter(s => !s.over && s.status !== 'confirmed').map(s => ({
    no: s.no, action: s.status === 'vacant' ? 'ترشيح' : s.status === 'invited' ? 'متابعة الدعوة' : 'مراجعة الترشيح'
  }));
}

/* المعاينة المحلية تنفذ انتقالاً واحداً مقابل الدالة الذرية في الخادم. */
export function startLocalTerm(full, termId, today = riyadhToday()) {
  const term = full.council_terms?.find(t => same(t.id, termId) && t.state === 'planned' && !t.deleted_at);
  const council = full.councils?.find(c => same(c.id, term?.council_id) && !c.deleted_at);
  if (!term || !council || term.starts_on > today) throw new Error('لم يحن موعد الدورة أو بدأت بالفعل');
  const current = termsOf(full, council.id).find(t => t.state === 'active');
  if (current && current.starts_on >= today) throw new Error('بدأت دورة اليوم');
  const rows = (full.council_seats || []).filter(s => !s.deleted_at && same(s.council_id, council.id));
  const archived = current || { id: 'initial-' + term.id, council_id: council.id, starts_on: '' };
  if (!current) full.council_terms.push(archived);
  Object.assign(archived, { state: 'closed', ends_on: today, seat_count: council.seat_count || 6,
    roster: rows.map(({ seat_no, title, status, individual_id }) => ({ seat_no, title, status, individual_id })) });
  for (const row of rows) row.deleted_at = new Date().toISOString();
  council.seat_count = term.seat_count;
  Object.assign(term, { state: 'active', starts_on: today });
}
