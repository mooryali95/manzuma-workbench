/**
 * components/person-cards.js (خطة 2027): «بطاقاته» في ملف الفرد: كل بطاقة يحدّثها ودوره فيها، وبوابتها، وما عليه الآن، وآخر تحديث منه.
 * المطلوبات ليست مهاماً: لا تُعدّ مع مهامه. وحال الرابط وأزراره للمالك، كما في «البطاقات» (card-links.js).
 */
import { riyadhToday, stampTime } from '../dates.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { count, gateWhen } from '../card-rules.js';
import { personCards } from '../cards-model.js';
import { canWriteCard, isCardOwner } from '../cards-actions.js';
import { btn, chip, linkActs, linkBarHtml, linkOf, loadLinks } from './card-links.js';
import { canEditCards, cardsDialog } from './card-people.js';

const TONE = { done: 'good', pending: 'gold', late: 'bad', active: 'info', todo: 'mute' };
export function personCardsHtml(store, person, { lead, ids = [] }) {
  const today = riyadhToday(), m = personCards(store.full, String(person.id), { today, ids, canWrite: (item) => canWriteCard(store, item), owner: isCardOwner(store) }), owner = isCardOwner(store), edit = !lead && canEditCards(store);
  if (!m.cards.length && !m.outside) return '';
  const row = (c) => { const g = c.now.gate;
    return `<li class="pcd" data-pcard="${attr(c.id)}"><p class="pcd-top"><a href="#item?id=${attr(encodeURIComponent(c.id))}">${esc(c.name)}</a> ${chip(c.role === 'main' ? 'gold' : 'mute', c.role === 'main' ? 'يحدّثها' : 'يساعد فيها')}</p>
      <p>${g ? `البوابة: <b>${esc(g.name)}</b> · ${esc(gateWhen(g, c.reqs))} ${chip(TONE[c.now.state.key], c.now.state.ar)}` : c.gates.length ? chip('good', 'أُغلقت البوابات كلها') : 'لا بوابات بعد'}</p>
      ${c.asked.length ? `<p data-asked>المطلوب الآن: ${esc(c.asked.join(' · '))}</p>` : ''}
      <p>${c.his ? `آخر تحديث منه: ${esc(stampTime(c.his.at))} · ${esc(c.his.text)}` : 'لم يحدّثها بعد'}</p>
      ${c.waiting.length ? `<p data-waiting>بانتظار المكتب: ${esc(c.waiting.join(' · '))}</p>` : ''}</li>`; };
  return `<section class="wp-card psn-card plc-in" data-card="cards"><div class="wp-head"><h2 class="it-h3">بطاقاته</h2><a class="psn-all" href="#roadmap?pv=cards">افتح «البطاقات»</a></div>
    ${owner || edit ? `<div class="pcd-link plc-acts" data-pcard-link>${edit ? btn('his', 'بطاقاته…') : ''}${owner ? linkBarHtml(linkOf(person.id), person, { act: !lead, today, retry: true }) : ''}</div>` : ''}
    <ul class="wp-list">${m.cards.map(row).join('')}</ul>${m.outside ? `<p class="wp-foot">${count(m.outside, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة')} خارج هذا النطاق.</p>` : ''}</section>`;
}
/* read: هل قُرئت الروابط لهذا الفرد من قبل. redraw: ملف الفرد كله */
export function bindPersonCards(root, store, person, { read, redraw }) {
  const box = root.querySelector('[data-card="cards"]');
  if (!box) return;
  const load = async () => { if (await loadLinks(store)) redraw(); };
  if (!read && isCardOwner(store)) load();
  box.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b?.dataset.a === 'his') cardsDialog(store, person, async () => { if (isCardOwner(store)) await loadLinks(store); redraw(); }); else if (b) linkActs(store, person, load)[b.dataset.a]?.(); });
}
