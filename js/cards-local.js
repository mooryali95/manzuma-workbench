/**
 * cards-local.js (v6_118 و v6_119): مرآة دوال البطاقات في الوضع المحلي (التجربة والفحص): حالة الروابط، والرابط، و«حدّث نيابة عنه»،
 * وتأكيد البوابة وإعادتها، والرد، وتأكيد الأعضاء والأجوبة، واختيار اليوم، ورأس البطاقة، و«تراجع». دوال على حالة التخزين s بلا قراءة ولا كتابة.
 * القاعدة هي المرجع، وtests/sql/card-contract.mjs يقارن المرآة بها فعلاً فعلاً. الأقفال وحدها لا تُكرر هنا.
 */
import { addDays, riyadhToday } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { reflectSeatCompletion, seatCount } from './seats-model.js';
import { cleanText, count, sameName, textError } from './card-rules.js';
import { cardItem, decidable, entrySeen, seatOfEntry, dayWhere } from './cards-model.js';
import { addPersonIn } from './data/local-sharing.js';

const S = (v) => (v == null ? '' : String(v));
const same = (a, b) => a != null && b != null && S(a) === S(b);
const deny = (msg, code = 'P0001') => { throw Object.assign(new Error(msg), { code }); };
/* وقت كل فعل بعد الذي قبله، ولو كانا في الجزء نفسه من الثانية: «تراجع» وذاكرة البوابة يقارنان الأوقات */
let tick = 0;
const now = () => { tick = Math.max(Date.now(), tick + 1); return new Date(tick).toISOString(); };
const rid = () => globalThis.crypto.randomUUID();
const MANY = new Set(['members', 'dates', 'list']), LAST_DAY = '2035-12-31', HOUR = 36e5;
const STALE = 'تغيّر المطلوب. حدّث الصفحة';
const TABLES = ['card_people', 'card_reqs', 'card_updates', 'card_entries', 'card_asks'];
/* مفتاح الفحص: '0' = كأن v6_118 لم يُطبَّق · '118' = طُبّق v6_118 وحده، بلا أعمدة v6_119 ولا أفعالها */
const mode = () => { try { return globalThis.localStorage?.getItem('mw-local-cards') ?? null; } catch { return null; } };
export const localCardsOn = () => mode() !== '0';
export const localAnswersOn = () => !['0', '118'].includes(mode());
/* v6_120: إضافة المطلوب وإزالته و«غيّر الموعد» وطلب التعديل. المفتاح نفسه يطفئ «وحّد» (js/work-merge-local.js) */
export const localHeadOn = () => { try { return localAnswersOn() && globalThis.localStorage?.getItem('mw-local-unify') !== '0'; } catch { return localAnswersOn(); } };

const works = (s) => ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []);
const councilOfItem = (s, id) => { const w = works(s).find(x => same(x.id, id)); return w ? resolveHome(w, s).councilId : null; };
/* مرآة wb_card_can */
const can = (s, itemId, write, c) => c.owner || (() => { const cid = councilOfItem(s, itemId); return cid != null && (write ? c.write(cid) : c.see(cid)); })();
const gate = (s, itemId, c) => { if (!can(s, itemId, true, c)) deny('لا تملك صلاحية الكتابة في هذه البطاقة', '42501'); };
/* مرآة سياسات القراءة: الأسماء قبل تأكيدها وطلبات التعديل لمن يكتب وحده */
export function visibleCards(s, c) {
  return Object.fromEntries(TABLES.map(t => [t, (s[t] || []).filter(r => !r.deleted_at && can(s, r.item_id, ['card_entries', 'card_asks'].includes(t), c))]));
}
const text = (v, max, label) => { const e = textError(v, label, max); if (e) deny(e); return cleanText(v) || null; };

/* مرآة wb_card_req_lock: مجلس القائمة يثبت ما دام فيه مقعد حي أكده هذا المطلوب، ومن لا يراه لا يستبدله */
export function reqLock(s, before, patch, c) {
  if (!('council_id' in patch) || same(patch.council_id, before.council_id) || !(s.councils || []).some(x => same(x.id, before.council_id) && !x.deleted_at)) return;
  if (!c.owner && !c.see(before.council_id)) deny('المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره', '42501');
  if ((s.card_entries || []).some(e => same(e.req_id, before.id) && e.state === 'confirmed' && same(seatOfEntry(s, e)?.council_id, before.council_id))) deny('أُكد أعضاء في هذا المجلس، فلا يتغير من هنا');
}
/* مرآة wb_card_ties: جوابان بلا أسماء، ولو كانت البطاقة أو الرابط خارج ما يراه السائل */
const ties = (s, id) => ({ cards: (s.card_people || []).some(p => same(p.individual_id, id) && !p.deleted_at && cardItem(s, p.item_id)),
  link: s.card_links.some(l => same(l.person_id, id) && !l.stopped_at && l.until >= riyadhToday()) });
/* مرآة wb_card_person_used لما يعرفه الوضع المحلي */
const personUsed = (s, id, org) => (s.council_seats || []).some(x => same(x.individual_id, id) && !x.deleted_at) || works(s).some(w => same(w.responsible_id, id) || (w.team_ids || []).some(t => same(t, id)))
  || (s.formation_members || []).some(m => same(m.individual_id, id)) || (s.resource_orgs || []).some(r => same(r.individual_id, id) && !r.deleted_at && !same(r.org_id, org))
  || s.card_people.some(p => same(p.individual_id, id) && !p.deleted_at) || s.card_links.some(l => same(l.person_id, id) && !l.stopped_at) || [...s.card_updates, ...s.card_asks].some(u => same(u.person_id, id))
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

/* ─── مرآة wb_card_write بقناة المكتب ───
   v119 = false: كما في v6_118 تماماً. وفي v6_119: النص الفارغ = بلا قيمة، والمفتاح الغائب لا يمس ما في السطر */
