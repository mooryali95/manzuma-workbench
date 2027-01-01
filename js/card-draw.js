/**
 * card-draw.js (v6.119) · رسم صفحة صاحب البطاقة: نصوص HTML فقط، بلا شبكة ولا حفظ ولا أحداث.
 * X: { page, today, store, view, ui, err, busy, fail, note, ask, receipts, single } من card.js. والحساب كله في card-rules.js.
 * ui: { tab:{بطاقة: مجلس}, open:{مطلوب: سطر}, order:{مطلوب:[معرّفات]}, extra:{مطلوب: عدد}, alt:{مطلوب: «البديل» مفتوح}, more:{قسم مطوي مفتوح} }
 */
import { clockTime, dualDate, riyadhDay } from './dates.js';
import { escapeAttr as a, escapeText as t } from './utils.js';
import { ANSWERS, BLOCKER_WITH, CARD_TYPES, CHOICES, LIMITS, LOST_WHY, SEAT_WORDS, blockerAnswer, cleanText, councilCard, count, datesInfo, dayText, gateState, gateWhen, guide, headOf, listInfo, membersInfo, movedDay, planNext, progress, recText, reqRows, sections, staleDay, updatedThisWeek } from './card-rules.js';

export const LOGO = '<svg class="logo" viewBox="0 -9 1926.5 618" role="img" aria-label="CMO"><path class="l1" d="M552.5 109.76A309 309 0 1 0 552.5 490.24L459.51 417.59A191 191 0 1 1 459.51 182.41ZM612.5 600L612.5 0L732.5 0L930.5 322L1128.5 0L1248.5 0L1248.5 600L1136.5 600L1136.5 196.99L973.54 462L887.45 462L724.5 196.99L724.5 600ZM1860.99 109.76A309 309 0 1 0 1860.99 490.24L1768.01 417.59A191 191 0 1 1 1768.01 182.41Z"/><path class="l2" d="M1868.19 119.36A309 309 0 0 1 1868.19 480.64L1775.1 407.9A191 191 0 0 0 1775.1 192.1Z"/></svg>';
const full = (d) => dayText(d, { weekday: true, year: true });
export const dayHint = (on) => (!on || on < '2020' ? '' : t(dualDate(on, { weekday: true })));
export const fid = (req, slot, f) => `f-${req}-${slot || 'one'}-${f}`;
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => ` ${k}="${a(v === true ? '' : v)}"`).join('');
const btn = (act, label, { cls = '', data = {}, ...more } = {}) => `<button type="button" class="btn ${cls}" data-do="${act}"${attrs(Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])))}${attrs(more)}>${label}</button>`;
const link = (act, label, data = {}, name = '') => `<button type="button" class="lk" data-do="${act}"${attrs(Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])))}${name ? ` aria-label="${a(name)}"` : ''}>${label}</button>`;
const opts = (act, value, list, label, data) => `<div class="seg n${list.length}" role="group" aria-label="${a(label)}">${list.map(([k, v]) => `<button type="button" class="opt" id="o-${a(act)}-${a(data.req || '')}-${a(data.slot || '')}-${k}" data-do="${act}" data-val="${k}"${attrs(Object.fromEntries(Object.entries(data).map(([x, y]) => ['data-' + x, y])))} aria-pressed="${value === k}">${v}</button>`).join('')}</div>`;

/* ما تحسبه القواعد لبطاقة واحدة، بمسودتها */
export function infoOf(X, card) {
  const rows = X.store.rows(card.id), upd = X.store.upd(card.id), secs = sections(card, rows, upd, X.today), unsent = X.store.unsent().includes(card.id);
  return { card, rows, upd, secs, unsent };
}
export const plan = (X) => { const list = X.page.cards.map(c => infoOf(X, c)); return guide(list, X.today).map(g => ({ ...g, ...list.find(x => x.card.id === g.id) })); };
export const planOf = (X, card) => { const i = infoOf(X, card); return { ...guide([i], X.today)[0], ...i }; };

/* ─── حقل واحد: الاسم فوقه، والخطأ تحته ─── */
function field(X, req, slot, f, label, value, { type = 'text', hint = '', placeholder = ' ', ...more } = {}) {
  const id = fid(req.id ?? req, slot, f), e = X.err, bad = e && e.at === id ? e.text : '', day = type === 'date', by = [(hint || day) && id + '-h', bad && id + '-e'].filter(Boolean).join(' ');
  const common = attrs({ id, 'data-f': f, 'data-req': req.id ?? null, 'data-slot': req.id ? slot : null, 'data-note': req.id ? null : f, 'aria-describedby': by || null, 'aria-invalid': bad ? 'true' : null, placeholder: day ? null : placeholder, dir: day ? null : 'auto', autocomplete: 'off', ...more });
  return `<div class="fd"><label for="${a(id)}">${label}</label>${type === 'area' ? `<textarea rows="2"${common}>${t(value)}</textarea>` : `<input type="${type}" value="${a(value)}"${common}>`}${hint || day ? `<p class="hint" id="${a(id)}-h">${day ? dayHint(value) || hint : hint}</p>` : ''}${bad ? `<p class="bad" id="${a(id)}-e" role="alert">${t(bad)}</p>` : ''}</div>`;
}
/* خطأ لا حقل له (اختيار لم يُضغط، أو مجموع السطور) */
const loose = (X, req) => X.err && X.err.req === req.id && !X.err.at ? `<p class="bad" role="alert" tabindex="-1" id="e-${a(req.id)}">${t(X.err.text)}</p>` : '';
const chipOf = (e) => e.local ? ['device', 'محفوظ في جهازك'] : e.state === 'returned' ? e.mine === false ? ['empty', 'أُعيد إلى من سجّله'] : ['back', 'أُعيد إليك'] : e.state === 'confirmed' ? ['ok', SEAT_WORDS[e.seat] === 'مثبت' ? 'مثبت' : 'أكّده المكتب'] : ['office', 'عند المكتب'];
const chip = ([key, text]) => `<span class="st st-${key}">${t(text)}</span>`;
const why = (e) => e.state === 'returned' && e.reason && !e.local ? `<p class="why"><b>أُعيد بسبب:</b> ${t(e.reason)}</p>` : '';

