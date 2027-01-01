/**
 * card-print.js (v6.119) · ورقة البطاقة للطباعة (A4 بالعرض): كورقة المالك، بما عند المكتب وما كتبه في جهازه، وفراغ يُكتب فيه باليد.
 * لا أسباب ولا ردود ولا رمز: العنوان يُنزع منه ما بعد # قبل الطباعة (ترويسة المتصفح تطبعه) ويعود بعدها.
 */
import { LOGO, blockNow, cardKind, liveDays } from './card-draw.js';
import { BLOCKER_WITH, CHOICES, cleanText, datesInfo, dayText, headOf, movedDay, reqRows, sections } from './card-rules.js';
import { escapeText as t } from './utils.js';

const full = (d) => dayText(d, { weekday: true, year: true });
const sq = (on, label) => `<span class="sq${on ? ' on' : ''}"><i></i>${label}</span>`, line = (label, v = '') => `<p class="ln"><span>${t(label)}</span><b dir="auto">${t(v)}</b></p>`;
const PAGE = 12;   /* سطور الأعضاء في الصفحة الأولى */
const lastOf = (req, rows) => reqRows(req, { entries: rows }).filter(e => ['recorded', 'confirmed', 'draft'].includes(e.state) || e.local).at(-1) || {};

const BODY = {
  dates(req, rows) {
    const info = datesInfo(req); if (info.on) return `<div class="pr2">${sq(true, `<b>${t(full(info.on))}</b>`)}</div>`;
    const days = liveDays(req, rows).filter(e => e.on && (e.local || e.state === 'proposed')), v = movedDay(req) && !days.some(e => e.local) ? null : days[0], ok = v?.on === req.offer;
    if (req.offer && days.length < 2) return `<div class="pr2">${sq(!!v && ok, `المقترح مناسب <small>(${t(full(req.offer))})</small>`)}${line('البديل', v && !ok ? full(v.on) : '')}</div>`;
    return [0, 1, 2].map(i => line(`اليوم ${i + 1}`, days[i] ? [full(days[i].on), days[i].text].filter(Boolean).join(' · ') : '')).join('');
  },
  place: (req, rows) => { const v = lastOf(req, rows); return `<div class="pr2 wide">${line('الوقت', v.time)}${line('المكان', v.text)}</div>`; },
  docs: (req, rows) => { const v = lastOf(req, rows); return line('من يجهّزها', v.text) + line('جاهزة في', v.on ? full(v.on) : ''); },
  decision: (req, rows) => { const v = lastOf(req, rows); return 'offer' in req ? `<div class="pr2">${Object.entries(CHOICES).map(([k, x]) => sq(v.choice === k, x)).join('')}</div>${line('يوم القرار', v.on ? full(v.on) : '')}` : line('القرار', v.text); },
  tick: (req, rows) => sq(!!lastOf(req, rows).id, 'تم'),
  date: (req, rows) => { const v = lastOf(req, rows); return line('اليوم', v.on ? full(v.on) : ''); },
  list: (req, rows) => { const all = reqRows(req, { entries: rows }).filter(e => e.state !== 'returned' || e.local); return [...all.map(e => [e.name, e.text].filter(Boolean).join(' · ')), ...Array(Math.max(0, 2 - all.length)).fill('')].map((x, i) => line(String(i + 1), x)).join(''); },
  text: (req, rows) => line('', lastOf(req, rows).text) + line(''),
};
const box = (s, html, cls = '') => `<section class="pb ${cls}"><h2>${s.n ? `<i>${s.n}</i>` : ''}${t(s.title)}</h2>${html}</section>`;
function table(rows, seats) {
  return `<table><thead><tr><th class="c1">المقعد</th><th>الاسم</th><th>الجهة</th><th class="ck">مؤكد</th><th class="ck">بانتظار الرد</th><th class="ck">معتذر</th></tr></thead><tbody>${seats.map((i) => { const e = rows[i] || {}; return `<tr><td class="c1">${i + 1}</td><td class="w" dir="auto"><span>${t(cleanText(e.name))}</span></td><td class="w" dir="auto"><span>${t(cleanText(e.org))}</span></td>${['agreed', 'approached', 'declined'].map(k => `<td class="ck"><i class="bx${e.stage === k ? ' on' : ''}"></i></td>`).join('')}</tr>`; }).join('')}</tbody></table>`;
}
const range = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