const STAGE_KEYS = ['named', 'approached', 'agreed'], CHOICE_KEYS = ['accepted', 'declined', 'waiting'];
const SINGLE_GONE = { state: 'withdrawn', value_on: null, value_text: null };
function write(s, item, person, card, key, c, v119) {
  const today = riyadhToday(), at = now(), recs = [], skipped = [];
  const day = (v) => S(v) || null, skip = (e, q, why) => skipped.push(v119 ? { entry: S(e.id), req: S(q.id), why } : { entry: S(e.id) });
  const wiped = v119 ? { org: null, time_text: null, choice: null, offer_seen: null, ok_at: null } : {};
  const u = { id: rid(), item_id: S(item), person_id: person, channel: 'office', by_user: c.me, at, nothing: false, done: text(card.done, 300, 'تم'), next: text(card.next, 300, 'القادم'),
    no_blocker: false, blocker: text(card.blocker?.text, 300, 'العائق'), blocker_with: null, recs, gate_id: null, gate_name: null, gate_on: null, gate_since: null, evidence: null, gate_state: null, gate_reason: null, reply: null, reply_at: null, send_key: key };
  u.no_blocker = !!card.no_blocker && !u.blocker;
  if (u.blocker) { u.blocker_with = (v119 ? S(card.blocker.with) : card.blocker.with) || null; if (u.blocker_with && !['manager', 'office', 'entity'].includes(u.blocker_with)) deny('اختر عند من العائق'); }
  if (v119) u.blocker_from = u.blocker ? text(card.blocker.from, 80, 'ممن') : null;
  if (card.gate && typeof card.gate === 'object') {
    const g = (s.project_phases || []).find(p => same(p.id, card.gate.id) && same(p.item_id, item));
    if (!g) deny('هذه البوابة لم تعد في البطاقة. حدّث الصفحة');
    if (!card.gate.on) deny('اكتب تاريخ إغلاق البوابة');
    if (card.gate.on > today) deny('تاريخ إغلاق البوابة لا يكون بعد اليوم');
    if (card.gate.on < addDays(today, -366)) deny('تاريخ إغلاق البوابة أقدم من سنة. راجعه');
    const evidence = text(card.gate.evidence, 300, 'الدليل');
    if (g.status === 'completed') skipped.push(v119 ? { gate: S(g.id), why: 'closed' } : { gate: S(g.id) });
    else {
      for (const x of s.card_updates) if (same(x.gate_id, g.id) && x.gate_state === 'pending') x.gate_state = 'replaced';
      g.reported_on = g.reported_on || today;
      Object.assign(u, { gate_id: S(g.id), gate_name: g.name_ar, gate_on: card.gate.on, gate_since: g.reported_on, evidence, gate_state: 'pending' });
    }
  }
  const touched = new Map(), staged = new Map(), stages = v119 ? [...STAGE_KEYS, 'declined'] : STAGE_KEYS;
  if ((card.entries || []).length > 40) deny('أرسل 40 سطراً على الأكثر في المرة');
  for (const e of card.entries || []) {
    const q = s.card_reqs.find(r => same(r.id, e.req) && same(r.item_id, item) && !r.deleted_at);
    if (!q) deny('أحد المطلوبات لم يعد في البطاقة. حدّث الصفحة');
    if (q.kind === 'list' && 'closed' in e) { q.closed_at = e.closed ? at : null; touched.set(q, touched.get(q) || 0); continue; }
    const cur = s.card_entries.find(x => same(x.id, e.id));
    if (q.kind === 'members' && cur && same(cur.req_id, q.id) && 'stage' in e && !('name' in e) && !e.remove && ['proposed', 'returned', 'confirmed'].includes(cur.state)) {
      if (!stages.includes(e.stage)) deny('حالة العضو غير معروفة');
      Object.assign(cur, { stage: e.stage, updated_at: at, ...(v119 ? { ok_at: null, ...('org' in e ? { org: text(e.org, 80, 'الجهة') } : {}) } : {}) }); staged.set(q, (staged.get(q) || 0) + 1); continue;
    }
    if (cur && (['confirmed', 'unchosen', 'withdrawn'].includes(cur.state) || !same(cur.req_id, q.id))) {
      if (!(cur.state === 'withdrawn' && e.remove)) skip(e, q, !same(cur.req_id, q.id) ? 'taken' : cur.state === 'confirmed' ? 'confirmed' : 'closed');
      continue;
    }
    if (q.kind === 'dates' && s.card_entries.some(x => same(x.req_id, q.id) && x.state === 'confirmed')) { skip(e, q, 'chosen'); continue; }
    if (e.remove) { if (cur) { Object.assign(cur, SINGLE_GONE, wiped, { name: null, title: null, updated_at: at }); touched.set(q, touched.get(q) || 0); } continue; }
    /* سطر جديد في «الوقت والمكان» أو «الوثائق» ولمطلوبه جواب قائم، أياً كان كاتبه: ما لم يذكره يبقى منه، والفارغ يمحو */
    const old = cur || (v119 && ['place', 'docs'].includes(q.kind) ? s.card_entries.filter(x => same(x.req_id, q.id) && ['recorded', 'returned'].includes(x.state)).sort((x, y) => S(y.updated_at).localeCompare(S(x.updated_at)) || S(x.id).localeCompare(S(y.id)))[0] : null);
    const v = valueOf(q, cur || !old || 'text' in e ? e : { ...e, text: old.value_text }, old, today, v119, stages, day), many = MANY.has(q.kind);
    if (v119) v.ok_at = null;
    if (!many) for (const x of s.card_entries) if (same(x.req_id, q.id) && !same(x.id, e.id) && ['recorded', 'returned'].includes(x.state)) Object.assign(x, SINGLE_GONE, wiped, { updated_at: at });
    if (cur) Object.assign(cur, v, { reason: null, updated_at: at });
    else s.card_entries.push({ id: S(e.id), req_id: S(q.id), item_id: S(item), person_id: person, channel: 'office', created_at: at, updated_at: at, ...v });
    if (many) touched.set(q, (touched.get(q) || 0) + 1);
    else recs.push({ req: S(q.id), title: q.title, kind: q.kind, ...(q.kind === 'date' ? { on: v.value_on } : {}) });
  }
  for (const [q, n] of touched) {
    const rows = s.card_entries.filter(x => same(x.req_id, q.id));
    if (q.kind === 'dates') {
      if (n) for (const x of rows) if (x.state === 'returned') Object.assign(x, SINGLE_GONE, wiped, { updated_at: at });   /* اليوم الجديد يحل محل المُعاد */
      const groups = new Map();   /* v6_119: الحد لكل شخص وحده، فيقبل المدير والمساعد اليوم المقترح نفسه */
      for (const x of rows) if (['proposed', 'returned'].includes(x.state)) { const k = v119 ? S(x.person_id) : ''; groups.set(k, [...(groups.get(k) || []), x.value_on]); }
      if ([...groups.values()].some(on => on.length > 3)) deny('اقترح 3 أيام على الأكثر');
      if ([...groups.values()].some(on => new Set(on).size < on.length)) deny('اليوم نفسه مكتوب مرتين. اختر أياماً مختلفة');
    } else if (rows.filter(x => ['proposed', 'recorded', 'returned', 'confirmed'].includes(x.state)).length > 60) deny('القائمة طويلة جداً: 60 اسماً على الأكثر');
    if (q.closed_at && !rows.some(x => x.state === 'recorded')) { if (q.closed_at === at) deny('اكتب اسماً واحداً على الأقل قبل «اكتملت القائمة»'); q.closed_at = null; }
    recs.push({ req: S(q.id), title: q.title, kind: q.kind, n, ...(q.closed_at ? { closed: true } : {}) });
  }
  for (const [q, n] of staged) recs.push({ req: S(q.id), title: q.title, kind: q.kind, stages: n });
  u.nothing = !u.done && !u.next && !u.blocker && !u.no_blocker && !recs.length && !u.gate_id;
  s.card_updates.push(u);
  return { again: false, skipped };
}
/* ما يُكتب في السطر حسب نوع المطلوب. keep: المفتاح الغائب يُبقي ما كان */
function valueOf(q, e, cur, today, v119, stages, day) {
  const keep = (k, col, read) => (k in e ? read(e[k]) : cur?.[col] ?? null);
  const names = (say) => { const n = text(e.name, 80, 'الاسم'); return n && [...n].length > 1 ? n : deny(say); };
  if (q.kind === 'members') {
    const name = names('اكتب اسم العضو'), stage = (v119 ? S(e.stage) : e.stage) || 'named';
    if (!stages.includes(stage)) deny('حالة العضو غير معروفة');
    const org = v119 ? { org: keep('org', 'org', (v) => text(v, 80, 'الجهة')) } : {};
    return { state: 'proposed', name, title: text(e.title, 60, 'الصفة'), stage, ...org };
  }
  if (q.kind === 'dates') {
    const on = day(e.on);
    if (!on || on > LAST_DAY) deny('اختر اليوم المقترح');
    if (on < today) deny('اليوم المقترح مضى. اختر يوماً قادماً');
    return { state: 'proposed', value_on: on, value_text: text(e.text, 60, 'الوقت'), ...(v119 ? { offer_seen: 'offer' in e ? day(e.offer) : cur?.value_on === on ? cur.offer_seen ?? null : null } : {}) };
  }
  if (q.kind === 'list') return { state: 'recorded', name: names('اكتب الاسم'), value_text: text(e.text, 200, 'الملاحظة') };
  if (v119 && q.kind === 'place') {
    const time_text = keep('time', 'time_text', (v) => text(v, 60, 'الوقت')), value_text = text(e.text, 500, 'المكان');
    if (!time_text && !value_text) deny('اكتب الوقت أو المكان');
    return { state: 'recorded', time_text, value_text, value_on: null };
  }
  if (v119 && q.kind === 'docs') {
    const on = keep('on', 'value_on', day);
    if (on && 'on' in e) docsDay(on, on === cur?.value_on ? on : today);
    const value_text = text(e.text, 500, 'من يجهّزها');
    if (!value_text && !on) deny('اكتب من يجهّز الوثائق أو متى تكون جاهزة');
    return { state: 'recorded', value_text, value_on: on };
  }
  if (v119 && q.kind === 'decision') {
    const given = 'choice' in e ? S(e.choice) || null : undefined, choice = given === undefined ? cur?.choice ?? null : given;
    if (choice && !CHOICE_KEYS.includes(choice)) deny('اختر القرار');
    const same = given === undefined || (choice === cur?.choice && !('on' in e)), on = !choice || choice === 'waiting' ? null : same ? cur?.value_on ?? null : day(e.on);
    if (choice && choice !== 'waiting' && !same) { if (!on) deny('اختر يوم القرار'); if (on > today) deny('يوم القرار لم يأتِ بعد'); if (on < '2026-01-01') deny('راجع سنة القرار'); }
    const value_text = text(e.text, 500, choice ? 'الملاحظة' : q.title);
    if (!choice && !value_text) deny(`اكتب «${q.title}»`);
    return { state: 'recorded', choice, value_on: on, value_text };
  }
  if (q.kind === 'date') {
    const on = day(e.on);
    if (!on || on < '2026-01-01') deny(`اختر تاريخاً صحيحاً في «${q.title}»`);
    if (on > today) deny(`اليوم لم يأتِ بعد في «${q.title}»`);
    return { state: 'recorded', value_on: on, value_text: null };
  }
  return { state: 'recorded', value_on: null, value_text: q.kind === 'tick' ? null : text(e.text, 500, q.title) || deny(`اكتب «${q.title}»`) };
}
const docsDay = (on, today) => { if (on < today) deny('اليوم الذي تكون فيه الوثائق جاهزة مضى. اختر يوماً قادماً'); if (on > LAST_DAY) deny('راجع سنة جاهزية الوثائق'); };

