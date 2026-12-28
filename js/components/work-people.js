/**
 * components/work-people.js (v6_115): المسؤول والفريق والمجلس المتابع في ترويسة صفحة العمل، ونوافذها، ومشاركة المهام القائمة.
 * المسؤول واحد من الموارد، ولا يغيّر أي منها صلاحيات أحد. المجلس المتابع للمنتج والمبادرة وحدهما. «القيادة» قراءة.
 */
import { sharingOn, visibleTasksOn } from '../task-core.js';
import { responsibleOf, responsiblePatch, teamOf, ownerOptions, OLD } from '../responsible.js';
import { mayFollow, followCouncils, setFollow, shareTasks, setPeople } from '../follow-actions.js';
import { sharable } from '../council-follow-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { openForm } from './modal.js';
import { offerUndo } from './undo.js';
import { toastFail, toastError } from './toast.js';
import { taskLine } from '../task-lines.js';
import { fixCouncilName, nameText as nm } from '../terms.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const S = (v) => (v == null ? '' : String(v));
const TABLE = { product: 'products', initiative: 'initiatives', project: 'projects' };
/* المبادرة مؤنثة */
const WORD = { product: { the: 'المنتج', by: 'يتابعه', add: '＋ مجلس يتابعه' }, initiative: { the: 'المبادرة', by: 'يتابعها', add: '＋ مجلس يتابعها' } };
const personHref = (id) => `#resources?rt=ind&rid=${encodeURIComponent(id)}`;

/** شارات الترويسة. '' بلا v6_115 فتبقى شارة المسؤول كما كانت */
export function peopleChips(store, item, kind, { canEdit = false, finished = false, lead = false } = {}) {
  if (!sharingOn(store.full)) return '';
  const full = store.full, r = responsibleOf(full, item), team = teamOf(full, item), edit = canEdit && !lead;
  const btn = (text, label, a) => (edit ? ` <button type="button" class="wp-chipb" data-a="${a}" data-mut aria-label="${attr(label)}">${text}</button>` : '');
  const who = r ? `<span class="it-chip" data-responsible>👤 المسؤول: ${r.id ? `<a href="${attr(personHref(r.id))}">${esc(nm(r.name))}</a>` : esc(nm(r.name))}${btn(r.id ? 'غيّر' : 'اختره من الموارد', 'غيّر المسؤول والفريق', 'people')}</span>`
    : finished ? '' : `<span class="it-chip is-none" data-responsible>👤 بلا مسؤول${btn('اختر', 'اختر المسؤول والفريق', 'people')}</span>`;
  const names = team.slice(0, 2).map(p => `<a href="${attr(personHref(p.id))}">${esc(nm(p.name_ar))}</a>`).join('، ');
  const crew = team.length ? `<span class="it-chip" data-team>👥 الفريق: ${names}${team.length > 2 ? ` و${team.length - 2}` : ''}</span>` : '';
  const w = WORD[kind];
  if (!w) return who + crew;
  const may = mayFollow(store, TABLE[kind], item) && !lead, cid = item.follow_council_id, c = (full.councils || []).find(x => S(x.id) === S(cid) && !x.deleted_at);
  const follow = cid != null
    ? `<span class="it-chip" data-follow>🏛 ${w.by}: ${c ? `<a href="#council?id=${attr(encodeURIComponent(c.id))}&sec=tasks">${esc(nm(fixCouncilName(c.name_ar)))}</a>` : 'مجلس لا يظهر لك'}${may ? ` <button type="button" class="wp-chipb" data-a="follow" data-mut aria-label="غيّر المجلس المتابع">غيّر</button>` : ''}</span>`
    : may && !finished ? `<button type="button" class="it-chip is-none" data-a="follow" data-follow data-mut>${w.add}</button>` : '';
  return who + crew + follow;
}

