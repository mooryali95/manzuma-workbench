/**
 * cards-model.js (خطة 2027، المرحلة 1): ما يعرضه المكتب عن «البطاقات». نقي بلا DOM ولا مخزن.
 * البطاقة عمل قائم (card_type)، وبواباتها مراحله، وأعضاؤها مقاعد المجلس نفسها. هنا قراءة وترتيب فقط؛
 * والقواعد المشتركة مع صفحة الجوال في card-rules.js. شكل cardView مرآة wb_card_view في v6_119 (وعلى قاعدة v6_118 وحدها: بلا حقوله الجديدة).
 * «مقترح الأعضاء» لا يُقفل بجواب «معتذر»: من اعتذر لا يُحسب في العدد ولا في ما ينتظر المكتب.
 */
import { addDays, clockTime, riyadhDay, riyadhToday, stampTime } from './dates.js';
import { resolveHome } from './hierarchy-model.js';
import { SEAT_STATES, personSeatIn, seatsOf } from './seats-model.js';
import { candidates, labelOf, whyOf, withoutTitle, nameText } from './person-names-model.js';
import { ANSWERS, CHOICES, cardNow, cleanText, dayText, kindOf, latestLine, openBlocker, nextMeeting, reqRows, sameAnswer, updatedThisWeek, weekStart, membersInfo, count, wireRow } from './card-rules.js';
import { brandCouncils } from './brand-journey-model.js';
import { fixCouncilName } from './terms.js';
import { normName } from './resources-model.js';

const S = (v) => (v == null ? '' : String(v));
const same = (a, b) => a != null && b != null && S(a) === S(b);
export const CARD_TABLES = ['card_people', 'card_reqs', 'card_updates', 'card_entries'];
export const MIGRATION_NOTE = 'شغّل ملف v6_118 لتفعيل البطاقات';
export const cardsOn = (store) => !!store?.full?.features?.cards;
export const answersOn = (full) => !!full?.features?.cardAnswers;   /* v6_119 */
export const headOn = (full) => answersOn(full) && !!full?.features?.unify;   /* v6_120: إضافة المطلوب وإزالته و«غيّر الموعد» وطلب التعديل. الملف كله يُطبَّق معاً */
/* طلبات تعديل الرأس (v6_120) في جدولها، لا في التحديثات: الرد على العائق لا يغلق طلباً، ولا العكس */
const asksOf = (full, itemId) => (full?.card_asks || []).filter(a => same(a.item_id, itemId)).sort((a, b) => S(b.at).localeCompare(S(a.at)) || S(a.id).localeCompare(S(b.id)));
const ITEMS = [['projects', 'project'], ['initiatives', 'initiative'], ['products', 'product']];

/* الأعمال التي هي بطاقات حية، بترتيبها */
export function cardItems(full) {
  return ITEMS.flatMap(([t]) => (full?.[t] || []).map(row => ({ t, row })))
    .filter(({ row }) => row.card_type && row.is_active !== false && !row.deleted_at && !row.archived_at && row.status !== 'archived')
    .sort((a, b) => (Number(a.row.sort_order) || 0) - (Number(b.row.sort_order) || 0) || S(a.row.id).localeCompare(S(b.row.id)));
}
export const cardItem = (full, id) => cardItems(full).find(c => same(c.row.id, id)) || null;
const livePerson = (full, id) => (full?.individuals || []).find(p => same(p.id, id) && !p.deleted_at) || null;
const people = (full, itemId) => (full?.card_people || []).filter(r => !r.deleted_at && same(r.item_id, itemId));
/* المسؤول: سطر أساس لشخص حي. من حُذف من الموارد يُحسب كأنه لا أحد */
export const mainOf = (full, itemId) => { const r = people(full, itemId).find(x => x.role === 'main'); return r ? livePerson(full, r.individual_id) : null; };
export const contributorsOf = (full, itemId) => people(full, itemId).filter(x => x.role !== 'main').map(x => livePerson(full, x.individual_id)).filter(Boolean);
const updatesOf = (full, itemId) => (full?.card_updates || []).filter(u => same(u.item_id, itemId)).sort((a, b) => S(b.at).localeCompare(S(a.at)));

/* ─── المقاعد ─── */
/* السطر المؤكد يتبع مقعده: إن فُرّغ أو شغله غيره اختفى (إلا أن يكون مورده دُمج في غيره) */
export const seatOfEntry = (full, e) => {
  const s = (full.council_seats || []).find(x => same(x.id, e.seat_id) && !x.deleted_at && x.status !== 'vacant');
  if (!s) return null;
  if (same(s.individual_id, e.individual_id)) return s;
  return livePerson(full, e.individual_id) ? null : s;
};
/* مجلس القائمة: council القائم أو null · archived مؤرشف فلا يُؤكد فيه أحد · hidden محدَّد ولا نراه، فلا يُقال «لم يُحدَّد» ولا يُستبدل.
   المالك يرى كل المجالس، فما غاب عنه حُذف؛ وغيره يعرف أنه حُذف إن كان في المحذوفات */