/* ─── موعد البوابة (v6_119): آخر يوم مؤكد داخل أشهرها الأصلية، وإلا موعدها الأصلي ───
   الذاكرة في s._cardGateMemo بمعرّف البوابة: { orig_start, orig_end, set_start, set_end, since }. لا تخرج من المخزن: لا إلى الصفحة ولا إلى النسخة الاحتياطية */
const memos = (s) => (s._cardGateMemo ??= {});
const origOf = (g, m) => ({ status: g.status, start: m.orig_start, end: m.orig_end });
function gateCalc(s, g, m, except = null) {
  const reqs = new Set(s.card_reqs.filter(r => r.kind === 'dates' && !r.deleted_at && same(r.phase_id, g.id) && same(r.item_id, g.item_id)).map(r => S(r.id)));
  const days = s.card_entries.filter(e => e.state === 'confirmed' && reqs.has(S(e.req_id)) && S(e.decided_at) >= m.since && dayWhere({ start: m.orig_start, end: m.orig_end }, S(e.value_on)) === 'fixed');
  const d = days.filter(e => !same(e.id, except)).map(e => e.value_on).sort().at(-1), its = days.some(e => same(e.id, except));
  return d ? { start: g.is_milestone || !m.orig_start || d < m.orig_start ? d : m.orig_start, end: d, any: true, its } : { start: m.orig_start, end: m.orig_end, any: false, its };
}
const nn = (v) => v ?? null, phaseTo = (g, d) => (nn(g.start_date) === nn(d.start) && nn(g.end_date) === nn(d.end) ? null : { id: g.id, patch: { start_date: d.start, end_date: d.end } });

