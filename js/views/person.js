/**
 * views/person.js (v6_115): صفحة الفرد (#resources?rt=ind&rid=ID&tab=works|data)
 *   الاجتماعات (tab=meetings، v6_116) ← للمالك وحده: components/person-names.js
 *   نظرة ← مجالسه ومهامه وما هو مسؤول عنه · المهام والأعمال ← كلها بحسب العمل · البيانات والسجل ← للمالك ومحرري الموارد وصاحبها
 * النموذج في person-model.js، والإنجاز في task-done.js، والأفعال المشتركة مع الجهات في views/resources.js.
 * «القيادة» قراءة: لا خانات ولا أزرار كتابة.
 */
import { personPage, affiliationLines, tabsFor, tabOf, isOwner, isSelf, maySeeData, WORK_KIND } from '../person-model.js';
import { namesPhase } from '../person-names-actions.js';
import { meetingsOf, meetingsHtml, bindMeetings, phaseHtml, bindRetry, NAMES_HREF } from '../components/person-names.js';
import { canEditResources } from '../resources-actions.js';
import { linkPerson, unlinkPerson } from '../person-actions.js';
import { dupsOf, listOf, affLabel } from '../resources-model.js';
import { membershipPanel } from '../components/resource-memberships.js';
import { mayFinish, isWriter } from '../task-core.js';
import { isPrivate, fromText, personName } from '../task-share.js';
import { openTaskForm } from '../components/task-form.js';
import { finishWithToast, reopenWithToast, tooSoon, oneKey, focusBack } from '../components/task-done.js';
import { editInOpsHtml, FINISH_IN_OPS, isLeadView, revealTab } from '../components/hub-tabs.js';
import { SEAT_STATES } from '../seats-model.js';
import { verdictOf, HEALTH_LABEL, isDone } from '../health-model.js';
import { resolveHome } from '../hierarchy-model.js';
import { ROLE_INFO as ROLES } from '../access-model.js';
import { openForm, confirm as confirmDlg } from '../components/modal.js';
import { toastError, friendlyError } from '../components/toast.js';
import { openPersonForm } from '../components/person-form.js';
import { giveCard, giveSeat, giveWork, freeCards, freeCouncils, freeWorks } from '../components/person-give.js';
import { membership } from '../governance-model.js';
import { bindPersonCards, personCardsHtml } from '../components/person-cards.js';
import { focusKey, uniqueEl } from '../auto-refresh.js';
import { nameText as nm } from '../terms.js';
import { dualDate } from '../dates.js';
import { count } from '../ar.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';

const lock = '<span class="wp-lock" role="img" aria-label="لك وحدك" title="لك وحدك">🔒</span>';
const mem = { id: null, contact: undefined, users: null, done: false, tab: null, links: false };   /* ما قُرئ وما فُتح يبقى بعد إعادة الرسم، ويُنسى مع فرد آخر */