export function reqCouncil(full, req, owner = true) {
  const id = req?.council_id, row = id == null ? null : (full.councils || []).find(c => same(c.id, id)) || null, council = row && !row.deleted_at ? row : null;
  const deleted = !!row?.deleted_at || (full.trash || []).some(t => t._tb === 'councils' && same(t.id, id));
  return { council, archived: council?.status === 'archived', hidden: id != null && !council && !deleted && !owner };
}
/* مرآة wb_card_count: المجلس كله، أو من سُمّي في هذه القائمة وحدها إن كان لها عدد خاص */
export function reqCount(full, req, { canRead = true, owner = true } = {}) {
  const { council: c, hidden } = reqCouncil(full, req, owner);
  if (hidden) return { needed: req.needed != null ? Number(req.needed) : 6, filled: 0, fixed: 0, known: false, hidden };   /* المقاعد لا تصله: لا نقول «0 من 6» */
  const seats = c ? seatsOf(full, c).filter(s => !s.over) : null;
  if (req.needed != null) {
    const mine = new Set((full.card_entries || []).filter(e => same(e.req_id, req.id) && e.state === 'confirmed').map(e => seatOfEntry(full, e)).filter(Boolean));
    return { needed: Number(req.needed), filled: mine.size, fixed: [...mine].filter(s => s.status === 'confirmed').length, known: canRead };
  }
  return { needed: seats ? seats.length : 6, filled: seats ? seats.filter(s => s.person).length : 0, fixed: seats ? seats.filter(s => s.status === 'confirmed').length : 0, known: true };
}

/* ─── البطاقة ─── */
export function cardName(full, item) {
  const brand = item.card_type === 'brand' ? (full.brands || []).find(b => same(b.id, item.brand_id)) : null;
  return S(brand?.name || item.name || item.name_ar);
}
/* المالك كما يعيده wb_card_view: مالك البراند، وإلا المسؤول عن العمل */
function cardOwner(full, item) {
  const brand = item.card_type === 'brand' ? (full.brands || []).find(b => same(b.id, item.brand_id)) : null;
  return livePerson(full, brand?.owner_individual_id ?? item.responsible_id)?.name_ar ?? null;
}
export function cardView(full, item, { canWrite = true, owner = true, today = riyadhToday() } = {}) {
  const main = mainOf(full, item.id), v119 = answersOn(full);
  const gates = (full.project_phases || []).filter(g => same(g.item_id, item.id) && !g.deleted_at)
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || S(a.start_date).localeCompare(S(b.start_date)) || S(a.id).localeCompare(S(b.id)))
    .map(g => ({ id: S(g.id), name: S(g.name_ar), start: g.start_date, end: g.end_date, when: S(g.import_batch).startsWith('p27-') ? g.description_ar || null : null,
      status: g.status, done_on: g.done_on ?? null, reported_on: g.reported_on ?? null, row: g }));
  const reqs = (full.card_reqs || []).filter(r => !r.deleted_at && same(r.item_id, item.id))
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || S(a.created_at).localeCompare(S(b.created_at)) || S(a.id).localeCompare(S(b.id)))
    .map(r => {
      const members = r.kind === 'members', seen = new Set(), entries = (full.card_entries || []).filter(e => same(e.req_id, r.id) && e.state !== 'withdrawn')
        .sort((a, b) => (r.kind === 'dates' ? S(a.value_on).localeCompare(S(b.value_on)) : 0) || S(a.created_at).localeCompare(S(b.created_at)) || S(a.id).localeCompare(S(b.id))).map(e => {
          const seat = members && e.state === 'confirmed' ? seatOfEntry(full, e) : null;
          if (members && e.state === 'confirmed') { if (!seat || seen.has(S(seat.id))) return null; seen.add(S(seat.id)); }
          return { id: S(e.id), state: e.state, mine: main ? same(e.person_id, main.id) : e.person_id == null, by: livePerson(full, e.person_id), channel: e.channel, at: e.updated_at || e.created_at,
            name: seat ? S(livePerson(full, seat.individual_id)?.name_ar) : S(e.name), title: seat ? S(seat.title) : S(e.title), stage: e.stage || null,
            seat: seat?.status || null, seatRow: seat, on: e.value_on || null, text: e.value_text || null, reason: e.reason || null, updated_at: e.updated_at,
            ...(v119 ? { org: e.org || null, time: e.time_text || null, choice: e.choice || null, offer: e.offer_seen || null, ok: e.state === 'recorded' && !!e.ok_at } : {}) };
        }).filter(Boolean);
      return { id: S(r.id), title: S(r.title), kind: r.kind, gate: r.phase_id == null ? null : S(r.phase_id), row: r, entries, known: canWrite, ...(v119 ? { offer: canWrite && r.kind === 'dates' && r.offer_on >= today ? r.offer_on : null } : {}),   /* من لا يكتب لا تصله السطور، فلا يُقال له «لم يُسجَّل» */
        ...(members ? reqCount(full, r, { canRead: canWrite, owner }) : r.kind === 'list' ? { needed: r.needed ?? null, closed: !!r.closed_at, filled: entries.filter(e => e.state === 'recorded').length } : {}) };
    });
  const updates = updatesOf(full, item.id), boss = v119 ? cardOwner(full, item) : null;
  return { id: S(item.id), name: cardName(full, item), type: item.card_type, item, main, ...(v119 ? { owner: boss, head: { who: main?.name_ar ?? boss, partner: item.card_partner || null, return_on: item.card_return_on || null } } : {}), contributors: contributorsOf(full, item.id), gates, reqs, updates, mine_at: main ? updates.find(u => same(u.person_id, main.id))?.at || null : null,
    ...(headOn(full) ? { asks: asksOf(full, item.id).map(a => ({ id: S(a.id), kind: 'ask', at: a.at, by: livePerson(full, a.person_id), text: S(a.text), reply: a.reply || null })) } : {}) };
}

