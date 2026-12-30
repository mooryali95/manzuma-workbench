/**
 * card.js (v6.118) · صفحة الجوال «بطاقاتي»: /card#<الرمز>. بلا دخول ولا مخزن المنصة ولا عامل خدمة.
 * الرمز في الذاكرة وفي عنوان الصفحة وحدهما؛ والمسودة في الجوال بمفتاح من بصمته، لا به.
 * الرابط يبلّغ والمكتب يقرر: كل قاعدة في القاعدة (v6_118)، وكل حساب في card-rules.js.
 */
import { SUPABASE } from '../config.js';
import { clockTime, dualDate, riyadhDay, riyadhToday } from './dates.js';
import { escapeAttr as a, escapeText as t } from './utils.js';
import { BLOCKER_WITH, CARD_TYPES, LIMITS, SEAT_WORDS, STAGES, cardBody, cardNow, cleanText, count, datesInfo, dayText, draftError, gateState, gateWhen, isEmptyCard,
  listInfo, membersInfo, newDraft, nextMeeting, planNext, recText, reqComplete, reqOpen, reqRows, reqStatus, sameName, sendBody, staleDay, updatedThisWeek } from './card-rules.js';

const API = SUPABASE.url + '/functions/v1/card';
const root = document.getElementById('app'), live = document.getElementById('say');
const token = location.hash.slice(1).trim();
const LOST = 'لم يُرسل. ما كتبته محفوظ في جوالك';
let page = null, KEY = '', busy = false, askedAt = 0, held = null;   /* askedAt: آخر قراءة طُلبت · held: { res, was } قراءة وصلت وتنتظر أن يفرغ */
let st = { drafts: {}, forms: {}, last: null, fail: null };   /* المحفوظ في الجوال */
let view = { v: 'list' }, err = null, note = '', receipt = null, ask = null;

/* ─── الحفظ في الجوال ─── */
async function keyOf(s) {
  try { return 'mw.card.' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('card:' + s)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch { return ''; }
}
const load = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || 'null'); if (x?.drafts) st = { drafts: {}, forms: {}, last: null, fail: null, ...x }; } catch { /* جوال بلا تخزين */ } };
const save = () => { if (!KEY) return; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* ممتلئ أو ممنوع: يبقى في الذاكرة */ } };
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));

/* ─── الخادم ─── */
async function post(body) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token }), signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    const j = await r.json();
    return j && typeof j === 'object' && 'ok' in j ? j : { ok: false, code: 'net' };
  } catch { return { ok: false, code: 'net' }; } finally { clearTimeout(timer); }
}

/* ─── المسودات ─── */
const day = () => page?.today || riyadhToday();
const cardOf = (id) => page.cards.find(c => c.id === id);
const draftOf = (id) => (st.drafts[id] ??= newDraft());
/* «القادم» من الخطة لمن فتح نموذج التحديث وحده، وبلا ما كتبه الآن؛ ويثبت بعد أول محاولة إرسال */
function planIn(card, d) { if (d.next == null && !d.from && !st.last?.ids?.includes(card.id)) d.plan = planNext({ ...card, reqs: card.reqs.filter(r => !touched(r, d)) }, day()); }
const known = (card, id) => card.reqs.some(r => r.entries.some(e => e.id === id)) || JSON.stringify(st.last?.body || '').includes(id);   /* وصل، أو ربما وصل ولم يعد الرد */
/* سطر فارغ لم يصل من قبل لا يُرسل */
function pruned(card) {
  const d = st.drafts[card.id]; if (!d) return null;
  const rows = Object.entries(d.entries).filter(([id, e]) => known(card, id) || !('on' in e || 'text' in e) || 'name' in e || e.on || cleanText(e.text));
  return { ...d, entries: Object.fromEntries(rows) };
}
const dirty = (card) => { const d = pruned(card); return !!d && !isEmptyCard(d) && !(d.from && d.from === JSON.stringify(cardBody(card.id, d))); };
/* نموذج الاسم المفتوح: فيه اسم لم يُضف؟ وفتح «عدّل» بلا تغيير ليس كتابة */
const typed = (card, req) => {
  const f = st.forms[req.id]; if (!f || !cleanText(f.name)) return false;
  const e = f.id && reqRows(req, st.drafts[card.id]).find(x => x.id === f.id);
  return !e || ['name', 'title', 'text', 'stage'].some(k => cleanText(f[k]) !== cleanText(e[k]));
};
const unsent = (card) => dirty(card) || card.reqs.some(r => typed(card, r));
/* «عدّل ما أرسلت» فُتح ولم يتغير فيه شيء: لا يبقى بعد مغادرة بطاقته، وإلا أُرسل القديم مع أول كتابة لاحقة */
function tidy(keep = '') { for (const c of page?.cards || []) if (c.id !== keep && st.drafts[c.id]?.from && !dirty(c)) delete st.drafts[c.id]; save(); }
const touched = (req, d) => Object.values(d?.entries || {}).some(e => e.req === req.id);
function removeRow(card, req, id) {
  const d = draftOf(card.id);
  if (known(card, id)) d.entries[id] = { req: req.id, remove: true }; else delete d.entries[id];
}

/* ─── قطع مشتركة ─── */
const LOGO = '<svg class="logo" viewBox="0 -9 1926.5 618" role="img" aria-label="CMO"><path class="l1" d="M552.5 109.76A309 309 0 1 0 552.5 490.24L459.51 417.59A191 191 0 1 1 459.51 182.41ZM612.5 600L612.5 0L732.5 0L930.5 322L1128.5 0L1248.5 0L1248.5 600L1136.5 600L1136.5 196.99L973.54 462L887.45 462L724.5 196.99L724.5 600ZM1860.99 109.76A309 309 0 1 0 1860.99 490.24L1768.01 417.59A191 191 0 1 1 1768.01 182.41Z"/><path class="l2" d="M1868.19 119.36A309 309 0 0 1 1868.19 480.64L1775.1 407.9A191 191 0 0 0 1775.1 192.1Z"/></svg>';
const top = (title, { back = '', sub = '', more = '' } = {}) => `<header class="top"><div class="kick">${back ? `<button type="button" class="back" data-do="back"><span aria-hidden="true">›</span> ${t(back)}</button>` : '<span>بطاقاتي · خطة منظومة <bdi>2027</bdi></span>'}${LOGO}</div><h1 tabindex="-1">${t(title)}</h1>${sub ? `<p class="sub">${t(sub)}</p>` : ''}${more}</header>`;
const btn = (act, label, { cls = '', data = {}, off = false, extra = '' } = {}) => `<button type="button" class="btn ${cls}" data-do="${act}"${Object.entries(data).map(([k, v]) => ` data-${k}="${a(v)}"`).join('')}${off || busy ? ' disabled' : ''}${extra}>${label}</button>`;
const link = (act, label, data = {}, name = '') => `<button type="button" class="lk" data-do="${act}"${Object.entries(data).map(([k, v]) => ` data-${k}="${a(v)}"`).join('')}${name ? ` aria-label="${a(name)}"` : ''}>${label}</button>`;
const field = (id, label, control, { hint = '', bad = '', live = false } = {}) => `<div class="fd"><label for="${id}">${label}</label>${control}${hint || live ? `<p class="hint" id="${id}-h">${hint}</p>` : ''}${bad ? `<p class="bad" id="${id}-e" role="alert">${t(bad)}</p>` : ''}</div>`;
const desc = (id, hint, bad) => (hint || bad ? ` aria-describedby="${[hint && id + '-h', bad && id + '-e'].filter(Boolean).join(' ')}"` : '') + (bad ? ' aria-invalid="true"' : '');
/* تحت خانة اليوم: بالميلادي والهجري. تبقى في مكانها وتُحدَّث وحدها، فلا تُستبدل الخانة أثناء الكتابة من لوحة المفاتيح */
const dayHint = (on, g = null) => !on || on < '2020' ? '' : t(dualDate(on, { weekday: true })) + (g && !inMonths(on, g.gate) ? `<br><b>خارج شهر الخطة (${t(g.month)})</b>` : '');
const seg = (name, value, opts, label) => `<div class="seg" role="group" aria-label="${a(label)}">${opts.map(([k, v]) => `<button type="button" class="opt" data-do="seg" data-name="${name}" data-val="${k}" aria-pressed="${value === k}">${v}</button>`).join('')}</div>`;
const bad = (card, name) => err?.card === card.id && err.field === name ? err.text : '';
const pill = (cls, text) => `<span class="pill ${cls}">${t(text)}</span>`;
const alertBox = () => note ? `<div class="alert" role="alert">${t(note)}</div>` : '';
const gateBy = (card, id) => card.gates.find(g => g.id === id) || null;
const failBar = (button = true) => st.fail && page ? `<div class="alert fail" role="alert"><b>${LOST}</b>${st.fail.text ? `<span>${t(st.fail.text)}</span>` : ''}${button ? btn('retry', busy ? 'نرسل…' : 'أعد الإرسال') : ''}</div>` : '';

