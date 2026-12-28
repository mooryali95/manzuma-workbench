/**
 * council-page-model.js (T4 «صفحة المجلس»)
 * ما تقوله صفحة المجلس فوق الأقسام: جملة واحدة بما ينقصه، و«المطلوب الآن»، ومهامه، وروابط أعماله، ومقارنته بغيره.
 * لا حساب ثانٍ: المقاعد والمتطلبات والاجتماع من councilCard، والمتأخر من عدّاد health-model، والروابط من links-model.
 * نموذج نقي بلا DOM ولا متجر.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { count, agree, forDays } from './ar.js';
import { dayDiff } from './dates.js';
import { linkedInto, visibleLinks, targetName, targetHref, LINK_ROLES } from './links-model.js';
import { liveOrg, orgsList } from './level-model.js';
import { activeOn } from './governance-model.js';
import { groupSummary, isCompletionTask } from './council-card-model.js';
import { dueOf, isLateTask, isMine, isOpenTask } from './task-core.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (r) => r?.name_ar || r?.name || '';
const SEAT = ['مقعد', 'مقعدان', 'مقاعد', 'مقعداً'], REQ = ['متطلب', 'متطلبان', 'متطلبات', 'متطلباً'];
const late = (n) => agree(n, ['متأخر', 'متأخران', 'متأخرة', 'متأخراً']);

/* أقدم متطلب متأخر وعدد أيامه */
export function worstReq(card, today) {
  const rows = (card?.reqs?.missing || []).filter(r => r.overdue && r.row?.due_on)
    .map(r => ({ r, days: dayDiff(S(r.row.due_on).slice(0, 10), today) })).sort((a, b) => b.days - a.days);
  return rows[0] || null;
}

/**
 * councilSentence({ card, tally, today, meetings, works }) → { text, tone: 'good'|'warn'|'danger', complete }
 *  «ينقصه 3 مقاعد و«الميثاق» (متأخر 12 يوماً)، وفيه عمل واحد متأخر، ولا اجتماع مجدول»
 *  «مكتمل المقاعد والمتطلبات ولا عمل متأخراً»
 *  tally: عدّاد الحكم؛ hidden (بلا «المحافظ») ← لا كلمة عن الأعمال. works: كل أعماله ولو خارج الفترة (فلا يُقال «بلا أعمال» لما أخفته الفترة).
 *  filtered: وسوم الشريط تصفّي الأعمال؛ فالجملة تقول «ضمن الفلتر» ولا تطمئن بلا قيد (لا نبرة «سليم»).
 *  brand: اسم البراند على مستواه؛ العدّ عندها لأعماله وحدها فتُسمّيه الجملة.
 *  لا تطمئن أبداً مع مقعد غير مثبت أو متطلب ناقص أو لم يُنشأ أو عمل متأخر.
 */
export function councilSentence({ card, tally = null, today = '', meetings = true, works = 0, brand = '', filtered = false } = {}) {
  const lack = [];
  const seatsLack = card?.seats?.missing || 0;
  if (seatsLack) lack.push(count(seatsLack, SEAT));
  const R = card?.reqs, rows = (R?.missing || []).filter(r => r.auto !== 'seats');
  const w = worstReq(card, today);
  /* المتأخر المسمّى قد يكون «المقاعد» المحسوب، وهو خارج rows: يُطرح ما هو منها وحده */
  const rest = w ? rows.filter(r => r !== w.r).length : 0;
  if (R && !R.seeded) lack.push('إنشاء متطلباته');
  else if (w) lack.push(`«${w.r.title}» (متأخر ${forDays(w.days)})${rest ? ` و${rest === 1 && w.r.auto === 'seats' ? `«${rows[0].title}»` : count(rest, REQ)}` : ''}`);
  else if (rows.length) lack.push(rows.length === 1 ? `«${rows[0].title}»` : count(rows.length, REQ));
  const lateN = tally && !tally.hidden ? Number(tally.late) || 0 : 0;
  const has = [card?.seats ? 'المقاعد' : '', R ? 'المتطلبات' : ''].filter(Boolean).join(' و');
  const parts = [];
  if (lack.length) parts.push('ينقصه ' + lack.join(' و'));
  else if (has) parts.push('مكتمل ' + has);
  if (lateN) parts.push(`${parts.length ? 'وفيه' : 'فيه'}${brand ? ` لـ«${brand}»` : ''} ${count(lateN, 'work')} ${late(lateN)}${filtered ? ' (ضمن الفلتر)' : ''}`);
  else if (tally && !tally.hidden && (!lack.length || (filtered && works))) parts.push((Number(tally.n) ? 'ولا عمل متأخراً' + (filtered ? ' ضمن الفلتر' : '') : works && filtered ? 'ولا أعمال تطابق الفلتر' : works ? 'ولا أعمال في الفترة' : 'ولا أعمال عليه بعد') + (brand ? ` لـ«${brand}»` : ''));
  if (meetings && !card?.meeting) parts.push('ولا اجتماع مجدول');
  const text = parts.length ? parts.join('، ').replace(/^ولا /, 'لا ') : '';
  const tone = R?.overdue || lateN ? 'danger' : lack.length ? 'warn' : filtered ? 'none' : 'good';
  return { text, tone, complete: !lack.length && !lateN };
}

