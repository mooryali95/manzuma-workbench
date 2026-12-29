/**
 * cards-local.js (v6_118): مرآة صغيرة لدوال البطاقات في الوضع المحلي (التجربة والفحص): حالة الروابط، والرابط، و«حدّث نيابة عنه»،
 * وتأكيد البوابة وإعادتها، والرد، وتأكيد عضو بسيط، و«تراجع». دوال على حالة التخزين s بلا قراءة ولا كتابة.
 * القاعدة هي المرجع: ما فيها من أقفال وحالات نادرة لا يُكرر هنا، ويُختبر في tests/sql/plan-cards.mjs.
 */
import { addDays, riyadhToday } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { reflectSeatCompletion, seatCount } from './seats-model.js';
import { cleanText, sameName, textError } from './card-rules.js';
import { cardItem, dayWhere } from './cards-model.js';
import { addPersonIn } from './data/local-sharing.js';

const S = (v) => (v == null ? '' : String(v));
const same = (a, b) => a != null && b != null && S(a) === S(b);
const deny = (msg, code = 'P0001') => { throw Object.assign(new Error(msg), { code }); };
const now = () => new Date().toISOString();
const rid = () => globalThis.crypto.randomUUID();
const MANY = new Set(['members', 'dates', 'list']);
const TABLES = ['card_people', 'card_reqs', 'card_updates', 'card_entries'];
/* مفتاح الفحص: '0' = كأن v6_118 لم يُطبَّق */
export function localCardsOn() { try { return globalThis.localStorage?.getItem('mw-local-cards') !== '0'; } catch { return true; } }

const works = (s) => ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []);
const councilOfItem = (s, id) => { const w = works(s).find(x => same(x.id, id)); return w ? resolveHome(w, s).councilId : null; };
/* مرآة wb_card_can */
const can = (s, itemId, write, c) => c.owner || (() => { const cid = councilOfItem(s, itemId); return cid != null && (write ? c.write(cid) : c.see(cid)); })();
const gate = (s, itemId, c) => { if (!can(s, itemId, true, c)) deny('لا تملك صلاحية الكتابة في هذه البطاقة', '42501'); };
/* مرآة سياسات القراءة: الأسماء قبل تأكيدها لمن يكتب وحده */
export function visibleCards(s, c) {
  return Object.fromEntries(TABLES.map(t => [t, (s[t] || []).filter(r => !r.deleted_at && can(s, r.item_id, t === 'card_entries', c))]));
}
const text = (v, max, label) => { const e = textError(v, label, max); if (e) deny(e); return cleanText(v) || null; };

/* مرآة wb_card_req_lock: مجلس القائمة يثبت ما دام فيه مقعد أكده هذا المطلوب، ومن لا يراه لا يستبدله */
export function reqLock(s, before, patch, c) {
  if (!('council_id' in patch) || same(patch.council_id, before.council_id) || !(s.councils || []).some(x => same(x.id, before.council_id) && !x.deleted_at)) return;
  if (!c.owner && !c.see(before.council_id)) deny('المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره', '42501');
  if ((s.card_entries || []).some(e => same(e.req_id, before.id) && e.state === 'confirmed' && (s.council_seats || []).some(x => same(x.id, e.seat_id) && same(x.council_id, before.council_id)))) deny('أُكد أعضاء في هذا المجلس، فلا يتغير من هنا');
}
/* مرآة wb_card_ties: جوابان بلا أسماء، ولو كانت البطاقة أو الرابط خارج ما يراه السائل */
const ties = (s, id) => ({ cards: (s.card_people || []).some(p => same(p.individual_id, id) && !p.deleted_at && cardItem(s, p.item_id)),
  link: s.card_links.some(l => same(l.person_id, id) && !l.stopped_at && l.until >= riyadhToday()) });