/** renderPerson(root, store, router, rec, ctx) — ctx من resources.js: { hrefOf, ids, orgId, outside, bindActions, index } */
export function renderPerson(root, store, router, rec, ctx) {
  const full = store.full, id = String(rec.id), lead = isLeadView(), draw = () => ctx.redraw();
  if (mem.id !== id) Object.assign(mem, { id, contact: undefined, users: null, done: false, links: false });
  const m = personPage(store, rec, ctx), waits = ctx.tab === 'meetings' && isOwner(store) && ['loading', 'error', 'offline'].includes(namesPhase(store)), tab = waits ? 'meetings' : tabOf(store, id, ctx.tab), href = (patch) => ctx.hrefOf({ rt: 'ind', rid: id, ...patch });
  const dups = dupsOf(listOf(full, 'ind'), rec), can = canEditResources(store) && !lead;
  const tabs = tabsFor(store, id), meets = tabs.some(t => t.key === 'meetings') ? meetingsOf(store, id) : [];
  const mayDo = [...m.open].some(l => mayFinish(store, l.task));
  const focused = root.contains(document.activeElement) ? focusKey(document.activeElement) : null;

  root.innerHTML = `
    <nav class="rs-crumbs psn-crumbs" aria-label="المسار"><a href="${attr(ctx.hrefOf({}))}">الموارد</a> <span aria-hidden="true">›</span> <a href="${attr(ctx.hrefOf({ rt: 'ind' }))}">الأفراد</a> <span aria-hidden="true">›</span> <span aria-current="page">${esc(nm(rec.name_ar || ''))}</span></nav>
    ${ctx.outside ? `<p class="psn-note" data-outside role="status">هذا الفرد خارج «${esc(ctx.outside)}».</p>` : ''}
    <header class="it-hero psn-hero" data-rid="${attr(id)}">
      <span class="psn-face" aria-hidden="true">${esc(m.initials)}</span>
      <div class="it-hero-main">
        <h1 class="it-title">${esc(nm(rec.name_ar || ''))}</h1>
        ${m.role || m.entity ? `<p class="it-sub">${[m.role && esc(m.role), m.entity && `عن <a href="${attr(ctx.hrefOf({ rt: 'ent', rid: m.entity.id }))}">${esc(m.entity.name)}</a>`].filter(Boolean).join(' · ')}</p>` : ''}
        ${m.chips.length ? `<div class="it-chips">${m.chips.map(c => `<span class="it-chip" data-chip="${c.key}">${esc(c.text)}</span>`).join('')}</div>` : ''}
      </div>
      ${can ? '<button type="button" class="btn psn-assign psn-edit" data-person-edit data-mut><span aria-hidden="true">✎</span> عدّل بياناته</button>' : ''}
      ${store.tasksEnabled && !lead ? '<button type="button" class="btn primary psn-assign" data-assign-person data-mut><span aria-hidden="true">+</span> أسند مهمة</button>' : ''}
      ${editInOpsHtml(can || canEditResources(store) || mayDo, 'btn psn-assign', canEditResources(store) ? undefined : FINISH_IN_OPS)}
    </header>
    ${dups.length ? `<div class="psn-dup"><p class="rs-id">المعرّف · <bdi dir="ltr">${esc(id)}</bdi></p><p class="rs-dup" data-dup>⚠ اسم مشابه · ${dups.map(d => `<a href="${attr(ctx.hrefOf({ rt: 'ind', rid: d.id }))}">${esc(nm(d.name_ar))} · <bdi dir="ltr">${esc(d.id)}</bdi></a>`).join('، ')}</p></div>` : ''}
    ${m.attention ? `<p class="psn-attn" data-attention><span aria-hidden="true">🔴</span> ${esc(m.attention)}</p>` : ''}
    <nav class="it-tabs" aria-label="صفحة الفرد">${tabs.map(t => `<a class="it-tab${t.key === tab ? ' on' : ''}" data-tab="${t.key}" href="${attr(href(t.key === 'overview' ? {} : { tab: t.key }))}"${t.key === tab ? ' aria-current="page"' : ''}>${t.label}${t.key === 'meetings' && meets.length ? ` <span class="tnum">${meets.length}</span>` : ''}</a>`).join('')}</nav>
    <div class="psn-body" data-panel="${tab}">${tab === 'works' ? worksHtml(store, m, lead) : tab === 'data' ? dataHtml(store, rec, ctx, { can, lead }) : waits ? phaseHtml(store) : tab === 'meetings' ? meetingsHtml(store, meets, { lead }) : overviewHtml(store, m, { lead, id, href, rec, ctx, can })}</div>`;

  revealTab(root);
  const edit = (focus) => openPersonForm(store, rec, { focus, after: (c) => { if (c !== undefined && mem.id === id) mem.contact = c; draw(); } });
  root.querySelectorAll('[data-person-edit]').forEach(b => b.addEventListener('click', () => edit(b.dataset.personEdit || 'name_ar')));
  for (const [k, fn] of Object.entries({ card: giveCard, seat: giveSeat, work: giveWork })) root.querySelector(`[data-give="${k}"]`)?.addEventListener('click', () => fn(store, rec, draw));
  root.querySelector('[data-give="task"]')?.addEventListener('click', () => root.querySelector('[data-assign-person]')?.click());
  if (tab === 'overview' && !lead) readContact(root, store, rec, edit);
  root.querySelector('[data-assign-person]')?.addEventListener('click', () => openTaskForm(store, { title: `أسند مهمة إلى ${rec.name_ar}`, person: rec, after: draw }));
  oneKey(store, root.querySelectorAll('[data-pt]'));
  root.querySelectorAll('[data-pt]').forEach(b => b.addEventListener('change', async () => {
    if (tooSoon(store, b)) return;
    const back = focusBack('data-pt', b.dataset.pt, '[data-card="tasks"] h2'), after = () => { draw(); back(); };
    await (b.checked ? finishWithToast(store, b.dataset.pt, after) : reopenWithToast(store, b.dataset.pt, after));
  }));
  /* التبويب المختار بلوحة المفاتيح يبقى في التركيز بعد أن تُعاد الصفحة */
  root.querySelectorAll('.it-tab').forEach(a => a.addEventListener('click', (e) => { mem.tab = e.detail === 0 ? a.dataset.tab : null; }));
  if (mem.tab === tab && document.activeElement === document.body) root.querySelector('.it-tab.on')?.focus({ preventScroll: true });
  mem.tab = null;
  root.querySelector('[data-psn-done]')?.addEventListener('toggle', (e) => { mem.done = e.target.open; });
  if (tab === 'meetings') { bindMeetings(root, store, rec, meets, draw); bindRetry(root, store, draw); }
  if (tab === 'overview') { bindPersonCards(root, store, rec, { read: mem.links, redraw: () => { if (mem.id === id && root.isConnected && root.querySelector('[data-card="cards"]')) draw(); } }); mem.links = true; }   /* v6_118 */
  if (tab === 'data') bindData(root, store, rec, ctx, { can, lead, draw, edit });
  if (focused) uniqueEl(root, focused)?.focus({ preventScroll: true });
}

