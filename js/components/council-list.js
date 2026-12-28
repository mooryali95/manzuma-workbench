/**
 * components/council-list.js («كل المجالس» وتبويب المجالس في صفحة الكيان)
 * بطاقات المجالس (council-card.js) مجمّعة بالنوع في القمة (تأسيسي، تنفيذي، أمناء، أخرى) أو قائمة واحدة داخل الكيان،
 * الأقل اكتمالاً أولاً، ومعها مصفوفة المتطلبات (cv=reqs) وفلترة الحالة والبحث (fs_cs، fq) والمؤرشف.
 *   councilListHtml(store, { orgId, params, access, lead, by, board }) ثم bindCouncilList(root, store, router, { again, writeParams }).
 *   board: سياق الرسمة (boardContext) إن حُسب للصفحة؛ writeParams(patch): كتابة معاملات المصفوفة في رابط الصفحة المضيفة.
 */
import { nameText as nm } from '../terms.js';
import { boardContext, contextCards } from './board-context.js';
import { councilCardHtml, groupSummaryHtml } from './council-card.js';
import { renderFilterPanel } from './filter-panel.js';
import { openObjectSheet } from './object-sheet.js';
import { CARD_STATUS, councilHref, groupSummary } from '../council-card-model.js';
import { canEditSeats } from '../seats-actions.js';
import { requestCardCompletion, scheduleMeeting, canActOn, writtenByOthers } from '../council-card-actions.js';
import { worksPerCouncil } from '../entities-board-model.js';
import { getFilter, syncFilter, saveFilter, parseHash } from '../filter-model.js';
import { ownStatus, STATUS_LABEL } from '../lifecycle-model.js';
import { taggedCouncils } from '../context-model.js';
import { seatsOn } from '../seats-model.js';
import { reqsOn } from '../reqs-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { councilForm } from '../views/councils.js';
import { renderMatrix } from '../views/reqs.js';
import { syncReqs } from '../reqs-actions.js';

const S = (v) => (v == null ? '' : String(v));
const filter = getFilter('councils');
let last = null;   /* نموذج آخر رسمة، يقرؤه الربط بعدها مباشرة */

/* «محافظ 2 · أعمال 5 · متأخر 1»: عدّاد الحكم الواحد بموطن العمل، والسطر رابط إلى أعمال المجلس */
function worksLine(B, counts, c, href) {
  if (!B.seePf) return '';
  const inTag = taggedCouncils(), id = S(c.id);
  if (inTag && !inTag.has(id)) return '<p class="cc-works muted" data-cc-works="out">خارج الفلتر</p>';
  const x = counts.get(id) || { works: 0, late: 0 }, pfs = B.ctx.portfolios.filter(p => p.councilId === id).length;
  return `<a class="cc-works tnum" href="${attr(href)}" data-cc-works="${x.works}" data-late="${x.late}">محافظ ${pfs} · أعمال ${x.works}${x.late ? ` · <b class="cc-late">متأخر ${x.late}</b>` : ''}</a>`;
}
const linkedHtml = (n) => n ? `<p class="cn-desc" data-linked-n="${n}" title="أعمال موطنها في مكان آخر وتعمل لهذا المجلس">🔗 ${n} ${n === 1 ? 'عمل مرتبط' : 'أعمال مرتبطة'} من خارجه</p>` : '';

/* v6.64: المجالس المؤرشفة تُستعاد أو تُحذف من ورقة إجراءاتها */
function archivedHtml(store, orgId) {
  const list = (store.allCouncils || []).filter(c => ownStatus(c) === 'archived' && (!orgId || S(c.org_id) === S(orgId)));
  if (!list.length) return '';
  const can = store.canWrite && store.councilsEnabled;
  return `<details class="cn-more cn-archived" data-archived-councils><summary>المجالس المؤرشفة <i class="hub-n tnum">${list.length}</i></summary>
      <ul class="cn-arch-list">${list.map(c => `<li class="cn-arch-row">
        <span>${esc(c.icon || '🏛')} ${esc(nm(c.name_ar || c.id))} <span class="badge-archived">مؤرشف</span></span>
        ${can ? `<button class="btn-icon sm" type="button" data-sheet="${attr(c.id)}" aria-haspopup="menu" aria-label="إدارة «${attr(nm(c.name_ar))}»" title="إدارة…">⚙</button>` : ''}
      </li>`).join('')}</ul></details>`;
}