/* ─── جسم كل نوع ─── */
const own = (req, rows) => reqRows(req, { entries: rows }).filter(e => e.mine !== false).at(-1) || null;
/* جواب غيره، ولو أعاده المكتب: الخادم يرث منه ما غاب، فلا يُكتب فوقه إلا بنسخة يراها */
export const otherOf = (req) => (req.entries || []).filter(e => e.mine === false && (['recorded', 'confirmed'].includes(e.state) || (e.state === 'returned' && req.kind !== 'tick'))).at(-1) || null;
const said = (e) => [CHOICES[e.choice], e.time, e.on && full(e.on), e.text].filter(Boolean).join(' · ') || 'تم';
/* ما له جواب واحد: جواب غيره يُرى ويُعدَّل بنسخة كاملة */
const single = (draw) => (X, card, req, rows) => {
  const v = own(req, rows), o = !v && otherOf(req);
  if (o) return `${why(o)}<div class="other"><p>سجّله غيرك: <b>${t(said(o))}</b></p>${req.kind === 'tick' ? '' : link('mine', 'عدّله', { req: req.id }, 'عدّل ' + req.title)}</div>`;
  return (v ? why(v) : '') + draw(X, card, req, v || {}) + loose(X, req);
};
/* علامة أعادها المكتب ولم يلمسها: ليست «تم» حتى يضغطها */
export const undone = (e) => e.state === 'returned' && !e.local;
/* «لم يُقرَّر بعد» من أسبوع سابق: تُسأل من جديد، فتُرسم بلا ضغط */
export const stillWaiting = (X, card, v) => v?.choice === 'waiting' && !v.local && v.state !== 'returned' && !updatedThisWeek(card.mine_at, X.today);
const TEXT = single((X, card, req, v) => field(X, req, '', 'text', 'النص أو الرابط', v.text || '', { type: 'area' }));
const DRAW = {
  text: TEXT,
  dates: drawDates, members: drawNames, list: drawNames,
  place: single((X, card, req, v) => field(X, req, '', 'time', 'الوقت', v.time || '', { placeholder: 'مثل 7:00 مساءً', maxlength: LIMITS.time }) + field(X, req, '', 'text', 'المكان', v.text || '', { placeholder: 'القاعة والمدينة' })),
  docs: single((X, card, req, v) => field(X, req, '', 'text', 'من يجهّزها', v.text || '', { placeholder: 'اسم الشخص أو الإدارة' }) + field(X, req, '', 'on', 'جاهزة في <small>(اختياري)</small>', v.on || '', { type: 'date', min: X.today, max: '2035-12-31' })),
  date: single((X, card, req, v) => field(X, req, '', 'on', 'في أي يوم تم؟', v.on || '', { type: 'date', max: X.today })),
  tick: single((X, card, req, v) => `<button type="button" class="tick" id="${a(fid(req.id, '', 'tick'))}" data-do="tick" data-req="${a(req.id)}" aria-pressed="${!!v.id && !undone(v)}"><i aria-hidden="true"></i><span>${v.id && !undone(v) ? 'تم' : 'اضغط إن تم'}</span></button>`),
  decision: single((X, card, req, v) => {
    if (!('offer' in req)) return field(X, req, '', 'text', 'ما القرار؟', v.text || '', { type: 'area' });
    const old = v.local && !v.choice && cleanText(v.text) ? v : (req.entries || []).filter(e => e.mine !== false && !e.choice && e.text && e.state !== 'withdrawn').at(-1);   /* نص بلا اختيار، من الصفحة السابقة */
    return `${old ? `<p class="soft">كتبت: <b dir="auto">${t(old.text)}</b></p>` : ''}${opts('choice', choiceView(X, card, v), Object.entries({ ...CHOICES, ...(stillWaiting(X, card, v) ? { waiting: 'لا يزال لم يُقرَّر' } : {}) }), 'ما القرار؟', { req: req.id })}
      ${['accepted', 'declined'].includes(v.choice) ? field(X, req, '', 'on', 'يوم القرار', v.on || '', { type: 'date', min: '2026-01-01', max: X.today }) : ''}${v.choice ? field(X, req, '', 'text', 'ملاحظة <small>(اختياري)</small>', v.choice ? v.text || '' : '') : ''}`;
  }),
};
const bodyOf = (X, card, req, rows) => (Object.hasOwn(DRAW, req.kind) ? DRAW[req.kind] : TEXT)(X, card, req, rows);