/* المجلس لقائمة الأعضاء: مجالس البراند المباشرة أولاً، ثم ما يكتب فيه. لا يُملأ شيء مسبقاً */
export function councilChoices(full, item, canWriteIn = () => true) {
  const direct = item.brand_id ? brandCouncils(full, item.brand_id).map(c => S(c.id)) : [], at = (c) => { const i = direct.indexOf(S(c.id)); return i < 0 ? 999 : i; };
  return (full.councils || []).filter(c => !c.deleted_at && !c.archived_at && c.status !== 'archived' && c.is_active !== false && !c._virtual && canWriteIn(c.id))
    .sort((a, b) => at(a) - at(b) || S(a.name_ar).localeCompare(S(b.name_ar), 'ar')).map(c => ({ id: S(c.id), name: fixCouncilName(c.name_ar), direct: at(c) < 999 }));
}

/* ─── قائمة الأعضاء: ما ينتظر التأكيد وما في المجلس ───
   ask: ready (لا أحد بهذا الاسم) · similar (قد يكون هو) · seated (له مقعد هنا). لا يُربط اسم وحده أبداً
   declined: اعتذر قبل التأكيد فلا يؤكد · inside[].out: اعتذر بعد أن شغل مقعداً، فيُفرَّغ مقعده من صفحة المجلس */
export function membersPanel(full, req) {
  const { council, archived } = reqCouncil(full, req.row);
  const all = (full.individuals || []).filter(p => !p.deleted_at), seats = council ? seatsOf(full, council).filter(s => !s.over) : [];
  const waiting = req.entries.filter(isWaiting).map(e => {
    const found = candidates(e.name, all).people.map(p => ({ id: S(p.id), label: labelOf(p, all), why: whyOf(e.name, p), seat: council ? personSeatIn(full, council.id, p.id)?.seat_no ?? null : null }));
    return { ...e, people: found, ask: !found.length ? 'ready' : found.some(p => p.seat) ? 'seated' : 'similar' };
  });
  const inside = req.entries.filter(e => e.state === 'confirmed').map(e => ({ ...e, word: SEAT_STATES[e.seat]?.ar || '', no: Number(e.seatRow.seat_no), out: e.stage === 'declined',
    ahead: e.stage === 'agreed' && e.seat !== 'confirmed' ? { say: 'وافق', to: 'confirmed', label: 'ثبّت' } : e.stage === 'approached' && e.seat === 'proposed' ? { say: 'تواصلنا معه', to: 'invited', label: 'مدعو' } : null }));
  const vacant = seats.filter(s => !s.person).map(s => ({ no: s.no, title: s.title }));
  return { council, archived, canConfirm: !!council && !archived, seatsKey: JSON.stringify([seats.length, vacant]), councilName: council ? fixCouncilName(council.name_ar) : '', seats, vacant, waiting, inside,
    declined: req.entries.filter(e => e.state === 'proposed' && e.stage === 'declined'), returned: req.entries.filter(e => e.state === 'returned'), ready: waiting.filter(e => e.ask === 'ready'), choose: waiting.filter(e => e.ask !== 'ready').length, info: membersInfo(req) };
}
/* ─── الأيام المقترحة: المكتب يختار يوماً ───
   where مرآة why في wb_card_dates: fixed (داخل أشهر البوابة، فيُثبَّت عليها) · outside · no_gate · no_dates · done. وunknown: قد يكون خارج أشهرها. past: مضى فلا يُختار */