/* ─── مرآة wb_card_dates: يوم واحد يُختار، ويُثبَّت على البوابة إن كان داخل أشهرها ─── */
function dates(s, a, c, v119) {
  const q = s.card_reqs.find(r => same(r.id, a.p_req) && r.kind === 'dates' && !r.deleted_at) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  const reason = text(a.p_reason, 300, 'السبب');
  const rows = s.card_entries.filter(e => same(e.req_id, q.id)), open = rows.filter(e => e.state === 'proposed'), at = now(), by = { decided_by: c.me, decided_at: at };
  if (rows.some(e => e.state === 'confirmed')) return { ok: false, code: 'chosen', error: 'اختير يوم من قبل. حدّث الصفحة' };
  const key = (l) => JSON.stringify(l.map(x => [S(x.id), x.on, S(x.text)]).sort());
  if (!(a.p_seen || []).length || key(open.map(e => ({ id: e.id, on: e.value_on, text: e.value_text }))) !== key(a.p_seen)) return { ok: false, code: 'gone', error: 'تغيّرت الأيام المقترحة. راجعها ثم اختر' };
  if (!a.p_pick) {
    if (!reason) deny('اكتب سبب الإعادة');
    for (const e of open) Object.assign(e, { state: 'returned', reason, ...by });
    return { ok: true, undo: { kind: 'dates_return', req: q.id } };
  }
  const e = open.find(x => same(x.id, a.p_pick)), g = (s.project_phases || []).find(p => same(p.id, q.phase_id) && same(p.item_id, q.item_id) && !p.deleted_at) || null;
  if (!e) return { ok: false, code: 'gone', error: 'تغيّرت الأيام المقترحة. راجعها ثم اختر' };
  const d = e.value_on, was = g && { start: nn(g.start_date), end: nn(g.end_date) };
  if (d < riyadhToday()) return { ok: false, code: 'past', error: 'مضى هذا اليوم. اختر غيره أو أعد الأيام بسبب' };
  let m = v119 && g?.end_date ? memos(s)[g.id] : null;
  if (v119 && g?.end_date && (!m || nn(m.set_start) !== was.start || m.set_end !== was.end)) m = { orig_start: was.start, orig_end: was.end, set_start: was.start, set_end: was.end, since: at };
  const why = dayWhere(m ? origOf(g, m) : g && { status: g.status, ...was }, d);
  for (const x of open) Object.assign(x, { state: x === e ? 'confirmed' : 'unchosen', ...by });
  const fixed = why === 'fixed', to = !fixed ? null : m ? gateCalc(s, g, m) : { start: g.is_milestone || !g.start_date || d < g.start_date ? d : g.start_date, end: d };
  if (fixed && m) memos(s)[g.id] = { ...m, set_start: to.start, set_end: to.end };
  return { ok: true, on: d, why, gate: g?.id ?? null, ...(fixed && m ? { gate_on: to.end } : {}), undo: { kind: 'dates', req: q.id, entry: e.id, ...(fixed ? { gate: g.id, ...was } : {}) }, phase: to && phaseTo(g, to) };
}
const GATE_MOVED = 'تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا';
/* تراجع اختيار اليوم: الموعد يُحسب من الأصل المحفوظ بلا هذا اليوم، فيعود كما كان قبل التأكيد مهما كان الترتيب */
function undoDates(s, p, c, v119) {
  const q = s.card_reqs.find(r => same(r.id, p.req) && r.kind === 'dates' && !r.deleted_at) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  const rows = s.card_entries.filter(e => same(e.req_id, q.id));
  if (p.kind === 'dates_return') {
    const at = rows.filter(e => e.state === 'returned' && e.decided_by === c.me && recent(e.decided_at)).map(e => e.decided_at).sort().at(-1);
    if (!at || rows.some(e => ['proposed', 'confirmed'].includes(e.state))) deny('تغيّرت الأيام المقترحة بعد فعلك');
    for (const e of rows) if (e.state === 'returned' && e.decided_at === at) Object.assign(e, { state: 'proposed', reason: null, ...FREE });
    return { result: null };
  }
  const e = rows.find(x => same(x.id, p.entry)), on = (v119 ? q.phase_id : p.gate) ?? null;
  const g = on == null ? null : (s.project_phases || []).find(x => same(x.id, on) && same(x.item_id, q.item_id)) || null;
  if (v119 && p.gate != null && !same(p.gate, q.phase_id)) deny(STALE);
  if (e?.state !== 'confirmed' || e.decided_by !== c.me || !recent(e.decided_at)) deny('تغيّر اختيار اليوم بعد فعلك');
  let phase = null;
  if (v119) {
    const m = g ? memos(s)[g.id] : null;
    if (p.gate != null && !m) deny(GATE_MOVED);
    if (m) {
      const b = gateCalc(s, g, m, e.id);
      if (b.its && (nn(b.start) !== nn(m.set_start) || b.end !== m.set_end)) {   /* يوم لم يُحسب على البوابة لا يحرّكها برجوعه */
        if (g.status === 'completed' || nn(g.start_date) !== nn(m.set_start) || g.end_date !== m.set_end) deny(GATE_MOVED);
        phase = phaseTo(g, b); Object.assign(m, { set_start: nn(b.start), set_end: b.end });
      }
      if (!b.any) delete memos(s)[g.id];
    }
  } else if (p.gate != null) {
    if (!g || g.status === 'completed' || g.end_date !== e.value_on || nn(g.start_date) !== (g.is_milestone || !p.start || e.value_on < p.start ? e.value_on : p.start)) deny(GATE_MOVED);
    phase = phaseTo(g, p);
  }
  const at = e.decided_at;
  for (const x of rows) if (x === e || (x.state === 'unchosen' && x.decided_at === at)) Object.assign(x, { state: 'proposed', ...FREE });
  return { result: null, phase };
}
const FREE = { decided_by: null, decided_at: null }, recent = (at) => Date.parse(at) > Date.now() - HOUR;

/* ─── مرآة wb_card_decide: تأكيد أجوبة مطلوب واحد، أو إعادة جواب واحد بسبب ─── */
function decide(s, a, c) {
  const reason = text(a.p_reason, 300, 'السبب'), list = Array.isArray(a.p_rows) ? a.p_rows : [], ids = new Set(list.map(r => S(r.entry))), rowOf = (id) => s.card_entries.find(e => same(e.id, id));
  const q = s.card_reqs.find(r => same(r.id, [...ids].map(id => rowOf(id)?.req_id).filter(Boolean).map(S).sort()[0]));
  if (q) gate(s, q.item_id, c);
  if (!q || q.deleted_at || !decidable(q.kind) || list.length > 60 || ids.size !== list.length) deny(STALE);
  if (a.p_reason != null && !reason) deny('اكتب سبب الإعادة');
  if (reason && list.length !== 1) deny('أعد إجابة واحدة في المرة');
  const at = now(), key = (o) => JSON.stringify(Object.entries(o || {}).filter(([, v]) => v != null).sort(([x], [y]) => (x < y ? -1 : 1)));
  const rows = list.map(r => {
    const e = rowOf(r.entry);
    if (!e || !same(e.req_id, q.id) || e.state !== 'recorded' || key(entrySeen(e)) !== key(r.seen)) deny(STALE);
    if (!reason && e.choice === 'waiting') deny('لم يُقرَّر بعد، فلا يؤكد');
    return e;
  });
  if (reason) { Object.assign(rows[0], { state: 'returned', reason, decided_by: c.me, decided_at: at }); return { kind: 'entry_return', entry: rows[0].id, state: 'recorded' }; }   /* ok_at يبقى: «تراجع» يعيد «أكّده المكتب» */
  const fresh = rows.filter(e => !e.ok_at);
  for (const e of fresh) Object.assign(e, { ok_at: at, decided_by: c.me, decided_at: at });
  return { kind: 'decide', rows: fresh.map(e => e.id).sort() };
}

