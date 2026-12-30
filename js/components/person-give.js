/**
 * components/person-give.js: من الخانات الفارغة في ملف الفرد: أضفه إلى بطاقة، أعطه مقعداً، اجعله مسؤولاً عن عمل.
 * اختيار واحد من قائمة تُبحث (person-picker.js)، فوق أفعال قائمة، ولكل فعل «تراجع» القائم. وما يُكتب يُقرأ من جديد عند الحفظ.
 */
import { LIVE_NOTE, personDialog } from './card-people.js';
import { linkOf } from './card-links.js';
import { offerUndo } from './undo.js';
import { toastError, toastFail } from './toast.js';
import { cardPicks } from '../cards-model.js';
import { PEOPLE_MOVED, canWriteCard, personJobs, setPeople as setCardPeople } from '../cards-actions.js';
import { setPeople as setWorkPeople } from '../follow-actions.js';
import { responsibleOf, responsiblePatch } from '../responsible.js';
import { assignSeat, canEditSeats } from '../seats-actions.js';
import { seatsOf, personSeatIn } from '../seats-model.js';
import { planAccess } from '../queue-actions.js';
import { resolveHome } from '../hierarchy-model.js';
import { WORK_KIND } from '../person-model.js';
import { normName } from '../resources-model.js';
import { fixCouncilName, nameText as nm } from '../terms.js';
import { escapeAttr as attr, escapeText as esc } from '../utils.js';

const S = (v) => (v == null ? '' : String(v)), TABLES = ['products', 'initiatives', 'projects'];
const GONE = 'تغيّرت القائمة وأنت هنا. أغلق النافذة وافتحها';

/* ما يُختار منه: [{ id, name, sub }]، والبحث بكل كلمات الاسم أو سطره الثاني */
export function searchRows(rows, text) {
  const words = normName(text).split(' ').filter(Boolean);
  return words.length ? rows.filter(r => { const t = normName(`${r.name} ${r.sub}`); return words.every(w => t.includes(w)); }) : rows;
}
const listOf = (rows, { label, title, ph, none, more }) => ({ label, ph, none, more, of: (id) => { const r = rows.find(x => x.id === id); return { name: r?.name, note: r?.sub }; },
  find: (text) => { const list = searchRows(rows, text); return list.length ? [{ title: `${title} (${list.length})`, list }] : []; } });

/* بطاقات ليس عليها ويملك المستخدم تعديلها */
export const freeCards = (store, id) => (store.full?.features?.cards ? cardPicks(store.full, id).filter(c => !c.role && canWriteCard(store, c.item)) : []);
/* مجالس ليس فيها وفيها مقعد شاغر: أول شاغر */
export const freeCouncils = (store, id) => (store.councils || []).filter(c => !c._virtual && canEditSeats(store, c) && !personSeatIn(store.full, c.id, id))
  .map(c => ({ c, seat: seatsOf(store.full, c).find(s => !s.over && !s.person && s.status === 'vacant') })).filter(x => x.seat);
/* أعمال حية ليس مسؤولاً عنها ويكتب المستخدم في مجلسها */
export const freeWorks = (store, id) => TABLES.flatMap(t => (store.full[t] || []).map(raw => ({ t, raw })))
  .filter(({ t, raw }) => raw.is_active !== false && (store.life?.isLive?.(t, raw) ?? !raw.deleted_at) && S(raw.responsible_id) !== S(id) && planAccess(store, raw).write);