/* ─── التاريخ ─── */
export const liveDays = (req, rows) => reqRows(req, { entries: rows }).filter(e => e.mine !== false && e.state !== 'unchosen');
/* ما يُضغط من اليوم: ok المقترح، أو alt ومعه value. قبول في الجهاز وحده يغلب «البديل» المفتوح: كتبه من نافذة أخرى */
export function dayView(X, req, rows) {
  const all = liveDays(req, rows), live = all.filter(e => !staleDay(req, e)), back = all.filter(e => staleDay(req, e)), moved = movedDay(req, null, X.today) && !live.some(e => e.local), v = live[0], ok = !!v && !moved && v.on === req.offer;
  const there = req.entries.some(e => e.id === v?.id && e.state !== 'returned' && e.on === req.offer), alt = !(ok && v.local && !v.sent && !there) && !!(X.ui.alt[req.id] || (v && !moved && !ok));
  return { live, back, moved, v, ok: ok && !alt, alt, slot: v?.id || back[0]?.id || (req.offer && live.length < 2 ? seat(X, req, rows, 1)[0] : ''), value: v && v.on !== req.offer ? v.on || '' : '' };
}
/* «البديل» مفتوح بلا يوم: يُسأل عنه قبل الإرسال، ولو كان عند المكتب يوم */
export const altMissing = (X, req, rows) => { if (req.kind !== 'dates' || !req.offer || datesInfo(req).on) return false; const d = dayView(X, req, rows); return d.alt && d.live.length < 2 && !d.value; };
export const choiceView = (X, card, v) => stillWaiting(X, card, v) ? '' : v?.choice || '';
/* سطر فيه ما كتبه الآن، ويومه قبول لمقترح سُحب لا اختيار منه: يُسأل عن اليوم قبل الإرسال، ولا يُرسل اليوم المسحوب */
const dayGone = (X, req, rows, e) => { const was = e.local && !rows[e.id]?.on && (req.entries || []).find(x => x.id === e.id); return !req.offer && !!was && movedDay(req, was, X.today); };
export const goneDay = (X, req, rows) => req.kind !== 'dates' || req.offer || datesInfo(req).on ? null : liveDays(req, rows).find(e => dayGone(X, req, rows, e)) || null;
function drawDates(X, card, req, rows) {
  const g = card.gates.find(x => x.id === req.gate), info = datesInfo(req, g);
  if (info.on) return `<div class="chosen"><p class="quiet">اختار المكتب</p><p class="big">${t(full(info.on))}</p><p class="quiet">${t(dualDate(info.on))}</p>${info.place === 'outside' ? '<p class="soft">خارج شهر الخطة. سُجّل اليوم، ولم يتغير موعد البوابة.</p>' : ''}</div>`;
  const { live, back, moved, v, ok, alt, slot, value } = dayView(X, req, rows), others = reqRows(req, { entries: rows }).filter(e => e.mine === false && e.state === 'proposed');
  const theirs = others.length ? `<p class="quiet">اقترح غيرك: ${others.map(e => `<b>${t(full(e.on))}</b>${e.text ? ` · ${t(e.text)}` : ''}`).join('، ')}</p>` : '', reason = back.length ? `<p class="why"><b>أُعيد بسبب:</b> ${t(back[0].reason)}</p>${back.some(e => e.on) ? `<p class="quiet">كان جوابك: ${back.map(e => t(full(e.on))).join('، ')}</p>` : ''}` : '';
  if (req.offer && live.length < 2) {
    return `${reason}${moved ? `<p class="why"><b>تغيّر اليوم المقترح. اختر من جديد</b><br>جوابك السابق: ${t(full(v.on))}</p>` : ''}
      <div class="days" role="group" aria-label="اليوم"><button type="button" class="pick" id="o-accept-${a(req.id)}" data-do="accept" data-req="${a(req.id)}" data-slot="${a(slot)}" aria-pressed="${ok}"><i aria-hidden="true"></i><span><b>المقترح مناسب</b><small>${t(dayText(req.offer, { weekday: true }))}</small></span></button>
      <button type="button" class="pick" id="o-alt-${a(req.id)}" data-do="alt" data-req="${a(req.id)}" data-slot="${a(slot)}" aria-pressed="${alt}"><i aria-hidden="true"></i><span><b>البديل</b><small>أقترح يوماً آخر</small></span></button></div>
      ${alt ? field(X, req, slot, 'on', 'اليوم البديل', value, { type: 'date', min: X.today, max: '2035-12-31' }) : ''}${theirs}${loose(X, req)}`;
  }
  const month = g ? gateWhen(g, card.reqs) : '', shown = seat(X, req, rows, Math.max(live.length ? 0 : 1, X.ui.extra[req.id] || 0), live.map(e => e.id)).slice(0, LIMITS.days);
  const before = moved && !req.offer ? v : goneDay(X, req, rows);   /* وافق على مقترح سُحب: يُسأل من جديد، ويومه السابق يُذكر ولا يُملأ عنه */
  return `${reason}${before ? `<p class="why"><b>سُحب اليوم المقترح. اقترح يوماً</b><br>جوابك السابق: ${t(full(before.on))}</p>` : ''}<p class="hint">${req.offer ? `المقترح ${t(full(req.offer))}. ` : ''}اقترح يوماً إلى ثلاثة${month ? ` في ${t(month)}` : ''}، والمكتب يختار.</p>
    ${shown.map((id, i) => { const e0 = live.find(x => x.id === id) || {}, e = e0 === before ? { text: e0.text } : e0, n = `اليوم ${['الأول', 'الثاني', 'الثالث'][i]}`; return `<fieldset class="day"><legend>${n}</legend>${field(X, req, id, 'on', 'التاريخ', e.on || '', { type: 'date', min: X.today, max: '2035-12-31' })}${field(X, req, id, 'text', 'الوقت <small>(اختياري)</small>', e.text || '', { placeholder: 'مثل بعد العصر', maxlength: LIMITS.dayNote })}${e.id ? `<div class="end">${link('drop', 'احذف', { req: req.id, slot: id }, 'احذف ' + n)}</div>` : ''}</fieldset>`; }).join('')}
    ${theirs}${loose(X, req)}${shown.length < LIMITS.days ? btn('another', '＋ أضف يوماً آخر', { cls: 'line', data: { req: req.id }, id: 'o-another-' + req.id }) : ''}`;
}
/* سطور فارغة بمعرّف ثابت: يكتب فيها فتصير سطراً في مكانها، بلا إعادة رسم ولا قفز. keep: ما فيه كتابة */
function seat(X, req, rows, blanks, keep = []) {
  const order = (X.ui.order[req.id] ??= []), busy = new Set([...(req.entries || []).map(e => e.id), ...Object.entries(rows).filter(([, e]) => e.req === req.id).map(([id]) => id)]);
  const was = (X.ui.was[req.id] ??= new Set()); for (const e of req.entries || []) was.add(e.id);
  for (let i = order.length - 1; i >= 0; i--) if (!busy.has(order[i]) && was.has(order[i])) order.splice(i, 1);   /* سطر سُحب عند المكتب: معرّفه لا يُكتب به ثانية */
  for (const id of keep) if (!order.includes(id)) order.push(id);
  while (order.filter(id => !busy.has(id)).length < blanks) order.push(X.uuid());
  const free = order.filter(id => !busy.has(id)).slice(0, blanks);
  return order.filter(id => keep.includes(id) || free.includes(id));
}