export function dayWhere(gate, on) {
  if (!gate) return 'no_gate';
  if (gate.status === 'completed') return 'done';
  if (!gate.end) return 'no_dates';
  const m = on.slice(0, 7);
  return m >= S(gate.start || gate.end).slice(0, 7) && m <= S(gate.end).slice(0, 7) ? 'fixed' : 'outside';
}
export function daysPanel(card, req, today) {
  const gate = card.gates.find(g => g.id === req.gate) || null, has = (st) => req.entries.filter(e => e.state === st);
  const chosen = has('confirmed')[0] || null;
  const planDay = chosen && gate?.end && gate.end !== chosen.on ? gate.end : null;
  /* موعد البوابة يوم أُكد في مطلوب آخر لها: أشهرها الأصلية عند الخادم وحده، فلا يُقال عن يوم إنه خارجها */
  const lastDay = !!gate?.end && gate.end !== chosen?.on && card.reqs.some(r => r !== req && r.id !== req.id && r.kind === 'dates' && r.gate === req.gate && r.entries.some(e => e.state === 'confirmed' && e.on === gate.end));
  const where = (on, sure = false) => { const w = dayWhere(gate, S(on)); return w === 'outside' && lastDay && !sure ? 'unknown' : w; };
  return { gate, lastDay, chosen, chosenWhere: chosen ? where(chosen.on, chosen.on > gate?.end) : null, planDay, offer: req.offer || null, offerPast: req.known !== false && !chosen && !!req.row?.offer_on && req.row.offer_on < today ? req.row.offer_on : null,
    options: has('proposed').map(e => ({ ...e, where: where(e.on), past: S(e.on) < today })), others: has('unchosen'), returned: has('returned') };
}
/* ماذا يحدث لموعد الخطة إن قيل «غيّر الموعد»: back يعود إلى أصله · { on, name } يصير يوم مطلوب آخر للبوابة نفسها · same لا يتغيّر. الخادم هو الحَكَم، وجوابه يُقال في الرسالة */
export function reopenEffect(card, req) {
  const { gate, chosen } = daysPanel(card, req, '');
  if (!gate || !chosen || gate.status === 'completed' || gate.end !== chosen.on) return 'same';
  const rest = card.reqs.filter(r => r.id !== req.id && r.kind === 'dates' && r.gate === req.gate).flatMap(r => r.entries.filter(e => e.state === 'confirmed' && dayWhere(gate, S(e.on)) === 'fixed').map(e => ({ on: e.on, name: r.title })))
    .sort((a, b) => S(b.on).localeCompare(S(a.on)))[0];
  return !rest ? 'back' : rest.on === gate.end ? 'same' : rest;
}
export const daysSeen = (panel) => panel.options.map(e => ({ id: e.id, on: e.on, text: e.text || null }));
/* جواب اليوم مع اليوم المقترح: وافق عليه · وافق على مقترح تغيّر بعده · أو اختار بدلاً منه */
export function offerNote(e, offer) {
  if (offer && e.on === offer) return { key: 'yes', text: 'وافق على المقترح' };
  if (!e.offer) return null;
  return e.offer === e.on ? { key: 'old', text: 'وافق عليه قبل تغيير المقترح' } : { key: 'other', text: `بدل ${dayText(e.offer)}` };
}
/* ما ينتظر المكتب في المطلوب، ومصدره هذا وحده: أسماء تُؤكد (لا من اعتذر)، وأيام يُختار منها، ووقت ومكان ووثائق وقرار لم تؤكد بعد.
   «لم يُقرَّر بعد» لا ينتظر المكتب. ويوم الحدث والنص والعلامة والقائمة تقبل التأكيد ولا تُحسب */
const isWaiting = (e) => e.state === 'proposed' && e.stage !== 'declined';
const AWAITS = { members: isWaiting, dates: (e) => e.state === 'proposed', place: (e) => e.state === 'recorded' && e.ok === false, docs: (e) => e.state === 'recorded' && e.ok === false,
  decision: (e) => e.state === 'recorded' && !e.ok && ['accepted', 'declined'].includes(e.choice) };
export const waitingOf = (req) => (Object.hasOwn(AWAITS, req.kind) ? req.entries.filter(AWAITS[req.kind]).length : 0);
/* ─── تأكيد الأجوبة (wb_card_decide): كل نوع إلا الأعضاء والأيام ─── */
export const decidable = (kind) => !['members', 'dates'].includes(kind);
export const canOk = (e) => e.state === 'recorded' && !e.ok && e.choice !== 'waiting';
/* ما ظهر على الشاشة من السطر، بلا الفارغ. يقبل سطر cardView وصف القاعدة */
export const entrySeen = (e) => Object.fromEntries([['name', e.name], ['on', e.on ?? e.value_on], ['text', e.text ?? e.value_text], ['time', e.time ?? e.time_text], ['choice', e.choice], ['org', e.org]].filter(([, v]) => v != null && v !== ''));
export const decideRows = (entries) => entries.map(e => ({ entry: e.id, seen: entrySeen(e) }));
/* ─── مسودة «حدّث نيابة عنه» ───
   draft.entries: { [المعرّف]: { req, was, ...ما لمسه المكتب وحده } }. was: السطر المحفوظ كما كان عند أول لمسة، أو null.
   ما لم يُلمس لا يدخل المسودة، فيتبع آخر ما وصل. والمطلوب ذو الجواب الواحد: المسودة فوق جوابه القائم، أياً كان معرّفه */