export function sheetOf({ card, rows, upd }, today) {
  const secs = sections(card, rows, upd, today).filter(s => s.n), by = (k) => secs.find(s => s.key === k), h = headOf(card, today), council = by('members');
  const cells = [['المسؤول', h.who], [h.dateLabel, h.date], ['الشريك أو الجهة', h.partner]].filter(x => x[1]);
  const head = `<header><div><p>${t(cardKind(card))}</p><h1>${t(card.name)}</h1></div><div class="mk">${LOGO}<span class="bar"></span><img src="/icons/mark-gold.svg" alt="" width="34" height="34"><b>منظومة</b></div></header>
    <dl>${cells.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${t(v)}</dd></div>`).join('')}<div class="g"><dt>${t(h.dayLabel)}</dt><dd>${t(full(h.day))}</dd></div></dl>`;
  const bodies = (s) => s.reqs.map(r => `${s.reqs.length > 1 ? `<h3>${t(r.title)}</h3>` : ''}${(BODY[r.kind] || BODY.text)(r, rows)}`).join('');
  const few = secs.filter(s => !['dates', 'place', 'members', 'docs', 'block'].includes(s.key)), pair = (list) => list.length ? `<div class="two">${list.join('')}</div>` : '';
  /* سطور المجالس: 12 في الصفحة الأولى، موزعة جنباً إلى جنب، والباقي في الثانية */
  let left = PAGE; const first = [], rest = [];
  for (const r of council?.reqs || []) {
    const all = reqRows(r, { entries: rows }).filter(e => e.state !== 'returned' || e.local), n = Math.max(Number(r.needed ?? 6), all.length), name = council.reqs.length > 1 ? t(cleanText(r.title).replace(/^(أعضاء|أسماء)\s+/, '')) : '';
    const share = council.reqs.length > 2 ? 4 : council.reqs.length > 1 ? Math.max(6, left - council.reqs.filter(x => x !== r).reduce((s, x) => s + Number(x.needed ?? 6), 0)) : PAGE, take = Math.min(n, left, share); left -= take;
    first.push(...(council.reqs.length === 1 && take > 6 ? [{ name, all, seats: range(0, Math.ceil(take / 2)) }, { name, all, seats: range(Math.ceil(take / 2), take) }] : take ? [{ name, all, seats: range(0, take) }] : []));
    if (n > take) for (let i = take; i < n; i += 15) rest.push({ name, all, seats: range(i, Math.min(n, i + 15)) });
  }
  const tables = (list) => `<div class="tbs n${Math.min(3, list.length)}">${list.map(x => `<div>${x.name ? `<h3>${x.name}</h3>` : ''}${table(x.all, x.seats)}</div>`).join('')}</div>`;
  const block = blockNow(card, upd), foot = `<footer><span>${council ? 'بطاقة تجهيز المجلس' : t(cardKind(card))} · خطة منظومة <bdi>2027</bdi> · تُعاد إلى <bdi>CMO</bdi></span><span class="fill">تاريخ التعبئة <b></b></span></footer>`;
  const last = pair([by('docs') && box(by('docs'), bodies(by('docs'))), box(by('block'), block.block === 'no' ? sq(true, 'لا عائق') : line('المطلوب', block.blocker) + line('ممن', block.from || BLOCKER_WITH[block.with] || ''))].filter(Boolean));
  const near = few.slice(0, council ? 2 : 6), far = few.slice(near.length), tall = Math.max(6, ...first.map(x => x.seats.length));
  const pages = [`${head}${pair(['dates', 'place'].filter(by).map(k => box(by(k), bodies(by(k)))))}${council ? box(council, tables(first), 'mem') : ''}${pair(near.map(s => box(s, bodies(s))))}${last}${council ? '' : '<div class="grow"></div>'}${foot}`];
  for (let i = 0; i < rest.length; i += 2) pages.push(`${head}${box(council, tables(rest.slice(i, i + 2)), 'mem')}${i + 2 >= rest.length ? pair(far.splice(0, 2).map(s => box(s, bodies(s)))) : ''}<div class="grow"></div>${foot}`);
  while (far.length) pages.push(`${head}${pair(far.splice(0, 6).map(s => box(s, bodies(s))))}<div class="grow"></div>${foot}`);
  const long = first.some(x => x.seats.some(i => cleanText(x.all[i]?.name).length > (first.length > 1 ? 18 : 40) || cleanText(x.all[i]?.org).length > (first.length > 1 ? 18 : 40)));   /* أسماء تنزل سطرين: مسافات أضيق لتبقى الصفحة واحدة */
  return pages.map((p, i) => `<article class="paper${tall > 6 || near.length && council ? ' tight' : long ? ' snug' : ''}" data-page="${i + 1}">${p}</article>`).join('');
}

export function printer({ cards, today, failed }) {
  let hash = '', title = '', began = false, el = null;
  const ready = () => {
    const list = cards(); el ??= Object.assign(document.body.appendChild(document.createElement('div')), { id: 'paper' }); el.innerHTML = list.map(x => sheetOf(x, today())).join('');
    if (location.hash) { hash = location.hash; history.replaceState(history.state, '', location.pathname + location.search); }
    if (!title) { title = document.title; document.title = list.length === 1 ? list[0].card.name : 'بطاقاتي'; }
  };
  const back = () => { if (hash) { history.replaceState(history.state, '', location.pathname + location.search + hash); hash = ''; } if (title) { document.title = title; title = ''; } if (el) el.innerHTML = ''; };
  addEventListener('beforeprint', () => { began = true; ready(); }); addEventListener('afterprint', back); addEventListener('pagehide', back);   /* متصفح لا يقول إنه انتهى: لا يُترك العنوان بلا رمزه */
  return { print() {
    began = false; ready();
    setTimeout(() => { if (!began) { back(); failed('الطباعة لا تعمل من داخل هذا التطبيق. افتح الرابط في المتصفح.'); } }, 1000);
    try { window.print(); } catch { /* يقوله المؤقت */ }
  } };
}