/* مرآة wb_card_person_used لما يعرفه الوضع المحلي */
const personUsed = (s, id, org) => (s.council_seats || []).some(x => same(x.individual_id, id) && !x.deleted_at) || works(s).some(w => same(w.responsible_id, id) || (w.team_ids || []).some(t => same(t, id)))
  || (s.formation_members || []).some(m => same(m.individual_id, id)) || (s.resource_orgs || []).some(r => same(r.individual_id, id) && !r.deleted_at && !same(r.org_id, org))
  || s.card_people.some(p => same(p.individual_id, id) && !p.deleted_at) || s.card_links.some(l => same(l.person_id, id) && !l.stopped_at) || s.card_updates.some(u => same(u.person_id, id))
  || s.card_entries.some(e => same(e.person_id, id) || same(e.individual_id, id)) || (s.brands || []).some(b => same(b.owner_individual_id, id)) || (s.tasks || []).some(t => same(t.assignee_individual_id, id));

/* مرآة wb_phase_done_on: يوم الإغلاق من أي شاشة أُغلقت البوابة */
export function phaseDoneOn(s, before, row, me) {
  if (before.status === row.status) return row;
  const ups = (s.card_updates || []).filter(u => same(u.gate_id, row.id));
  if (row.status === 'completed') {
    const u = ups.find(x => x.gate_state === 'pending');
    if (u) Object.assign(u, { gate_state: 'confirmed', review_by: me, review_at: now() });
    return { ...row, done_on: row.done_on && row.done_on !== before.done_on ? row.done_on : u?.gate_on || riyadhToday(), reported_on: null };
  }
  if (before.status !== 'completed') return row;
  const u = ups.some(x => x.gate_state === 'pending') ? null : ups.filter(x => x.gate_state === 'confirmed').sort((a, b) => S(b.at).localeCompare(S(a.at)))[0];
  if (u) Object.assign(u, { gate_state: 'pending', gate_reason: null, review_by: null, review_at: null });
  return { ...row, done_on: null, reported_on: u?.gate_since ?? row.reported_on ?? null };
}