const isOne = (r) => !!kindOf(r.kind).one, pick = (r, e) => Object.fromEntries(kindOf(r.kind).fields.filter(f => f in e).map(f => [f, e[f]]));
const flat = (f, v) => (f === 'stage' ? S(v) || 'named' : ['on', 'offer'].includes(f) ? S(v).slice(0, 10) : cleanText(v));
const answerNow = (r, id) => (isOne(r) ? r.entries.filter(e => ['recorded', 'returned'].includes(e.state)).at(-1) : r.entries.find(e => e.id === id)) || null;
const asItWas = (r, e) => e && pick(r, e);
export function touchRow(card, draft, reqId, id, patch) {
  const r = card.reqs.find(q => q.id === reqId), key = (isOne(r) && Object.entries(draft.entries).find(([, e]) => e.req === r.id)?.[0]) || id, old = draft.entries[key];
  draft.entries[key] = { ...(old && !old.remove ? old : { req: r.id, was: old ? old.was : asItWas(r, answerNow(r, id)) }), ...patch };
}
/* المسودة كما تُعرض الآن: على معرّف الجواب القائم. وما حُذف بعد أول لمسة يبقى بما كان فيه */
export const liveDraft = (card, draft) => ({ ...draft, entries: Object.fromEntries(Object.entries(draft.entries).map(([id, e]) => {
  const r = card.reqs.find(q => q.id === e.req); if (!r || 'closed' in e) return [id, e];
  const now = answerNow(r, id);
  return now ? [now.id, e] : [id, e.was && !e.remove ? { ...e.was, ...e } : e];
})) });
export const answerText = (r, e) => (r.kind === 'tick' ? 'تم' : [e.name, e.org, e.title, r.kind === 'members' && ANSWERS[e.stage], CHOICES[e.choice], e.on && dayText(e.on), e.time, e.text].filter(Boolean).join(' · '));
const alike = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), NOTES = ['block', 'blocker', 'from', 'with'];
/* وصل الإرسال وضاع رده: tried المسودة كما أُرسلت، وsent البطاقة في جسم الإرسال. يبقى ما كُتب بعدها وحده، فوق ما حُفظ */
export function landDraft(card, draft, tried, sent, uuid = () => crypto.randomUUID()) {
  const entries = {}, block = NOTES.every(k => alike(draft[k], tried[k]));
  for (const [id, e] of Object.entries(draft.entries)) {
    const was = tried.entries[id], r = card.reqs.find(q => q.id === e.req); if (was && alike(e, was)) continue;
    const row = was && r && !('closed' in e) ? (sent.entries || []).find(x => x.req === e.req && !('closed' in x) && (isOne(r) || x.id === id)) : null;
    if (!row) { entries[id] = e; continue; }
    if (row.remove) { entries[uuid()] = { ...(e.was || {}), ...e, was: null }; continue; }   /* حُذف ثم كُتب من جديد: المعرّف المسحوب لا يُقبل */
    entries[id] = { ...Object.fromEntries(Object.entries(e).filter(([k, v]) => !['req', 'was'].includes(k) && !alike(v, was[k]))), req: e.req, was: { ...(e.was || {}), ...pick(r, row) } };
  }
  return { ...draft, done: alike(draft.done, tried.done) ? '' : draft.done, next: alike(draft.next, tried.next) ? null : draft.next, plan: '',
    ...(block ? { block: null, blocker: '', from: '', with: '' } : {}), gate: alike(draft.gate, tried.gate) ? null : draft.gate, entries };
}
/* نص ما كُتب في مطلوب حُذف، أو '' إن لم يُكتب فيه شيء يُفقد. req { title, kind } كما كان في النموذج */
export function lostText(req, e) {
  if ('closed' in e) return e.closed ? 'اكتملت القائمة' : '';
  if (e.remove || (req.kind === 'tick' && !e.ok) || kindOf(req.kind).fields.every(f => !(f in e) || flat(f, e[f]) === flat(f, e.was?.[f]))) return '';
  return answerText(req, { ...(e.was || {}), ...e });
}
/* قبل الحفظ: draft ما يُرسل (بلا ما ساوى المحفوظ)، وcheck السطور كاملة للفحص،
   وnewer ما وصل بعد أول لمسة: { req, id, now, gone, hard }. hard: يمس ما لمسه المكتب، أو مطلوباً له جواب واحد، فيُسأل عنه مرة قبل الحفظ.
   lost ما كُتب في مطلوب حُذف من البطاقة: لا يُرسل ولا يحبس غيره. moved: المعرّف الجديد لسطر حُذف ويُكتب من جديد */
export function settleDraft(card, draft, uuid = () => crypto.randomUUID()) {
  const entries = {}, full = {}, newer = [], lost = [], moved = {};
  for (const [id, e] of Object.entries(liveDraft(card, draft).entries)) {
    const r = card.reqs.find(q => q.id === e.req);
    if (!r) { lost.push(e); continue; }
    if ('closed' in e) { if (!!e.closed !== !!r.closed) entries[id] = full[id] = { req: r.id, closed: !!e.closed }; continue; }
    const now = answerNow(r, id), was = e.was || null, gone = !!was && !now, own = pick(r, e), filled = (x) => kindOf(r.kind).fields.some(f => !['stage', 'offer'].includes(f) && cleanText(x?.[f]));
    const row = reqRows(r, { entries: { [id]: e } }).find(x => x.id === id) || e, there = now?.state === 'recorded';
    let remove = !!e.remove;
    if (remove ? !now : r.kind === 'tick' ? !!e.ok === there
      : (now && now.state !== 'returned' && sameAnswer(r, own, now)) || (!filled(own) && (!now || ('offer' in r && r.kind === 'decision' && !now.choice)))) continue;   /* لا شيء، أو كالمحفوظ. والجواب القديم للقرار لا يُمسح باختيار تُرك */
    if (r.kind === 'tick' ? !e.ok : !filled(row)) remove = true;
    const at = gone ? (moved[id] = uuid()) : id;   /* المعرّف المسحوب لا يقبله الخادم من جديد */
    entries[at] = { req: r.id, ...(remove ? { remove } : { ...own, ...(r.kind === 'members' && !now ? { stage: own.stage || 'named' } : {}) }) };
    full[at] = remove ? entries[at] : { ...row, ...(r.kind === 'decision' && 'offer' in r ? { choice: row.choice || '' } : {}) };
    const changed = kindOf(r.kind).fields.filter(f => f !== 'offer' && !(now?.state === 'confirmed' && ['name', 'title'].includes(f)) && flat(f, was?.[f]) !== flat(f, now?.[f]));
    if (r.kind === 'dates' && r.entries.some(x => x.state === 'confirmed')) continue;
    if (gone || (now && (was ? changed.length : isOne(r)))) newer.push({ req: r, id, now: now || was, gone, remove, hard: gone || isOne(r) || remove || changed.some(f => f in e) });
  }
  return { draft: { ...draft, entries }, check: { ...draft, entries: full }, newer, lost, moved };
}
/* كل سطر يبنيه wireRow فوق آخر محفوظ منه */
export const wireDraft = (card, draft) => ({ ...draft, entries: Object.fromEntries(Object.entries(draft.entries).map(([id, e]) => {
  const r = card.reqs.find(q => q.id === e.req);
  return [id, r ? wireRow(r, { id, ...e }, r.entries.find(x => x.id === id) || null) : e];
})) });
/* «من إدارة الجهة» (v6_119) أو «عند المكتب» */
export const blockerWhere = (b) => (b?.from ? ` من ${b.from}` : b?.withAr ? ` عند ${b.withAr}` : '');