function strip(card) {
  if (!card.gates.length) return '';
  const now = cardNow(card, day()).gate, name = (g) => `<span class="gn">${t(g.name)}</span>`;
  if (card.gates.length > 6) { const i = card.gates.indexOf(now); return `<p class="quiet">البوابة <bdi>${i + 1}</bdi> من <bdi>${card.gates.length}</bdi>: <b>${t(now?.name || '')}</b></p>`; }
  return `<ol class="strip" aria-label="البوابات">${card.gates.map(g => { const s = gateState(g, day()); return `<li class="g-${s.key}${g === now ? ' now' : ''}"${g === now ? ' aria-current="step"' : ''}><i aria-hidden="true"></i>${name(g)}<span class="sr">، ${s.ar}</span></li>`; }).join('')}</ol>`;
}

/* ─── رسّام لكل نوع ─── act: كلمة الزر · body(card, req, d): المحرر · head: ما يضاف إلى الرأس */
const value = (req, d) => { const rows = reqRows(req, d).filter(e => e.mine !== false && e.state !== 'confirmed'); return rows.at(-1) || null; };
const others = (req) => req.entries.filter(e => e.mine === false && e.state === 'recorded');
/* علّمها غيره: تُرى تامة ولا تُضغط، فالضغط يستبدل سطر غيره */
const ticked = (label) => `<div class="tick on"><i aria-hidden="true"></i><span>${t(label)}<small>سجّله غيرك</small></span></div>`;
const sent = (e, word) => e.local ? pill('p-local', 'لم يُرسل') : e.state === 'returned' ? pill('p-back', 'أعاده المكتب') : pill('p-ok', word);
const reason = (e) => e.state === 'returned' && e.reason && !e.local ? `<p class="back-why">أعاده المكتب: ${t(e.reason)}</p>` : '';
function one(card, req, d, control, clear = true) {
  const v = value(req, d), o = others(req);
  return `<section class="box">${v ? reason(v) : ''}${o.length ? `<p class="quiet">سجّله غيرك: <b>${t(o.at(-1).on ? dayText(o.at(-1).on) : o.at(-1).text || 'تم')}</b></p>` : ''}${control(v)}${v && (v.on || v.text) ? `<div class="row">${sent(v, 'سُجّل')}${clear ? link('drop', 'احذف', { id: v.id }) : ''}</div>` : ''}</section>`;
}
const TEXT = { act: 'اكتب', body: (card, req, d) => one(card, req, d, (v) => { const b = bad(card, 'req:' + req.id); return field('v', 'النص أو الرابط', `<textarea id="v" rows="3" dir="auto" data-one="text" data-id="${a(v?.id || '')}"${desc('v', '', b)}>${t(v?.text || '')}</textarea>`, { bad: b }); }) };
const RENDER = {
  text: TEXT,
  date: { act: 'سجّل اليوم', body: (card, req, d) => one(card, req, d, (v) => { const b = bad(card, 'req:' + req.id); return field('v', 'في أي يوم تم؟', `<input id="v" type="date" max="${day()}" value="${a(v?.on || '')}" data-one="on" data-id="${a(v?.id || '')}"${desc('v', true, b)}>`, { live: true, hint: dayHint(v?.on), bad: b }); }) },
  tick: { act: 'علّم', body: (card, req, d) => { const v = value(req, d); if (!v && others(req).length) return `<section class="box">${ticked('تم')}</section>`; return `<section class="box">${v ? reason(v) : ''}<button type="button" class="tick" data-do="tick" data-card="${a(card.id)}" data-req="${a(req.id)}" aria-pressed="${!!v}"><i aria-hidden="true"></i><span>${v ? 'تم' : 'اضغط إن تم'}</span></button>${v ? `<div class="row">${sent(v, 'سُجّل')}</div>` : ''}</section>`; } },
  dates: { act: 'اقترح الأيام', body: drawDates },
  list: { act: 'سجّل الأسماء', body: (card, req, d) => drawNames(card, req, d, false) },
  members: { act: 'سجّل الأعضاء', body: (card, req, d) => drawNames(card, req, d, true), head: seats },
};
const draw = (kind) => Object.hasOwn(RENDER, kind) ? RENDER[kind] : TEXT;

function drawDates(card, req, d) {
  const g = gateBy(card, req.gate), info = datesInfo(req, g), b = bad(card, 'req:' + req.id);
  if (info.on) {
    const left = req.entries.filter(e => e.state === 'unchosen');
    return `<section class="box"><p class="quiet">اختار المكتب</p><p class="big">${t(dayText(info.on, { weekday: true }))}</p><p class="quiet">${t(dualDate(info.on))}</p>${info.place === 'outside' ? '<p class="soft">خارج شهر الخطة. سُجّل اليوم، ولم يتغير موعد البوابة.</p>' : info.place === 'fixed' ? `<p class="soft">ثُبّت موعداً لبوابة «${t(g.name)}».</p>` : ''}${left.length ? `<p class="quiet">لم تُختر: ${left.map(e => t(dayText(e.on))).join('، ')}</p>` : ''}</section>`;
  }
  let rows = reqRows(req, d).filter(e => e.state !== 'unchosen');
  if (!rows.length) rows = [{ id: '', mine: true }];
  const month = g ? gateWhen(g, card.reqs) : '', live = rows.filter(e => !staleDay(req, e));
  return `<section class="box">${info.returned.length ? `<p class="back-why">أعادها المكتب: ${t(info.returned[0].reason)}</p><p class="hint">اقترح أياماً جديدة أو عدّل هذه. ما لا تعدّله يسقط حين ترسل.</p>` : ''}
    ${rows.map((e, i) => {
      const at = live.indexOf(e), n = at < 0 ? `يوم أُعيد: ${dayText(e.on)}` : `اليوم ${['الأول', 'الثاني', 'الثالث'][at] || at + 1}`;
      if (e.mine === false) return `<div class="day"><p><b>${t(dayText(e.on, { weekday: true }))}</b>${e.text ? ` · ${t(e.text)}` : ''}</p><p class="quiet">اقترحه غيرك</p></div>`;
      return `<fieldset class="day"><legend>${n}</legend>${field('d' + i, 'التاريخ', `<input id="d${i}" type="date" min="${day()}" max="2035-12-31" value="${a(e.on || '')}" data-day="on" data-id="${a(e.id)}"${desc('d' + i, true, '')}>`, { live: true, hint: dayHint(e.on, g && { gate: g, month }) })}
        ${field('n' + i, 'الوقت (اختياري)', `<input id="n${i}" type="text" maxlength="${LIMITS.dayNote}" placeholder="بعد العصر" value="${a(e.text || '')}" data-day="text" data-id="${a(e.id)}">`)}
        ${e.id ? `<div class="row">${e.on ? sent(e, 'بانتظار المكتب') : '<span></span>'}${link('drop', 'احذف', { id: e.id }, 'احذف ' + n)}</div>` : ''}</fieldset>`;
    }).join('')}
    ${b ? `<p class="bad" role="alert">${t(b)}</p>` : ''}
    ${live.length < LIMITS.days ? btn('addday', 'أضف يوماً آخر') : ''}
    <p class="hint">يوم إلى ثلاثة أيام.${month ? ` شهر الخطة: ${t(month)}.` : ''} المكتب يختار واحداً.</p></section>`;
}
const inMonths = (on, g) => !g.end || (on.slice(0, 7) >= String(g.start || g.end).slice(0, 7) && on.slice(0, 7) <= String(g.end).slice(0, 7));