/* ─── مرآة wb_card_write بقناة المكتب ─── */
function write(s, item, person, card, key, c) {
  const today = riyadhToday(), at = now(), recs = [], skipped = [];
  const u = { id: rid(), item_id: S(item), person_id: person, channel: 'office', by_user: c.me, at, nothing: false, done: text(card.done, 300, 'تم'), next: text(card.next, 300, 'القادم'),
    no_blocker: false, blocker: text(card.blocker?.text, 300, 'العائق'), blocker_with: null, recs, gate_id: null, gate_name: null, gate_on: null, gate_since: null, evidence: null, gate_state: null, gate_reason: null, reply: null, reply_at: null, send_key: key };
  u.no_blocker = !!card.no_blocker && !u.blocker; if (u.blocker) u.blocker_with = card.blocker.with || null;
  if (card.gate) {
    const g = (s.project_phases || []).find(p => same(p.id, card.gate.id) && same(p.item_id, item));
    if (!g) deny('هذه البوابة لم تعد في البطاقة. حدّث الصفحة');
    if (!card.gate.on) deny('اكتب تاريخ إغلاق البوابة');
    if (card.gate.on > today) deny('تاريخ إغلاق البوابة لا يكون بعد اليوم');
    if (g.status === 'completed') skipped.push({ gate: g.id });
    else {
      for (const x of s.card_updates) if (same(x.gate_id, g.id) && x.gate_state === 'pending') x.gate_state = 'replaced';
      g.reported_on = g.reported_on || today;
      Object.assign(u, { gate_id: S(g.id), gate_name: g.name_ar, gate_on: card.gate.on, gate_since: g.reported_on, evidence: text(card.gate.evidence, 300, 'الدليل'), gate_state: 'pending' });
    }
  }
  const named = new Map(), staged = new Map();
  for (const e of card.entries || []) {
    const q = s.card_reqs.find(r => same(r.id, e.req) && same(r.item_id, item) && !r.deleted_at);
    if (!q) deny('أحد المطلوبات لم يعد في البطاقة. حدّث الصفحة');
    if (q.kind === 'list' && 'closed' in e) { q.closed_at = e.closed ? at : null; named.set(q, named.get(q) || 0); continue; }
    if (q.kind === 'dates' && s.card_entries.some(x => same(x.req_id, q.id) && x.state === 'confirmed')) { skipped.push({ entry: e.id }); continue; }
    const cur = s.card_entries.find(x => same(x.id, e.id));
    if (q.kind === 'members' && cur && 'stage' in e && !('name' in e) && !e.remove) { cur.stage = e.stage; cur.updated_at = at; staged.set(q, (staged.get(q) || 0) + 1); continue; }
    if (cur && (['confirmed', 'unchosen', 'withdrawn'].includes(cur.state) || !same(cur.req_id, q.id))) { skipped.push({ entry: e.id }); continue; }
    if (e.remove) { if (cur) { Object.assign(cur, { state: 'withdrawn', name: null, title: null, value_on: null, value_text: null, updated_at: at }); named.set(q, named.get(q) || 0); } continue; }
    const v = q.kind === 'members' ? { state: 'proposed', name: text(e.name, 80, 'الاسم') || deny('اكتب اسم العضو'), title: text(e.title, 60, 'الصفة'), stage: e.stage || 'named' }
      : q.kind === 'dates' ? { state: 'proposed', value_on: !e.on ? deny('اختر اليوم المقترح') : e.on < today ? deny('اليوم المقترح مضى. اختر يوماً قادماً') : e.on, value_text: text(e.text, 60, 'الوقت') }
      : q.kind === 'list' ? { state: 'recorded', name: text(e.name, 80, 'الاسم') || deny('اكتب الاسم'), value_text: text(e.text, 200, 'الملاحظة') }
      : { state: 'recorded', value_on: q.kind === 'date' ? (!e.on ? deny(`اختر تاريخاً صحيحاً في «${q.title}»`) : e.on > today ? deny(`اليوم لم يأتِ بعد في «${q.title}»`) : e.on) : null, value_text: !['date', 'tick'].includes(q.kind) ? text(e.text, 500, q.title) || deny(`اكتب «${q.title}»`) : null };
    const many = MANY.has(q.kind);
    if (!many) for (const x of s.card_entries) if (same(x.req_id, q.id) && !same(x.id, e.id) && ['recorded', 'returned'].includes(x.state)) Object.assign(x, { state: 'withdrawn', value_on: null, value_text: null });
    if (cur) Object.assign(cur, v, { reason: null, updated_at: at });
    else s.card_entries.push({ id: S(e.id), req_id: S(q.id), item_id: S(item), person_id: person, channel: 'office', created_at: at, updated_at: at, ...v });
    if (many) named.set(q, (named.get(q) || 0) + 1);
    else recs.push({ req: q.id, title: q.title, kind: q.kind, ...(v.value_on ? { on: v.value_on } : {}) });
  }
  for (const [q, n] of named) {
    if (q.kind === 'dates' && n) for (const x of s.card_entries) if (same(x.req_id, q.id) && x.state === 'returned') Object.assign(x, { state: 'withdrawn', value_on: null, value_text: null });   /* اليوم الجديد يحل محل المُعاد */
    const on = s.card_entries.filter(x => same(x.req_id, q.id) && ['proposed', 'returned'].includes(x.state)).map(x => x.value_on);
    if (q.kind === 'dates' && on.length > 3) deny('اقترح 3 أيام على الأكثر');
    if (q.kind === 'dates' && new Set(on).size < on.length) deny('اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة');
    if (q.closed_at && !s.card_entries.some(x => same(x.req_id, q.id) && x.state === 'recorded')) { if (q.closed_at === at) deny('اكتب اسماً واحداً على الأقل قبل «اكتملت القائمة»'); q.closed_at = null; }
    recs.push({ req: q.id, title: q.title, kind: q.kind, n, ...(q.closed_at ? { closed: true } : {}) });
  }
  for (const [q, stages] of staged) recs.push({ req: q.id, title: q.title, kind: q.kind, stages });
  u.nothing = !u.done && !u.next && !u.blocker && !u.no_blocker && !recs.length && !u.gate_id;
  s.card_updates.push(u);
  return { again: false, skipped };
}