/* ─── الأعضاء والقوائم: سطر مفتوح واحد، والباقي مطوي بما فيه ─── */
export function namesOf(X, req, rows) {
  const all = reqRows(req, { entries: rows }).filter(e => e.state !== 'unchosen'), people = req.kind === 'members', m = people ? membersInfo(req, all) : null, l = people ? null : listInfo(req);
  const blanks = (people ? m.blank : Math.max(all.length ? 0 : 1, l.needed ? l.needed - all.length : 0)) + (X.ui.extra[req.id] || 0);
  const ids = seat(X, req, rows, blanks, all.map(e => e.id)), list = ids.map(id => all.find(e => e.id === id) || { id, blank: true, mine: true });
  const gone = (req.entries || []).filter(e => rows[e.id]?.remove);
  if (!(req.id in X.ui.open)) X.ui.open[req.id] = (list.find(e => e.state === 'returned' && e.mine !== false && !e.local) || list.find(e => e.blank))?.id || '';
  return { people, m, l, list, gone, all };
}
function drawNames(X, card, req, rows) {
  const { people, m, list, gone, all } = namesOf(X, req, rows), new119 = 'offer' in req, by = people && m.filled - all.filter(e => e.state === 'confirmed').length;
  const answers = Object.entries(ANSWERS).filter(([k]) => new119 || k !== 'declined');
  /* المقاعد تُرقَّم بما يشغلها: سطر أُعيد إلى غيره لا رقم له */
  let taken = 0; const at = new Map(list.map(e => [e.id, e.mine === false && e.state === 'returned' ? 0 : ++taken]));
  const row = (e) => {
    const i = at.get(e.id) - 1, n = `<span class="seat" aria-hidden="true">${i + 1 || ''}</span>`, open = X.ui.open[req.id] === e.id, free = e.mine !== false, fixed = e.state === 'confirmed', label = people ? `المقعد ${i + 1}` : `السطر ${i + 1}`;
    if (!open || !free || (fixed && !people)) {
      if (e.blank) return `<li class="nm blank"><button type="button" class="fold" id="r-${a(e.id)}" data-do="open" data-req="${a(req.id)}" data-slot="${a(e.id)}" aria-expanded="false">${n}<span class="nt"><span class="ph">اكتب الاسم</span></span></button></li>`;
      const sub = people ? [e.org, ANSWERS[e.stage]].filter(Boolean) : [e.text].filter(Boolean);
      const inner = `${n}<span class="nt"><b dir="auto">${t(cleanText(e.name) || 'بلا اسم')}</b>${sub.length ? `<span dir="auto">${sub.map(t).join(' · ')}</span>` : ''}${free ? '' : '<span>سجّله غيرك</span>'}</span>${chip(chipOf(e))}`;
      return `<li class="nm${e.stage === 'declined' ? ' out' : ''}">${free ? `<button type="button" class="fold" id="r-${a(e.id)}" data-do="open" data-req="${a(req.id)}" data-slot="${a(e.id)}" aria-expanded="false">${inner}</button>` : `<div class="fold">${inner}</div>`}${why(e)}</li>`;
    }
    return `<li class="nm open"><div class="nh">${fixed ? n : ''}<b>${fixed ? t(e.name) : label}</b>${e.blank ? '' : chip(chipOf(e))}</div>${why(e)}
      ${fixed ? '' : field(X, req, e.id, 'name', 'الاسم', e.name || '', { maxlength: LIMITS.name })}
      ${people ? (new119 ? field(X, req, e.id, 'org', 'الجهة', e.org || '', { maxlength: LIMITS.org }) : '') + `<p class="lab">هل وافق؟</p>` + opts('stage', e.stage || '', answers, `جواب ${e.name || label}`, { req: req.id, slot: e.id }) : field(X, req, e.id, 'text', 'ملاحظة <small>(اختياري)</small>', e.text || '', { maxlength: LIMITS.note })}
      <div class="acts">${btn('next', list.some(x => x.blank && x.id !== e.id) ? 'التالي' : 'تم', { cls: 'line small', data: { req: req.id, slot: e.id } })}${e.blank || fixed ? '' : link('drop', 'احذف', { req: req.id, slot: e.id }, 'احذف ' + (e.name || label))}</div></li>`;
  };
  const extra = people && m.have > m.needed, shut = Object.values(rows).find(x => x.req === req.id && 'closed' in x)?.closed ?? !!req.closed;
  return `<ol class="names">${list.map(e => row(e)).join('')}</ol>${by > 0 ? `<p class="soft">مقاعد عيّنها المكتب: <b><bdi>${by}</bdi></b></p>` : ''}
    ${gone.map(e => `<div class="gone"><span>حذفت «${t(e.name)}»، ولم يُرسل الحذف</span>${link('undo', 'أعده', { req: req.id, slot: e.id }, 'أعد ' + e.name)}</div>`).join('')}${extra ? '<p class="soft">الأسماء أكثر من المقاعد. المكتب يختار.</p>' : ''}${loose(X, req)}
    ${!list.some(e => e.blank) && list.length < LIMITS.members ? btn('another', '＋ أضف اسماً', { cls: 'line', data: { req: req.id }, id: 'o-another-' + req.id }) : ''}
    ${!people && !req.needed && (all.length || shut) ? `<button type="button" class="tick" id="o-closed-${a(req.id)}" data-do="closed" data-req="${a(req.id)}" aria-pressed="${shut}"><i aria-hidden="true"></i><span>اكتملت القائمة</span></button>` : ''}<p class="hint">${people ? 'بلا جوال ولا بريد.' : 'الأسماء فقط، بلا جوال ولا بريد.'}</p>`;
}

/* ─── العائق ─── */
export const blockNow = (card, upd) => { const u = blockerAnswer(card.updates); return upd?.block ? { block: upd.block, blocker: upd.blocker, from: upd.from, with: upd.with } : u ? { block: u.blocker ? 'yes' : 'no', blocker: u.blocker || '', from: u.from || '', with: u.with || '' } : { block: '', blocker: '', from: '', with: '' }; };
function drawBlock(X, card, upd) {
  const v = blockNow(card, upd), u = blockerAnswer(card.updates), new119 = 'head' in card;
  return `${opts('block', v.block, [['no', 'لا عائق'], ['yes', 'يوجد عائق']], 'العائق', {})}
    ${v.block === 'yes' ? field(X, '', '', 'blocker', 'المطلوب', v.blocker, { placeholder: 'ما الذي تحتاجه؟' }) + (new119 ? field(X, '', '', 'from', 'ممن', v.from || BLOCKER_WITH[v.with] || '', { placeholder: 'الشخص أو الجهة', maxlength: LIMITS.from }) : `<p class="lab">عند من؟</p>${opts('with', v.with, Object.entries(BLOCKER_WITH), 'عند من؟', {})}`) : ''}
    ${u && !upd?.block ? `<p class="quiet">${u.mine ? 'قلته' : 'قيل'} ${t(dayText(riyadhDay(u.at), { weekday: true }))}.${u.reply ? '' : u.blocker ? ' إن زال فاختر «لا عائق».' : ''}</p>${u.reply ? `<p class="soft"><b>رد المكتب:</b> ${t(u.reply)}</p>` : ''}` : ''}`;
}

/* ─── القسم المرقّم ─── */
export const stateChip = (s) => s.state === 'back' ? chip(['back', 'أُعيد إليك']) : chip([s.state, s.words]);
function section(X, i, s) {
  const { card, rows, upd } = i, tabs = s.key === 'members' && s.reqs.length > 1, tab = tabs ? s.reqs.find(r => r.id === X.ui.tab[card.id]) || s.reqs[0] : null;
  const head = `<div class="sh">${s.n ? `<span class="num" aria-hidden="true">${s.n}</span>` : ''}<h2 tabindex="-1" id="h-${a(s.key)}">${s.n ? `<span class="sr">${s.n}. </span>` : ''}${t(s.title)}</h2><span class="ss" data-state="${a(s.key)}">${stateChip(s)}</span></div>`;
  const one = (r) => `${s.reqs.length > 1 && !tabs ? `<h3>${t(r.title)}</h3>` : ''}<div class="rq" data-rq="${a(r.id)}">${bodyOf(X, card, r, rows)}</div>`;
  const body = s.key === 'block' ? drawBlock(X, card, upd) : tabs ? `<div class="tabs" role="group" aria-label="المجلس">${s.reqs.map(r => { const m = membersInfo(r, reqRows(r, { entries: rows })), name = cleanText(r.title).replace(/^(أعضاء|أسماء)\s+/, ''); return `<button type="button" class="tab" id="t-${a(r.id)}" data-do="tab" data-req="${a(r.id)}" aria-pressed="${r === tab}"><b>${t(name)}</b><small data-count="${a(r.id)}"><bdi>${Math.min(m.have, m.needed)}</bdi> من <bdi>${m.needed}</bdi></small></button>`; }).join('')}</div>${one(tab)}` : s.reqs.map(one).join('');
  return `<section class="box sec" id="s-${a(s.key)}" aria-labelledby="h-${a(s.key)}">${head}${body}</section>`;
}