export function councilListHtml(store, { orgId = null, params = {}, access, lead = false, by = 'type', board = null } = {}) {
  const B = board || boardContext(store, { level: { orgId, brandId: null }, ...(access ? { access } : {}) });
  syncFilter('councils');
  const reqsView = params.cv === 'reqs' && reqsOn(store);
  const cm = contextCards(store, B, { q: filter.q, status: filter.sets.cs || [] });
  const canAdd = !lead && B.isOwner && store.canWrite && store.councilsEnabled;
  last = { B, cm, lead, params, orgId, reqsView };

  const view = parseHash(location.hash).view || 'councils';
  const tab = (cv, label) => { const p = { ...params }; for (const k of ['cv', 'ql', 'qk', 'qs', 'qo']) if (cv !== params.cv) delete p[k]; if (cv) p.cv = cv; else delete p.cv;
    const on = reqsView === !!cv; return `<a class="db-sort-btn${on ? ' on' : ''}" data-cv="${cv || 'cards'}" href="${attr('#' + view + '?' + new URLSearchParams(p))}"${on ? ' aria-current="true"' : ''}>${label}</a>`; };
  const tools = `<div class="cc-bar-tools">
      ${reqsOn(store) ? `<div class="db-sort" role="group" aria-label="العرض">${tab('', 'البطاقات')}${tab('reqs', 'المتطلبات')}</div>` : '<span></span>'}
      <div class="cl-links">
        ${lead ? '' : '<a class="btn sm ghost" href="#resources?rt=ind" data-people-link>الأفراد</a>'}
        ${reqsOn(store) && !reqsView ? '<a class="btn sm ghost" href="#reqs?tpl=1" data-tpl>قوالب المتطلبات</a>' : ''}
        ${canAdd ? '<button class="btn sm primary" type="button" id="cn-add">＋ مجلس</button>' : ''}
      </div></div>`;
  const setup = (!store.councilsEnabled ? '<p class="cn-note">لإضافة مجالس جديدة طبّق ترحيل قاعدة البيانات <code>supabase/migrations/v6_1_councils.sql</code> مرة واحدة.</p>' : '')
    + (params.cv === 'reqs' && !reqsOn(store) ? '<div class="tk-setup">لتفعيل المتطلبات طبّق ترحيل <code>v6_102_council_reqs.sql</code> ثم أعد التحميل.</div>' : '')
    + (B.isOwner && !seatsOn(store) ? '<div class="tk-setup">لتفعيل المقاعد طبّق ترحيل <code>v6_100_council_seats.sql</code> ثم أعد التحميل.</div>' : '');
  if (reqsView) return `<section class="cl" data-council-list="reqs">${tools}${setup}<div data-cl-matrix></div></section>`;

  const counts = B.seePf ? worksPerCouncil(B.ctx) : new Map();
  const card = (cc) => {
    const c = cc.council, can = !lead && canActOn(store, c), manage = !lead && canEditSeats(store, c) && !c._virtual && store.canWrite && store.councilsEnabled;
    return councilCardHtml(cc, { can, by: can ? writtenByOthers(store, cc) : {}, color: c.color || '',
      extra: worksLine(B, counts, c, cc.hrefs.works) + linkedHtml(B.linkedBy.get(cc.id))
        + (ownStatus(c) === 'paused' ? `<p class="cn-desc"><span class="badge-paused">${STATUS_LABEL.paused}</span></p>` : ''),
      tools: (lead || c._virtual ? '' : `<button class="btn-icon sm" type="button" data-cx-tag="${attr('c:' + cc.id)}" aria-label="صفِّ بـ«${attr(cc.name)}»" title="صفِّ بهذا المجلس">⌖</button>`) + (manage ? `<button class="btn-icon sm" type="button" data-edit="${attr(cc.id)}" aria-label="تعديل «${attr(cc.name)}»" title="تعديل">✎</button>
        <button class="btn-icon sm" type="button" data-sheet="${attr(cc.id)}" aria-haspopup="menu" aria-label="إدارة «${attr(cc.name)}»" title="إدارة…">⚙</button>` : '') });
  };
  const flat = (cards) => `${cards.length > 1 ? groupSummaryHtml(groupSummary(cards)) : ''}<div class="cn-grid">${cards.map(card).join('')}</div>`;
  const body = !cm.total ? `<p class="cn-empty idle" data-cl-empty>لا مجالس بعد.</p>`
    : !cm.cards.length ? '<p class="cn-empty idle" data-cl-empty>لا مجالس تطابق الفلاتر.</p>'
    : by === 'flat' ? flat(cm.groups.flatMap(g => g.cards))
    : cm.groups.map(g => `<section class="cc-group" data-cc-group="${attr(g.key)}" aria-labelledby="ccg-${attr(g.key)}">
        <h3 class="cc-group-h" id="ccg-${attr(g.key)}">${esc(nm(g.name))}</h3>${groupSummaryHtml(g.summary)}
        <div class="cn-grid">${g.cards.map(card).join('')}</div></section>`).join('');
  return `<section class="cl" data-council-list="cards">${tools}${setup}
    ${cm.total > 1 || filter.q || filter.sets.cs?.length ? '<div id="cn-filters"></div>' : ''}${body}
    ${lead ? '' : archivedHtml(store, orgId)}</section>`;
}