/* ─── مرآة wb_card_edit: رأس البطاقة واليوم المقترح والمقاعد. back: تراجع، فلا يُفحص اليوم الماضي ─── */
const seatsWord = (n) => count(n, 'مقعد واحد', 'مقعدان', 'مقاعد', 'مقعداً');
function edit(s, a, c, back = false) {
  const today = riyadhToday(), patch = a.p_patch || {}, seen = a.p_seen || {}, set = {}, was = {};
  gate(s, a.p_item, c);
  const item = works(s).find(x => same(x.id, a.p_item) && x.card_type && x.is_active !== false && !x.deleted_at && !x.archived_at) || deny('البطاقة غير موجودة');
  const off = patch.offers || {}, sts = patch.seats || {}, ids = (o) => JSON.stringify(Object.keys(o || {}).sort());
  if (Object.keys(patch).some(k => !['partner', 'return_on', 'offers', 'seats'].includes(k)) || ['partner', 'return_on'].some(k => k in patch !== k in seen) || ids(off) !== ids(seen.offers) || ids(sts) !== ids(seen.seats)) deny(STALE);
  const day = (v, past, year) => { const d = S(v) || null; if (d && !back && d < today) deny(past); if (d && d > LAST_DAY) deny(year); return d; };
  const put = (k, was0, v) => { was[k] = nn(was0); set[k] = v; };
  if ('partner' in patch) {
    if (nn(item.card_partner) !== (seen.partner || null)) deny(STALE);
    put('partner', item.card_partner, text(patch.partner, 80, 'الشريك أو الجهة'));
  }
  if ('return_on' in patch) {
    if (nn(item.card_return_on) !== (S(seen.return_on) || null)) deny(STALE);
    put('return_on', item.card_return_on, day(patch.return_on, 'يوم الإعادة مضى. اختر يوماً قادماً', 'راجع سنة يوم الإعادة'));
  }
  for (const k of ['offers', 'seats']) if (k in patch) { set[k] = {}; was[k] = {}; }
  const writes = [];
  for (const id of Object.keys({ ...off, ...sts }).sort()) {
    const q = s.card_reqs.find(r => same(r.id, id) && same(r.item_id, a.p_item) && !r.deleted_at);
    if (!q || (id in off && q.kind !== 'dates') || (id in sts && q.kind !== 'members')) deny(STALE);
    if (id in off) {
      if (s.card_entries.some(e => same(e.req_id, q.id) && e.state === 'confirmed')) deny('اختير يوم من قبل. حدّث الصفحة');
      if (nn(q.offer_on) !== (S(seen.offers[id]) || null)) deny(STALE);
      const on = day(off[id], 'اليوم المقترح مضى. اختر يوماً قادماً', 'راجع سنة اليوم المقترح');
      was.offers[id] = nn(q.offer_on); set.offers[id] = on; writes.push(() => { q.offer_on = on; }); continue;
    }
    const council = (s.councils || []).find(x => same(x.id, q.council_id) && !x.deleted_at) || null, all = council ? seatCount(council) : 6, eff = (x) => Number(x ?? all);
    const n0 = eff(q.needed), n = eff(sts[id]);
    if (n0 !== eff(seen.seats[id])) deny(STALE);
    if (n === n0) { was.seats[id] = set.seats[id] = nn(q.needed); continue; }   /* لم يتغير: لا يُرفض */
    if (council && !c.owner && !c.see(council.id)) deny('المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره', '42501');
    if (!Number.isInteger(n) || n < 1 || n > 30) deny('عدد المقاعد بين 1 و30');
    if (council && n > all && !back) deny(`للمجلس ${seatsWord(all)}. غيّر عددها من صفحة المجلس`);
    const mine = new Set(s.card_entries.filter(e => same(e.req_id, q.id) && e.state === 'confirmed').map(e => S(e.seat_id)));
    if (council && n < all && n0 >= all && !back && (s.council_seats || []).some(x => same(x.council_id, council.id) && !x.deleted_at && x.status !== 'vacant' && Number(x.seat_no) <= all && (s.individuals || []).some(i => same(i.id, x.individual_id) && !i.deleted_at) && !mine.has(S(x.id))))
      deny('في المجلس مقاعد من خارج هذه القائمة. غيّر عددها من صفحة المجلس');
    const to = n === all ? null : n;
    was.seats[id] = nn(q.needed); set.seats[id] = to; writes.push(() => { q.needed = to; });
  }
  for (const f of writes) f();
  if ('partner' in set) item.card_partner = set.partner;
  if ('return_on' in set) item.card_return_on = set.return_on;
  return { kind: 'head', item: S(a.p_item), set, was };
}