/* ─── «اطلب تعديلاً» (v6_120): تحت الرأس، ولا يظهر إن لم تعرف القاعدة الطلبات ─── */
/* ما يرسله كل زر بكلماته: الطلب وحده، أو معه ما كُتب في البطاقة ولم يُرسل. الإرسال واحد للبطاقة كلها */
const others = (X, id) => X.store.unsent().includes(id) && (Object.values(X.store.rows(id)).some(r => !r.sent) || Object.entries(X.store.upd(id) || {}).some(([k, v]) => k !== 'ask' && v != null && v !== ''));
export const askLabel = (X, id) => others(X, id) ? 'أرسل الطلب وما كتبت' : 'أرسل الطلب';
const sendLabel = (X, id, plain) => !cleanText(X.store.upd(id)?.ask) ? plain : plain === 'أرسل البطاقة' && others(X, id) ? 'أرسل البطاقة والطلب' : askLabel(X, id);
function askBox(X, c) {
  if (!Array.isArray(c.asks)) return '';
  const text = X.store.upd(c.id)?.ask || '', open = !!text || !!X.ui.more.ask, wait = c.asks.filter(x => !x.reply), done = c.asks.find(x => x.reply), shown = [...wait, ...(done && !wait.length ? [done] : [])];
  return `<section class="box rqs" id="s-ask" aria-label="طلب تعديل رأس البطاقة">${shown.map(x => `<div class="rqa"><p><b>طلبك${x.reply ? '' : ' · بانتظار المكتب'}</b></p><p dir="auto" class="tx">${t(x.text)}</p>${x.reply ? `<p class="soft"><b>ردّ المكتب:</b> ${t(x.reply)}</p>` : ''}</div>`).join('')}
    <button type="button" class="lk" id="o-askhead" data-do="askhead" aria-expanded="${open}"${open ? ' aria-controls="ask-form"' : ''}>${shown.length ? 'اطلب تعديلاً آخر' : 'في رأس البطاقة خطأ؟ اطلب تعديله'}</button>
    ${open ? `<div id="ask-form">${field(X, '', '', 'ask', 'ما الذي يحتاج تعديلاً؟', text, { type: 'area', hint: 'مثل: غيّر الموعد، أو أضف مجلساً. المكتب هو من يغيّره', maxlength: LIMITS.text })}${btn('sendask', askLabel(X, c.id), { id: 'o-sendask', cls: 'line', 'aria-disabled': X.busy ? 'true' : null })}</div>` : ''}</section>`;
}

/* ─── الدليل والشريط ─── */
const nameOf = (X, id) => X.page.cards.find(c => c.id === id)?.name || '';
/* إرسال لم يصل: اللوحة نفسها هي الإعادة، فلا يبقى ذهبي غيرها */
const failOf = (X, g, home) => X.fail && (home || X.fail.ids.includes(g.id)) ? X.fail : null;
export const failLine = (f) => f.unsure ? 'لم نتأكد من وصول إرسالك الأخير' : 'لم يصل إرسالك الأخير';
export function guideBox(X, g, { home = false } = {}) {
  const fail = failOf(X, g, home); if (fail) return `<p class="gw">${t(X.page.person)}</p>${home ? `<p class="gc">${t(fail.ids.map(id => nameOf(X, id)).join('، '))}</p>` : ''}<h2 class="gl">${failLine(fail)}</h2><p class="ga">${t(fail.text || 'ما كتبته محفوظ في جهازك. أعد الإرسال حين تعود الشبكة.')}</p>${btn('retry', 'أعد الإرسال', { cls: 'gold' })}`;
  const done = g.reason === 'done', line = g.line.replace(/^المطلوب الآن: /, ''), send = g.reason === 'send' && !home;
  return `<p class="gw">${t(X.page.person)}، ${done ? 'شكراً لك' : home ? 'ابدأ من هنا' : 'المطلوب منك'}</p>${home ? `<p class="gc">${t(g.card.name)}</p>` : ''}<h2 class="gl">${t(line)}</h2>${g.ask ? `<p class="ga">${t(g.ask)}</p>` : ''}
    <p class="gd${g.late ? ' late' : ''}">${done ? `التحديث القادم <b>${t(dayText(g.day, { weekday: true }))}</b>` : t(g.when)}</p>${g.button ? btn(send ? 'send' : home ? 'start' : 'fill', send ? sendLabel(X, g.id, 'أرسل البطاقة') : g.button, { cls: 'gold', data: { card: g.id }, 'aria-disabled': send && X.busy ? 'true' : null }) : ''}`;
}
export function stepsBox(X, g) {
  const num = g.secs.filter(s => s.n), p = progress(g.secs);
  return `<p class="sp"><b><bdi>${p.done}</bdi> من <bdi>${p.all}</bdi></b> ${g.full ? 'اكتملت' : g.rest.length ? 'أقسام مكتملة' : 'أقسام مكتملة، وبقي قرار لم يصدر بعد'}</p><ol class="steps${num.length > 5 ? ' many' : ''}">${num.map(s => `<li><button type="button" class="step k-${s.state === 'back' || s.moved ? 'back' : s.done ? 'done' : s.began ? 'began' : 'empty'}${s.key === g.sec ? ' now' : ''}" data-do="sec" data-key="${a(s.key)}"${s.key === g.sec ? ' aria-current="step"' : ''}><i aria-hidden="true">${s.state === 'back' || s.moved ? '!' : s.done ? '✓' : s.n}</i><span>${t(s.label)}</span><span class="sr">، ${t(s.words)}</span></button></li>`).join('')}</ol>`;
}
export function barBox(X, g) {
  const ids = g ? [g.id] : [], any = g ? g.unsent : X.store.unsent().length > 0, fail = failOf(X, g, !g);
  const words = X.busy ? 'نرسل…' : !X.store.saved() ? 'لم يُحفظ في جهازك. لا تغلق الصفحة' : fail ? fail.text || `${failLine(fail)}. ما كتبته محفوظ في جهازك` : any ? 'محفوظ في جهازك، ولم يُرسل' : '';
  const line = words ? `<p class="sl${!X.store.saved() || fail ? ' warn' : ''}${fail && X.store.saved() ? ' dup' : ''}">${t(words)}</p>` : '';
  if (X.busy) return line;
  if (X.landed) return `<p class="sl ok2">${any ? 'وصل ما أرسلته. وما كتبته بعده محفوظ في جهازك' : 'وصل ما أرسلته'}</p>` + btn('seen', 'اعرض ما وصل', { cls: 'line keep' });
  if (fail) return `${line}<div class="only">${btn('retry', 'أعد الإرسال', { cls: 'gold' })}</div>`;
  if (!g) return line;
  const main = ['back', 'bad'].includes(g.reason) ? btn('fill', `صحّح «${t(g.title)}»`, { cls: 'gold', data: { card: g.id } }) : g.reason === 'send' ? btn('send', sendLabel(X, g.id, 'أرسل البطاقة'), { cls: 'gold', data: { card: g.id } }) : ['moved', 'fill'].includes(g.reason) ? btn('fill', `التالي: ${t(g.label)}`, { cls: 'gold', data: { card: g.id } }) : g.reason === 'week' ? btn('fill', 'اكتب تحديث الأسبوع', { cls: 'gold', data: { card: g.id } }) : '<p class="ok">لا شيء عليك الآن</p>';
  const more = any && g.reason !== 'send' ? btn('send', sendLabel(X, g.id, 'أرسل ما كتبت'), { cls: 'line', data: { card: ids[0] } }) : '';
  return `${line}<div class="two">${more}<div class="only">${main}</div></div>`;
}