/* الأعضاء والقوائم: سطر لكل اسم ونموذج واحد في مكانه */
const formOf = (req) => (st.forms[req.id] ??= { id: '', name: '', title: '', text: '', stage: '' });
function drawNames(card, req, d, people) {
  const rows = reqRows(req, d), f = formOf(req), b = bad(card, 'req:' + req.id);
  const gone = req.entries.filter(e => d?.entries[e.id]?.remove);
  const row = (e) => {
    const mine = e.mine !== false, seated = people && e.state === 'confirmed', free = mine && !seated;
    const sub = [e.title, people && !seated && e.stage && STAGES[e.stage], !people && e.text].filter(Boolean).join(' · ');
    const chip = seated ? pill(e.seat === 'confirmed' ? 'p-fix' : 'p-ok', SEAT_WORDS[e.seat] || 'مؤكد') : e.local ? pill('p-local', 'لم يُرسل') : e.state === 'returned' ? pill('p-back', 'أعاده المكتب') : people ? pill('p-wait', 'بانتظار المكتب') : pill('p-ok', 'سُجّل');
    const up = seated && mine && e.seat !== 'confirmed' ? (e.stage === 'agreed' ? '' : e.stage === 'approached' ? link('stage', 'سجّل أنه وافق', { id: e.id, val: 'agreed' }, `سجّل أن ${e.name} وافق`) : link('stage', 'سجّل أننا تواصلنا معه', { id: e.id, val: 'approached' }, `سجّل أننا تواصلنا مع ${e.name}`)) : '';
    return `<li><div class="row"><div class="who"><b dir="auto">${t(e.name)}</b>${sub ? `<span dir="auto">${t(sub)}</span>` : ''}</div>${chip}</div>${reason(e)}
      ${seated ? `<div class="row"><span class="quiet">${mine ? (e.local && e.stage ? `${STAGES[e.stage]} · لم يُرسل` : e.stage === 'agreed' ? 'وافق · أكده المكتب' : 'أكده المكتب') : 'أضافه غيرك'}</span>${e.local ? link('unstage', 'تراجع', { id: e.id }, `تراجع عن حالة ${e.name}`) : up}</div>`
    : free ? `<div class="acts">${link('edit', 'عدّل', { id: e.id }, 'عدّل ' + e.name)}${link('drop', 'احذف', { id: e.id }, 'احذف ' + e.name)}</div>` : '<p class="quiet">أضافه غيرك</p>'}</li>`;
  };
  const l = people ? null : listInfo({ ...req, closed: closedNow(req, d) });
  const more = people && rows.length + Math.max(0, membersInfo(req).filled - rows.filter(e => e.state === 'confirmed').length) > membersInfo(req).needed;
  return `${rows.length || gone.length ? `<section class="box"><h2>${people ? 'من سجّلتهم' : 'الأسماء'}</h2><ul class="names">${rows.map(row).join('')}${gone.map(e => `<li class="gone"><div class="row"><span>حُذف «${t(e.name)}»، ولم يُرسل</span>${link('undrop', 'أعده', { id: e.id }, 'أعد ' + e.name)}</div></li>`).join('')}</ul>${more ? '<p class="soft">الأسماء أكثر من المقاعد. المكتب يختار.</p>' : ''}</section>` : ''}
  <section class="box form"><h2>${f.id ? 'تعديل' : people ? 'عضو جديد' : 'اسم جديد'}</h2>
    ${field('f-name', 'الاسم', `<input id="f-name" type="text" autocomplete="off" maxlength="${LIMITS.name}" data-form="name" value="${a(f.name)}"${desc('f-name', '', f.bad || b)}>`, { bad: f.bad || b })}
    ${people ? field('f-title', 'الصفة (اختياري)', `<input id="f-title" type="text" autocomplete="off" list="titles" maxlength="${LIMITS.title}" data-form="title" value="${a(f.title)}"><datalist id="titles"><option value="رئيس"><option value="نائب"><option value="أمين"><option value="عضو"></datalist>`)
      + `<p class="lab">أين وصلنا معه؟ (اختياري)</p>${seg('stage', f.stage, Object.entries(STAGES), 'أين وصلنا معه؟')}`
    : field('f-text', 'ملاحظة (اختياري)', `<input id="f-text" type="text" autocomplete="off" maxlength="${LIMITS.note}" data-form="text" value="${a(f.text)}">`)}
    ${ask === 'same' ? `<div class="alert" role="alert">الاسم موجود في القائمة. أضفه مرة أخرى؟<div class="two">${btn('add', 'نعم، أضفه', { data: { again: 1 } })}${btn('noask', 'لا')}</div></div>` : `<div class="${f.id ? 'two' : ''}">${btn('add', f.id ? 'احفظ التعديل' : 'أضف واكتب التالي', { cls: 'line' })}${f.id ? btn('noedit', 'إلغاء') : ''}</div>`}
    <p class="hint">${people ? 'الاسم والصفة فقط، بلا جوال ولا بريد.' : 'الاسم فقط، بلا جوال ولا بريد.'}</p></section>
  ${!people && !l.needed && (rows.length || l.closed) ? `<section class="box"><button type="button" class="tick" data-do="closed" aria-pressed="${l.closed}"><i aria-hidden="true"></i><span>اكتملت القائمة</span></button></section>` : ''}`;
}
const closeRow = (req, d) => Object.entries(d?.entries || {}).find(([, e]) => e.req === req.id && 'closed' in e);
const closedNow = (req, d) => closeRow(req, d)?.[1].closed ?? !!req.closed;
function seats(card, req, d) {
  const m = membersInfo(req), rows = reqRows(req, d), local = rows.filter(e => e.local && e.state !== 'confirmed').length, wait = rows.filter(e => e.state === 'proposed' && !e.local).length;
  const n = Math.min(m.needed, 12);
  return `<p class="n6"><bdi>${m.filled}</bdi> من <bdi>${m.needed}</bdi> مقاعد</p>
    <div class="seats" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i < m.filled ? 'f' : i < m.filled + wait + local ? 'p' : ''}"></i>`).join('')}</div>
    <p class="mt">${[m.complete && '<b>اكتملت الأسماء</b>', wait && `بانتظار المكتب <b>${wait}</b>`, local && `لم يُرسل <b>${local}</b>`, m.fixed && `مثبت <b>${m.fixed}</b>`].filter(Boolean).map(x => `<span>${x}</span>`).join('')}</p>`;
}

/* ─── الشاشات ─── */
const officeNote = (card) => {
  const u = card.updates.find(x => x.mine && x.reply && (!card.mine_at || (x.reply_at || x.at) >= card.mine_at)), g = card.updates.find(x => x.mine && x.gate);
  return (u ? `<p class="reply"><b>رد المكتب:</b> ${t(u.reply)}</p>` : '') + (g?.gate_state === 'returned' && !card.gates.some(x => x.name === g.gate && x.status === 'completed') ? `<p class="back-why">لم تُغلق بوابة «${t(g.gate)}»: ${t(g.gate_reason)}</p>` : '');
};
function reqButton(card, req) {
  const d = st.drafts[card.id], back = req.entries.find(e => e.state === 'returned' && e.mine !== false && !d?.entries[e.id]);
  if (req.kind === 'tick') { const v = value(req, d); if (!v && others(req).length) return ticked(req.title); return `<button type="button" class="tick" data-do="tick" data-card="${a(card.id)}" data-req="${a(req.id)}" aria-pressed="${!!v}"><i aria-hidden="true"></i><span>${t(req.title)}<small>${back ? 'أعاده المكتب: ' + t(back.reason) : v?.local ? 'لم يُرسل' : v ? 'سُجّل' : 'اضغط إن تم'}</small></span></button>`; }
  return `<button type="button" class="todo" data-do="req" data-card="${a(card.id)}" data-req="${a(req.id)}"><span class="tt">${t(req.title)}<small>${back ? 'أعاده المكتب: ' + t(back.reason) : touched(req, d) || typed(card, req) ? 'كتبت فيه، ولم يُرسل' : t(reqStatus(req, gateBy(card, req.gate)))}</small></span><span class="go">${draw(req.kind).act}</span></button>`;
}
const doneThisWeek = (c) => updatedThisWeek(c.mine_at, day());
function meeting() { const m = nextMeeting(day()); return m === day() ? 'اجتماع اليوم' : `اجتماع ${dayText(m, { weekday: true })}`; }

const VIEWS = {
  list() {
    const left = page.cards.filter(c => !doneThisWeek(c)).length, some = page.cards.some(unsent);
    const sub = !page.cards.length ? '' : left ? `${left === 1 ? 'بطاقة واحدة لتحديثها' : left === 2 ? 'بطاقتان لتحديثهما' : count(left, '', '', 'بطاقات', 'بطاقة') + ' لتحديثها'} قبل ${meeting()}` : `حدّثت كل بطاقاتك قبل ${meeting()}`;
    const cards = page.cards.map(c => {
      const n = cardNow(c, day()), wait = c.reqs.filter(r => !reqOpen(r) && !reqComplete(r));
      return `<article class="box card"><div class="row"><h2>${t(c.name)}</h2>${pill('p-ok', CARD_TYPES[c.type] || '')}</div>
        <p class="quiet">${[c.portfolio && (/^محفظة/.test(c.portfolio) ? c.portfolio : 'محفظة ' + c.portfolio), c.role === 'main' ? 'أنت من يحدّثها' : 'أنت تساعد فيها', c.owner ? 'المالك ' + c.owner : 'المالك يُسمّى'].filter(Boolean).map(t).join(' · ')}</p>
        ${officeNote(c)}${strip(c)}
        ${n.gate ? `<p class="gate"><b>${t(n.gate.name)}</b> · ${t(gateWhen(n.gate, c.reqs))} · <span class="s-${n.state.key}">${n.state.ar}</span></p>` : c.gates.length ? '<p class="gate"><b>أُغلقت كل البوابات</b></p>' : ''}
        ${n.due.length ? `<div class="sand"><p class="lab">عليك هذا الأسبوع</p>${n.due.map(r => reqButton(c, r)).join('')}</div>` : '<p class="soft">لا مطلوب عليك هذا الأسبوع.</p>'}
        ${wait.length ? `<p class="quiet">بانتظار المكتب: ${wait.map(r => t(r.title)).join('، ')}</p>` : ''}
        ${n.next ? `<p class="quiet">بعدها: <b>${t(n.next.text)}${n.next.when ? ' · ' + t(n.next.when) : ''}</b></p>` : ''}
        <div class="two">${btn('go', unsent(c) ? 'أكمل التحديث' : 'اكتب التحديث', { data: { v: 'update', card: c.id }, extra: ` aria-label="اكتب تحديث ${a(c.name)}"` })}${btn('go', 'افتح البطاقة', { data: { v: 'card', card: c.id }, extra: ` aria-label="افتح بطاقة ${a(c.name)}"` })}</div>
        <p class="quiet">${unsent(c) ? 'فيها ما لم يُرسل، وهو محفوظ في جوالك.' : doneThisWeek(c) ? `وصل تحديثك ${t(dayText(riyadhDay(c.mine_at), { weekday: true }))}.` : ''}</p></article>`;
    }).join('');
    const n = targets().length;
    const bar = !page.cards.length ? '' : `<div class="bar">${failBar()}${st.fail ? '' : n ? btn('all', some ? `أرسل الكل (<bdi>${n}</bdi>)` : 'أرسل: لا جديد في كل بطاقاتي', { cls: 'main' }) : '<p class="done">حدّثت كل بطاقاتك</p>'}</div>`;
    return top(page.person, { sub }) + `<main>${alertBox()}${cards || '<section class="box"><p>لا بطاقات باسمك الآن. كلّم المكتب.</p></section>'}
      <footer><p>هذا الرابط لك وحدك، فلا ترسله لغيرك.</p><p>يعمل حتى ${t(dayText(riyadhDay(page.until)))}.</p>${link('go', `لست ${t(page.person)}؟ أبلغ المكتب`, { v: 'wrong' })}</footer></main>${bar}`;
  },

  card(c) {
    const lines = (u) => [u.done && ['تم', u.done], u.next && ['القادم', u.next], u.blocker && ['العائق', u.blocker + (u.with ? '، عند ' + BLOCKER_WITH[u.with] : '')], u.no_blocker && ['العائق', 'لا عائق'], u.recs?.length && ['سُجّل', u.recs.map(recText).join(' · ')],
      u.gate && ['بوابة', `«${u.gate}» · ${{ pending: 'بانتظار تأكيد المكتب', confirmed: 'أكدها المكتب', returned: 'أعادها المكتب: ' + (u.gate_reason || ''), replaced: 'عُدّل البلاغ بعدها', gone: 'لم تعد في الخطة' }[u.gate_state] || ''}`], u.reply && ['رد المكتب', u.reply]].filter(Boolean);
    return top(c.name, { back: 'بطاقاتي', sub: [CARD_TYPES[c.type], c.portfolio].filter(Boolean).join(' · ') }) + `<main>${alertBox()}
      ${c.reqs.length ? `<section class="box"><h2>المطلوب</h2><div class="reqs">${c.reqs.map(r => reqButton(c, r)).join('')}</div></section>` : ''}
      <section class="box"><h2>البوابات</h2><ol class="gates">${c.gates.map(g => { const s = gateState(g, day()); return `<li><div><b>${t(g.name)}</b><span class="quiet">${t(gateWhen(g, c.reqs))}</span></div><span class="s-${s.key}">${s.ar}${s.key === 'done' && g.done_on ? ' ' + t(dayText(g.done_on)) : ''}${s.note ? `<small>${s.note}</small>` : ''}</span></li>`; }).join('')}</ol></section>
      ${c.carries.length ? `<section class="box"><h2>ما يحمله البراند</h2><ul class="plain">${c.carries.map(x => `<li>${t(x.name)} · ${t(CARD_TYPES[x.type] || '')}</li>`).join('')}</ul></section>` : ''}
      <section class="box"><h2>آخر التحديثات</h2>${c.updates.length ? c.updates.map(u => `<div class="up"><p class="quiet">${t([u.channel === 'office' ? 'المكتب نيابة' + (u.by ? ' عن ' + u.by : '') : u.by, dayText(riyadhDay(u.at)), clockTime(u.at)].filter(Boolean).join(' · '))}</p><dl>${lines(u).map(([k, v]) => `<dt>${k}</dt><dd dir="auto">${t(v)}</dd>`).join('')}</dl></div>`).join('') : '<p class="quiet">لم يصل تحديث بعد.</p>'}</section>
      ${btn('go', 'اكتب التحديث', { cls: 'main', data: { v: 'update', card: c.id } })}</main>`;
  },

  update(c) {
    const d = draftOf(c.id); planIn(c, d); save();
    const n = cardNow(c, day()), g = d.gate ? gateBy(c, d.gate.id) : c.gates.find(x => x.status !== 'completed' && !x.reported_on), B = (f) => bad(c, f);
    const told = d.gate && d.from && JSON.parse(d.from).gate?.id === d.gate.id;   /* البلاغ نفسه وصل من قبل، وحذفه من هنا لا يسحبه */
    const area = (id, label, val, extra = {}) => field(id, label, `<textarea id="${id}" rows="2" dir="auto" data-f="${id}"${desc(id, extra.hint, B(id))}>${t(val)}</textarea>`, { ...extra, bad: B(id) });
    return top('تحديث الأسبوع', { back: view.b || 'بطاقاتي', sub: c.name }) + `<main>${alertBox()}<section class="box">
      ${area('done', '<i class="dt d1"></i>ما الذي تم؟', d.done)}
      ${area('next', '<i class="dt d2"></i>القادم', d.next ?? d.plan, { hint: d.next == null && d.plan ? 'مأخوذ من الخطة. عدّله إن اختلف.' : '' })}
      <p class="lab"><i class="dt d3"></i>العائق</p>${seg('block', d.block || '', [['no', 'لا عائق'], ['yes', 'يوجد عائق']], 'العائق')}
      ${d.block === 'yes' ? area('blocker', 'ما العائق؟', d.blocker) + `<p class="lab">عند من؟</p>${seg('with', d.with, Object.entries(BLOCKER_WITH), 'عند من؟')}` : ''}</section>
      ${n.due.length ? `<section class="box"><h2>المطلوب هذا الأسبوع</h2><div class="reqs">${n.due.map(r => reqButton(c, r)).join('')}</div></section>` : ''}
      ${!g ? '' : d.gate ? `<section class="box dash"><div class="row"><h2>أُغلقت بوابة «${t(g.name)}»</h2>${told ? '' : link('nogate', 'ألغِ', {}, 'ألغِ بلاغ الإغلاق')}</div>${told ? '<p class="quiet">البلاغ وصل. لإلغائه كلّم المكتب.</p>' : ''}
        ${field('gate_on', 'تاريخ الإغلاق', `<input id="gate_on" type="date" max="${day()}" value="${a(d.gate.on)}" data-f="gate_on"${desc('gate_on', true, B('gate_on'))}>`, { live: true, hint: dayHint(d.gate.on), bad: B('gate_on') })}
        ${field('evidence', 'الدليل (اختياري)', `<input id="evidence" type="text" dir="auto" value="${a(d.gate.evidence)}" data-f="evidence"${desc('evidence', '', B('evidence'))}>`, { bad: B('evidence') })}
        <p class="hint">تظهر «بانتظار التأكيد» حتى يؤكدها المكتب.</p></section>` : `<p class="center">${link('gate', `أُغلقت بوابة «${t(g.name)}»؟`, { id: g.id })}</p>`}
      ${B('entries') ? `<p class="bad" role="alert">${t(B('entries'))}</p>` : ''}${failBar(false)}${btn('send', busy ? 'نرسل…' : st.fail ? 'أعد الإرسال' : 'أرسل التحديث', { cls: 'main', data: { card: c.id } })}<p class="center quiet">محفوظ في جوالك حتى ترسله</p></main>`;
  },

  req(c, r) {
    const d = st.drafts[c.id], R = draw(r.kind), rest = pruned(c);
    const more = rest && !isEmptyCard({ ...rest, entries: Object.fromEntries(Object.entries(rest.entries).filter(([, e]) => e.req !== r.id)) });   /* في البطاقة غير هذا */
    const list = r.kind === 'members' || r.kind === 'list';
    const chosen = r.kind === 'dates' && datesInfo(r).on;
    return top(r.title, { back: view.b || 'بطاقاتي', sub: R === RENDER.members ? 'سجّل الاسم والصفة، والمكتب يؤكد' : '', more: R.head ? R.head(c, r, d) : '' })
      + `<main>${alertBox()}${R.body(c, r, d)}${failBar(false)}${chosen ? '' : `${btn('send', busy ? 'نرسل…' : st.fail ? 'أعد الإرسال' : list ? (more ? 'أرسل القائمة والتحديث' : 'أرسل القائمة') : more ? 'أرسله مع التحديث' : 'أرسل', { cls: 'main', data: { card: c.id } })}<p class="center quiet">محفوظ في جوالك حتى ترسله</p>`}</main>`;
  },

  confirm() {
    const go = targets(), write = go.filter(unsent), none = go.filter(c => !unsent(c)), keep = page.cards.filter(c => !go.includes(c)), names = (x) => `<ul class="plain">${x.map(c => `<li>${t(c.name)}</li>`).join('')}</ul>`;
    return top('قبل الإرسال', { back: 'بطاقاتي' }) + `<main>${alertBox()}${write.length ? `<section class="box"><h2>يُرسل ما كتبته</h2>${names(write)}</section>` : ''}${none.length ? `<section class="box"><h2>تُسجَّل «لا جديد»</h2>${names(none)}</section>` : ''}${keep.length ? `<section class="box"><h2>حدّثتها هذا الأسبوع، فلا تتغير</h2>${names(keep)}</section>` : ''}
      ${failBar()}${go.length && !st.fail ? btn('sendall', busy ? 'نرسل…' : 'أرسل', { cls: 'main' }) : ''}</main>`;
  },

  receipt() {
    if (!receipt) return VIEWS.list();
    const cards = receipt.cards.map(b => ({ b, c: cardOf(b.id) })).filter(x => x.c), office = receipt.cards.some(b => b.gate || b.entries?.length);
    const rows = ({ b, c }) => {
      const recs = c.reqs.map(r => ({ r, x: (b.entries || []).filter(e => e.req === r.id) })).filter(x => x.x.length);
      return [b.done && ['تم', b.done], b.next && ['القادم', b.next], b.no_blocker && ['العائق', 'لا عائق'], b.blocker && ['العائق', b.blocker.text + (b.blocker.with ? '، عند ' + BLOCKER_WITH[b.blocker.with] : '')],
        ...recs.map(({ r }) => [r.title, reqStatus(r, gateBy(c, r.gate))]), b.gate && ['إغلاق', `«${gateBy(c, b.gate.id)?.name || 'البوابة'}» بانتظار تأكيد المكتب`]].filter(Boolean);
    };
    return `${top('وصل تحديثك', { back: 'بطاقاتي', sub: `${dayText(riyadhDay(receipt.at), { weekday: true })} · ${clockTime(receipt.at)}` })}<main>${alertBox()}${receipt.skipped ? `<div class="alert">${count(receipt.skipped, 'سطر واحد لم يتغير', 'سطران لم يتغيرا', 'سطور لم تتغير', 'سطراً لم يتغير')} لأن المكتب سبق إليه.</div>` : ''}
      ${cards.map(x => { const l = rows(x); return `<section class="box"><div class="row"><h2>${t(x.c.name)}</h2>${l.length ? '' : '<span class="quiet">لا جديد</span>'}</div>${officeNote(x.c)}${l.length ? `<dl>${l.map(([k, v]) => `<dt>${t(k)}</dt><dd dir="auto">${t(v)}</dd>`).join('')}</dl>${link('again', 'عدّل ما أرسلت', { card: x.c.id }, 'عدّل ما أرسلت في ' + x.c.name)}` : ''}</section>`; }).join('')}
      <section class="box"><h2>أين ظهر الآن</h2><ul class="where"><li>قائمة المكتب</li><li>صفحة المحفظة</li><li>سجل البطاقة باسمك ووقته</li></ul>${office ? '<p class="quiet">الأسماء والأيام المقترحة وإغلاق البوابة عند المكتب بانتظار التأكيد.</p>' : ''}</section>
      ${btn('back', 'عُد إلى بطاقاتي')}</main>`;
  },

  wrong() {
    return top('أبلغ المكتب', { back: 'بطاقاتي' }) + `<main>${alertBox()}<section class="box">${page.wrong ? '<p role="status">وصل بلاغك إلى المكتب. لا ترسل شيئاً من هذا الرابط، وأغلق الصفحة.</p>' : `<p>هذا الرابط باسم <b>${t(page.person)}</b>. إن لم تكن أنت فأبلغ المكتب، ولا تكتب في البطاقات.</p>${btn('wrong', busy ? 'نبلّغ…' : 'لست المقصود، أبلغ المكتب', { cls: 'main' })}`}</section></main>`;
  },
};

/* شاشة هادئة بلا اسم ولا بطاقة */
function calm(text, { retry = false } = {}) {
  const draft = Object.values(st.drafts).some(d => cleanText(d.done) || d.next || cleanText(d.blocker) || Object.keys(d.entries || {}).length);
  page = null;
  root.innerHTML = `<header class="top"><div class="kick"><span></span>${LOGO}</div><h1 tabindex="-1">بطاقاتي</h1></header><main><section class="box"><p role="alert">${t(text)}</p>${retry ? btn('reopen', 'أعد المحاولة', { cls: 'main' }) : ''}${draft && !retry ? btn('copy', 'انسخ ما كتبت') : ''}</section></main>`;
}
function draftText() {
  return Object.values(st.drafts).flatMap(d => [d.done && 'تم: ' + d.done, d.next && 'القادم: ' + d.next, d.blocker && 'العائق: ' + d.blocker, d.gate && `إغلاق بوابة ${d.gate.on} ${d.gate.evidence || ''}`,
    ...Object.values(d.entries || {}).filter(e => !e.remove).map(e => [e.name, e.title, e.on, e.text].filter(Boolean).join(' · '))]).filter(Boolean).join('\n');
}

function render({ focus = '', head = false } = {}) {
  if (!page) return;
  take();
  const c = view.card ? cardOf(view.card) : null, r = view.req ? c?.reqs.find(x => x.id === view.req) : null;
  if ((view.card && !c) || (view.req && !r)) view = { v: 'list' };
  root.innerHTML = (VIEWS[view.v] || VIEWS.list)(c, r);
  const main = root.querySelector('main'); if (main) main.inert = busy;   /* ما يُكتب أثناء الإرسال كان يُمحى عند النجاح */
  if (head) { scrollTo(0, 0); root.querySelector('h1')?.focus({ preventScroll: true }); }
  const el = focus && root.querySelector(focus); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); }
}
const say = (x) => { live.textContent = ''; setTimeout(() => { live.textContent = x; }, 60); };
/* العنوان لا يتغير، فيبقى الرمز كما وصل */
function go(v, { replace = false } = {}) {
  view = { ...v, b: ['list', 'receipt', 'confirm', 'wrong'].includes(view.v) ? 'بطاقاتي' : cardOf(view.card)?.name || 'بطاقاتي' }; err = null; note = ''; ask = null; tidy(v.card); history[replace ? 'replaceState' : 'pushState']({ view: v }, ''); render({ head: true });
}

/* ─── الإرسال ─── */
const targets = () => page.cards.filter(c => unsent(c) || !doneThisWeek(c));
/* اسم كُتب في النموذج ولم يُضف، في أي مطلوب من هذه البطاقات: يُضاف قبل الإرسال، وإن رُفض فُتح مكانه */
function flushReq(c, r) { if (typed(c, r)) return addRow(c, r, false); if (st.forms[r.id]?.id) { delete st.forms[r.id]; save(); } return true; }
const flush = (cards) => cards.every(c => c.reqs.every(r => flushReq(c, r)));
async function submit(ids) {
  if (busy) return;
  const cards = ids.map(cardOf).filter(Boolean);
  for (const c of cards) {
    const e = dirty(c) && draftError(pruned(c), day(), c.reqs); if (!e) continue;
    const v = e.field.startsWith('req:') ? { v: 'req', card: c.id, req: e.field.slice(4) } : { v: 'update', card: c.id };
    if (view.v !== v.v || view.card !== v.card || view.req !== v.req) go(v);
    err = { card: c.id, ...e }; render({ focus: '[aria-invalid="true"], .bad' }); say(e.text); return;
  }
  st.last = { ...sendBody(cards.map(c => ({ id: c.id, draft: dirty(c) ? pruned(c) : null })), st.last, uuid), ids: cards.map(c => c.id) };
  st.fail = null; err = null; note = ''; save(); busy = true; render(); say('نرسل');
  const body = st.last.body, res = await post({ action: 'send', ...body });
  busy = false;
  if (res.ok) {
    page = res; askedAt = Date.now();
    for (const b of body.cards) delete st.drafts[b.id];
    st.last = null; st.fail = null; save(); receipt = { at: res.sent_at, cards: body.cards, skipped: (res.skipped || []).length };
    go({ v: 'receipt' }, { replace: view.v !== 'list' }); say('وصل تحديثك'); return;
  }
  if (res.code === 'link') { calm(res.error); return; }
  if (res.code === 'stale') { await refresh(); return; }
  if (['contact', 'long', 'invalid'].includes(res.code)) { note = res.error; render(); scrollTo(0, 0); return; }
  st.fail = { ids: st.last.ids, text: res.code === 'net' ? '' : res.error || '' }; save(); render(); root.querySelector('.fail')?.scrollIntoView({ block: 'center' });
}
/* تغيّرت البطاقات عند المكتب: نقرأها من جديد، وتبقى المسودة إلا ما زال مكانه */
async function refresh() {
  busy = true; render(); const res = await post({ action: 'open' }); busy = false;
  if (!res.ok) { if (res.code === 'link') calm(res.error); else { st.fail = st.last ? { ids: st.last.ids, text: '' } : null; render(); } return; }
  note = moved(adopt(res)) || 'تغيّرت بطاقاتك عند المكتب. راجعها ثم أرسل.';
  render(); scrollTo(0, 0);
}
const moved = (n) => n ? `تغيّرت بطاقاتك عند المكتب، فسقط من مسودتك ${count(n, 'سطر واحد', 'سطران', 'سطور', 'سطراً')} لم يعد له مكان. راجعها ثم أرسل.` : '';
function adopt(res) {
  page = res; askedAt = Date.now(); let n = 0;
  for (const [id, d] of Object.entries(st.drafts)) {
    const c = cardOf(id), told = d.from && (c ? !dirty(c) : d.from === JSON.stringify(cardBody(id, d))), had = n;   /* «عدّل ما أرسلت» بلا تغيير: كله وصل من قبل */
    if (!c) { if (!told && !isEmptyCard(d)) n++; delete st.drafts[id]; continue; }
    if (d.gate && !(gateBy(c, d.gate.id) && gateBy(c, d.gate.id).status !== 'completed')) { d.gate = null; n++; }
    for (const [eid, e] of Object.entries(d.entries || {})) if (!c.reqs.some(r => r.id === e.req)) { delete d.entries[eid]; n++; }
    if (told) { n = had; d.from = JSON.stringify(cardBody(id, pruned(c))); }   /* فلا يُقال إن شيئاً سقط، ولا يصير مسودة تُرسل ثانية */
  }
  const reqs = new Set(page.cards.flatMap(c => c.reqs.map(r => r.id)));   /* اسم كُتب ولم يُضف، ومطلوبه حُذف */
  for (const [id, f] of Object.entries(st.forms)) if (!reqs.has(id)) { if (cleanText(f.name)) n++; delete st.forms[id]; }
  tidy(view.card); return n;
}

/* ─── العودة إلى الصفحة: قراءة صامتة. لا مؤقت: كل فتح يُسجَّل عند المكتب وله حد في اليوم ───
   الجديد ينتظر ما دام يكتب أو يُرسل، ولا يعيد رسم شاشة كتابة فيها ما لم يُرسل */
const AGE = 60000;
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
const waits = () => busy || typing() || (['update', 'req', 'confirm', 'wrong'].includes(view.v) && page.cards.some(unsent));
const same = (x, y) => { const k = ({ again, skipped, sent_at, wrong, ...rest }) => JSON.stringify(rest); return k(x) === k(y); };
async function reread() {
  if (document.hidden || !page || busy || Date.now() - askedAt <= AGE) return;
  askedAt = Date.now(); const was = page, res = await post({ action: 'open' });
  if (page !== was) return;   /* أرسل أثناءها فوصله أحدث منها */
  if (!res.ok) { if (res.code === 'link') stopped(res.error); return; }   /* لا شبكة، أو طلبات كثيرة: ما في الشاشة يبقى */
  held = { res, was }; settle();
}
/* وصل ما ينتظر وفرغ: يُرسم في مكانه، والمؤشر يبقى على زره */
function settle() {
  if (!held || waits()) return;
  if (held.was !== page || same(held.res, page)) { held = null; return; }
  const d = document.activeElement?.dataset, key = d?.do ? Object.entries(d).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('') : '', y = scrollY;
  render(); if (note) { scrollTo(0, 0); return; }
  if (key) root.querySelector(key)?.focus({ preventScroll: true }); scrollTo(0, y);
}
/* قبل كل رسم: ما وصل يُعتمد إن فرغ، وما سقط من مسودته يُقال */
function take() {
  if (!held || waits()) return;
  const { res, was } = held; held = null; if (was !== page || same(res, page)) return;
  if (page.wrong) res.wrong = true;
  note = moved(adopt(res)) || note;
}
/* أُوقف الرابط وفي جواله ما لم يُرسل: القول فوق ما كتب، وما كتبه يبقى أمامه */
function stopped(text) {
  if (!page.cards.some(unsent)) { calm(text); return; }
  note = text; root.querySelector('main > .alert:not(.fail)')?.remove(); root.querySelector('main')?.insertAdjacentHTML('afterbegin', alertBox());
}

/* ─── الأفعال ─── */
function addRow(c, r, again) {
  const f = formOf(r), d = draftOf(c.id), people = r.kind === 'members', id = f.id || uuid();
  f.name = cleanText(f.name); f.title = cleanText(f.title); f.text = cleanText(f.text);
  const row = { req: r.id, name: f.name, ...(people ? { ...(f.title ? { title: f.title } : {}), ...(f.stage ? { stage: f.stage } : {}) } : f.text ? { text: f.text } : {}) };
  f.bad = draftError({ ...newDraft(), entries: { [id]: row } }, day(), [{ ...r, entries: [] }])?.text || '';
  const show = () => { if (view.v !== 'req' || view.req !== r.id) go({ v: 'req', card: c.id, req: r.id }); };
  if (f.bad) { show(); render({ focus: '#f-name' }); say(f.bad); return false; }
  if (!again && reqRows(r, d).some(e => e.id !== id && sameName(e.name, f.name))) { show(); ask = 'same'; render(); root.querySelector('.form .alert button')?.focus(); return false; }
  ask = null; d.entries[id] = row; delete st.forms[r.id]; save(); return true;
}
const ACT = {
  back() { if (view.b && view.v !== 'receipt') history.back(); else go({ v: 'list' }, { replace: true }); },
  go: (b) => go({ v: b.v, ...(b.card ? { card: b.card } : {}) }),
  req: (b) => go({ v: 'req', card: b.card, req: b.req }),
  all() { if (flush(targets())) go({ v: 'confirm' }); },
  sendall() { const go = targets(); if (flush(go)) submit(go.map(c => c.id)); },
  send(b) { if (!flush([cardOf(b.card)])) return; const c = cardOf(b.card); if (!dirty(c)) { st.fail = null; save(); note = 'لم تكتب شيئاً بعد.'; render(); scrollTo(0, 0); return; } submit([b.card]); },
  /* حُذف ما كُتب بعد الفشل: لا يُرسل «لا جديد» مكانه بلا علمه */
  retry() { if (!flush(st.fail.ids.map(cardOf).filter(Boolean))) return; const was = st.last?.body?.cards || []; if (st.fail.ids.some(id => cardOf(id) && !dirty(cardOf(id)) && Object.keys(was.find(x => x.id === id) || {}).length > 1)) { st.fail = null; save(); go({ v: 'confirm' }); } else submit(st.fail.ids); },
  seg(b) {
    const c = cardOf(view.card);
    if (b.name === 'stage') { const f = formOf(c.reqs.find(r => r.id === view.req)); f.stage = f.stage === b.val ? '' : b.val; }
    else { const d = draftOf(c.id); d[b.name] = d[b.name] === b.val ? (b.name === 'block' ? null : '') : b.val; err = null; }
    save(); render({ focus: b.name === 'block' && draftOf(c.id).block === 'yes' ? '#blocker' : `[data-name="${b.name}"][data-val="${b.val}"]` });
  },
  gate(b) { draftOf(view.card).gate = { id: b.id, on: day(), evidence: '' }; save(); render({ focus: '#gate_on' }); },
  nogate() { draftOf(view.card).gate = null; err = null; save(); render({ focus: '[data-do="gate"]' }); },
  tick(b) {
    const c = cardOf(b.card), r = c.reqs.find(x => x.id === b.req), d = draftOf(c.id), v = value(r, d), was = Object.entries(d.entries).find(([, e]) => e.req === r.id && e.remove);
    if (v) removeRow(c, r, v.id); else if (was && r.entries.some(e => e.id === was[0])) delete d.entries[was[0]]; else d.entries[uuid()] = { req: r.id };
    save(); render({ focus: `[data-do="tick"][data-req="${CSS.escape(r.id)}"]` });
  },
  addday() { const c = cardOf(view.card), r = c.reqs.find(x => x.id === view.req), d = draftOf(c.id); if (!reqRows(r, d).length) d.entries[uuid()] = { req: r.id, on: '', text: '' }; d.entries[uuid()] = { req: r.id, on: '', text: '' }; err = null; save(); render({ focus: `#d${reqRows(r, d).length - 1}` }); },
  add(b) { const c = cardOf(view.card), r = c.reqs.find(x => x.id === view.req), name = cleanText(formOf(r).name); if (addRow(c, r, !!b.again)) { err = null; render({ focus: '#f-name' }); say(`أُضيف ${name}، ولم يُرسل بعد`); } },
  noask() { ask = null; render({ focus: '#f-name' }); },
  noedit() { delete st.forms[view.req]; save(); render({ focus: '#f-name' }); },
  edit(b) { const c = cardOf(view.card), r = c.reqs.find(x => x.id === view.req); if (!flushReq(c, r)) return; const e = reqRows(r, st.drafts[c.id]).find(x => x.id === b.id); st.forms[r.id] = { id: e.id, name: e.name || '', title: e.title || '', text: e.text || '', stage: e.stage || '' }; ask = null; save(); render({ focus: '#f-name' }); },
  drop(b) { const c = cardOf(view.card), r = c.reqs.find(x => x.id === view.req); removeRow(c, r, b.id); if (st.forms[r.id]?.id === b.id) delete st.forms[r.id]; err = null; save(); render({ head: false, focus: 'h1' }); say('حُذف، ولم يُرسل بعد'); },
  undrop(b) { delete draftOf(view.card).entries[b.id]; save(); render({ focus: `[data-do="edit"][data-id="${b.id}"]` }); },
  stage(b) { const c = cardOf(view.card); draftOf(c.id).entries[b.id] = { req: view.req, stage: b.val }; save(); render({ focus: `[data-do="unstage"][data-id="${b.id}"]` }); },
  unstage(b) { delete draftOf(view.card).entries[b.id]; save(); render({ focus: `[data-do="stage"][data-id="${b.id}"]` }); },
  closed() {
    const c = cardOf(view.card), r = c.reqs.find(x => x.id === view.req), d = draftOf(c.id), was = closeRow(r, d), to = !closedNow(r, d);
    if (was) delete d.entries[was[0]];
    if (to !== !!r.closed) d.entries[uuid()] = { req: r.id, closed: to };
    save(); render({ focus: '[data-do="closed"]' });
  },
  /* النموذج مملوءاً بما أُرسل؛ وما لم يتغير فيه لا يُرسل مرة أخرى */
  again(b) {
    const c = cardOf(b.card), x = receipt.cards.find(y => y.id === c.id), g = x.gate && gateBy(c, x.gate.id);
    const d = { ...newDraft(''), done: x.done || '', next: x.next || null, block: x.blocker ? 'yes' : x.no_blocker ? 'no' : null, blocker: x.blocker?.text || '', with: x.blocker?.with || '', gate: g && g.status !== 'completed' ? { evidence: '', ...x.gate } : null };
    d.from = JSON.stringify(cardBody(c.id, d)); st.drafts[c.id] = d; save();
    const only = isEmptyCard(d) && x.entries?.[0]?.req; go(only ? { v: 'req', card: c.id, req: only } : { v: 'update', card: c.id });
  },
  async wrong() { busy = true; render(); const r = await post({ action: 'send', wrong: true }); busy = false; if (r.ok) page.wrong = true; else if (r.code === 'link') { calm(r.error); return; } else note = r.error || 'لم يصل البلاغ. أعد المحاولة.'; render(); },
  reopen: () => start(),
  async copy(b, el) { try { await navigator.clipboard.writeText(draftText()); el.textContent = 'نُسخ'; } catch { el.insertAdjacentHTML('afterend', `<textarea class="copy" rows="6" readonly aria-label="ما كتبت">${t(draftText())}</textarea>`); el.remove(); root.querySelector('.copy').select(); } },
};
root.addEventListener('click', (ev) => { const b = ev.target.closest('[data-do]'); if (b && !busy) ACT[b.dataset.do]?.(b.dataset, b); });