/**
 * councilNow(...) → [{ key, text, sec, href?, tone }] «المطلوب الآن» مرتباً: المتأخر أولاً ثم ما ينتظر قراراً ثم النقص ثم الموعد.
 *  sec: القسم الذي يُنجز فيه، وhref للعمل الواحد. worst: { name, id, text } أسوأ عمل متأخر بسببه (verdictReason).
 */
export function councilNow({ card, tally = null, today = '', decisions = 0, worst = null, meetings = true } = {}) {
  const out = [];
  const hidden = !tally || tally.hidden;
  const w = worstReq(card, today);
  if (w) out.push({ key: 'req', sec: 'reqs', tone: 'danger', text: `أنجز «${w.r.title}»: متأخر ${forDays(w.days)}` });
  if (!hidden && worst) out.push({ key: 'work', sec: 'works', tone: 'danger', href: '#item?id=' + encodeURIComponent(worst.id), text: `عالج «${worst.name}»${worst.text ? `: ${worst.text}` : ''}` });
  if (!hidden && decisions) out.push({ key: 'decision', sec: 'tasks', tone: 'decision', text: `اعتمد ${decisions === 1 ? 'القرار المعلّق' : decisions === 2 ? 'القرارين المعلّقين' : count(decisions, 'decision') + ' معلّقة'}` });
  const s = card?.seats;
  if (s?.missing) {
    const sit = s.missing - s.vacant;   /* مقترح أو مدعو بانتظار التثبيت */
    out.push({ key: 'seat', sec: 'seats', tone: 'warn', text: [s.vacant ? `اشغل ${s.vacant === 1 ? 'المقعد الشاغر' : s.vacant === 2 ? 'المقعدين الشاغرين' : count(s.vacant, SEAT) + ' شاغرة'}` : '',
      sit > 0 ? `${s.vacant ? 'و' : ''}ثبّت ${sit === 1 ? 'مقعداً واحداً' : sit === 2 ? 'مقعدين' : count(sit, SEAT)}` : ''].filter(Boolean).join(' ') });
  }
  if (card?.reqs && !card.reqs.seeded) out.push({ key: 'seed', sec: 'reqs', tone: 'warn', text: 'أنشئ متطلبات المجلس' });
  else if (!w && card?.reqs?.missing?.length) { const m = card.reqs.missing.find(r => r.auto !== 'seats'); if (m) out.push({ key: 'req', sec: 'reqs', tone: 'warn', text: `أنجز «${m.title}»` }); }
  if (meetings && !card?.meeting) out.push({ key: 'meeting', sec: 'tasks', tone: 'calm', text: 'حدّد موعد الاجتماع القادم' });
  return out;
}

/* مهام المجلس نفسه المفتوحة (الأقرب موعداً أولاً، وبلا موعد آخراً). عدد ما على أعماله من قائمته نفسها (tasks.openTaskCount).
   الاجتماع القادم يُعرض وحده فلا يتكرر في القائمة */
export function councilTasks(full, councilId, { today = '', card = null, me = null } = {}) {
  const cid = S(councilId);
  const own = [];
  for (const t of full?.tasks || []) {
    if (!isOpenTask(t) || !isMine(t, me, full) || t.link_level !== 'council' || S(t.link_id) !== cid) continue;
    if (S(t.id) === S(card?.meeting?.taskId)) continue;
    const due = dueOf(t);
    own.push({ id: S(t.id), title: t.title || 'مهمة', due, late: !!today && isLateTask(t, today), assignee: t.assignee || '', completion: isCompletionTask(t, card) });
  }
  own.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title, 'ar'));
  return { own };
}