/* ─── تحديث الأسبوع ─── */
function weekly(X, g) {
  const { card, upd } = g, next = card.gates.find(x => x.status !== 'completed' && !x.reported_on), d = upd?.gate, at = d && card.gates.find(x => x.id === d.id), back = card.updates.find(u => u.mine && u.gate), planned = upd?.next ? '' : planNext(card, X.today);
  const reply = card.updates.find(u => u.mine && u.reply && !u.blocker), returned = back?.gate_state === 'returned' && !card.gates.some(x => x.name === back.gate && x.status === 'completed');
  return `<section class="box sec" id="s-week" aria-labelledby="h-week"><div class="sh"><h2 tabindex="-1" id="h-week">تحديث الأسبوع</h2>${updatedThisWeek(card.mine_at, X.today) ? `<span class="ss">${chip(['office', `وصل ${dayText(riyadhDay(card.mine_at), { weekday: true })}`])}</span>` : ''}</div>
    ${reply ? `<p class="soft"><b>رد المكتب:</b> ${t(reply.reply)}</p>` : ''}
    ${field(X, '', '', 'done', 'ما الذي تم؟', upd?.done || '', { type: 'area' })}${field(X, '', '', 'next', 'القادم', upd?.next || '', { type: 'area' })}
    ${planned ? `<div class="planned"><span>في الخطة: <b>${t(planned)}</b></span>${link('planned', 'استعملها', {}, 'استعمل ما في الخطة')}</div>` : ''}
    ${returned ? `<p class="why"><b>لم تُغلق «${t(back.gate)}»:</b> ${t(back.gate_reason)}</p>` : ''}
    ${d ? `<fieldset class="day"><legend>أُغلقت «${t(at?.name || '')}»</legend>${field(X, '', '', 'gate_on', 'تاريخ الإغلاق', d.on, { type: 'date', max: X.today })}${field(X, '', '', 'evidence', 'الدليل <small>(اختياري)</small>', d.evidence, { placeholder: 'مثل محضر أو رابط' })}<div class="end">${link('nogate', 'ألغِ', {}, 'ألغِ بلاغ الإغلاق')}</div></fieldset>` : next ? btn('gate', `أُغلقت «${t(next.name)}»؟`, { cls: 'line', data: { id: next.id }, id: 'o-gate' }) : ''}
    ${!updatedThisWeek(card.mine_at, X.today) && !g.unsent ? btn('nothing', 'لا جديد هذا الأسبوع', { cls: 'line', data: { card: card.id } }) : ''}</section>`;
}

/* ─── ما لم يصل، وما كتبه في رابط سابق ─── */
const lostBox = (X, list) => list.length ? `<section class="box lost" role="region" aria-label="لم يصل إلى المكتب"><h2>لم يصل إلى المكتب</h2>${list.map(x => `<div class="li"><p>${X.view.v === 'card' && !X.single ? '' : `${t(x.name)} · `}<b>${t(x.title)}</b></p><p dir="auto" class="tx">${t(x.text)}</p><p class="quiet">${t(LOST_WHY[x.why] ?? LOST_WHY[''])}</p><div class="acts">${link('copy', 'انسخه', { id: x.id }, `انسخ ${x.title}`)}${link('forget', 'حذف', { id: x.id }, `احذف ${x.title}`)}</div></div>`).join('')}</section>` : '';
const leftBox = (X) => { const l = X.store.left(); return l ? `<section class="box lost"><h2>كتبت في رابطك السابق ما لم يُرسل</h2><p class="tx pre" dir="auto">${t(l.text)}</p><div class="acts">${btn('take', 'استعمله هنا', { cls: 'line small' })}${link('copyleft', 'انسخه')}</div></section>` : ''; };
const noteBox = (X) => X.note ? `<div class="alert" role="alert" tabindex="-1" id="note">${t(X.note)}</div>` : '';
const foot = (X) => `<footer><p>هذا الرابط لك وحدك، فلا ترسله لغيرك.</p><p>يعمل حتى ${t(dayText(riyadhDay(X.page.until), { year: true }))}.</p>${link('go', `لست ${t(X.page.person)}؟ أبلغ المكتب`, { v: 'wrong' })}</footer>`;

/* ─── الرؤوس ─── */
const bar0 = (X, back) => `<div class="kick">${back ? `<button type="button" class="back" data-do="back"><span aria-hidden="true">›</span> ${t(back)}</button>` : '<span>خطة منظومة <bdi>2027</bdi></span>'}${LOGO}</div>`;
const top = (X, title, { back = '', sub = '', over = '' } = {}) => `<header class="top"><div class="in">${bar0(X, back)}${over ? `<p class="over">${t(over)}</p>` : ''}<h1 tabindex="-1">${t(title)}</h1>${sub ? `<p class="sub">${t(sub)}</p>` : ''}</div></header>`;
export const cardKind = (c) => councilCard(c) ? 'بطاقة تجهيز المجلس التأسيسي' : `بطاقة ${CARD_TYPES[c.type] || ''}`.trim();
function head(X, card) {
  const h = headOf(card, X.today), wide = h.date.includes(' · '), cells = [['المسؤول', h.who], [h.dateLabel, h.date], ['الشريك أو الجهة', h.partner]].filter(x => x[1]);
  return `<header class="top"><div class="in">${bar0(X, X.single ? '' : 'بطاقاتي')}<p class="over">${t(cardKind(card))}</p><h1 tabindex="-1">${t(card.name)}</h1></div><dl class="cells c${cells.length + 1}${wide ? ' many' : ''}">${cells.map(([k, v]) => `<div${wide && v === h.date ? ' class="wd"' : ''}><dt>${t(k)}</dt><dd>${t(v)}</dd></div>`).join('')}<div class="gold-cell"><dt>${t(h.dayLabel)}</dt><dd>${t(dayText(h.day, { weekday: true, year: cells.length % 2 === 0 }))}</dd></div></dl></header>`;
}

