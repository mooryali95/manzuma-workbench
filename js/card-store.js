/**
 * card-store.js (v6.119) · مسودة صاحب البطاقة في جهازه: لا يضيع نص كتبه، ولا يُرسل مرتين.
 * نقي: بلا صفحة ولا شبكة. read/write على سجل واحد في الجهاز، ولا تُرسل شيئاً بنفسها.
 *
 * السجل: { v:2, who, cards, rows:{ "بطاقة|مطلوب|خانة": { id, val, at, known, of } }, upd:{ "بطاقة|حقل": { val, at, of } }, cut:{ مفتاح: at }, seen:{ بطاقة: mine_at }, try, lost }
 *   val ما كتبه وحده (والباقي في المحفوظ؛ وcopy: true نسخة من جواب غيره، فتُرسل بكل حقولها) · known رآه الخادم بهذا المعرّف · of ما يلزم لتسميته إن ذهب مطلوبه · cut ما خرج، فلا تعيده نافذة أقدم.
 *   السطر الذي أفرغه: val = { remove: true, was } وwas ما مسحه حقلاً حقلاً؛ فإن كتب بعده بقي الممسوح ممسوحاً. ونسخة «عدّله» المُفرغة بلا محفوظ لا تُرسل ولا تُعرض.
 *   came ما حُوّل من سجل v6_118: نافذة قديمة تعيد كتابته، فلا يُحوَّل مرتين.
 *   try { key, body, ats, base, at, fly: متى خرج كل طلب لم ينته, sure: عُرف أنها لم تصل } · seen آخر تحديث حُسم، فلا تُقاس محاولة جديدة على صفحة قديمة.
 *
 * المخرج الواحد: drop(key, why). sent وصل وعُرض، cleared مسحه، same هو المحفوظ نفسه: يُحذف؛
 * ثابت 12: ما تعرضه الشاشة هو ما يأخذه المكتب. جواب واحد كتبه وللمكتب جواب حيّ لا يراه: ينتقل إليه (جوابه) أو يصير نسخة منه (جواب غيره)، فيُعرض كاملاً قبل أن يُرسل.
 * وما عداها (confirmed chosen closed taken gone card newer '') يُنسخ نصه إلى lost أولاً، ولا يُحذف من lost إلا بيده.
 */
import { BLOCKER_WITH, CHOICES, STAGES, blockerAnswer, cardBody, cleanText, dayText, kindOf, newDraft, reqRows, sameAnswer, updatedThisWeek, wireRow } from './card-rules.js';