/**
 * councilLinks(full, councilId) → { incoming, outgoing }
 *  incoming: أعمال موطنها مجلس آخر وتخدم هذا المجلس (أو محفظة أو عملاً فيه)، صف واحد لكل عمل بكل أدواره.
 *  outgoing: أعمال هذا المجلس وما تخدمه خارجه. كلاهما من الروابط المرئية وحدها (visibleLinks): طرف محجوب لا يُذكر ولا يُعدّ.
 */
export function councilLinks(full, councilId) {
  const cid = S(councilId);
  const councils = new Map((full?.councils || []).map(c => [S(c.id), c]));
  const orgOf = (id) => { const o = liveOrg(full, councils.get(S(id))?.org_id); return o ? { id: S(o.id), name: nameOf(o) } : null; };
  const place = (id) => ({ councilId: S(id), council: fixCouncilName(nameOf(councils.get(S(id)))), org: orgOf(id) });
  const incoming = linkedInto(full, 'council', cid).map(x => ({ id: x.id, name: x.name, roles: x.roles.map(r => r.role_ar), from: place(x.home?.councilId) }));
  const out = new Map();
  if (full?.item_links?.length) for (const { link, target, home, row } of visibleLinks(full).entries()) {
    if (S(home.councilId) !== cid || target.councilId === cid) continue;
    const id = S(row.id);
    const e = out.get(id) || out.set(id, { id, name: nameOf(row), to: [] }).get(id);
    const key = link.target_kind + ':' + S(link.target_id);
    const t = e.to.find(x => x.key === key);
    const role = LINK_ROLES[link.role]?.ar || link.role;
    if (t) { if (!t.roles.includes(role)) t.roles.push(role); continue; }
    e.to.push({ key, name: targetName(full, link.target_kind, link.target_id), href: targetHref(link.target_kind, link.target_id), roles: [role], ...place(target.councilId) });
  }
  return { incoming, outgoing: [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')) };
}

/* كيانات أخرى يشرف عليها المجلس (council_orgs السارية)، بلا كيانه */
export function overseenOrgs(full, council) {
  return (full?.council_orgs || []).filter(r => activeOn(r) && S(r.council_id) === S(council?.id) && S(r.org_id) !== S(council?.org_id))
    .map(r => ({ row: r, org: liveOrg(full, r.org_id) })).filter(x => x.org).map(({ row, org }) => ({ id: S(org.id), name: nameOf(org), role: row.role }));
}

/**
 * councilCompare(cards, card, { full, complete, limit }) → { org, type, missing, line } أو null إن لم يُر غيره
 *  org: مجالس الكيان نفسه (ومعها هو)؛ type: مجالس النوع نفسه في الكيانات الأخرى (ومعها هو)؛
 *  missing: كيانات بلا مجلس من هذا النوع، لمن يرى كل المجالس وحده (complete)؛ فغيره قد يكون المجلس محجوباً عنه لا غائباً.
 *  line: «إنجازه 56٪ · متوسط كيانه 48٪ · متوسط النوع 61٪»
 */
export function councilCompare(cards = [], card = null, { full = {}, complete = false, limit = 8 } = {}) {
  if (!card) return null;
  const rank = (a, b) => b.pct - a.pct || a.name.localeCompare(b.name, 'ar');
  const org = card.org ? cards.filter(c => c.org?.id === card.org.id) : [];
  const type = card.kind ? cards.filter(c => c.kind?.id === card.kind.id && (c.id === card.id || c.org?.id !== card.org?.id)) : [];
  const missing = complete && card.kind ? orgsList(full).filter(o => !cards.some(c => c.org?.id === o.id && c.kind?.id === card.kind.id)) : [];
  if (org.length < 2 && type.length < 2 && !missing.length) return null;
  const cut = (list) => { const s = list.slice().sort(rank); return { rows: s.length > limit ? [...s.filter(c => c.id === card.id), ...s.filter(c => c.id !== card.id)].slice(0, limit).sort(rank) : s, total: s.length }; };
  const avg = (list) => groupSummary(list).avg;
  const line = [`إنجازه ${card.pct}٪`, org.length > 1 ? `متوسط مجالس ${card.org.name} ${avg(org)}٪` : '', type.length > 1 ? `متوسط «${card.kind.label}» في الكيانات ${avg(type)}٪` : ''].filter(Boolean).join(' · ');
  return { org: org.length > 1 ? cut(org) : null, type: type.length > 1 ? cut(type) : null, missing, line };
}