/* كل حرف يُحفظ، ولا يُعاد الرسم أثناء الكتابة */
root.addEventListener('input', (ev) => {
  const el = ev.target, x = el.dataset, v = el.value; if (!view.card) return;
  note = '';
  const c = cardOf(view.card);
  if (x.form) { const f = formOf({ id: view.req }); f[x.form] = v; f.bad = ''; save(); return; }
  if (!x.f && !x.one && !x.day) return;
  const d = draftOf(c.id);
  if (x.f === 'gate_on') d.gate.on = v; else if (x.f === 'evidence') d.gate.evidence = v; else if (x.f === 'next') d.next = v === d.plan ? null : v; else if (x.f) d[x.f] = v;
  if (x.one || x.day) {
    const id = x.id || uuid(), r = c.reqs.find(q => q.id === view.req), old = d.entries[id] || r.entries.find(e => e.id === id) || {};
    if (!x.id) root.querySelectorAll(x.day ? `[data-day][data-id=""]` : '[data-one]').forEach(z => { z.dataset.id = id; });
    if (x.one && !cleanText(v)) removeRow(c, r, id);
    else d.entries[id] = x.one ? { req: r.id, [x.one]: v } : { req: r.id, on: old.on || '', text: old.text || '', [x.day]: v };
  }
  save();
});
/* بعد اختيار اليوم: يظهر بالميلادي والهجري تحت الخانة نفسها، بلا إعادة رسم */
root.addEventListener('change', (ev) => {
  const el = ev.target; if (el.type !== 'date') return;
  const c = cardOf(view.card), g = el.dataset.day && gateBy(c, c.reqs.find(r => r.id === view.req)?.gate);
  err = null; root.querySelector(`#${el.id}-h`).innerHTML = dayHint(el.value, g ? { gate: g, month: gateWhen(g, c.reqs) } : null);
  el.removeAttribute('aria-invalid'); el.closest('section').querySelectorAll('.bad').forEach(x => x.remove());
});
root.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.dataset?.form && !ev.isComposing) { ev.preventDefault(); ACT.add({}); } });
addEventListener('popstate', (ev) => { view = ev.state?.view || { v: 'list' }; err = null; note = ''; ask = null; tidy(view.card); render({ head: true }); });
addEventListener('hashchange', () => { if (location.hash.slice(1).trim() !== token) location.reload(); });
addEventListener('online', () => { if (st.fail) { say('عاد الاتصال. أعد الإرسال'); } });
/* صفحة بقيت مفتوحة: تُقرأ من جديد حين يعود إليها، ولا تُقاطع كتابته */
document.addEventListener('visibilitychange', reread); addEventListener('pageshow', reread);
root.addEventListener('focusout', () => setTimeout(settle, 400));   /* بعد النقرة التي أخرجته من الحقل، فلا يُستبدل زرها قبل أن تصل */

/* ─── الفتح ─── */
async function start() {
  if (!token) { calm('افتح الرابط كما وصلك من المكتب.'); return; }
  KEY ||= await keyOf(token); load();
  root.innerHTML = '<p class="wait" role="status">نفتح بطاقاتك…</p>';
  const res = await post({ action: 'open' });
  if (!res.ok) { calm(res.code === 'net' ? 'لا اتصال الآن. تأكد من الشبكة ثم أعد المحاولة.' : res.error, { retry: res.code !== 'link' }); return; }
  view = history.state?.view || { v: 'list' }; if (view.v === 'receipt') view = { v: 'list' };
  note = moved(adopt(res));
  history.replaceState({ view }, ''); render();
}
start();