/* ─── مرآة wb_card_dates: يوم واحد يُختار، ويُثبَّت على البوابة إن كان داخل أشهرها ─── */
function dates(s, a, c) {
  const q = s.card_reqs.find(r => same(r.id, a.p_req) && r.kind === 'dates' && !r.deleted_at) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  const rows = s.card_entries.filter(e => same(e.req_id, q.id)), open = rows.filter(e => e.state === 'proposed'), at = now(), by = { decided_by: c.me, decided_at: at };
  if (rows.some(e => e.state === 'confirmed')) return { ok: false, code: 'chosen', error: 'اختير يوم من قبل. حدّث الصفحة' };
  const key = (l) => JSON.stringify(l.map(x => [S(x.id), x.on, S(x.text)]).sort());
  if (!open.length || key(open.map(e => ({ id: e.id, on: e.value_on, text: e.value_text }))) !== key(a.p_seen || [])) return { ok: false, code: 'gone', error: 'تغيّرت الأيام المقترحة. راجعها ثم اختر' };
  if (!a.p_pick) {
    const reason = text(a.p_reason, 300, 'السبب') || deny('اكتب سبب الإعادة');
    for (const e of open) Object.assign(e, { state: 'returned', reason, ...by });
    return { ok: true, undo: { kind: 'dates_return', req: q.id, at } };
  }
  const e = open.find(x => same(x.id, a.p_pick)), g = (s.project_phases || []).find(p => same(p.id, q.phase_id) && same(p.item_id, q.item_id) && !p.deleted_at) || null;
  if (!e) return { ok: false, code: 'gone', error: 'تغيّرت الأيام المقترحة. راجعها ثم اختر' };
  const d = e.value_on;
  if (d < riyadhToday()) return { ok: false, code: 'past', error: 'مضى هذا اليوم. اختر غيره أو أعد الأيام بسبب' };
  const why = dayWhere(g && { status: g.status, start: g.start_date, end: g.end_date }, d);
  for (const x of open) Object.assign(x, { state: x === e ? 'confirmed' : 'unchosen', ...by });
  return { ok: true, on: d, why, gate: g?.id ?? null, undo: { kind: 'dates', req: q.id, entry: e.id, ...(why === 'fixed' ? { gate: g.id, start: g.start_date, end: g.end_date } : {}) },
    ...(why === 'fixed' ? { phase: { id: g.id, patch: { start_date: g.is_milestone || d < g.start_date ? d : g.start_date, end_date: d } } } : {}) };
}