export function bindCouncilList(root, store, router, { again = () => router.refresh(), writeParams } = {}) {
  if (!last) return;
  const { B, cm, lead, params, orgId, reqsView } = last;
  if (!lead && reqsOn(store)) syncReqs(store, B.councils);   /* اكتمال المهمة المسندة ← «منجز» محفوظاً (هادئ) */
  const host = root.querySelector('[data-cl-matrix]');
  if (reqsView && host) renderMatrix(host, store, router, params, B.councils, { embedded: true, oneOrg: !!orgId, lead, lensDefault: 'kind', again, ...(writeParams ? { writeParams } : {}) });

  const fh = root.querySelector('#cn-filters');
  if (fh) renderFilterPanel(fh, { id: 'councils', state: filter,
    search: { placeholder: 'ابحث باسم المجلس أو كيانه أو نوعه…' }, flags: [],
    groups: [{ key: 'cs', label: 'الحالة', options: Object.values(CARD_STATUS).map(st => ({ value: st.key, label: st.ar, count: cm.counts[st.key] }))
      .filter(o => o.count || (filter.sets.cs || []).includes(o.value)) }],
    onChange: (st) => { saveFilter('councils', st); again(); }
  }).setCount(cm.cards.length, cm.total, 'council');

  const cardOf = new Map(cm.all.map(c => [c.id, c]));
  const on = (sel, fn) => root.querySelectorAll(sel).forEach(el => el.addEventListener('click', (e) => { e.stopPropagation(); fn(el); }));
  root.querySelectorAll('[data-enter]').forEach(el => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-enter]') !== el || e.target.closest('[data-edit],[data-sheet],[data-cc-request],[data-cc-schedule],[data-meeting],[data-cx-tag],a')) return;
    location.hash = cardOf.get(el.dataset.enter)?.hrefs.open || councilHref(el.dataset.enter);
  }));
  on('[data-meeting]', el => router.navigate('meeting', { c: el.dataset.meeting }));
  on('[data-cc-request]', el => { const c = cardOf.get(el.dataset.ccRequest); if (c) requestCardCompletion(store, c, { after: again }); });
  on('[data-cc-schedule]', el => { const c = cardOf.get(el.dataset.ccSchedule); if (c) scheduleMeeting(store, c, { after: again }); });
  on('.cl [data-edit]', el => { const c = B.councils.find(x => S(x.id) === el.dataset.edit); if (c) councilForm(store, router, c); });
  /* v6.62: ⚙ المجلس يفتح ورقة الإجراءات (الحذف للمالك عبر أثر الإجراء) */
  on('.cl [data-sheet]', el => openObjectSheet({ store, router, kind: 'council', id: el.dataset.sheet, anchor: el, onDone: () => router.refresh() }));
  on('#cn-add', () => councilForm(store, router, null, orgId || undefined));
}