/* ما يُرسل للتأكيد: الاسم والصفة كما ظهرا على الشاشة */
/* ما رآه المكتب من جهة العضو وجوابه، على v6_119 وحدها: تغيّر أحدهما فلا يُؤكد ولا يُعاد غير ما رآه */
export const memberSeen = (e) => ('org' in e ? { org: e.org || null, stage: e.stage || null } : null);
export const memberRow = (e, pick = {}) => ({ entry: e.id, name: e.name, title: e.title || null, ...memberSeen(e), ...pick });

/* ─── صفحة المكتب ─── */
const inScope = (full, item, f) => {
  if (!f) return true;
  const h = resolveHome(item, full);
  if (f.pf?.length && !f.pf.map(S).includes(S(h.portfolioId))) return false;
  if (f.c?.length && !f.c.map(S).includes(S(h.councilId))) return false;
  if (f.o?.length) { const org = (full.councils || []).find(c => same(c.id, h.councilId))?.org_id; if (org == null || !f.o.map(S).includes(S(org))) return false; }
  return true;
};
export const pendingGate = (card) => { const u = card.updates.find(x => x.gate_state === 'pending' && x.gate_id != null); return u && card.gates.some(g => g.id === S(u.gate_id) && g.status !== 'completed') ? u : null; };
function officeCard(full, t, row, today, write, owner = true) {
  const c = { ...cardView(full, row, { canWrite: write, owner, today }), table: t, write };
  const fresh = c.updates.filter(u => updatedThisWeek(u.at, today) && (c.main ? same(u.person_id, c.main.id) : u.channel === 'office'));
  const waits = write ? c.reqs.filter(r => !r.hidden && waitingOf(r)).map(r => ({ req: r, n: waitingOf(r) })) : [];
  return { ...c, now: cardNow(c, today), last: latestLine(c.updates), lastRow: c.updates[0] || null, blocker: openBlocker(c.updates), blockerRow: c.updates.find(u => u.blocker || u.no_blocker) || null, fresh: fresh.length > 0, pending: pendingGate(c), waits };
}
/* في البطاقة أكثر من مطلوب من النوع نفسه (مجلسان): يُذكر المطلوب باسمه */
const waitText = (c, w) => { const named = !['members', 'dates'].includes(w.req.kind), n = w.req.kind === 'dates' ? count(w.n, 'يوم مقترح', 'يومان مقترحان', 'أيام مقترحة', 'يوماً مقترحاً') : count(w.n, 'اسم واحد', 'اسمان', 'أسماء', 'اسماً');
  return named ? `جواب «${w.req.title}»` : c.reqs.filter(r => r.kind === w.req.kind).length > 1 ? `${n} في «${w.req.title}»` : n; };