/* ─── مرآة wb_card_members: مقعد شاغر، شخص مختار أو جديد ─── */
function members(s, reqId, rows, c) {
  const q = s.card_reqs.find(r => same(r.id, reqId) && r.kind === 'members' && !r.deleted_at) || deny('قائمة الأعضاء غير موجودة');
  gate(s, q.item_id, c);
  const council = (s.councils || []).find(x => same(x.id, q.council_id) && !x.deleted_at && x.status !== 'archived');
  if (!council) return { ok: false, code: 'no_council', error: 'اختر المجلس أولاً، ثم أكّد الأعضاء.' };
  if (!c.write(council.id)) deny('لا تملك صلاحية الكتابة في هذا المجلس', '42501');
  const res = [], undo = [], seats = (s.council_seats ??= []), at = now();
  const row = (no) => seats.find(x => same(x.council_id, council.id) && Number(x.seat_no) === no && !x.deleted_at);
  for (const r of rows) {
    const e = s.card_entries.find(x => same(x.id, r.entry) && same(x.req_id, q.id)), bad = (code, more = {}) => res.push({ entry: r.entry, ok: false, code, ...more });
    if (e?.state !== 'proposed' || e.name !== r.name || S(e.title) !== S(r.title)) { bad('gone'); continue; }
    if (!r.person && !r.new && (s.individuals || []).some(p => !p.deleted_at && sameName(p.name_ar, e.name))) { bad('same_name'); continue; }
    const done = (person, seat) => Object.assign(e, { state: 'confirmed', name: null, title: null, individual_id: S(person), seat_id: seat.id, reason: null, decided_by: c.me, decided_at: at });
    const has = r.person && seats.find(x => same(x.council_id, council.id) && same(x.individual_id, r.person) && !x.deleted_at && x.status !== 'vacant');
    if (has) { undo.push({ entry: e.id, name: e.name, title: e.title, already: true }); done(r.person, has); res.push({ entry: e.id, ok: true, seat: has.seat_no, already: true }); continue; }
    const free = Array.from({ length: seatCount(council) }, (_, i) => i + 1).filter(n => !row(n) || row(n).status === 'vacant').map(no => ({ no, title: row(no)?.title || null }))
      .sort((a, b) => (b.title === e.title && !!e.title) - (a.title === e.title && !!e.title) || !!a.title - !!b.title || a.no - b.no);
    if (!free.length) { bad('full', { seats: seatCount(council) }); continue; }
    if (r.seat ? !free.some(f => f.no === Number(r.seat)) : free[0].title && free[0].title !== e.title) { bad(r.seat ? 'taken' : 'choose_seat', { free }); continue; }
    const no = r.seat ? Number(r.seat) : free[0].no;
    let person = r.person, made = null;
    if (!person) {
      person = made = 'ind_' + rid().replace(/-/g, '');
      if (council.org_id != null) addPersonIn(s, council.org_id, { id: made, name_ar: e.name }, c);
      else (s.individuals ??= []).push({ id: made, name_ar: e.name, affiliation: 'external', affiliation_at: at, created_at: at, updated_at: at });
    }
    let seat = row(no);
    if (!seat) seats.push(seat = { id: 'seat_' + rid(), council_id: S(council.id), seat_no: no, title: null, note: null });
    const status = ['approached', 'agreed'].includes(e.stage) ? 'invited' : 'proposed';
    undo.push({ entry: e.id, name: e.name, title: e.title, made, seat_title: seat.title, status });
    Object.assign(seat, { individual_id: S(person), status, title: seat.title || e.title, status_at: at, updated_at: at });
    done(person, seat); reflectSeatCompletion(s, 'council_seats', seat);
    res.push({ entry: e.id, ok: true, seat: no, status, person, made: !!made });
  }
  return { ok: true, rows: res, undo: { kind: 'members', rows: undo } };
}