export function openPeople(store, item, kind, { after } = {}) {
  const full = store.full, o = ownerOptions(full, item), team = teamOf(full, item).map(p => S(p.id)), people = o.options.filter(x => x.value && x.value !== OLD);
  openForm({ title: 'المسؤول والفريق', edit: true, intro: 'المسؤول واحد، والباقون فريق. لا يغيّر هذا صلاحيات أحد.',
    fields: [{ name: 'who', label: 'المسؤول', type: 'select', value: o.value, options: o.options }, { name: 'team', label: 'الفريق', type: 'checks', rows: true, value: team, options: people }],
    confirm: async (d) => {
      const person = d.who && d.who !== OLD ? full.individuals.find(p => S(p.id) === d.who) : null, ids = (d.team || []).map(S).filter(x => x !== S(person?.id));
      try {
        const undo = await setPeople(store, TABLE[kind], item, { ...(d.who === OLD ? {} : responsiblePatch(person)), team_ids: ids });
        if (undo) { offerUndo('حُفظ المسؤول والفريق', undo, after); after?.(); }
      } catch (e) { if (e?.code === 'PROPOSAL_SUBMITTED') return; toastFail('حفظ المسؤول', e); return false; }
    } });
}

export function openFollow(store, item, kind, { after } = {}) {
  const w = WORD[kind], cs = followCouncils(store), now = item.follow_council_id == null ? '' : S(item.follow_council_id);
  const home = S(resolveHome(item, store.full).councilId), first = now || (cs.some(c => S(c.id) === home) ? home : S(cs[0]?.id));
  openForm({ title: `المجلس المتابع ل${w.the.replace(/^ا/, '')}`, edit: !!now,   /* أول اختيار يُحفظ ولو لم يغيّر المقترح */
    intro: `تنتقل معه المهام التي اختار كتّابها أن تتبع مجلس ${w.the}. المهام الخاصة تبقى خاصة.`,
    fields: [{ name: 'council', label: 'المجلس', type: 'select', value: first, options: [...(now ? [{ value: '', label: `لا مجلس ${w.by}` }] : []), ...cs.map(c => ({ value: S(c.id), label: nm(fixCouncilName(c.name_ar)) }))] }],
    confirm: async (d) => {
      if (S(d.council) === now) return;
      try {
        const undo = await setFollow(store, [{ table: TABLE[kind], raw: item }], d.council || null);
        if (undo) { offerUndo(d.council ? 'حُفظ المجلس المتابع' : `لم يعد مجلس ${w.by}`, undo, after); after?.(); }
      } catch (e) { toastFail('حفظ المجلس المتابع', e); return false; }
    } });
  const sel = document.querySelector('#modal-body [data-name="council"]'), note = document.createElement('p');
  note.className = 'wp-foot'; note.setAttribute('role', 'status');
  sel.closest('.field').append(note);
  const say = () => { note.textContent = sel.value ? '' : 'تصير هذه المهام خاصة بكتّابها. وتعود إن عاد المجلس نفسه.'; };
  sel.addEventListener('change', say); say();
}

/* «شارك مهامك القائمة هنا (N)…»: كلها غير محددة، ثم «شارك المحدد» */
export const sharableOn = (store, item) => (sharingOn(store.full) && item.follow_council_id != null ? sharable(visibleTasksOn(store.full, item.id, store.myUserId), store.myUserId) : []);
export function openShareTasks(store, tasks, choice, { council, after } = {}) {
  openForm({ title: 'شارك مهامك القائمة', confirmLabel: 'شارك المحدد', intro: `اختر ما يراه «${esc(council)}». ما لا تختاره يبقى كما هو.`,
    fields: [{ name: 'ids', label: 'المهام', type: 'checks', rows: true, value: [], options: tasks.map(t => ({ value: S(t.id), label: `${t.title || 'بلا عنوان'} · ${taskLine(store.full, t).when}` })) }],
    confirm: async (d) => {
      const picked = tasks.filter(t => (d.ids || []).includes(S(t.id)));
      if (!picked.length) { toastError('حدّد مهمة واحدة على الأقل'); return false; }
      try {
        const undo = await shareTasks(store, picked, choice);
        if (undo) offerUndo(`شُوركت ${count(picked.length, 'task')} مع «${council}»`, undo, after);
        after?.();
      } catch (e) { toastFail('مشاركة المهام', e); after?.(); return false; }
    } });
}