export function giveCard(store, p, after) {
  const id = S(p.id), name = nm(p.name_ar);
  const rows = freeCards(store, id).map(card => ({ id: card.id, card, name: card.name, sub: card.main ? `يحدّثها ${nm(card.main.name_ar)}` : 'بلا مسؤول عن التحديث',
    was: { main: S(card.main?.id), helpers: (store.full.card_people || []).filter(r => !r.deleted_at && S(r.item_id) === card.id && r.role !== 'main').map(r => S(r.individual_id)) } }));
  /* ما اختير من الدور يبقى مع بطاقته بعد «غيّره»، والحقل عندها ليس في النافذة */
  const chosen = {}, roleOf = (x) => chosen[x] || (rows.find(r => r.id === x)?.card.main ? 'contributor' : 'main');
  personDialog(store, { title: `أضف ${name} إلى بطاقة`, confirmLabel: 'أضفه', note: linkOf(id)?.state === 'live' ? LIVE_NOTE : '',
    list: listOf(rows, { label: 'البطاقة', title: 'البطاقات', ph: 'ابحث باسم البطاقة أو من يحدّثها', none: 'لا بطاقة بهذا الاسم',
      more: (x) => { const main = rows.find(r => r.id === x)?.card.main; return `<div class="plc-f"><label for="pgv-role">دوره فيها</label><select id="pgv-role" data-card="${attr(x)}">
        <option value="main"${roleOf(x) === 'main' ? ' selected' : ''}>${main ? `يحدّثها، ويبقى ${esc(nm(main.name_ar))} مساعداً` : 'يحدّثها'}</option><option value="contributor"${roleOf(x) === 'contributor' ? ' selected' : ''}>يساعد فيها</option></select></div>`; } }),
    confirm: (x) => {
      const r = rows.find(y => y.id === x), role = roleOf(x);
      const { jobs } = personJobs(store.full, id, [{ card: r.card, was: r.was, role, keep: true }]);
      if (!jobs.length) { toastError(PEOPLE_MOVED); return false; }
      return setCardPeople(store, jobs, `${r.card.name}: ${role === 'main' ? 'يحدّثها' : 'يساعد فيها'} ${name}`, { after });
    } });
  document.querySelector('#modal-body [data-picker]').addEventListener('change', (e) => { if (e.target.id === 'pgv-role') chosen[e.target.dataset.card] = e.target.value; });
}
export function giveSeat(store, p, after) {
  const at = ({ c, seat }) => ({ id: S(c.id), name: nm(fixCouncilName(c.name_ar)), sub: [nm((store.orgs || []).find(o => S(o.id) === S(c.org_id))?.name_ar || ''), `المقعد ${seat.no} شاغر`].filter(Boolean).join(' · ') });
  personDialog(store, { title: `أعط ${nm(p.name_ar)} مقعداً`, confirmLabel: 'رشّحه', note: 'يُحفظ «مقترحاً»، وتثبّته من صفحة المجلس.',
    list: listOf(freeCouncils(store, p.id).map(at), { label: 'المجلس', title: 'مجالس فيها مقعد شاغر', ph: 'ابحث باسم المجلس أو الكيان', none: 'لا مجلس بهذا الاسم فيه مقعد شاغر' }),
    confirm: (x) => { const now = freeCouncils(store, p.id).find(y => S(y.c.id) === x); if (!now) { toastError(GONE); return false; } return assignSeat(store, now.c, now.seat.no, p.id, { after }); } });
}
export function giveWork(store, p, after) {
  const pf = (raw) => nm((store.full.portfolios || []).find(x => S(x.id) === S(resolveHome(raw, store.full).portfolioId))?.name_ar || '');
  const rows = freeWorks(store, p.id).map(({ t, raw }) => { const r = responsibleOf(store.full, raw); return { id: `${t}:${raw.id}`, name: nm(raw.name), sub: [WORK_KIND[t], pf(raw), r ? `مسؤوله الآن ${nm(r.name)}` : 'بلا مسؤول'].filter(Boolean).join(' · ') }; });
  personDialog(store, { title: `اجعل ${nm(p.name_ar)} مسؤولاً عن عمل`, confirmLabel: 'احفظ',
    list: listOf(rows, { label: 'العمل', title: 'الأعمال', ph: 'ابحث باسم العمل أو نوعه أو محفظته', none: 'لا عمل بهذا الاسم' }),
    confirm: async (x) => {
      const now = freeWorks(store, p.id).find(({ t, raw }) => `${t}:${raw.id}` === x);
      if (!now) { toastError(GONE); return false; }
      try {
        const undo = await setWorkPeople(store, now.t, now.raw, responsiblePatch(p, now.raw));
        if (undo) { offerUndo(`المسؤول عن ${nm(now.raw.name)}: ${nm(p.name_ar)}`, undo, after); after?.(); }
      } catch (e) { if (e?.code === 'PROPOSAL_SUBMITTED') throw e; toastFail('حفظ المسؤول', e); return false; }
    } });
}