const CHIPS = { back: ['back', 'أُعيد إليك'], bad: ['back', 'يحتاج تصحيحاً'], send: ['device', 'لم تُرسل'], moved: ['back', 'تغيّر اليوم'], week: ['empty', 'تحديث الأسبوع'], done: ['ok', 'لا شيء عليك'] };
export const weekOnly = (list) => list.filter(g => g.rank === 5 && !g.unsent);
export const VIEWS = {
  list(X) {
    const all = plan(X), n = all.length, unsent = all.filter(g => g.unsent).length, rest = weekOnly(all), todo = all.filter(g => g.rank < 6).length;
    if (!n) return top(X, 'بطاقاتك', { sub: X.page.person }) + `<main>${noteBox(X)}${lostBox(X, X.store.lost())}<section class="box"><p>لا بطاقات باسمك الآن. كلّم المكتب.</p></section>${foot(X)}</main>`;
    const sub = `${count(n, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')}${todo ? `، منها ${count(todo, 'واحدة عليك', 'اثنتان عليك', 'عليك', 'عليك')}` : '، ولا شيء عليك الآن'}`;
    const row = (g) => { const p = progress(g.secs); return `<li><button type="button" class="box cd" id="c-${a(g.id)}" data-do="go" data-v="card" data-card="${a(g.id)}"><span class="ct"><b class="cn">${t(g.card.name)}</b>${chip(CHIPS[g.reason] || (g.begun ? ['device', 'بدأت فيها'] : ['empty', 'لم تبدأ']))}</span>${g.card.portfolio ? `<span class="quiet">${t(/^محفظة/.test(g.card.portfolio) ? g.card.portfolio : 'محفظة ' + g.card.portfolio)}</span>` : ''}
      <span class="cw">${g.reason === 'done' ? 'لا شيء عليك الآن' : t(g.line.replace(/^المطلوب الآن: /, 'المطلوب: '))}${g.when ? `<small class="${g.late ? 'late' : ''}">${t(g.when)}</small>` : ''}</span><span class="pr"><span class="tr" aria-hidden="true">${g.secs.filter(s => s.n).map(s => `<i class="${s.state === 'back' ? 'b' : s.done ? 'd' : ''}"></i>`).join('')}</span><span><bdi>${p.done}</bdi> من <bdi>${p.all}</bdi></span></span></button></li>`; };
    return top(X, 'بطاقاتك', { sub }) + `<main>${noteBox(X)}<section class="box guide" id="guide">${guideBox(X, all[0], { home: true })}</section>${lostBox(X, X.store.lost())}${leftBox(X)}
      ${all.some(g => g.unsent && !X.fail?.ids.includes(g.id)) ? btn('sendall', `أرسل كل ما لم يُرسل (<bdi>${unsent}</bdi>)`, { cls: 'line solid', 'aria-disabled': X.busy ? 'true' : null }) : ''}
      <h2 class="lt">كل بطاقاتك</h2><ul class="cds">${all.map(row).join('')}</ul>
      ${rest.length > 1 && !unsent ? (X.ask === 'rest' ? `<section class="box ask" id="ask"><h2 tabindex="-1">تُسجَّل «لا جديد» في:</h2><ul class="plain">${rest.map(g => `<li>${t(g.card.name)}</li>`).join('')}</ul><div class="acts">${btn('restall', 'نعم، أرسلها', { cls: 'dark small' })}${link('noask', 'إلغاء')}</div></section>` : btn('askrest', `لا جديد في الباقي (<bdi>${rest.length}</bdi>)`, { cls: 'line' })) : ''}${foot(X)}</main><div class="bar" id="bar" role="region" aria-label="الحفظ والإرسال">${barBox(X, null)}</div>`;
  },

  card(X, c) {
    const g = planOf(X, c), num = g.secs.filter(s => s.n), later = g.secs.filter(s => !s.n), lost = X.store.lost().filter(x => X.single || x.card === c.id);
    return head(X, c) + `<main>${noteBox(X)}${askBox(X, c)}<section class="box guide" id="guide" aria-label="المطلوب منك">${guideBox(X, g)}</section>${lostBox(X, lost)}${X.single ? leftBox(X) : ''}
      <nav class="box stp" id="steps" aria-label="أقسام البطاقة">${stepsBox(X, g)}</nav>
      ${num.map(s => section(X, g, s)).join('')}${weekly(X, g)}
      ${later.length ? `<details class="box more" data-more="later"${X.ui.more.later ? ' open' : ''}><summary>لاحقاً <span class="quiet">(<bdi>${later.length}</bdi>)</span></summary><p class="hint">ليس مطلوباً منك الآن. تستطيع أن تسبق إليه.</p>${later.map(s => { const x = c.gates.find(y => y.id === s.reqs[0].gate), w = x ? gateWhen(x, c.reqs) : ''; return (w ? `<p class="quiet wh">${t(x.name)} · ${t(w)}</p>` : '') + section(X, g, s).replace('class="box sec"', 'class="sec sub2"'); }).join('')}</details>` : ''}
      ${history(X, c)}${btn('print', 'اطبع البطاقة', { cls: 'line', data: { card: c.id } })}${X.single ? foot(X) : ''}</main><div class="bar" id="bar" role="region" aria-label="الحفظ والإرسال">${barBox(X, g)}</div>`;
  },

  receipt(X, c) {
    const r = X.receipts[c.id], all = plan(X), of = (x) => all.find(g => g.id === x.id), here = r.cards.map(of).filter(Boolean), more = here.filter(g => g.rest.length), open = more.find(g => !g.unsent) || more[0], next = all.find(g => !r.cards.some(x => x.id === g.id) && g.rank < 6), many = r.cards.length > 1, left = here.filter(g => g.unsent), whole = here.every(g => g.full);
    const count2 = (g) => { const p = progress(g.secs); return `(<bdi>${p.done}</bdi> من <bdi>${p.all}</bdi>)`; };
    const part = (x) => `<section class="box arr"><div class="sh"><span class="num ok" aria-hidden="true">✓</span><h2>${t(x.name)}</h2></div>${x.lines.length ? `<ul class="got">${x.lines.map(l => `<li dir="auto">${t(l)}</li>`).join('')}</ul>` : '<p>سُجّل «لا جديد».</p>'}${(x.lost || []).map(l => `<div class="miss"><p>لم يُسجَّل <b>${t(l.title)}</b>: ${t(LOST_WHY[l.why] ?? LOST_WHY[''])}</p><p class="tx" dir="auto">${t(l.text)}</p>${X.store.lost().some(y => y.id === l.id) ? link('copy', 'انسخه', { id: l.id }, `انسخ ${l.title}`) : ''}</div>`).join('')}${of(x)?.left && of(x) !== open ? `<p class="soft">${t(of(x).left)} ${count2(of(x))}</p>` : ''}</section>`;
    return top(X, many ? whole ? 'وصلت بطاقاتك' : 'وصل ما كتبته' : whole ? `وصلت بطاقة ${c.name}` : `وصل ما كتبته في ${c.name}`, { back: X.single ? '' : 'بطاقاتي', sub: `${dayText(riyadhDay(r.at), { weekday: true })} · ${clockTime(r.at)}` }) + `<main>${noteBox(X)}${open ? `<section class="box guide" id="guide">${many ? `<p class="gc">${t(open.card.name)}</p>` : '<p class="gw">لم تكتمل البطاقة بعد</p>'}<h2 class="gl">${t(open.left)} <span class="gn">${count2(open)}</span></h2><p class="gd${open.late ? ' late' : ''}">${t(open.when)}</p>${btn('start', 'أكمل البطاقة', { cls: 'gold', data: { card: open.id } })}</section>` : ''}${r.cards.map(part).join('')}<p class="box reply"><b>يردّ عليك: المكتب.</b> يظهر رده هنا في البطاقة نفسها.</p>
      ${left.length ? `<p class="box soft">في «${t(left[0].card.name)}» ما كتبته ولم يُرسل بعد.</p>` : ''}
      ${next && open ? `<p class="box soft">وبعدها «${t(next.card.name)}»: ${t(next.line.replace(/^المطلوب الآن: /, ''))}.</p>` : ''}${next && !open ? `<section class="box guide"><p class="gw">التالية عليك</p><p class="gc">${t(next.card.name)}</p><h2 class="gl">${t(next.line.replace(/^المطلوب الآن: /, ''))}</h2><p class="gd${next.late ? ' late' : ''}">${t(next.when)}</p>${btn('start', next.button, { cls: 'gold', data: { card: next.id } })}</section>` : ''}
      ${many || open ? '' : btn('go', 'عد إلى البطاقة', { cls: 'line', data: { v: 'card', card: c.id } })}${X.single ? '' : btn('go', 'كل بطاقاتك', { cls: many ? 'line' : 'plainb', data: { v: 'list' } })}</main>`;
  },

  wrong(X) {
    return top(X, 'أبلغ المكتب', { back: X.single ? 'البطاقة' : 'بطاقاتي' }) + `<main>${noteBox(X)}<section class="box">${X.page.wrong ? '<p role="status">وصل بلاغك إلى المكتب. لا ترسل شيئاً من هذا الرابط، وأغلق الصفحة.</p>' : `<p>هذا الرابط باسم <b>${t(X.page.person)}</b>. إن لم تكن أنت فأبلغ المكتب، ولا تكتب في البطاقات.</p>${btn('wrong', X.busy ? 'نبلّغ…' : 'لست المقصود، أبلغ المكتب', { cls: 'dark' })}`}</section></main>`;
  },
};