/* يعيد { result, phase? }: phase تعديل المرحلة، يكتبه المحوّل بطريقه المعتاد فتُلتقط اللقطة ويُختم البلاغ */
export function runCard(s, fn, a, c) {
  for (const t of [...TABLES, 'card_links']) s[t] ??= [];
  const today = riyadhToday();
  if (fn === 'links_state') {
    const last = new Map();
    for (const l of s.card_links) if (c.owner || s.card_people.some(p => same(p.individual_id, l.person_id) && !p.deleted_at && can(s, p.item_id, true, c))) last.set(l.person_id, l);
    return { result: [...last.values()].map(l => ({ person_id: l.person_id, state: l.stopped_at ? 'stopped' : l.until < today ? 'expired' : 'live', until: l.until, last_opened_at: l.last_opened_at || null, last_sent_at: l.last_sent_at || null, wrong_at: l.wrong_at || null })) };
  }
  if (fn === 'ties') { if (!c.owner && !(s.councils || []).some(x => c.write(x.id))) deny('لا تملك صلاحية الكتابة', '42501'); return { result: ties(s, a.p_person) }; }
  if (fn === 'link') {
    if (!c.owner) deny('الروابط للمالك وحده', '42501');
    const live = s.card_links.find(l => same(l.person_id, a.p_person) && !l.stopped_at);
    if (a.p_action === 'copy') return { result: live && live.until >= today ? { state: 'live', token: live.token, until: live.until } : { state: 'none' } };
    if (a.p_action === 'new' && !(a.p_until >= today && a.p_until <= addDays(today, 200))) deny('اختر يوم انتهاء خلال 200 يوم');
    if (live) live.stopped_at = now();
    if (a.p_action === 'stop') return { result: { state: 'stopped' } };
    const token = (rid() + rid()).replace(/-/g, '');
    const id = rid(); s.card_links.push({ id, person_id: S(a.p_person), token, until: a.p_until, created_at: now() });
    return { result: { state: 'live', id, token, until: a.p_until } };
  }
  if (fn === 'office_send') {
    gate(s, a.p_item, c);
    if (s.card_updates.some(u => u.send_key === a.p_key && same(u.item_id, a.p_item))) return { result: { again: true, skipped: [] } };
    return { result: write(s, a.p_item, a.p_person || null, a.p_card, a.p_key, c) };
  }
  if (fn === 'dates') { const { phase, ...result } = dates(s, a, c); return { result, phase }; }
  if (fn === 'members') return { result: members(s, a.p_req, a.p_rows, c) };
  if (fn === 'return') {
    const e = s.card_entries.find(x => same(x.id, a.p_entry)) || deny('السطر غير موجود'), reason = text(a.p_reason, 300, 'السبب') || deny('اكتب سبب الإعادة');
    gate(s, e.item_id, c);
    if (!['proposed', 'recorded'].includes(e.state) || S(a.p_seen) !== S(e.name || e.value_text || e.value_on)) deny('تغيّر هذا السطر. حدّث الصفحة');
    const was = e.state; Object.assign(e, { state: 'returned', reason, decided_by: c.me, decided_at: now() });
    return { result: { kind: 'entry_return', entry: e.id, state: was } };
  }
  if (fn === 'review') {
    const u = s.card_updates.find(x => same(x.id, a.p_update)) || deny('التحديث غير موجود');
    gate(s, u.item_id, c);
    if (a.p_action === 'reply') { const was = u.reply ?? null; Object.assign(u, { reply: text(a.p_text, 300, 'الرد'), reply_by: c.me, reply_at: now() }); return { result: { kind: 'reply', update: u.id, reply: was } }; }
    const g = (s.project_phases || []).find(p => same(p.id, u.gate_id));
    if (u.gate_state !== 'pending' || !g) deny('لم يعد هذا البلاغ بانتظار التأكيد. حدّث الصفحة');
    if (g.status === 'completed') deny('هذه البوابة مغلقة. حدّث الصفحة');
    if (a.p_action === 'confirm') return { result: { kind: 'gate', update: u.id, status: g.status, progress: g.progress ?? 0 }, phase: { id: g.id, patch: { status: 'completed', progress: 100, done_on: u.gate_on } } };
    Object.assign(u, { gate_state: 'returned', gate_reason: text(a.p_text, 300, 'السبب') || deny('اكتب سبب الإعادة'), review_by: c.me, review_at: now() }); g.reported_on = null;
    return { result: { kind: 'gate_return', update: u.id } };
  }
  if (fn === 'undo') return undo(s, a.p, c);
  if (fn === 'heal') {
    if (!c.owner) deny('للمالك وحده', '42501');
    for (const g of s.project_phases || []) { const u = s.card_updates.find(x => same(x.gate_id, g.id) && x.gate_state === 'pending'); if (u && g.status === 'completed') u.gate_state = 'confirmed'; else if (u || g.reported_on) g.reported_on = u?.gate_since ?? null; }
    return { result: 0 };
  }
  return deny('فعل غير معروف');
}
function undo(s, p, c) {
  if (['gate', 'gate_return', 'reply'].includes(p.kind)) {
    const u = s.card_updates.find(x => same(x.id, p.update)) || deny('التحديث غير موجود');
    gate(s, u.item_id, c);
    if (p.kind === 'reply') { u.reply = p.reply; if (!p.reply) u.reply_at = null; return { result: null }; }
    const g = (s.project_phases || []).find(x => same(x.id, u.gate_id));
    if (!g || u.gate_state !== (p.kind === 'gate' ? 'confirmed' : 'returned') || (p.kind === 'gate') !== (g.status === 'completed')) deny('تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا');
    if (p.kind === 'gate') return { result: null, phase: { id: g.id, patch: { status: p.status, progress: p.progress } } };
    Object.assign(u, { gate_state: 'pending', gate_reason: null }); g.reported_on = u.gate_since;
    return { result: null };
  }
  if (p.kind === 'entry_return') {
    const e = s.card_entries.find(x => same(x.id, p.entry)); if (e?.state !== 'returned') deny('تغيّر السطر بعد فعلك');
    Object.assign(e, { state: p.state, reason: null }); return { result: null };
  }
  if (p.kind === 'dates' || p.kind === 'dates_return') {
    const q = s.card_reqs.find(r => same(r.id, p.req)) || deny('المطلوب غير موجود');
    gate(s, q.item_id, c);
    const rows = s.card_entries.filter(e => same(e.req_id, q.id));
    if (p.kind === 'dates_return') {
      if (rows.some(e => ['proposed', 'confirmed'].includes(e.state))) deny('تغيّرت الأيام المقترحة بعد فعلك');
      for (const e of rows) if (e.state === 'returned' && e.decided_at === p.at) Object.assign(e, { state: 'proposed', reason: null });
      return { result: null };
    }
    const e = rows.find(x => same(x.id, p.entry)), g = p.gate == null ? null : (s.project_phases || []).find(x => same(x.id, p.gate));
    if (e?.state !== 'confirmed') deny('تغيّر اختيار اليوم بعد فعلك');
    if (p.gate != null && (!g || g.status === 'completed' || g.end_date !== e.value_on || g.start_date !== (g.is_milestone || e.value_on < p.start ? e.value_on : p.start))) deny('تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا');
    for (const x of rows) if (x === e || x.state === 'unchosen' && x.decided_at === e.decided_at) x.state = 'proposed';
    return { result: null, ...(g ? { phase: { id: g.id, patch: { start_date: p.start, end_date: p.end } } } : {}) };
  }
  if (p.kind === 'person_link') {
    if (!c.owner) deny('الروابط للمالك وحده', '42501');
    for (const l of s.card_links) if (l.id === p.link && same(l.person_id, p.person) && !l.stopped_at) l.stopped_at = now();
    if (p.made && !personUsed(s, p.person, p.org)) { s.individuals = s.individuals.filter(x => !same(x.id, p.person)); s.resource_orgs = (s.resource_orgs || []).filter(x => !same(x.individual_id, p.person)); }
    return { result: null };
  }
  for (const r of [...p.rows].reverse()) {
    const e = s.card_entries.find(x => same(x.id, r.entry)); if (e?.state !== 'confirmed') deny('تغيّر السطر بعد فعلك');
    if (!r.already) {
      const seat = s.council_seats.find(x => same(x.id, e.seat_id));
      if (!same(seat?.individual_id, e.individual_id) || seat.status !== r.status) deny('تغيّر المقعد بعد التأكيد. فرّغه من صفحة المجلس');
      Object.assign(seat, { status: 'vacant', individual_id: null, title: r.seat_title ?? null, status_at: now(), updated_at: now() });
      if (r.made) { s.individuals = s.individuals.filter(x => !same(x.id, r.made)); s.resource_orgs = (s.resource_orgs || []).filter(x => !same(x.individual_id, r.made)); }
    }
    Object.assign(e, { state: 'proposed', name: r.name, title: r.title ?? null, individual_id: null, seat_id: null });
  }
  return { result: null };
}