/* ─── مرايا v6_120: إضافة مطلوب، وإزالته وما أُزيل، و«غيّر الموعد» ─── */
const ADDS = ['members', 'dates', 'place', 'docs'], REOPENED = 'تغيّر الموعد. اختر من جديد', TAKEN = 'لهذا المجلس قائمة في البطاقة';
const liveCard = (s, id) => works(s).find(x => same(x.id, id) && x.card_type && x.is_active !== false && !x.deleted_at && !x.archived_at) || deny('البطاقة غير موجودة');
const reqsOf = (s, item) => s.card_reqs.filter(r => same(r.item_id, item) && !r.deleted_at), entriesOf = (s, q) => s.card_entries.filter(e => same(e.req_id, q.id) && e.state !== 'withdrawn');
function offerDay(v) { const d = S(v) || null; if (d && d < riyadhToday()) deny('اليوم المقترح مضى. اختر يوماً قادماً'); if (d && d > LAST_DAY) deny('راجع سنة اليوم المقترح'); return d; }
function reqAdd(s, a, c) {
  gate(s, a.p_item, c);
  const rows = Array.isArray(a.p_rows) ? a.p_rows : [], ids = rows.map(r => S(r?.id));
  if (!rows.length || rows.length > 4 || ids.some(x => x.length < 8 || x.length > 64) || new Set(ids).size !== ids.length) deny(STALE);
  liveCard(s, a.p_item);
  const back = { kind: 'req_add', item: S(a.p_item), ids }, have = s.card_reqs.filter(r => ids.includes(S(r.id)));
  /* أُرسل من قبل: هو نفسه إن لم يتغيّر شيء مما أُرسل. وتعديل بعد رد ضائع لا يُبتلع صامتاً */
  const sent = (q, r) => q.kind === r.kind && q.title === text(r.title, 80, 'العنوان') && nn(q.phase_id) === (S(r.gate) || null) && nn(q.council_id) === (S(r.council) || null) && nn(q.offer_on) === (S(r.offer) || null)
    && (nn(q.needed) === (S(r.needed) ? Number(r.needed) : null) || (q.needed == null && Number(r.needed) === (q.council_id != null ? seatCount((s.councils || []).find(x => same(x.id, q.council_id)) || {}) : 6)));
  if (have.length) { if (have.length === ids.length && have.every(q => same(q.item_id, a.p_item) && !q.deleted_at && sent(q, rows[ids.indexOf(S(q.id))]))) return back; deny(STALE); }
  let n = Math.max(0, ...s.card_reqs.filter(r => same(r.item_id, a.p_item)).map(r => Number(r.sort_order) || 0));
  const made = [];
  for (const r of rows) {
    if (!ADDS.includes(r.kind)) deny('نوع المطلوب غير معروف');
    const title = text(r.title, 80, 'العنوان'), at = now();
    if (!title || [...title].length < 2) deny('اكتب العنوان');
    const g = S(r.gate) || null, cid = S(r.council) || null;
    if (g && !(s.project_phases || []).some(p => same(p.id, g) && same(p.item_id, a.p_item))) deny('هذه البوابة لم تعد في البطاقة. حدّث الصفحة');
    if ((cid && r.kind !== 'members') || (S(r.needed) && r.kind !== 'members') || (S(r.offer) && r.kind !== 'dates')) deny(STALE);
    const council = cid && ((s.councils || []).find(x => same(x.id, cid) && !x.deleted_at && x.status !== 'archived') || deny('المجلس غير موجود. حدّث الصفحة'));
    if (council && !c.owner && !c.see(cid)) deny('هذا المجلس خارج صلاحيتك', '42501');
    const all = [...reqsOf(s, a.p_item), ...made];
    if (council && all.some(q => same(q.council_id, cid))) deny(TAKEN);
    if (all.some(q => q.title === title)) deny(`في البطاقة «${title}» من قبل`);
    let needed = S(r.needed) ? Number(r.needed) : null;
    if (needed != null) {
      if (!Number.isInteger(needed) || needed < 1 || needed > 30) deny('عدد المقاعد بين 1 و30');
      const seats = council ? seatCount(council) : 6;
      if (council && needed > seats) deny(`للمجلس ${seatsWord(seats)}. غيّر عددها من صفحة المجلس`);
      if (needed === seats) needed = null;
    }
    made.push({ id: S(r.id), item_id: S(a.p_item), phase_id: g, kind: r.kind, title, needed, council_id: cid, offer_on: r.kind === 'dates' ? offerDay(r.offer) : null, closed_at: null, sort_order: ++n, created_by: c.me, created_at: at, updated_at: at, deleted_at: null });
  }
  s.card_reqs.push(...made);
  return back;
}
/* مرآة wb_card_req_remove: ما رآه المكتب يُقارن كله */
const reqSeen = (s, q) => JSON.stringify([q.title, nn(q.offer_on), nn(q.needed), nn(q.council_id), nn(q.phase_id), entriesOf(s, q).map(e => S(e.id)).sort()]);
function reqRemove(s, a, c) {
  const q = s.card_reqs.find(r => same(r.id, a.p_req) && !r.deleted_at) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  const n = a.p_seen || {};
  if (reqSeen(s, q) !== JSON.stringify([S(n.title), S(n.offer_on) || null, nn(n.needed), S(n.council_id) || null, S(n.phase_id) || null, (n.entries || []).map(S).sort()])) deny(STALE);
  if (q.kind === 'dates' && entriesOf(s, q).some(e => e.state === 'confirmed')) deny('اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله');
  q.deleted_at = q.updated_at = now();
  return { kind: 'req_remove', req: S(q.id) };
}
function removed(s, item, c) {
  gate(s, item, c);
  return s.card_reqs.filter(r => same(r.item_id, item) && r.deleted_at).sort((x, y) => S(y.deleted_at).localeCompare(S(x.deleted_at)) || S(x.id).localeCompare(S(y.id)))
    .map(q => ({ id: S(q.id), kind: q.kind, title: q.title, council: nn(q.council_id), offer_on: nn(q.offer_on), n: entriesOf(s, q).length, at: q.deleted_at }));
}
/* موعد البوابة من أيامها المؤكدة الآن، إن كانت مفتوحة وموعدها ما كتبناه. يعيد المرحلة إن تغيّرت */
function gateAgain(s, g, except) {
  const m = g && memos(s)[g.id];
  if (!m || g.status === 'completed' || nn(g.start_date) !== nn(m.set_start) || g.end_date !== m.set_end) return null;
  const b = gateCalc(s, g, m, except), to = phaseTo(g, b);
  if (to) Object.assign(m, { set_start: nn(b.start), set_end: b.end });
  return to;
}
const gateOfReq = (s, q) => (s.project_phases || []).find(p => same(p.id, q.phase_id) && same(p.item_id, q.item_id)) || null;
function reopen(s, a, c) {
  const q = s.card_reqs.find(r => same(r.id, a.p_req) && r.kind === 'dates' && !r.deleted_at) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  const on = offerDay(a.p_offer), e = s.card_entries.find(x => same(x.id, a.p_entry) && same(x.req_id, q.id) && x.state === 'confirmed') || deny(STALE), g = gateOfReq(s, q), m = g && memos(s)[g.id];
  const phase = gateAgain(s, g, e.id), undo = { kind: 'reopen', req: S(q.id), entry: S(e.id), decided_at: e.decided_at, offer: on, offer_was: nn(q.offer_on), memo: m ? { orig_start: nn(m.orig_start), orig_end: m.orig_end, since: m.since } : null };
  Object.assign(e, { state: 'returned', reason: REOPENED, decided_by: c.me, decided_at: now() }); q.offer_on = on;
  return { result: { gate: !g ? null : phase ? 'moved' : 'kept', gate_on: nn(phase ? phase.patch.end_date : g?.end_date), undo }, phase: phase || undefined };
}
/* ─── طلبات تعديل الرأس: كل طلب برده وحده، ولا يلمس التحديثات ولا عوائقها. والطلب نفسه يكتبه الرابط وحده ─── */
const askOf = (s, id, c) => { const q = s.card_asks.find(x => same(x.id, id)) || deny('الطلب غير موجود'); gate(s, q.item_id, c); return q; };
function askReply(s, a, c) {
  const q = askOf(s, a.p_ask, c), said = text(a.p_text, 300, 'الرد') || deny('اكتب الرد');
  if (q.reply != null && q.reply_by !== c.me) deny('رد زميلك على هذا الطلب. حدّث الصفحة');
  const was = nn(q.reply), at = nn(q.reply_at);
  Object.assign(q, { reply: said, reply_by: c.me, reply_at: now() });
  return { kind: 'ask_reply', ask: S(q.id), said, reply: was, reply_at: at };
}
function undoHead(s, p, c) {
  if (p.kind === 'ask_reply') {
    const q = askOf(s, p.ask, c), reply = text(p.reply, 300, 'الرد');
    if (q.reply_by !== c.me || q.reply !== p.said) deny('تغيّر الرد بعدك');
    Object.assign(q, { reply, reply_by: reply == null ? null : c.me, reply_at: reply == null ? null : p.reply_at ?? now() });
    return { result: null };
  }
  if (p.kind === 'req_add') {
    gate(s, p.item, c);
    const rows = s.card_reqs.filter(r => (p.ids || []).map(S).includes(S(r.id)) && same(r.item_id, p.item) && !r.deleted_at);
    if (!rows.length) deny('لا شيء للتراجع عنه');
    if (rows.some(q => s.card_entries.some(e => same(e.req_id, q.id)))) deny('كُتب فيه بعد إضافته، فلم نُزله');
    for (const q of rows) q.deleted_at = q.updated_at = now();
    return { result: null };
  }
  const q = s.card_reqs.find(r => same(r.id, p.req)) || deny('المطلوب غير موجود');
  gate(s, q.item_id, c);
  if (p.kind === 'req_remove') {
    if (!q.deleted_at) return { result: null };
    if (q.council_id != null && reqsOf(s, q.item_id).some(r => same(r.council_id, q.council_id))) deny(TAKEN);
    q.deleted_at = null; q.updated_at = now();
    return { result: null };
  }
  const e = s.card_entries.find(x => same(x.id, p.entry) && same(x.req_id, q.id));
  if (q.deleted_at || e?.state !== 'returned' || e.decided_by !== c.me || !recent(e.decided_at) || s.card_entries.some(x => x !== e && same(x.req_id, q.id) && (['proposed', 'confirmed'].includes(x.state) || S(x.created_at) > S(e.decided_at)))) deny('تغيّر الموعد بعد فعلك');
  Object.assign(e, { state: 'confirmed', reason: null, decided_at: p.decided_at && p.decided_at < now() ? p.decided_at : now() });
  if (nn(q.offer_on) === nn(p.offer)) q.offer_on = nn(p.offer_was);
  const g = gateOfReq(s, q), m = p.memo;   /* تراجع آخر أعاد البوابة إلى أصلها ومحا ذاكرتها: تُكتب من جديد إن كانت على الأصل نفسه */
  if (m && g?.end_date && g.status !== 'completed' && !memos(s)[g.id] && nn(g.start_date) === nn(m.orig_start) && g.end_date === m.orig_end) memos(s)[g.id] = { orig_start: nn(g.start_date), orig_end: g.end_date, set_start: nn(g.start_date), set_end: g.end_date, since: m.since < e.decided_at ? m.since : e.decided_at };
  return { result: null, phase: gateAgain(s, g) || undefined };
}