/* سطور «ما وصل» من التحديث كما عاد من الخادم */
export function updateLines(u) {
  return [u.done && 'تم: ' + u.done, u.next && 'القادم: ' + u.next, u.blocker && 'العائق: ' + u.blocker + (u.from || u.with ? ' · ' + (u.from || BLOCKER_WITH[u.with]) : ''), u.no_blocker && 'لا عائق', ...(u.recs || []).map(recText),
    u.gate && `إغلاق «${u.gate}» · ${{ pending: 'بانتظار تأكيد المكتب', confirmed: 'أكّده المكتب', returned: 'أعاده المكتب: ' + (u.gate_reason || ''), replaced: 'عُدّل البلاغ بعده', gone: 'لم تعد في الخطة' }[u.gate_state] || ''}`].filter(Boolean);
}
function history(X, c) {
  if (!c.gates.length && !c.updates.length) return '';
  return `<details class="box more" data-more="log"${X.ui.more.log ? ' open' : ''}><summary>البوابات وآخر التحديثات</summary>${c.gates.length ? `<ul class="gates">${c.gates.map(g => { const s = gateState(g, X.today); return `<li><span><b>${t(g.name)}</b><small>${t(gateWhen(g, c.reqs))}</small></span><span class="g-${s.key}">${s.ar}</span></li>`; }).join('')}</ul>` : ''}
    ${c.carries?.length ? `<p class="quiet">يحمل: ${c.carries.map(x => t(x.name)).join('، ')}</p>` : ''}${c.updates.map(u => `<div class="up"><p class="quiet">${t([u.channel === 'office' ? 'المكتب نيابة' + (u.by ? ' عن ' + u.by : '') : u.by, dayText(riyadhDay(u.at)), clockTime(u.at)].filter(Boolean).join(' · '))}</p>${updateLines(u).map(l => `<p dir="auto">${t(l)}</p>`).join('') || '<p>لا جديد</p>'}${u.reply ? `<p class="soft"><b>رد المكتب:</b> ${t(u.reply)}</p>` : ''}</div>`).join('')}</details>`;
}
export const calmView = (text, { retry = false, copy = '' } = {}) => `<header class="top"><div class="in"><div class="kick"><span>خطة منظومة <bdi>2027</bdi></span>${LOGO}</div><h1 tabindex="-1">بطاقاتي</h1></div></header><main><section class="box"><p role="alert">${t(text)}</p>${retry ? btn('reopen', 'أعد المحاولة', { cls: 'dark' }) : ''}${copy ? `<p class="quiet">ما كتبته محفوظ في جهازك:</p><p class="tx pre" dir="auto">${t(copy)}</p>${btn('copyall', 'انسخ ما كتبت', { cls: 'line' })}` : ''}</section></main>`;
/* أول مجلس لم يكتمل: تبويبه عند دخول البطاقة، ولا يتغير بعدها إلا بضغطته */
export const firstTab = (card, rows) => { const list = card.reqs.filter(r => r.kind === 'members'), has = (r) => { const m = membersInfo(r, reqRows(r, { entries: rows })); return m.have < m.needed; }; return (list.find(r => r.entries.some(e => e.state === 'returned' && e.mine !== false && !rows[e.id])) || list.find(has) || list[0])?.id || ''; };
/* الحقل الذي يقصده الخطأ */
export function errorField(kind, text) {
  if (/«الجهة»/.test(text)) return 'org'; if (/«الوقت»/.test(text)) return kind === 'place' ? 'time' : 'text'; if (/«المكان»|«الملاحظة»|«النص»/.test(text)) return 'text';
  if (kind === 'members' || kind === 'list') return 'name'; if (kind === 'dates' || kind === 'date') return 'on'; if (kind === 'place') return 'time';
  if (kind === 'docs') return /جاهزة مضى|سنة/.test(text) ? 'on' : 'text'; if (kind === 'decision') return /يوم|سنة/.test(text) ? 'on' : /اختر القرار/.test(text) ? '' : 'text';
  return 'text';
}