const waitLine = (c, w) => { const t = waitText(c, w); return `${t}${t.includes(' في «') ? ' · ' : ' في '}${c.name}`; };
/* f: نطاق الكيان والمجلس والمحفظة وحده. links: من links_state أو null. canWrite(item) لكل بطاقة */
export function officeModel(full, { f = null, links = null, today, canWrite = () => true, owner = true } = {}) {
  const all = cardItems(full), shown = all.filter(({ row }) => inScope(full, row, f));
  const linkOf = new Map((links || []).map(l => [S(l.person_id), l]));
  const cards = shown.map(({ t, row }) => officeCard(full, t, row, today, !!canWrite(row), owner));
  const by = new Map();
  for (const c of cards) if (c.main) { const k = S(c.main.id); if (!by.has(k)) by.set(k, { person: c.main, cards: [] }); by.get(k).cards.push(c); }
  const blocks = [...by.values()].map(b => { const done = b.cards.filter(c => c.fresh).length;
    return { ...b, link: linkOf.get(S(b.person.id)) || null, done, updated: done === b.cards.length, at: b.cards.flatMap(c => c.updates).filter(u => same(u.person_id, b.person.id)).map(u => S(u.at)).sort().at(-1) || null }; });
  return { today, meeting: nextMeeting(today), since: weekStart(today), total: all.length, outside: all.length - shown.length, cards, blocks, orphans: cards.filter(c => !c.main), helpers: helpersOf(full, all, cards, by, links),
    side: { updated: blocks.filter(b => b.updated), missing: blocks.filter(b => !b.updated),
      pending: cards.flatMap(c => [...(c.pending && c.write ? [{ card: c, text: `إغلاق «${c.pending.gate_name || 'البوابة'}» في ${c.name}` }] : []), ...c.waits.map(w => ({ card: c, req: w.req, text: waitLine(c, w) })),
        ...(c.write ? c.asks || [] : []).filter(a => !a.reply).map(a => ({ card: c, ask: a, text: `طلب تعديل في ${c.name}` }))]),
      blockers: cards.filter(c => c.blocker).map(c => ({ card: c, text: `${c.blocker.text} · ${c.name}` })),
      decisions: cards.filter(c => S(c.item.orbit_decision).trim()).map(c => ({ card: c, text: S(c.item.orbit_decision).trim() })) } };
}

/* من له رابط أو قد يُرسل له رابط ولا يحدّث بطاقة معروضة: من يساعد فيها، ومن رابطه يعمل ولا بطاقة له */
function helpersOf(full, all, cards, mains, links) {
  const on = new Set(all.flatMap(({ row }) => people(full, row.id).map(r => S(r.individual_id)))), out = new Map();
  for (const p of cards.flatMap(c => c.contributors)) if (!mains.has(S(p.id))) out.set(S(p.id), p);
  for (const l of links || []) { const p = l.state === 'live' && !on.has(S(l.person_id)) && livePerson(full, l.person_id); if (p) out.set(S(p.id), p); }
  return [...out.values()].map(p => ({ person: p, link: (links || []).find(l => same(l.person_id, p.id)) || null, cards: cards.filter(c => c.contributors.some(x => same(x.id, p.id))), empty: !on.has(S(p.id)) }));
}

/* ─── «رابط لشخص»: من الموارد أو اسم جديد، ثم بطاقاته ─── */
/* سطر لكل شخص حي: اسمه، ومسماه وكيانه (وإلا أسماء بطاقاته)، وعدد بطاقاته الحية. الأول من له بطاقات أكثر، ثم بالاسم */
export function peopleList(full) {
  const live = (rows) => (rows || []).filter(r => !r.deleted_at), nameOf = (rows, id) => S(live(rows).find(r => same(r.id, id))?.name_ar), on = new Map(), orgs = new Map();
  const items = cardItems(full);
  for (const main of [true, false]) for (const { row } of items) for (const r of people(full, row.id)) if ((r.role === 'main') === main) { const k = S(r.individual_id); (on.get(k) || on.set(k, []).get(k)).push(cardName(full, row)); }
  for (const r of live(full?.resource_orgs)) { const k = S(r.individual_id), o = nameOf(full.orgs, r.org_id); if (o) (orgs.get(k) || orgs.set(k, []).get(k)).push(o); }
  const rows = live(full?.individuals).map(p => {
    const id = S(p.id), cards = on.get(id) || [], org = orgs.get(id) || [nameOf(full.entities, p.entity_id)].filter(Boolean);
    return { id, p, name: nameText(p.name_ar), n: cards.length, sub: [S(p.job_title).trim(), org[0]].filter(Boolean).join(' · ') || (cards.length ? cards[0] + (cards.length > 1 ? ` +${cards.length - 1}` : '') : ''), find: normName([p.name_ar, p.job_title, ...org].map(S).join(' ')) };
  });
  const twin = new Map(), key = (r) => `${normName(r.name)}|${r.sub}`; for (const r of rows) twin.set(key(r), (twin.get(key(r)) || 0) + 1);
  for (const r of rows) if (twin.get(key(r)) > 1) r.name = labelOf(r.p, full.individuals);   /* الاسم والسطر الثاني نفسهما: يُميَّزان */
  return rows.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ar'));
}
export const personRow = (full, id) => peopleList(full).find(r => r.id === S(id)) || null;
/* بلا بحث: القائمة كلها، من على البطاقات ثم بقية الموارد. similar: قد يكون هو (يُسأل عنه ولا يُربط وحده) · cards و others: ما يحوي كلمات البحث */
export function findPeople(full, q = '') {
  const text = S(q).trim(), all = peopleList(full), words = normName(text.replace(/[.،,]/g, ' ')).split(' ').filter(Boolean);
  const hit = text.length < 2 ? [] : candidates(text, all.map(r => r.p)).people, similar = hit.map(p => ({ ...all.find(r => r.p === p), why: whyOf(text, p) }));
  const rest = all.filter(r => !hit.includes(r.p) && words.every(w => r.find.includes(w)));
  return { similar, cards: rest.filter(r => r.n), others: rest.filter(r => !r.n) };
}
/* كل بطاقة ومن يحدّثها ودور هذا الشخص فيها الآن؛ بطاقاته أولاً */
export function cardPicks(full, personId = null) {
  return cardItems(full).map(({ row }) => ({ id: S(row.id), item: row, name: cardName(full, row), main: mainOf(full, row.id), role: personId == null ? null : people(full, row.id).find(r => same(r.individual_id, personId))?.role || null }))
    .sort((a, b) => !!b.role - !!a.role);
}
/* من لا بطاقة حية له */
export const withoutCards = (full, ids) => ids.filter(id => !cardItems(full).some(({ row }) => people(full, row.id).some(r => same(r.individual_id, id)))).map(id => livePerson(full, id)).filter(Boolean);