const QUIET = ['sent', 'cleared', 'same'], TRY = '#try', FLIGHT = 30000;   /* أقصى عمر لطلب لم يعد ردّه: مهلة الصفحة 25 ثانية */
const MAX = { entries: 40, cards: 30, cut: 400 };
const fresh = () => ({ v: 2, who: '', cards: [], rows: {}, upd: {}, cut: {}, seen: {}, try: null, lost: [], came: [] });
const parse = (raw) => { try { const x = JSON.parse(raw || 'null'); return x?.v === 2 && x.rows && x.upd ? { ...fresh(), ...x } : null; } catch { return null; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ms = (x) => (x ? Date.parse(x) || 0 : 0);
const onlyId = (b) => Object.keys(b).length === 1;
const MANY = ['members', 'dates', 'list'];
export const slotFor = (req, id) => MANY.includes(req.kind) ? id : '';   /* ما له جواب واحد خانته '' */
const bare = (kind, x) => kind === 'members' ? !cleanText(x.name) && !cleanText(x.org) : kind === 'tick' ? false : ['on', 'text', 'time', 'name', 'choice'].every(f => !cleanText(x[f]));
/* ما كتبه بكلامه، للنسخ ولقائمة «لم يصل» */
export function textOf(kind, val, label = '') {
  if (val.remove) return val.was?.copy ? '' : label ? `حذف: ${label}` : 'حذف ما سُجّل';
  const who = kind === 'members' || kind === 'list' ? val.name || label : val.name;
  if ('closed' in val) return val.closed ? 'اكتملت القائمة' : 'لم تكتمل القائمة';
  if (kind === 'tick') return 'تم';
  const on = val.on ? dayText(val.on, { weekday: true, year: true }) : '';
  const parts = kind === 'members' ? [who, val.title, val.org, val.stage && val.stage !== 'named' ? STAGES[val.stage] : ''] : [who, CHOICES[val.choice], val.time, on, val.text];
  return parts.map(cleanText).filter(Boolean).join(' · ');
}
export const NOTE_TITLES = { done: 'تم', next: 'القادم', block: 'العائق', gate: 'إغلاق البوابة', ask: 'طلب تعديل' };
export function noteText(field, v) {
  if (field === 'block') return v.block === 'no' ? 'لا عائق' : [v.blocker, v.from || BLOCKER_WITH[v.with]].map(cleanText).filter(Boolean).join(' · ');
  if (field === 'gate') return [v.on && dayText(v.on, { year: true }), v.evidence].map(cleanText).filter(Boolean).join(' · ');
  return cleanText(v);
}

export function createStore({ read, write, now = () => Date.now(), uuid = () => crypto.randomUUID(), old = () => null, others = () => [], erase = () => {} }) {
  let S = fresh(), page = null, ghost = { rows: {}, upd: {} }, mine0 = 0, saved = true, converted = false;

  /* ─── القراءة والدمج: الأحدث لكل مفتاح، وما خرج لا يعود ─── */
  function blend(a, b) {
    const cut = { ...a.cut }; for (const [k, at] of Object.entries(b.cut || {})) cut[k] = Math.max(cut[k] || 0, at);
    const pick = (x, y) => { const out = {}; for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const v = !y[k] || (x[k] && x[k].at >= y[k].at) ? x[k] : y[k]; if (!(cut[k] >= v.at)) out[k] = v; } return out; };
    const seen = { ...a.seen }; for (const [k, at] of Object.entries(b.seen || {})) if (ms(at) > ms(seen[k])) seen[k] = at;
    const t = !b.try || (a.try && a.try.at >= b.try.at) ? a.try : b.try, lost = [...new Map([...b.lost, ...a.lost].map(x => [x.id, x])).values()].filter(x => !cut['lost|' + x.id]).sort((x, y) => x.at - y.at);
    return { ...a, came: [...new Set([...b.came, ...a.came])].slice(-120), who: a.who || b.who, cards: a.cards.length ? a.cards : b.cards, rows: pick(a.rows, b.rows), upd: pick(a.upd, b.upd), cut, seen, try: t && !(cut[TRY] >= t.at) ? t : null, lost };
  }
  /* ghost: ما أرسلته نافذة أخرى وصفحتنا أقدم منه. يُعرض ويُكتب فوقه كأنه عند المكتب، ولا يُرسل، وينتهي بقراءة الصفحة */
  function absorb(raw) {
    const x = parse(raw), was = S; if (!x) return; S = blend(x, S);
    for (const k of Object.keys(was.try?.ats || {})) for (const part of ['rows', 'upd']) if (was[part][k] && !S[part][k]) ghost[part][k] = { ...was[part][k], known: true };
    if (!behind()) ghost = { rows: {}, upd: {} };
  }
  const load = () => absorb(read()), rowAt = (key) => S.rows[key] || ghost.rows[key];
  const tick = () => { let m = 0; for (const o of [S.rows, S.upd]) for (const k in o) m = Math.max(m, o[k].at); for (const k in S.cut) m = Math.max(m, S.cut[k]); return Math.max(now(), m + 1, (S.try?.at || 0) + 1); };
  const blank = (x) => !Object.keys(x.rows).length && !Object.keys(x.upd).length && !x.try && !x.lost.length;
  function save() {
    const raw = read(), x = parse(raw);
    if (!x && blank(S)) { saved = true; return true; }   /* فتح الصفحة لا يكتب شيئاً */
    const cuts = Object.entries(S.cut); if (cuts.length > MAX.cut) S.cut = Object.fromEntries(cuts.sort((a, b) => b[1] - a[1]).slice(0, MAX.cut));
    if (page) { S.who = page.person || ''; S.cards = page.cards.map(c => c.id); }
    const next = JSON.stringify(S);
    saved = next === raw || write(next) !== false; return saved;
  }

  /* ─── الأسماء والبحث ─── */
  const keyOf = (card, req, slot) => `${card}|${req}|${slot}`, split = (k) => { const [card, mid, ...rest] = k.split('|'); return { card, mid, slot: rest.join('|') }; };
  const cardBy = (id, p = page) => p?.cards.find(c => c.id === id) || null;
  const reqBy = (card, id, p = page) => cardBy(card, p)?.reqs.find(r => r.id === id) || null;
  const entryBy = (req, id) => (req?.entries || []).find(e => e.id === id && e.state !== 'withdrawn') || null;
  /* جواب حيّ على مطلوب له جواب واحد: جوابه، أو جواب غيره */
  const alive = (req, mine) => (req.entries || []).filter(e => (e.mine !== false) === mine && ['recorded', 'returned'].includes(e.state)).at(-1) || null;
  /* place وdocs: الخادم يملأ ما لم يذكره من جواب غيره، فيُكتب هنا ليراه. copy تجعل السطر يُرسل بكل حقوله */
  const over = (req, val) => { const o = ['place', 'docs'].includes(req.kind) && !val.copy && !val.remove && !alive(req, true) && alive(req, false); return o ? { ...Object.fromEntries(kindOf(req.kind).fields.map(f => [f, o[f] ?? ''])), ...val, copy: true } : val; };
  /* نسخة أُفرغت وليس لها عند المكتب شيء: لا يُطلب حذفها */
  const hollow = (key) => { const r = S.rows[key]; return !!r?.val.remove && !!r.val.was?.copy && !r.known && !inFlight(key); };
  /* السطر كما خرج في المحاولة التي لم تُحسم: قد يكون عند المكتب الآن */
  const flown = (key) => { if (!inFlight(key)) return null; const { card, mid } = split(key), id = S.rows[key]?.id; return S.try.body.cards.find(c => c.id === card)?.entries?.find(e => e.req === mid && e.id === id && !e.remove) || null; };
  const inFlight = (key) => !!S.try && !S.try.sure && Object.hasOwn(S.try.ats, key);

  /* ─── المخرج الواحد ─── */
  function drop(key, why) {
    const row = S.rows[key], note = S.upd[key], x = row || note; if (!x) return;
    const { card, mid } = split(key);
    if (!QUIET.includes(why)) {
      const text = row ? textOf(x.of.kind, x.val, x.of.label) : noteText(mid, x.val);
      if (text) S.lost.push({ id: uuid(), card, name: x.of.card, title: x.of.title, text, why, at: tick() });
    }
    delete S.rows[key]; delete S.upd[key]; S.cut[key] = Math.max(tick(), x.at);
  }

  /* ─── الكتابة ─── */
  const named = (e) => e?.name || (e?.on ? dayText(e.on, { weekday: true }) : cleanText(e?.text).slice(0, 80));
  const about = (card, req, stored) => ({ kind: req.kind, title: req.title, card: cardBy(card)?.name || '', label: named(stored) });
  function put(cardRef, req, slot, patch) {
    load();
    const card = cardRef?.id ?? cardRef, key = keyOf(card, req.id, slot), cur = rowAt(key);
    if (slot === 'closed') { set(key, { id: 'closed', val: { closed: !!patch.closed }, of: about(card, req, null) }, req, null); return { id: 'closed', saved: save() }; }
    const own = alive(req, true), id = cur?.id || (slot === '' ? own?.id || uuid() : slot), stored = entryBy(req, id);
    if (patch.remove) return clear(card, req, slot);
    const base = !cur ? {} : cur.val.remove ? cur.val.was || {} : cur.val, val = stored || slot ? { ...base, ...patch } : over(req, { ...base, ...patch });
    if (patch.choice && !patch.again) delete val.again;
    if (req.kind === 'decision' && patch.choice && !Object.hasOwn(patch, 'on') && patch.choice !== (base.choice ?? stored?.choice)) { const was = flown(key) || stored; val.on = patch.choice === was?.choice ? was.on || '' : ''; }   /* عاد إلى المحفوظ أو إلى ما أُرسل: يومه معه */
    const full = { ...stored, ...val };
    const day = req.kind === 'dates' && (stored || cur?.known || inFlight(key));   /* يوم عند المكتب لا يُسحب بمسح حقله: يُسأل عن بديله، والحذف بزره وحده */
    if (!day && bare(req.kind, full) && (stored || !full.stage || full.stage === 'named')) { leave(key, id, !!stored || !!cur?.known, { ...about(card, req, stored), label: named(stored) || cur?.of.label || '' }, val); return { id, saved: save() }; }
    set(key, { id, val, known: !!stored || !!cur?.known, of: about(card, req, stored) }, req, stored);
    return { id, saved: save() };
  }
  const insists = (req, val) => val.again || req.kind === 'tick' || 'offer' in val || 'choice' in val;   /* فعل صريح على سطر أُعيد جواب جديد ولو كان بالقيمة نفسها */
  const settled = (req, val, stored) => sameAnswer(req, val, stored) && !((val.again || stored?.state === 'returned') && insists(req, val));   /* again: «لا يزال لم يُقرَّر»، جواب هذا الأسبوع وإن لم يتغير */
  function set(key, x, req, stored) {
    const cur = S.rows[key];
    if (!inFlight(key) && settled(req, x.val, stored)) { drop(key, 'same'); return; }
    if (cur && cur.id === x.id && same(cur.val, x.val)) return;
    S.rows[key] = { known: false, ...x, at: tick() };
  }
  /* مسحه: ما عند المكتب، أو ما قد يكون وصل، يُطلب حذفه؛ وما لم يخرج من الجهاز يُحذف هنا */
  function leave(key, id, there, of, was = null) {
    const cur = S.rows[key];
    if (there || inFlight(key) || was?.copy) { if (!cur?.val.remove || was) S.rows[key] = { id, val: { remove: true, ...(was ? { was } : {}) }, known: there, of: { ...of }, at: tick() }; } else drop(key, 'cleared');
  }
  function clear(cardRef, req, slot) {
    load();
    const card = cardRef?.id ?? cardRef, key = keyOf(card, req.id, slot), cur = rowAt(key);
    if (slot === 'closed') { if (inFlight(key)) set(key, { id: 'closed', val: { closed: !!req.closed }, of: about(card, req, null) }, req, null); else drop(key, 'cleared'); return { id: 'closed', saved: save() }; }
    const own = alive(req, true), id = cur?.id || (slot === '' ? own?.id : slot), stored = entryBy(req, id);
    if (id) leave(key, id, !!stored || !!cur?.known, { ...about(card, req, stored), label: named(stored) || cur?.of.label || cur?.val.name || '' });
    return { id, saved: save() };
  }
  /* تراجع عما لم يُرسل وحده: يعود المحفوظ كما هو */
  function undo(cardRef, req, slot) {
    load(); const key = keyOf(cardRef?.id ?? cardRef, req.id, slot), cur = S.rows[key]; if (!cur) return { saved };
    const stored = entryBy(req, cur.id);
    if (!inFlight(key)) drop(key, 'cleared');
    else if (stored) S.rows[key] = { ...cur, val: { ...Object.fromEntries(kindOf(req.kind).fields.map(f => [f, stored[f] ?? ''])) }, at: tick() };
    else leave(key, cur.id, false, cur.of);
    return { saved: save() };
  }
  /* ─── أزرار: ما يُضغط على الشاشة هو ما يُرسل ─── */
  const acceptance = (req, e) => !!e && e.state !== 'returned' && e.on === req.offer;
  const accept = (cardRef, req, slot) => put(cardRef, req, slot, { on: req.offer, offer: req.offer });
  /* «البديل»: قبول لم يصل إلى المكتب يُلغى، والمحفوظ يبقى حتى يكتب يوماً. ويوم سابق غيره: إصرار عليه أمام اليوم الجديد */
  function other(cardRef, req, slot) {
    load(); const key = keyOf(cardRef?.id ?? cardRef, req.id, slot), cur = rowAt(key), stored = entryBy(req, cur?.id || slot);
    const out = flown(key) || (!S.rows[key] && ghost.rows[key]?.val) || null;   /* خرج من الجهاز: كالمحفوظ */
    if (cur?.val.on === req.offer && !acceptance(req, out || stored)) { if (out?.on) return put(cardRef, req, slot, { on: out.on, offer: req.offer }); if (cleanText(cur.val.text) && cleanText(cur.val.text) !== cleanText(stored?.text)) put(cardRef, req, slot, { on: '', offer: '' }); else undo(cardRef, req, slot); }
    const now = rowAt(key), on = now?.val.remove ? '' : now?.val.on ?? stored?.on; if (on && on !== req.offer) return put(cardRef, req, slot, { on, offer: req.offer });
    return { saved };
  }
  /* مسح اليوم البديل: يعود القبول الذي عند المكتب أو في الطريق، وإلا يُسأل عن يوم */
  function emptied(cardRef, req, slot) {
    load(); const key = keyOf(cardRef?.id ?? cardRef, req.id, slot), cur = rowAt(key), stored = entryBy(req, cur?.id || slot), out = flown(key) || (!S.rows[key] && ghost.rows[key]?.val) || null;
    return !acceptance(req, out || stored) ? put(cardRef, req, slot, { on: '', offer: '' }) : out ? put(cardRef, req, slot, { on: out.on, offer: req.offer }) : undo(cardRef, req, slot);
  }
  /* «تم»: رفعها وإرسالها في الطريق يُطلب، وعن علامة أعادها المكتب تراجع لا سحب */
  function tick_(cardRef, req) {
    load(); const card = cardRef?.id ?? cardRef, v = reqRows(req, { entries: rows(card) }).find(e => e.mine !== false);
    return !v || (v.state === 'returned' && !v.local) ? put(card, req, '', {}) : v.state === 'returned' && !inFlight(keyOf(card, req.id, '')) ? undo(card, req, '') : clear(card, req, '');
  }
  /* القرار. «لم يُقرَّر بعد» فوق مثله من أسبوع سابق جواب هذا الأسبوع، ولو ضغط غيره قبله */
  function choose(cardRef, req, choice, today) {
    const own = alive(req, true), again = choice === 'waiting' && own?.choice === 'waiting' && own.state !== 'returned' && !updatedThisWeek(cardBy(cardRef?.id ?? cardRef)?.mine_at, today);
    return put(cardRef, req, '', { choice, ...(again ? { again: true } : {}) });
  }
  const sameBlock = (card, v) => { const u = blockerAnswer(cardBy(card)?.updates); return !!u && (v.block === 'no' ? !!u.no_blocker : cleanText(v.blocker) === cleanText(u.blocker) && cleanText(v.from) === cleanText(u.from) && (v.with || '') === (u.with || '')); };
  function note(cardRef, field, value) {
    load();
    const card = cardRef?.id ?? cardRef, key = `${card}|${field}`, cur = S.upd[key];
    const none = value == null || (typeof value === 'string' ? !cleanText(value) : field === 'block' && !value.block);
    if (none) { drop(key, 'cleared'); delete ghost.upd[key]; }
    else if (field === 'block' && !inFlight(key) && sameBlock(card, value)) drop(key, 'same');
    else if (!cur || !same(cur.val, value)) S.upd[key] = { val: value, at: tick(), of: { card: cardBy(card)?.name || '', title: NOTE_TITLES[field] } };
    return { saved: save() };
  }

  /* ─── القراءة للصفحة ─── */
  const rows = (card) => Object.fromEntries(Object.entries({ ...ghost.rows, ...S.rows }).filter(([k]) => split(k).card === card && !hollow(k)).map(([k, r]) => { const { mid, slot } = split(k); return [slot === 'closed' ? `closed:${mid}` : r.id, { req: mid, slot, ...r.val, ...(r.of.kind === 'dates' && r.val.on && (!S.rows[k] || flown(k)?.on === r.val.on) ? { sent: true } : {}) }]; }));   /* sent: خرج هذا اليوم من الجهاز، ولم يُحسم أو لم يُقرأ */
  function upd(card, mineOnly = false) {
    const g = (f) => (S.upd[`${card}|${f}`] || (!mineOnly && ghost.upd[`${card}|${f}`]))?.val, b = g('block'), gate = g('gate') || null, done = g('done') || '', next = g('next') ?? null, ask = g('ask') || '';
    return !b && !gate && !done && next == null && !ask ? null : { done, next, block: b?.block || null, blocker: b?.blocker || '', from: b?.from || '', with: b?.with || '', gate, ...(ask ? { ask } : {}) };
  }
  const mine = (id) => [...Object.keys(S.rows), ...Object.keys(S.upd)].filter(k => split(k).card === id && !hollow(k));
  const unsent = () => (page?.cards || []).map(c => c.id).filter(id => mine(id).length);

  /* كُتب أثناء إرسال ولم يكتمل (قرار بلا يومه، بديل بلا يوم): يبقى في الجهاز ولا يُفسد غيره. والصفحة تسأل عنه قبل كل إرسال */
  const unready = (req, r) => { const e = !r.val.remove && r.id !== 'closed' && ['dates', 'decision'].includes(req.kind) && reqRows(req, { entries: { [r.id]: { req: req.id, ...r.val } } }).find(x => x.id === r.id); return !!e && !!(req.kind === 'dates' ? !e.on : 'choice' in e && e.choice !== 'waiting' && !e.on); };

  /* ─── الإرسال ─── */
  function begin(ids, { nothing = false } = {}) {
    load();
    if (S.try && !S.try.sure) { const t = S.try; S.try = { ...t, fly: [...t.fly, mine0 = tick()], at: tick() }; save(); return { key: t.key, body: t.body }; }   /* لم يُحسم: القديم بمفتاحه أولاً */
    const ats = {}, cards = [];
    for (const c of (page?.cards || []).filter(x => ids.includes(x.id)).slice(0, MAX.cards)) {
      const keys = mine(c.id);
      if (!keys.length) { if (nothing) cards.push({ id: c.id }); continue; }
      const sent = keys.filter(k => S.rows[k]).sort((a, b) => S.rows[a].at - S.rows[b].at).slice(0, MAX.entries), got = {}, entries = [];
      for (const k of sent) { const r = S.rows[k], req = reqBy(c.id, split(k).mid); if (!req || unready(req, r)) continue; entries.push(wireRow(req, { ...r.val, ...(r.id === 'closed' ? {} : { id: r.id }) }, entryBy(req, r.id))); got[k] = r.at; }
      for (const k of keys) if (S.upd[k] && !(S.upd[k].val.block === 'yes' && !cleanText(S.upd[k].val.blocker))) got[k] = S.upd[k].at;
      const b = { ...cardBody(c.id, { ...newDraft(), ...upd(c.id, true), entries: {} }), ...(entries.length ? { entries } : {}) };
      if (onlyId(b)) continue;
      cards.push(b); Object.assign(ats, got);
    }
    if (!cards.length) return null;
    const again = S.try && same(S.try.body.cards, cards), key = again ? S.try.key : uuid();
    S.try = { key, body: { key, cards }, ats, base: again ? S.try.base : Object.fromEntries(cards.map(b => [b.id, [cardBy(b.id)?.mine_at || '', S.seen[b.id] || ''].sort((x, y) => ms(y) - ms(x))[0]])), at: tick(), fly: [mine0 = tick()], sure: false };
    save(); return { key, body: S.try.body };
  }
  /* نافذة أخرى حسمت إرسالاً وصفحتنا أقدم منه: تُقرأ الصفحة قبل أن تُرسم سطورها فارغة. 0 = لا */
  const behind = () => (page?.cards || []).reduce((m, c) => { const at = ms(S.seen[c.id]); return at > ms(c.mine_at) ? Math.max(m, at) : m; }, 0);
  const trying = () => (S.try ? { key: S.try.key, ids: S.try.body.cards.map(c => c.id), sure: !!S.try.sure, out: !S.try.sure && S.try.fly.some(x => now() - x <= FLIGHT) } : null);   /* out: طلب في الطريق */
  /* ردّ الخادم: صفحة كاملة ومعها skipped. false = حسمته نافذة أخرى، والصفحة تُعتمد على كل حال */
  function landed(key, reply) {
    load(); const ours = S.try?.key === key;
    adopt(reply, ours ? { skipped: reply.skipped || [], again: !!reply.again } : null); return ours;
  }
  /* رفضه الخادم: لم يُحفظ منه شيء. أو لم يعد رد: قد يكون وصل. false = ليست محاولتنا، فاقرأ الصفحة */
  function failed(key, code) {
    load(); if (S.try?.key !== key) return false;
    S.try = { ...S.try, fly: S.try.fly.filter(x => x !== mine0), sure: !['net', 'server'].includes(code), at: tick() }; save(); return true;
  }

  /* ─── هل وصلت المحاولة؟ true · false · null لا نعرف ─── */
  function arrived(t, p) {
    const sent = t.body.cards.map(b => ({ b, c: cardBy(b.id, p) })).filter(x => x.c), full = sent.filter(x => !onlyId(x.b)), base = (id) => t.base?.[id];
    if (!sent.length) return false;
    if (!full.length) return sent.some(x => base(x.b.id) != null && ms(x.c.mine_at) > ms(base(x.b.id)));
    const ups = (c) => (c.updates || []).filter(u => u.mine);
    if (full.some(x => [...ups(x.c), ...(x.c.asks || [])].some(u => u.key && u.key === t.key))) return true;   /* asks: إرسال فيه طلب تعديل وحده لا يظهر في updates */
    if (full.some(x => !('head' in x.c) && ups(x.c).some((u, i) => (base(x.b.id) == null ? i === 0 : ms(u.at) > ms(base(x.b.id))) && matches(x.b, u, x.c)))) return true;
    return full.some(x => base(x.b.id) != null && (x.c.updates || []).length >= 6 && x.c.updates.slice(0, 6).every(u => ms(u.at) > ms(base(x.b.id)))) ? null : false;
  }
  /* قاعدة قبل v6_119: الملاحظات نفسها، وسجلها من مطلوبات أُرسلت (وما تركه الخادم لا يُسجَّل) */
  function matches(b, u, c) {
    const eq = (x, y) => cleanText(x) === cleanText(y), reqs = new Set((b.entries || []).map(e => e.req)), recs = (u.recs || []).map(r => r.req), g = b.gate;
    if (!eq(b.done, u.done) || !eq(b.next, u.next) || !eq(b.blocker?.text, u.blocker) || !!b.no_blocker !== !!u.no_blocker) return false;
    if (g ? !(u.gate ? g.on === u.gate_on && eq(g.evidence, u.evidence) : c.gates.find(x => x.id === g.id)?.status === 'completed') : !!u.gate) return false;
    return recs.every(r => reqs.has(r)) && (!!(b.done || b.next || b.blocker || b.no_blocker || (g && u.gate)) || recs.length > 0);
  }
  /* بلاغ بوابة أكدها المكتب قبل وصوله: وصل التحديث ولم يُسجَّل البلاغ */
  function gateFate(t, card, v, reply) {
    const skip = (reply?.skipped || []).find(x => x.gate === v.id); if (skip) return skip.why ?? '';
    const c = cardBy(card), there = (c?.updates || []).some(x => x.mine && (!x.key || x.key === t.key) && x.gate && x.gate_on === v.on && cleanText(x.evidence) === cleanText(v.evidence));
    return !(reply && !reply.again) && !there && c?.gates.find(g => g.id === v.id)?.status === 'completed' ? 'closed' : 'sent';
  }
  /* skipped = ردّ وصل الآن؛ وبلاه تُسأل الصفحة */
  function settle(reply) {
    const t = S.try; if (!t) return;
    const yes = reply ? true : arrived(t, page);
    if (yes === null) return;
    if (!yes) { if (!t.sure && t.fly.every(x => now() - x > FLIGHT)) S.try = { ...t, sure: true, at: tick() }; return; }   /* طلب في الطريق لا يُحكم عليه بأنه لم يصل */
    for (const [key, at] of Object.entries(t.ats)) {
      const r = S.rows[key], n = S.upd[key], { card, mid } = split(key);
      if (n) { if (n.at === at) drop(key, mid === 'gate' ? gateFate(t, card, n.val, reply) : 'sent'); continue; }
      if (!r) continue;
      const req = reqBy(card, mid), there = entryBy(req, r.id); r.known = r.id !== 'closed';
      if (r.at !== at && r.val.again && there?.choice === 'waiting') { const { again, ...val } = r.val; S.rows[key] = { ...r, known: true, val }; }   /* وصل جواب هذا الأسبوع، ثم ضغط غيره وعاد */
      if (r.at !== at || !req) continue;
      if (r.val.remove ? !there : sameAnswer(req, r.val, there)) { drop(key, 'sent'); continue; }
      const skip = (reply?.skipped || []).find(x => x.entry === r.id);
      if (skip) { const other = (req.entries || []).some(e => e.mine === false && e.state === 'recorded'); drop(key, skip.why ?? (there?.state === 'confirmed' ? 'confirmed' : hasDay(req) ? 'chosen' : other && !there ? 'taken' : '')); } else if (!there && !MANY.includes(req.kind) && (req.entries || []).some(e => e.mine === false && e.state === 'recorded')) drop(key, 'taken');
    }
    for (const b of t.body.cards) { const at = cardBy(b.id)?.mine_at; if (ms(at) > ms(S.seen[b.id])) S.seen[b.id] = at; }
    S.try = null; S.cut[TRY] = Math.max(tick(), t.at);
  }
  const hasDay = (req) => req.kind === 'dates' && (req.entries || []).some(e => e.state === 'confirmed');

  /* ─── كل قراءة للصفحة ─── */
  function adopt(p, reply = null) {
    load(); page = p; ghost = { rows: {}, upd: {} };
    if (!converted) { converted = true; convert(); }
    settle(reply); reconcile(); save();
  }
  const full = (req, val) => !!cleanText(req.kind === 'dates' ? val.on : val.name);   /* تعديل على سطر سُحب: بلا اسمه أو يومه لا يقوم وحده */
  function reconcile() {
    const held = new Set(S.try && !S.try.sure ? Object.keys(S.try.ats) : []);
    for (const key of Object.keys(S.rows)) {
      if (held.has(key)) continue;
      const r = S.rows[key], { card, mid } = split(key), c = cardBy(card), req = reqBy(card, mid), there = entryBy(req, r.id), off = r.val.remove || 'closed' in r.val;
      if (!c || !req) { drop(key, off ? 'same' : c ? 'gone' : 'card'); continue; }
      if (r.id === 'closed') { if (sameAnswer(req, r.val, null)) drop(key, 'same'); continue; }
      if (r.val.remove && !there) { if (!hollow(key)) drop(key, 'same'); continue; }
      if (!there && !MANY.includes(req.kind)) {
        const own = alive(req, true);   /* جوابه وصل من نافذة أخرى أو سجّله المكتب عنه: يكتب فوقه لا بدله */
        if (own) { const { copy, ...val } = r.val; S.rows[key] = { ...r, id: own.id, known: true, val, at: tick() }; if (settled(req, val, own)) drop(key, 'same'); continue; }
        const val = over(req, r.val); if (val !== r.val) { S.rows[key] = { ...r, id: r.known ? uuid() : r.id, known: false, val, at: tick() }; continue; }
      }
      if (hasDay(req)) { drop(key, sameAnswer(req, r.val, there) ? 'same' : 'chosen'); continue; }
      if (!there) { if (r.known && MANY.includes(req.kind) && !full(req, r.val)) drop(key, ''); else if (r.known) S.rows[key] = { ...r, id: uuid(), known: false }; continue; }   /* سُحب سطره أو حلّ غيره محله: ما كتبه يبقى سطراً جديداً */
      if (!r.known) r.known = true;
      if (r.val.remove && req.kind === 'tick' && there.state === 'returned') { drop(key, 'same'); continue; }   /* لم تصل «تم» التي رفعها */
      if (settled(req, r.val, there)) { drop(key, 'same'); continue; }
      if (there.state === 'confirmed') {
        const { name, title, ...rest } = r.val, moved = (v, w) => v !== undefined && cleanText(v) !== cleanText(w);
        if (r.val.remove || moved(name, there.name) || moved(title, there.title)) drop(key, 'confirmed'); else if (name !== undefined || title !== undefined) S.rows[key] = { ...r, val: rest, at: tick() };
      }
    }
    for (const key of Object.keys(S.upd)) {
      if (held.has(key)) continue;
      const { card, mid } = split(key), c = cardBy(card), v = S.upd[key].val;
      if (!c) { drop(key, 'card'); continue; }
      if (mid === 'gate') { const g = (c.gates || []).find(x => x.id === v.id); if (!g || g.status === 'completed') drop(key, g ? 'closed' : 'gone'); }
      if (mid === 'block' && sameBlock(card, v)) drop(key, 'same');
    }
  }

  /* ─── سجل الصفحة السابقة (v6.118) بالرابط نفسه: يُحوَّل مرة، ويُحذف بعد حفظ ناجح ─── */
  function convert() {
    const o = record(old()); if (!o) return;
    bring(o); if (save()) erase('');
  }
  const record = (raw) => { try { const o = JSON.parse(raw || 'null'); return o?.drafts ? o : null; } catch { return null; } };   /* سجل تالف */
  function bring(o) {
    /* حُوّل من قبل: نافذة قديمة أعادت كتابة سجلها بعد الإرسال */
    const again = (k, v) => { const f = `${k}=${JSON.stringify(v)}`; if (S.came.includes(f)) return true; S.came.push(f); return false; };
    const ups = (card) => (cardBy(card)?.updates || []).filter(u => u.mine), eq = (x, y) => cleanText(x) === cleanText(y);
    const got = { done: (c, v) => ups(c).some(u => eq(u.done, v)), next: (c, v) => ups(c).some(u => eq(u.next, v)), block: (c, v) => ups(c).some(u => v.block === 'no' ? u.no_blocker : eq(u.blocker, v.blocker)) && sameBlock(c, v), gate: (c, v) => ups(c).some(u => u.gate && u.gate_on === v.on && eq(u.evidence, v.evidence)) };
    const last = o.last?.body?.cards || [], ats = {}, found = (id) => { for (const c of page.cards) for (const r of c.reqs) if (r.id === id) return { c, r }; return null; };
    const add = (card, rid, id, val) => {
      const req = reqBy(card, rid) || { id: rid, kind: 'name' in val ? 'members' : 'text', title: 'مطلوب سابق', entries: [] }, slot = 'closed' in val ? 'closed' : slotFor(req, id), key = keyOf(card, rid, slot);
      if (S.rows[key] || (!val.remove && !('closed' in val) && !('stage' in val && !('name' in val)) && bare(req.kind, val))) return;
      S.rows[key] = { id: slot === 'closed' ? 'closed' : id, val, known: !!entryBy(req, id), of: about(card, req, entryBy(req, id)), at: tick() };
      const b = last.find(x => x.id === card)?.entries?.find(x => x.id === id); if (b) { const { id: _, req: __, ...v } = b; if (same(v, val)) ats[key] = S.rows[key].at; }
    };
    const say = (card, field, val, sent) => { const key = `${card}|${field}`; if (S.upd[key] || again(key, val) || got[field](card, val)) return; S.upd[key] = { val, at: tick(), of: { card: cardBy(card)?.name || '', title: NOTE_TITLES[field] } }; if (sent) ats[key] = S.upd[key].at; };
    for (const [card, d] of Object.entries(o.drafts)) {
      if (d.from && JSON.stringify(cardBody(card, { ...d, from: '' })) === d.from) continue;   /* «عدّل ما أرسلت» بلا تغيير: وصل من قبل */
      const b = last.find(x => x.id === card) || {};
      if (cleanText(d.done)) say(card, 'done', d.done, cleanText(d.done) === b.done);
      if (d.next != null && cleanText(d.next)) say(card, 'next', d.next, cleanText(d.next) === b.next);
      if (d.block === 'no' || (d.block === 'yes' && cleanText(d.blocker))) say(card, 'block', { block: d.block, blocker: d.blocker || '', from: '', with: d.with || '' }, d.block === 'no' ? !!b.no_blocker : cleanText(d.blocker) === b.blocker?.text);
      if (d.gate) say(card, 'gate', { id: d.gate.id, on: d.gate.on, evidence: d.gate.evidence || '' }, b.gate?.id === d.gate.id && b.gate.on === d.gate.on);
      for (const [id, { req, ...val }] of Object.entries(d.entries || {})) if (!again(`${card}|${req}|${id}`, val)) add(card, req, id, val);
    }
    for (const [rid, f] of Object.entries(o.forms || {})) {
      const at = found(rid); if (!cleanText(f.name) || (!at && !page.cards.length) || again('form|' + rid, [f.name, f.title, f.text, f.stage])) continue;
      const people = at ? at.r.kind === 'members' : true, id = f.id || uuid(), card = at?.c.id || page.cards[0].id, key = keyOf(card, rid, at ? slotFor(at.r, id) : id); delete S.rows[key];   /* النموذج المفتوح أحدث من سطره */
      add(card, rid, id, { name: f.name, ...(people ? { title: f.title || '', stage: f.stage || '' } : { text: f.text || '' }) });
    }
    if (o.last?.key && last.length && !S.try) S.try = { key: o.last.key, body: o.last.body, ats, base: null, at: tick(), fly: [], sure: false };
  }

  /* ─── ما كتبه في رابطه السابق ─── */
  function previous() {
    if (!page) return null;
    for (const { key, raw } of others()) {
      const o = record(raw);   /* v6_118: بلا اسم صاحبه، فلا يُعرض إلا إن كانت كل بطاقة ومطلوب فيه على هذه الصفحة */
      if (o) { if (theirs(o)) { const x = aside(() => bring(o)); if (Object.keys(x.rows).length || Object.keys(x.upd).length) return { key, x }; } continue; }
      const x = parse(raw); if (x && x.who && x.who === page.person && x.cards.some(id => cardBy(id)) && (Object.keys(x.rows).length || Object.keys(x.upd).length || x.lost.length)) return { key, x };
    }
    return null;
  }
  const theirs = (o) => { const ids = [...Object.keys(o.drafts), ...(o.last?.body?.cards || []).map(c => c.id)], reqs = Object.keys(o.forms || {}); return ids.length + reqs.length > 0 && ids.every(id => cardBy(id)) && reqs.every(id => page.cards.some(c => c.reqs.some(r => r.id === id))); };
  /* يُحسب على سجل جانبي، ولا يمس سجلنا */
  function aside(f) { const here = S; S = { ...fresh(), came: [...here.came] }; try { f(); return S; } finally { S = here; } }
  const words = (x) => [...Object.values(x.rows).map(r => `${r.of.card} · ${r.of.title}: ${textOf(r.of.kind, r.val, r.of.label)}`), ...Object.entries(x.upd).map(([k, n]) => `${n.of.card} · ${n.of.title}: ${noteText(split(k).mid, n.val)}`), ...x.lost.map(l => `${l.name} · ${l.title}: ${l.text}`)];
  const oldWords = (o) => !o ? [] : [...Object.values(o.drafts).flatMap(d => [['done', d.done], ['next', d.next], ['block', d.block === 'yes' && cleanText(d.blocker) ? { block: 'yes', blocker: d.blocker, with: d.with } : null], ['gate', d.gate]].filter(([, v]) => v && (typeof v !== 'string' || cleanText(v))).map(([f, v]) => `${NOTE_TITLES[f]}: ${noteText(f, v)}`)
    .concat(Object.values(d.entries || {}).filter(e => !e.remove && !('closed' in e)).map(e => textOf('name' in e ? 'members' : 'text', e)))), ...Object.values(o.forms || {}).map(f => [f.name, f.title, f.text].map(cleanText).filter(Boolean).join(' · '))].filter(Boolean);
  const left = () => { const p = previous(); return p ? { cards: [...new Set([...[...Object.values(p.x.rows), ...Object.values(p.x.upd)].map(r => r.of.card), ...p.x.lost.map(l => l.name)])], text: words(p.x).join('\n') } : null; };
  function take() {
    load(); const p = previous(); if (!p || (S.try && !S.try.sure)) return false;
    const here = S; S = p.x; settle(null); const from = S; S = here; S.came = [...new Set([...S.came, ...from.came])];
    const ats = {}, out = !!from.try && !from.try.sure;
    for (const part of ['rows', 'upd']) for (const [k, v] of Object.entries(from[part]).sort((a, b) => a[1].at - b[1].at)) if (!S[part][k]) { const at = tick(); if (from.try?.ats[k] === v.at) ats[k] = at; S[part][k] = { ...v, at }; } else if (!same(S[part][k].val, v.val) && !(out && from.try.ats[k] === v.at)) {
      const text = part === 'rows' ? v.val.remove ? '' : textOf(v.of.kind, v.val, v.of.label) : noteText(split(k).mid, v.val);   /* كتب غيره هنا: الأحدث يبقى، والأقدم لا يُمحى بلا علمه */
      if (text) S.lost.push({ id: uuid(), card: split(k).card, name: v.of.card, title: v.of.title, text, why: 'newer', at: tick() });
    }
    if (from.try && !from.try.sure) S.try = { ...from.try, ats, at: tick() };
    S.lost.push(...from.lost);
    if (!save()) return false;
    erase(p.key); reconcile(); return save();
  }

  load();
  return {
    put, clear, undo, accept, other, emptied, tick: tick_, choose, note, rows, upd: (card) => upd(card), unsent, begin, landed, failed, trying, adopt, left, take,
    behind,
    /* رابط مرفوض: لا صفحة يُحوَّل عليها السجل القديم، ونصه يبقى لصاحبه */
    merge: absorb,
    lost: () => S.lost.map(x => ({ ...x })),
    forget(id) { load(); S.lost = S.lost.filter(x => x.id !== id); S.cut['lost|' + id] = tick(); save(); },
    text: () => [...words(S), ...(converted ? [] : oldWords(record(old())))].join('\n'),
    saved: () => saved,
    page: () => page,
  };
}