/* ترتيب المقاعد الشاغرة كما في القاعدة: صفة السطر نفسها، ثم صفة أخرى، ثم بلا صفة */
const rank = (f, e) => (!f.title || !e.title ? 2 : f.title === e.title ? 0 : 1);
/* ─── مرآة wb_card_members: مقعد شاغر، شخص مختار أو جديد ─── */
/* جهة العضو وجوابه كما رآهما المكتب: المفتاح الحاضر وحده يُقارن */
const changed = (e, seen) => !!seen && ['org', 'stage'].some(k => k in seen && nn(e[k]) !== (seen[k] || null));
function members(s, reqId, rows, c, v119) {
  const q = s.card_reqs.find(r => same(r.id, reqId) && r.kind === 'members' && !r.deleted_at) || deny('قائمة الأعضاء غير موجودة');
  gate(s, q.item_id, c);
  const council = (s.councils || []).find(x => same(x.id, q.council_id) && !x.deleted_at && x.status !== 'archived');
  if (!council) return { ok: false, code: 'no_council', error: 'اختر المجلس أولاً، ثم أكّد الأعضاء.' };
  if (!c.write(council.id)) deny('لا تملك صلاحية الكتابة في هذا المجلس', '42501');
  const res = [], undo = [], seats = (s.council_seats ??= []), at = now();
  if (rows.length > 40) deny('أكّد 40 اسماً على الأكثر في المرة');
  const row = (no) => seats.find(x => same(x.council_id, council.id) && Number(x.seat_no) === no && !x.deleted_at);
  for (const r of rows) {
    const e = s.card_entries.find(x => same(x.id, r.entry) && same(x.req_id, q.id)), bad = (code, more = {}) => res.push({ entry: r.entry, ok: false, code, ...more });
    if (e?.state !== 'proposed' || e.name !== r.name || S(e.title) !== S(r.title) || (v119 && changed(e, r))) { bad('gone'); continue; }
    if (r.person && !(s.individuals || []).some(p => same(p.id, r.person) && !p.deleted_at)) { bad('gone'); continue; }
    if (!r.person && !r.new && (s.individuals || []).some(p => !p.deleted_at && sameName(p.name_ar, e.name))) { bad('same_name'); continue; }
    const done = (person, seat) => { if (e.stage === 'declined') deny(`اعتذر ${e.name}، فلا يؤكد. حدّث الصفحة`); return Object.assign(e, { state: 'confirmed', name: null, title: null, individual_id: S(person), seat_id: seat.id, reason: null, decided_by: c.me, decided_at: at }); };
    const has = r.person && seats.find(x => same(x.council_id, council.id) && same(x.individual_id, r.person) && !x.deleted_at && x.status !== 'vacant');
    if (has) { undo.push({ entry: e.id, name: e.name, title: e.title, already: true }); done(r.person, has); res.push({ entry: e.id, ok: true, seat: has.seat_no, already: true }); continue; }
    const free = Array.from({ length: seatCount(council) }, (_, i) => i + 1).filter(n => !row(n) || row(n).status === 'vacant' || !(s.individuals || []).some(p => same(p.id, row(n).individual_id) && !p.deleted_at)).map(no => ({ no, title: row(no)?.title || null }))
      .sort((a, b) => rank(a, e) - rank(b, e) || !!a.title - !!b.title || a.no - b.no);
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
export function runCard(s, fn, a, c, { answers: v119 = localAnswersOn(), head: v120 = v119 && localHeadOn() } = {}) {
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
    if (a.p_action === 'copy') return { result: live && live.until >= today ? { state: 'live', id: live.id, token: live.token, until: live.until } : { state: 'none' } };
    if (a.p_action === 'new' && !(a.p_until >= today && a.p_until <= addDays(today, 200))) deny('اختر يوم انتهاء خلال 200 يوم');
    if (live) live.stopped_at = now();
    if (a.p_action === 'stop') return { result: { state: 'stopped' } };
    const token = (rid() + rid()).replace(/-/g, '');
    const id = rid(); s.card_links.push({ id, person_id: S(a.p_person), token, until: a.p_until, created_at: now() });
    return { result: { state: 'live', id, token, until: a.p_until } };
  }
  if (fn === 'office_send') {
    gate(s, a.p_item, c);
    if (!cardItem(s, a.p_item)) deny('البطاقة غير موجودة');
    if (a.p_person && !s.card_people.some(p => same(p.item_id, a.p_item) && same(p.individual_id, a.p_person) && !p.deleted_at)) deny('الشخص ليس على هذه البطاقة');
    if (s.card_updates.some(u => u.send_key === a.p_key && same(u.item_id, a.p_item))) return { result: { again: true, skipped: [] } };
    return { result: write(s, a.p_item, a.p_person || null, a.p_card, a.p_key, c, v119) };
  }
  if (fn === 'dates') { const { phase, ...result } = dates(s, a, c, v119); return { result, phase: phase || undefined }; }
  if (fn === 'members') return { result: members(s, a.p_req, a.p_rows, c, v119) };
  if (fn === 'return') {
    const reason = text(a.p_reason, 300, 'السبب'), e = s.card_entries.find(x => same(x.id, a.p_entry)) || deny('السطر غير موجود');
    gate(s, e.item_id, c);
    if (v119 && changed(e, a.p_seen_more)) deny(STALE);
    if (!reason) deny('اكتب سبب الإعادة');
    if (s.card_reqs.find(r => same(r.id, e.req_id))?.kind === 'dates') deny('الأيام المقترحة تُعاد كلها معاً');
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
  if (v119 && fn === 'decide') return { result: decide(s, a, c) };
  if (v119 && fn === 'edit') return { result: edit(s, a, c) };
  if (v120 && fn === 'req_add') return { result: reqAdd(s, a, c) };
  if (v120 && fn === 'req_remove') return { result: reqRemove(s, a, c) };
  if (v120 && fn === 'removed') return { result: removed(s, a.p_item, c) };
  if (v120 && fn === 'ask_reply') return { result: askReply(s, a, c) };
  if (v120 && fn === 'reopen') return reopen(s, a, c);
  if (fn === 'undo') return v120 && ['req_add', 'req_remove', 'reopen', 'ask_reply'].includes(a.p?.kind) ? undoHead(s, a.p, c) : undo(s, a.p, c, v119);
  if (fn === 'heal') {
    if (!c.owner) deny('للمالك وحده', '42501');
    for (const g of s.project_phases || []) { const u = s.card_updates.find(x => same(x.gate_id, g.id) && x.gate_state === 'pending'); if (u && g.status === 'completed') u.gate_state = 'confirmed'; else if (u || g.reported_on) g.reported_on = u?.gate_since ?? null; }
    return { result: 0 };
  }
  return deny('فعل غير معروف');
}
function undo(s, p, c, v119) {
  if (v119 && p.kind === 'head') { edit(s, { p_item: p.item, p_patch: p.was, p_seen: p.set }, c, true); return { result: null }; }
  if (v119 && p.kind === 'decide') {
    if (!p.rows?.length) deny('لا شيء للتراجع عنه');
    const rows = p.rows.map(id => s.card_entries.find(x => same(x.id, id)));
    for (const e of rows) { if (!e) deny('تغيّر السطر بعد فعلك'); gate(s, e.item_id, c); if (e.state !== 'recorded' || !e.ok_at || e.decided_by !== c.me || !recent(e.ok_at)) deny('تغيّر السطر بعد فعلك'); }
    for (const e of rows) Object.assign(e, { ok_at: null, ...FREE });
    return { result: null };
  }
  if (['gate', 'gate_return', 'reply'].includes(p.kind)) {
    const u = s.card_updates.find(x => same(x.id, p.update)) || deny('التحديث غير موجود');
    gate(s, u.item_id, c);
    if (p.kind === 'reply') { if (u.reply_by !== c.me) deny('كتب غيرك رداً بعدك'); Object.assign(u, { reply: text(p.reply, 300, 'الرد'), reply_at: p.reply == null ? null : now() }); return { result: null }; }
    const g = (s.project_phases || []).find(x => same(x.id, u.gate_id));
    if (!g || u.review_by !== c.me || !recent(u.review_at) || u.gate_state !== (p.kind === 'gate' ? 'confirmed' : 'returned') || (p.kind === 'gate') !== (g.status === 'completed') || s.card_updates.some(x => same(x.gate_id, g.id) && x.gate_state === 'pending')) deny('تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا');
    if (p.kind === 'gate' && !['not_started', 'in_progress', 'blocked'].includes(p.status)) deny('حالة غير صالحة');
    if (p.kind === 'gate') return { result: null, phase: { id: g.id, patch: { status: p.status, progress: p.progress } } };
    Object.assign(u, { gate_state: 'pending', gate_reason: null, review_by: null, review_at: null }); g.reported_on = u.gate_since;
    return { result: null };
  }
  if (p.kind === 'entry_return') {
    const e = s.card_entries.find(x => same(x.id, p.entry)); if (e?.state !== 'returned' || e.decided_by !== c.me) deny('تغيّر السطر بعد فعلك');
    gate(s, e.item_id, c);
    Object.assign(e, { state: s.card_reqs.find(r => same(r.id, e.req_id))?.kind === 'members' ? 'proposed' : 'recorded', reason: null, ...FREE }); return { result: null };
  }
  if (p.kind === 'dates' || p.kind === 'dates_return') return undoDates(s, p, c, v119);
  if (p.kind === 'person_link') {
    if (!c.owner) deny('الروابط للمالك وحده', '42501');
    for (const l of s.card_links) if (l.id === p.link && same(l.person_id, p.person) && !l.stopped_at) l.stopped_at = now();
    if (p.made && !personUsed(s, p.person, p.org)) { s.individuals = s.individuals.filter(x => !same(x.id, p.person)); s.resource_orgs = (s.resource_orgs || []).filter(x => !same(x.individual_id, p.person)); }
    return { result: null };
  }
  if (p.kind !== 'members') deny('لا شيء للتراجع عنه');
  for (const r of [...p.rows].reverse()) {
    const e = s.card_entries.find(x => same(x.id, r.entry)); if (e?.state !== 'confirmed' || e.decided_by !== c.me || !recent(e.decided_at)) deny('تغيّر السطر بعد فعلك');
    gate(s, e.item_id, c);
    if (!r.already) {
      const seat = s.council_seats.find(x => same(x.id, e.seat_id));
      if (!same(seat?.individual_id, e.individual_id) || seat.status !== r.status || S(seat.updated_at) > S(e.decided_at) || s.card_entries.some(x => x !== e && same(x.seat_id, seat.id) && x.state === 'confirmed')) deny('تغيّر المقعد بعد التأكيد. فرّغه من صفحة المجلس');
      Object.assign(seat, { status: 'vacant', individual_id: null, title: r.seat_title ?? null, status_at: now(), updated_at: now() });
      if (r.made) { s.individuals = s.individuals.filter(x => !same(x.id, r.made)); s.resource_orgs = (s.resource_orgs || []).filter(x => !same(x.individual_id, r.made)); }
    }
    Object.assign(e, { state: 'proposed', name: r.name, title: r.title ?? null, individual_id: null, seat_id: null, ...FREE });
  }
  return { result: null };
}