/* ─── «بطاقاته» في ملف الفرد ───
   المطلوب وما ينتظر المكتب لمن يكتب وحده: غيره لا تصله السطور، فلا نقول ما قد يكون خطأ */
export function personCards(full, personId, { today, ids = [], canWrite = () => true, owner = true } = {}) {
  if (!full?.features?.cards) return { cards: [], outside: 0 };
  const mine = cardItems(full).map(x => ({ ...x, role: people(full, x.row.id).find(r => same(r.individual_id, personId))?.role })).filter(x => x.role);
  const shown = mine.filter(x => !ids.length || ids.includes(S(resolveHome(x.row, full).councilId)));
  return { outside: mine.length - shown.length, cards: shown.map(({ t, row, role }) => {
    const write = !!canWrite(row), c = officeCard(full, t, row, today, write, owner), his = c.updates.filter(u => same(u.person_id, personId));
    return { ...c, role: role === 'main' ? 'main' : 'contributor', asked: write ? c.now.due.map(r => r.title) : [], his: latestLine(his),
      waiting: [...(c.pending ? [`إغلاق «${c.pending.gate_name || 'البوابة'}»`] : []), ...c.waits.map(w => waitText(c, w))] };
  }) };
}

/* ─── الرابط ─── */
const dayWord = (at, today) => { const d = riyadhDay(at); return d === today ? 'اليوم' : d === addDays(today, -1) ? 'أمس' : dayText(d); };
/* «أمس 9:42 ص» · «9 يناير 12:00 م»: قصير لصفوف كثيرة؛ والتاريخان في سجل العمل */
export const whenText = (at, today) => `${dayWord(at, today)} ${clockTime(at)}`;
export function linkLine(l, today) {
  if (!l) return { key: 'none', text: 'بلا رابط', wrong: false };
  const wrong = !!l.wrong_at && l.state === 'live';
  if (l.state === 'stopped') return { key: 'stopped', text: 'موقوف', wrong: false };
  if (l.state === 'expired') return { key: 'expired', text: 'منتهٍ', wrong: false };
  return { key: 'live', text: `يعمل حتى ${dayText(l.until)} · ${l.last_opened_at ? `فُتح ${dayWord(l.last_opened_at, today)}` : 'لم يُفتح بعد'}`, wrong };
}
/* آخر يوم في الربع الذي فيه اليوم + 14 يوماً */
export function linkEnd(today) {
  const [y, m] = addDays(today, 14).split('-').map(Number), q = Math.ceil(m / 3) * 3;
  return q === 12 ? `${y}-12-31` : addDays(`${y}-${String(q + 1).padStart(2, '0')}-01`, -1);
}
export const LINK_DAYS = 200;
/* «د. فلان الفلاني» ← «د. فلان»؛ و«عبد الله» و«أبو فلان» لا يُقطعان */
export function firstName(name) {
  const full = nameText(name), bare = withoutTitle(full), at = full.lastIndexOf(bare), w = bare.split(' ');
  const n = /^(عبد|أبو|ابو|أبا|أم|ام)$/.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
  return (at > 0 ? full.slice(0, at) : '') + n;
}
export const meetingText = (iso) => dayText(iso, { weekday: true });
export const linkUrl = (origin, token) => `${origin}/card#${token}`;
export const linkMessage = (name, today, url) => `السلام عليكم ${firstName(name)}، اجتماع الأسبوع ${meetingText(nextMeeting(today))}. حدّث بطاقاتك من هنا: ${url}. الرابط لك وحدك.`;

/* ─── في صفحة العمل: من يحدّث بطاقته، وبوابة أُبلغ بإغلاقها ولم يؤكدها المكتب ─── */
export const CARDS_HREF = '#roadmap?pv=cards';
export const updaterOf = (full, item) => (full?.features?.cards && item?.card_type && cardItem(full, item.id) ? mainOf(full, item.id) : null);
export const reportedOpen = (phase) => !!phase?.reported_on && phase.status !== 'completed';
export const waitPill = `<a class="status-pill plc-wait-pill" data-reported href="${CARDS_HREF}">بانتظار التأكيد</a>`;

/* ─── سطر «آخر تحديث» في صفحة المحفظة ─── */
export function portfolioLine(full, itemId, now = Date.now()) {
  const c = cardItem(full, itemId);
  if (!full?.features?.cards || !c) return null;
  const ups = updatesOf(full, itemId), l = latestLine(ups), b = openBlocker(ups), cut = (t) => ([...t].length > 80 ? [...t].slice(0, 79).join('') + '…' : t);
  return { text: l ? `آخر تحديث: ${stampTime(l.at, now)} · ${cut(l.text)}` : 'لم يصل تحديث بعد', blocker: b ? `عائق${blockerWhere(b)}` : '' };
}