/* ─── المهام ─── */
function rowHtml(store, l, { lead, place = true }) {
  const t = l.task, tick = !lead && mayFinish(store, t), mine = isWriter(t, store.myUserId), from = fromText(store.full, t, store.myUserId);
  const small = [l.when, place && l.place.name, !mine && from, l.byName && 'تطابق اسم قديم'].filter(Boolean).join(' · ');
  return `<li class="wp-row" data-task="${attr(l.id)}"${l.late ? ' data-late' : ''}>${tick ? `<label class="wp-tick"><input type="checkbox" data-pt="${attr(l.id)}"${t.done ? ' checked' : ''} aria-label="${attr(`${t.done ? 'أعد فتح' : 'أنجزت'}: مهمة «${t.title || ''}»`)}"></label>` : ''}
    <span class="wp-main"><span class="wp-name">${esc(t.title || 'بلا عنوان')}${mine && isPrivate(store.full, t) ? ' ' + lock : ''}</span><small>${esc(small)}</small>${l.date ? `<small class="psn-date">${esc(l.date)}</small>` : ''}</span></li>`;
}
const onlyMine = (store, id) => (isSelf(store, id) ? '' : '<p class="wp-foot">تظهر لك المهام التي يحق لك رؤيتها فقط.</p>');
/* داخل كيان: ما بلا ربط لا يُعدّ، ورابطه يفتح الصفحة نفسها بكل المجالس */
const looseHtml = (m) => (m.loose ? `<p class="wp-foot" data-loose>${m.open.length ? 'و' : ''}${count(m.loose, 'task')} بلا ربط، لا تُعدّ هنا. <a href="${attr(`#resources?rt=ind&rid=${encodeURIComponent(mem.id)}&tab=works&f_o=&f_c=&f_b=`)}">${m.loose === 2 ? 'اعرضهما' : 'اعرضها'}</a></p>` : '');
/* v6_116: مهام اجتماعات باسم مطابق تنتظر تأكيد المالك: لا تُعدّ ولا تُسرد */
const unsureHtml = (m) => (m.unconfirmed ? `<p class="wp-foot" data-unconfirmed>${m.unconfirmed === 1 ? 'مهمة من اجتماع باسم مطابق، لم تؤكدها.' : m.unconfirmed === 2 ? 'مهمتان من اجتماعات باسم مطابق، لم تؤكدهما.' : `${count(m.unconfirmed, 'task')} من اجتماعات باسم مطابق، لم تؤكدها.`} <a href="${NAMES_HREF}">${m.unconfirmed === 2 ? 'راجعهما' : 'راجعها'}</a></p>` : '');
const noTasks = (m) => (m.ambiguous || m.loose || m.unconfirmed ? '' : none('لا مهام ظاهرة لك.'));
const ambiguous = '<p class="wp-foot" data-ambiguous>يوجد أكثر من مورد بهذا الاسم. استُبعدت المهام المرتبطة من الإجمالي حتى التحقق من صاحبها.</p>';
const card = (key, title, side, body) => `<section class="wp-card psn-card" data-card="${key}"><div class="wp-head"><h2 class="it-h3">${title}</h2>${side || ''}</div>${body}</section>`;
const none = (t) => `<p class="wp-none">${t}</p>`;

/* خانة فارغة تعرض فعلها */
const empty = (text, give, label, on) => `<div class="psn-empty"><p>${text}</p>${on ? `<button type="button" class="btn" data-give="${give}" data-mut>${label}</button>` : ''}</div>`;
/* «بياناته» في «نظرة»: ما كُتب، وما ينقص بزر يفتح النموذج على حقله */
function aboutHtml(store, rec, ctx, { can, lead }) {
  if (!maySeeData(store, String(rec.id))) return '';
  const full = store.full, own = isOwner(store), add = (k, t, on = can) => (on ? `<button type="button" class="psn-add" data-person-edit="${k}" data-mut>＋ ${t}</button>` : '<span class="it-muted">—</span>');
  const ent = rec.entity_id ? (full.entities || []).find(e => String(e.id) === String(rec.entity_id) && !e.deleted_at) : null, row = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
  const orgs = (store.orgs || []).map(o => ({ o, m: membership(full, rec.id, o.id) })).filter(x => x.m), first = `aff:${ctx.orgId || store.orgs?.[0]?.id}`, mayAff = can && own;
  const aff = orgs.length ? `<ul class="psn-orgs">${orgs.map(({ o, m }) => `<li><b>${esc(nm(o.name_ar))}</b> <span class="rs-aff" data-aff="${attr(m.affiliation)}">${affLabel(m.affiliation)}</span></li>`).join('')}</ul>`
    : `<span class="psn-warn">${rec.affiliation === 'internal' ? 'داخلي، ولم يُحدَّد كيانه' : 'لم يُحدَّد'}</span> ${mayAff ? add(first, 'حدّد كيانه') : ''}`;
  return `<section class="wp-card psn-card" data-card="about"><div class="wp-head"><h2 class="it-h3">بياناته</h2>${can ? '<button type="button" class="psn-add" data-person-edit="name_ar" data-mut>عدّل</button>' : ''}</div>
    <dl class="psn-dl">${row('المسمى', rec.job_title ? esc(rec.job_title) : add('job_title', 'اكتب مسماه'))}${row('القطاع', rec.sector ? esc(rec.sector) : add('sector', 'اختر قطاعه'))}
      ${row('يمثل', ent ? `<a href="${attr(ctx.hrefOf({ rt: 'ent', rid: ent.id }))}">${esc(nm(ent.name_ar))}</a>` : add('entity_id', 'اختر جهته'))}${full.features?.governance ? row('الانتماء', aff) : ''}</dl>
    ${!lead && (own || isSelf(store, String(rec.id))) ? `<div data-about-contact>${aboutContact(mem.contact, own && can)}</div>` : ''}
    <dl class="psn-dl psn-notes">${row('ملاحظات', rec.notes ? `<span class="psn-pre">${esc(rec.notes)}</span>` : add('notes', 'اكتب ملاحظة'))}</dl></section>`;
}
function aboutContact(c, edit) {
  const row = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`, add = (k, t) => (edit ? `<button type="button" class="psn-add" data-person-edit="${k}" data-mut>＋ ${t}</button>` : '<span class="it-muted">—</span>');
  if (c === undefined) return `<dl class="psn-dl">${row('الهاتف', '<span class="it-muted">تُقرأ…</span>')}${row('البريد', '<span class="it-muted">تُقرأ…</span>')}</dl>`;
  if (c.error) return `<p class="wp-foot">تعذّرت قراءة بيانات التواصل.</p>`;
  return `<dl class="psn-dl">${row('الهاتف', c.phone ? `<a href="tel:${attr(String(c.phone).replace(/[^\d+]/g, ''))}"><bdi dir="ltr">${esc(c.phone)}</bdi></a>` : add('phone', 'اكتب هاتفه'))}${row('البريد', c.email ? `<a href="mailto:${attr(c.email)}"><bdi dir="ltr">${esc(c.email)}</bdi></a>` : add('email', 'اكتب بريده'))}</dl>`;
}
function readContact(root, store, rec, edit) {
  const id = String(rec.id), own = isOwner(store);
  if (!(own || isSelf(store, id)) || (mem.contact !== undefined && !mem.contact?.error)) return;
  Promise.resolve().then(() => store.adapter.personContact(id)).then(c => c || {}, e => ({ error: friendlyError(e?.message || String(e)) })).then(c => {
    if (mem.id !== id) return; mem.contact = c;
    const el = root.querySelector('[data-about-contact]'); if (!el?.isConnected) return;
    el.innerHTML = aboutContact(c, own && canEditResources(store) && !isLeadView());
    el.querySelectorAll('[data-person-edit]').forEach(b => b.addEventListener('click', () => edit(b.dataset.personEdit)));
  });
}
function overviewHtml(store, m, { lead, id, href, rec, ctx, can }) {
  const cards = personCardsHtml(store, rec, { lead, ids: ctx.ids || [] }) || (store.full.features?.cards && isOwner(store) ? card('cards', 'بطاقاته', '', empty('لا يحدّث بطاقة بعد.', 'card', 'أضفه إلى بطاقة', can && freeCards(store, id).length)) : '');
  const seats = m.seats.length ? `<ul class="wp-list">${m.seats.map(s => `<li class="wp-row" data-seat><span class="wp-main"><span class="wp-name"><a href="#council?id=${encodeURIComponent(s.council_id)}&sec=seats">${esc(s.councilName)}</a></span>
      <small>${esc([s.org, `المقعد ${s.seat_no}`, s.title || 'عضو'].filter(Boolean).join(' · '))}</small></span><span class="psn-pill" data-state="${attr(s.status)}">${s.status === 'confirmed' ? '✓ ' : ''}${esc(SEAT_STATES[s.status]?.ar || s.status)}</span></li>`).join('')}</ul>` : empty('لا مقعد بعد.', 'seat', 'أعطه مقعداً', can && freeCouncils(store, id).length);
  const all = m.open.length + m.done.length, side = all ? `<a class="psn-all" href="${attr(href({ tab: 'works' }))}">${m.open.length ? `<span class="tnum">${m.open.length}</span> مفتوحة · ` : ''}كلها</a>` : '';
  const tasks = (m.open.length ? `<ul class="wp-list">${m.open.slice(0, 4).map(l => rowHtml(store, l, { lead })).join('')}</ul>` : m.ambiguous || m.loose || m.unconfirmed ? '' : empty('لا مهام ظاهرة لك.', 'task', 'أسند مهمة', can && !lead)) + (m.ambiguous ? ambiguous : '') + looseHtml(m) + unsureHtml(m) + onlyMine(store, id);
  return `<div class="psn-cols"><div class="psn-main">${cards}${store.tasksEnabled ? card('tasks', 'المهام', side, tasks) : ''}${card('responsible', 'المسؤولية', m.responsible.length ? `<span class="psn-all">${esc(count(m.responsible.length, 'work'))}</span>` : '', m.responsible.length ? worksList(store, m.responsible, '') : empty('لا مسؤولية عن عمل بعد.', 'work', 'اجعله مسؤولاً عن عمل', can && freeWorks(store, id).length))}</div>
    <div class="psn-side">${aboutHtml(store, rec, ctx, { can, lead })}${card('seats', 'المجالس', '', seats)}</div></div>`;
}
function worksList(store, works, empty) {
  if (!works.length) return none(empty);
  return `<ul class="wp-list">${works.map(({ tb, raw }) => {
    const v = isDone(raw) ? 'done' : verdictOf(store, raw), pf = (store.full.portfolios || []).find(p => String(p.id) === String(resolveHome(raw, store.full).portfolioId) && !p.deleted_at);
    return `<li class="wp-row" data-work="${attr(raw.id)}"><span class="wp-main"><span class="wp-name"><a href="#item?id=${attr(encodeURIComponent(raw.id))}">${esc(nm(raw.name || 'بلا اسم'))}</a></span><small>${esc([WORK_KIND[tb], pf && nm(pf.name_ar || pf.name)].filter(Boolean).join(' · '))}</small></span>
      <span class="psn-pill" data-v="${attr(v)}">${v === 'done' ? 'منجز' : esc(HEALTH_LABEL[v] || HEALTH_LABEL.noplan)}</span></li>`;
  }).join('')}</ul>`;
}
function worksHtml(store, m, lead) {
  const groups = m.groups.map(g => `<div class="psn-group"><h3 class="wp-group">${g.place.href ? `<a href="${attr(g.place.href)}">${esc(g.place.name)}</a>` : esc(g.place.name)} <span class="tnum">· ${g.rows.length}</span></h3><ul class="wp-list">${g.rows.map(l => rowHtml(store, l, { lead, place: false })).join('')}</ul></div>`).join('');
  const done = m.done.length ? `<details class="wp-fold" data-psn-done${mem.done ? ' open' : ''}><summary>المنجزة (${m.done.length})</summary><ul class="wp-list">${m.done.slice(0, 50).map(l => rowHtml(store, l, { lead })).join('')}</ul></details>` : '';
  return `${store.tasksEnabled ? card('tasks', 'المهام المفتوحة', '', (groups || noTasks(m)) + (m.ambiguous ? ambiguous : '') + looseHtml(m) + unsureHtml(m) + done + onlyMine(store, mem.id)) : ''}
    <div class="psn-grid">${card('responsible', 'المسؤولية', '', worksList(store, m.responsible, 'لا مسؤولية عن عمل بعد.'))}
    ${m.team.length ? card('team', 'في الفريق', '', worksList(store, m.team, '')) : ''}
    ${m.formations.length ? card('formations', 'التشكيلات', '', `<ul class="wp-list">${m.formations.map(x => `<li class="wp-row"><span class="wp-main"><span class="wp-name">${esc(nm(x.formation.name_ar || x.formation.name || ''))}</span>${x.council ? `<small>${esc(nm(x.council.name_ar || ''))}</small>` : ''}</span></li>`).join('')}</ul>`) : ''}</div>`;
}

/* ─── «البيانات والسجل» ─── */
function dataHtml(store, rec, ctx, { can, lead }) {
  const id = String(rec.id), owner = isOwner(store), dd = (t, v, cls = '') => `<div${cls}><dt>${t}</dt><dd>${v}</dd></div>`, dash = '<span class="it-muted">—</span>';
  const ent = rec.entity_id ? (store.full.entities || []).find(e => String(e.id) === String(rec.entity_id) && !e.deleted_at) : null;
  const lines = affiliationLines(store.full, id);
  return `<div class="psn-grid" data-tall="data">
    ${card('data', 'البيانات', '', `<dl class="psn-dl">${dd('المسمى', rec.job_title ? esc(rec.job_title) : dash)}${dd('القطاع', rec.sector ? esc(rec.sector) : dash)}${dd('الجهة', ent ? `<a href="${attr(ctx.hrefOf({ rt: 'ent', rid: ent.id }))}">${esc(nm(ent.name_ar || ''))}</a>` : dash)}${dd('الانتماء العام', `<span data-badge>${esc(affLabel(rec.affiliation))}</span>`)}${dd('ملاحظات', rec.notes ? `<span class="psn-pre">${esc(rec.notes)}</span>` : dash)}</dl>
      ${can ? `<p class="wp-foot">لا تكتب هنا هاتفاً ولا بريداً؛ مكانهما «بيانات التواصل».</p><div class="wp-acts"><button type="button" class="btn sm" data-person-edit="name_ar" data-mut>✎ عدّل بياناته</button></div>` : ''}`)}
    ${owner || isSelf(store, id) ? card('contact', 'بيانات التواصل', '', `<div data-contact>${contactHtml(mem.contact)}</div><p class="wp-foot">يراها المالك وصاحبها فقط.</p>${owner && !lead ? '<div class="wp-acts"><button type="button" class="btn sm" data-contact-edit data-mut>✎ عدّلها</button></div>' : ''}`) : ''}
    ${owner ? card('account', 'الحساب', '', `<div data-account>${accountHtml(store, id, lead)}</div>`) : ''}
    </div>
    ${membershipPanel(store, rec, ctx.orgId, { person: true, lead })}
    ${card('history', 'سجل الانتماء', '', lines.length ? `<ol class="rs-hist" data-hist>${lines.map(h => `<li><span class="rs-hist-d">${esc(dualDate(h.at))}</span><span>${esc(h.where)}: ${esc(h.from)} ← <b>${esc(h.to)}</b></span>${h.reason ? `<span class="rs-hist-r">${esc(h.reason)}</span>` : ''}</li>`).join('')}</ol>` : none('لا تحولات مسجلة.'))}
    ${can ? card('actions', 'الإجراءات', '', '<div class="wp-acts"><button type="button" class="btn sm" data-aff-change>⇄ غيّر الانتماء العام</button><button type="button" class="btn sm" data-merge>⤵ ادمج في…</button></div>') : ''}`;
}
function contactHtml(c) {
  if (c === undefined) return '<p class="wp-none">تُقرأ…</p>';
  if (c?.error) return `<p class="wp-none">${esc(c.error)}</p>`;
  if (!c?.phone && !c?.email) return '<p class="wp-none">لا بيانات تواصل بعد.</p>';
  return `<dl class="psn-dl">${c.phone ? `<div><dt>الهاتف</dt><dd><a href="tel:${attr(String(c.phone).replace(/[^\d+]/g, ''))}"><bdi dir="ltr">${esc(c.phone)}</bdi></a></dd></div>` : ''}${c.email ? `<div><dt>البريد</dt><dd><a href="mailto:${attr(c.email)}"><bdi dir="ltr">${esc(c.email)}</bdi></a></dd></div>` : ''}</dl>`;
}
const linkOf = (store, id) => (store.full.person_accounts || []).find(a => String(a.individual_id) === id) || null;
const emailOf = (uid) => mem.users?.find?.(u => String(u.user_id) === String(uid))?.email || '';
function accountHtml(store, id, lead) {
  const a = linkOf(store, id), mail = a && emailOf(a.user_id);
  if (!a && store.full.features?.accountsUnknown) return none('تعذّرت قراءة الحسابات الآن.');
  return a ? `<p class="wp-none">الحساب: ${mail ? `<bdi dir="ltr">${esc(mail)}</bdi>` : mem.users === null ? 'تُقرأ…' : 'مرتبط'}</p>${lead ? '' : '<div class="wp-acts"><button type="button" class="btn sm" data-unlink-account data-mut>افصل</button></div>'}`
    : `<p class="wp-none">لا حساب مرتبط، فلا تصل المهام ولا تُنجز من هنا.</p>${lead ? '' : '<div class="wp-acts"><button type="button" class="btn sm" data-link-account data-mut>اربط حساباً…</button></div>'}`;
}

function bindData(root, store, rec, ctx, { can, lead, draw, edit }) {
  const id = String(rec.id), owner = isOwner(store);
  const put = (sel, html) => { if (mem.id === id) { const el = root.querySelector(sel); if (el?.isConnected) el.innerHTML = html; } };
  if ((owner || isSelf(store, id)) && (mem.contact === undefined || mem.contact?.error)) {
    Promise.resolve().then(() => store.adapter.personContact(id)).then(c => c || {}, e => ({ error: friendlyError(e?.message || String(e)) }))
      .then(c => { if (mem.id === id) { mem.contact = c; put('[data-contact]', contactHtml(c)); } });
  }
  if (owner && mem.users === null) {
    Promise.resolve().then(() => store.adapter.listUsers()).catch(() => []).then(u => { if (mem.id === id) { mem.users = u; const el = root.querySelector('[data-account]'); if (el && !el.contains(document.activeElement)) { el.innerHTML = accountHtml(store, id, lead); bindAccount(); } } });
  }
  root.querySelector('[data-contact-edit]')?.addEventListener('click', () => edit('phone'));
  const bindAccount = () => {
    root.querySelector('[data-unlink-account]')?.addEventListener('click', () => unlinkPerson(store, rec, linkOf(store, id), { after: draw }));
    root.querySelector('[data-link-account]')?.addEventListener('click', () => pickAccount(store, rec, draw));
  };
  bindAccount();
  /* طريق واحد: الانتماء والتواصل يفتحان النموذج نفسه على حقلهما */
  root.querySelectorAll('[data-member]').forEach(b => b.addEventListener('click', () => edit(`aff:${b.dataset.member || (store.orgs || []).find(o => (!ctx.orgId || String(o.id) === String(ctx.orgId)) && !membership(store.full, id, o.id))?.id}`)));
  if (can) ctx.bindActions(draw);
}

/* الحسابات المرتبطة بغيره تظهر باسم صاحبها ولا تُختار */
async function pickAccount(store, rec, draw) {
  let users;
  try { store.assertOnline('access'); users = await store.adapter.listUsers(); } catch (e) { return toastError(friendlyError(e?.message || String(e))); }
  mem.users = users;
  const takenBy = (u) => (store.full.person_accounts || []).find(a => String(a.user_id) === String(u.user_id));
  const free = users.filter(u => !takenBy(u)), taken = users.filter(takenBy);
  if (!free.length) return toastError(users.length ? 'كل الحسابات مرتبطة بأفراد آخرين.' : 'لا حسابات بعد.');
  openForm({ title: `اربط حساباً بـ«${rec.name_ar}»`, confirmLabel: 'التالي',
    intro: taken.length ? `<p>مرتبطة بأفراد آخرين: ${taken.map(u => `<bdi dir="ltr">${esc(u.email)}</bdi> (${esc(personName(store.full, takenBy(u).individual_id) || 'فرد آخر')})`).join('، ')}</p>` : '',
    fields: [{ name: 'user', label: 'الحساب', type: 'select', value: free[0].user_id, options: free.map(u => ({ value: u.user_id, label: `${u.email}${!u.role || u.role === 'pending' ? ' · ' + ROLES.pending.label : ''}` })) }],
    confirm: (d) => {
      const u = free.find(x => String(x.user_id) === String(d.user));
      if (!u) return false;
      setTimeout(() => confirmDlg({ title: 'ربط الحساب', confirmLabel: 'اربط',
        message: `يعرض الحساب ${u.email} بعد الربط المهام المشتركة مع ${rec.name_ar} لإنجازها، وبيانات التواصل.${!u.role || u.role === 'pending' ? '\nالحساب غير مفعّل بعد، فلا يعرض شيئاً قبل تفعيله.' : ''}`,
        onConfirm: () => linkPerson(store, rec, u, { after: draw }) }), 50);
    } });
}
