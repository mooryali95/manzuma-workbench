/**
 * council-card-model.js (Q4 «بطاقة المجلس الموحدة»)
 * بطاقة واحدة لكل مجلس في «المجالس» بدل متابعته عبر خمس صفحات (المجالس، بالنوع، المقاعد، المتطلبات، المدار):
 *   الرأس (الاسم، النوع، الكيان أو البراند) · المقاعد (مثبت/مقترح/مدعو/شاغر) · المتطلبات (المنجز/الكل، المتأخر، أول ناقص)
 *   · الاجتماع القادم (التاريخ، القرارات المعلّقة) · الحالة: مكتمل / يحتاج إكمال / متأخر.
 * والتجميع بالكيان (groupByEntity) أو بالنوع، بملخص لكل مجموعة، والفلترة بالحالة والنص.
 * البيانات نفسها التي تقرأها «المقاعد» و«المتطلبات» و«نظرة»: seatsOf/seatSummary وreqsOf/reqSummary (لا حساب ثانٍ).
 * نموذج نقي: يقرأ full ولا يكتب؛ المستوى بـapplyLevel، والصلاحية بدالة canSee.
 */
import { applyLevel, TOP, liveOrg, liveBrand, brandInOrg, brandScopeCouncilIds } from './level-model.js';
import { seatsOf, seatSummary, SEAT_STATES } from './seats-model.js';
import { reqsOf, reqSummary } from './reqs-model.js';
import { resolveKind, kindList, COUNCIL_KINDS } from './kind-model.js';
import { trackLabel, fixCouncilName } from './terms.js';   /* T3: مسار المجلس من محفظته (1:1) */
import { resolveHome } from './hierarchy-model.js';
import { groupByEntity } from './entity-group-model.js';
import { textMatch } from './filter-model.js';

const S = (v) => (v == null ? '' : String(v));
const norm = (t) => S(t).trim().replace(/\s+/g, ' ');
const nameOf = (r) => r?.name_ar || r?.name || '';
/* T4: رابط صفحة المجلس الواحد، وsec يقفز إلى قسمها (seats|reqs|tasks|works|links|compare|terms) */
export const councilHref = (id, sec = '') => `#council?id=${encodeURIComponent(S(id))}${sec ? '&sec=' + sec : ''}`;
/* رابط المجلس بجوار رقم يحمل المستوى الذي عُدّ به، فتعدّ صفحته ما عدّه الرقم ولو كان صفراً: البراند داخل كيان المجلس،
   وحيث لا مستوى للبراند هناك (كيان غير مرتبط به، أو مجلس بلا عمل منه، أو مجلس براند آخر) البراند في القمة (f_o=).
   ولا وسم مجلس في الرابط: الوسم يبقى بعد المغادرة ويمسح الفترة والوسوم المختارة. */
export function councilLink(full, id, level = {}, sec = '') {
  const href = councilHref(id, sec), b = S(level?.brandId);
  if (!b) return href;
  const c = (full?.councils || []).find(x => S(x.id) === S(id)), org = liveOrg(full, c?.org_id) ? S(c.org_id) : '';
  const inside = org && (!c.brand_id || S(c.brand_id) === b) && brandInOrg(full, b, org) && brandScopeCouncilIds(full, b, org).includes(S(id));
  return href + '&' + new URLSearchParams({ f_o: inside ? org : '', f_b: b });
}

export const CARD_STATUS = {
  late:     { key: 'late', ar: 'متطلبات متأخرة', rank: 0 },
  needs:    { key: 'needs', ar: 'يحتاج إكمال', rank: 1 },
  complete: { key: 'complete', ar: 'مكتمل', rank: 2 }
};
export const STATUS_KEYS = Object.keys(CARD_STATUS);
export const GROUPINGS = { org: 'بالكيان', type: 'بالنوع' };
export const groupingOf = (params = {}) => (S(params.cg) === 'type' ? 'type' : 'org');

/* الاجتماع المجدول: مهمة على المجلس بعنوان يبدأ بهذه البادئة وتاريخ استحقاق (بلا ترحيل) */
export const MEETING_PREFIX = 'اجتماع المجلس: ';
export const meetingTitle = (council) => (MEETING_PREFIX + fixCouncilName(nameOf(council))).slice(0, 300);
export const isMeetingTask = (t, cid) => !!t && !t.deleted_at && S(t.link_level) === 'council' && S(t.link_id) === S(cid)
  && S(t.title).startsWith(MEETING_PREFIX);

/* أقرب اجتماع مفتوح اليوم أو بعده (المنقضي غير المنجز لا يُعدّ قادماً) */
export function nextMeeting(full, cid, today = '') {
  let best = null;
  for (const t of full?.tasks || []) {
    if (!isMeetingTask(t, cid) || t.done) continue;
    const d = S(t.due_date).slice(0, 10);
    if (!d || (today && d < today)) continue;
    if (!best || d < best.date) best = { date: d, taskId: S(t.id) };
  }
  return best;
}

/* القرارات المعلّقة على أعمال المجلس (كبطاقة المجلس والمدار: orbit_decision غير فارغ) */
export function pendingDecisions(full, cid) {
  let n = 0;
  for (const tb of ['projects', 'initiatives']) for (const it of full?.[tb] || []) {
    if (it.deleted_at || it.is_active === false || !S(it.orbit_decision).trim()) continue;
    let home = null;
    try { home = resolveHome(it, full); } catch { home = null; }
    if (S(home?.councilId) === S(cid)) n++;
  }
  return n;
}

/**
 * councilCard(full, council, opts) → بطاقة واحدة
 * opts: { today, seatsOn=true, reqsOn=true, kinds (council_kinds)، pendingOf(cid) عدد القرارات المعلّقة بتعريف الصفحة (kpi-model) }
 */
export function councilCard(full, council, { today = '', seatsOn = true, reqsOn = true, kinds = null, pendingOf = null } = {}) {
  const cid = S(council?.id);
  const kindRows = kinds || full?.council_kinds || [];
  let kid = null;
  try { kid = resolveKind('council', council, { kinds: kindRows }); } catch { kid = null; }
  const kind = kid ? kindList('council', kindRows).find(k => S(k.id) === S(kid)) || null : null;
  const org = liveOrg(full, council?.org_id);
  const brand = council?.brand_id ? liveBrand(full, council.brand_id) : null;
  /* T3: المسار من محافظ المجلس الحية؛ مسار واحد (1:1) يُعرض، ولا شيء عند الاختلاط */
  const tracks = [...new Set((full?.portfolios || []).filter(p => !p.deleted_at && p.is_active !== false && S(p.council_id) === cid)
    .map(p => trackLabel(p, { council })).filter(Boolean))];
  const track = tracks.length === 1 ? tracks[0] : '';

  let seats = null;
  if (seatsOn) {
    const list = seatsOf(full, council);
    const sm = seatSummary(list);
    seats = { list, total: sm.total, confirmed: sm.confirmed, proposed: sm.proposed, invited: sm.invited, vacant: sm.vacant,
      complete: sm.complete, missing: sm.missing,
      line: [`مثبت ${sm.confirmed}`, sm.proposed ? `مقترح ${sm.proposed}` : '', sm.invited ? `مدعو ${sm.invited}` : '', `شاغر ${sm.vacant}`].filter(Boolean).join(' · '),
      open: list.filter(s => !s.over && s.status !== 'confirmed') };
  }
  let reqs = null;
  if (reqsOn) {
    const list = reqsOf(full, council, today);
    const sm = reqSummary(list);
    const missing = list.filter(r => r.status !== 'done' && r.status !== 'na');
    reqs = { list, done: sm.done, total: sm.total, overdue: sm.overdue, seeded: sm.seeded, complete: sm.complete, pct: sm.pct,
      missing, firstMissing: missing[0]?.title || null };
  }
  const mt = nextMeeting(full, cid, today);
  const pending = pendingOf ? Number(pendingOf(cid)) || 0 : pendingDecisions(full, cid);
  const meeting = mt ? { ...mt, pending } : null;

  const parts = [seats ? [seats.confirmed, seats.total] : [0, 0], reqs ? [reqs.done, reqs.total] : [0, 0]];
  const num = parts[0][0] + parts[1][0], den = parts[0][1] + parts[1][1];
  const pct = den ? Math.round(num / den * 100) : 0;
  const seatsDone = !seats || seats.complete;
  const reqsDone = !reqs || (reqs.seeded && (reqs.complete || !reqs.total));   /* T4: بلا متطلبات مُنشأة ليس مكتملاً؛ وكلها «لا ينطبق» مكتمل */
  const status = reqs?.overdue ? CARD_STATUS.late : seatsDone && reqsDone && den > 0 ? CARD_STATUS.complete : CARD_STATUS.needs;

  return {
    id: cid, council, name: fixCouncilName(nameOf(council)), icon: council?.icon || '🏛',
    kind: kind ? { id: S(kind.id), label: kind.label_ar || S(kind.id) } : null, track,
    org: org ? { id: S(org.id), name: nameOf(org) } : null,
    brand: brand ? { id: S(brand.id), name: nameOf(brand) } : null,
    seats, reqs, meeting, pending, pct, status: status.key, status_ar: status.ar,
    hrefs: { seats: councilHref(cid, 'seats'), reqs: councilHref(cid, 'reqs'), open: councilHref(cid), meeting: '#meeting?c=' + encodeURIComponent(cid) }
  };
}

const NEW_REQS = 'إنشاء متطلبات المجلس';
/* عنوان مهمة «اطلب الإكمال» الواحدة: المقاعد غير المثبتة ثم المتطلبات الناقصة */
export function completionItems(card) {
  const seats = (card?.seats?.open || []).map(s => `المقعد ${s.no}${s.title ? ` (${s.title})` : ''}: ${s.state_ar}${s.person ? ` · ${s.person.name_ar || ''}` : ''}`);
  const reqs = card?.reqs && !card.reqs.seeded ? [NEW_REQS]
    : (card?.reqs?.missing || []).filter(r => r.auto !== 'seats').map(r => `${r.title}${r.overdue ? ' (متأخر)' : ''}`);
  return { seats, reqs, empty: !seats.length && !reqs.length };
}
/* مهمة الإكمال المفتوحة على المجلس، بأي صيغة كُتبت: «أكمل مجلس» (الواحدة اليوم)، و«أكمل مقاعد» (المقاعد والطابور)،
   و«استكمل متطلبات» (المتطلبات قبل T4)، أو مفتاح المقاعد seat_gap_id. البادئة بلا الاسم كي لا يكسرها تغيير اسم المجلس */
const COMPLETION_TITLE = /^(أكمل مجلس|أكمل مقاعد|استكمل متطلبات) «/;
export const isCompletionTask = (t, card) => !!t && !t.deleted_at && !t.done && !!card?.id && (S(t.seat_gap_id) === S(card.id)
  || (S(t.link_level) === 'council' && S(t.link_id) === S(card.id) && COMPLETION_TITLE.test(S(t.title))));
/* هل كتبت المنصة نص المهمة كله؟ كل بند فيه مقعد بصيغته أو متطلب معروف. ما عدّله أو زاد عليه شخص لا يُحدَّث ولا يُغلق تلقائياً.
   اسم الشاغل حرّ (قد يُعاد تسميته أو يُدمج)، إلا كلاماً زائداً بعد اسم معروف. was: عناوين متطلبات تغيّرت للتو */
const rxAny = (list) => [...new Set(list.map(S).filter(Boolean))].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '(?!)';
export function isMachineCompletion(title, full, council, was = []) {
  const t = S(title), head = /^أكمل مجلس «.*?» — /.exec(t);
  if (!head) return false;
  const rest = t.slice(head[0].length);
  const names = rxAny((full?.individuals || []).map(p => p.name_ar));
  const seat = `المقعد \\d+(?: \\(.+?\\))?: (?:${rxAny(Object.values(SEAT_STATES).map(x => x.ar))})(?: · (?:${names}|(?!(?:${names}) )[^،·]*))?`;
  const req = `(?:${rxAny([NEW_REQS, ...was, ...(full?.council_reqs || []).map(r => r.title), ...(full?.req_templates || []).map(r => r.title)])})(?: \\(متأخر\\))?`;
  const seats = `المقاعد: ${seat}(?:، ${seat})*`, reqs = `المتطلبات: ${req}(?:، ${req})*`;
  const all = `(?:${seats}(?: · ${reqs})?|${reqs})`;
  /* المقصوص عند الحد (completionTaskTitle): بنده الأخير ناقص فلا يُطابَق */
  return t.length === 298 && t.endsWith('…') ? new RegExp(`^${all}(?:، | · )`).test(rest) : new RegExp(`^${all}$`).test(rest);
}
export function completionTaskTitle(card) {
  const { seats, reqs } = completionItems(card);
  const parts = [];
  if (seats.length) parts.push(`المقاعد: ${seats.join('، ')}`);
  if (reqs.length) parts.push(`المتطلبات: ${reqs.join('، ')}`);
  const t = `أكمل مجلس «${card?.name || ''}» — ${parts.join(' · ')}`;
  return t.length > 300 ? t.slice(0, 297) + '…' : t;
}

/* ملخص المجموعة: عدد المجالس، متوسط الإنجاز، والمتطلب الأكثر نقصاً «الميثاق ناقص في 4 من 6» */
export function groupSummary(cards = []) {
  const miss = new Map();
  let pct = 0;
  const counts = { complete: 0, needs: 0, late: 0 };
  for (const c of cards) {
    pct += c.pct;
    counts[c.status]++;
    for (const r of c.reqs?.missing || []) {
      const k = norm(r.title);
      const m = miss.get(k) || miss.set(k, { title: norm(r.title), n: 0 }).get(k);
      m.n++;
    }
  }
  const top = [...miss.values()].sort((a, b) => b.n - a.n || a.title.localeCompare(b.title, 'ar'))[0] || null;
  const n = cards.length;
  return { councils: n, avg: n ? Math.round(pct / n) : 0, counts,
    mostMissing: top ? { title: top.title, count: top.n, of: n, line: `${top.title} ناقص في ${top.n} من ${n}` } : null };
}

/* الأقل اكتمالاً أولاً، ثم من عليه متطلب متأخر، ثم الاسم */
export const byIncomplete = (a, b) => a.pct - b.pct || Number(!!b.reqs?.overdue) - Number(!!a.reqs?.overdue) || a.name.localeCompare(b.name, 'ar');

/* التجميع بالنوع: بترتيب القائمة المُدارة، و«بلا نوع» آخراً. other: المخصص وما بلا نوع في مجموعة «أخرى» واحدة أخيرة */
export const OTHER_KIND = '_other';
function groupByType(cards, kindRows, other = false) {
  const order = kindList('council', kindRows);
  const std = new Set(COUNCIL_KINDS.map(k => k.id));
  const by = new Map();
  for (const c of cards) {
    const k = other && !std.has(c.kind?.id) ? OTHER_KIND : c.kind?.id || '';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(c);
  }
  const idx = (k) => { const i = order.findIndex(x => S(x.id) === k); return k && k !== OTHER_KIND ? (i < 0 ? 1e6 : i) : 1e9; };
  return [...by.entries()].sort(([a], [b]) => idx(a) - idx(b) || a.localeCompare(b))
    .map(([k, list]) => ({ key: k || '_no_kind', name: k === OTHER_KIND ? 'أخرى' : k ? (list[0].kind?.label || k) : 'بلا نوع', cards: list, summary: groupSummary(list) }));
}

/**
 * buildCouncilCards(full, opts) → { cards, all, groups, grouping, counts, total }
 * opts: { councils (المرئية بعد النطاق؛ الافتراضي مجالس المستوى), level, canSee(cid), today, seatsOn, reqsOn,
 *         group: 'org'|'type', other (مجموعة «أخرى» واحدة)، sort: 'incomplete'، pendingOf، byEntity (تجميع بالكيان في القمة)، q, status: [keys] }
 */
export function buildCouncilCards(full = {}, opts = {}) {
  const { level = TOP, canSee = () => true, today = '', seatsOn = true, reqsOn = true, q = '', status = [], byEntity = true } = opts;
  const grouping = opts.group === 'type' ? 'type' : 'org';
  const L = applyLevel(full, level);
  /* المجلس الافتراضي (councilsEnabled=false) خارج المستوى: يبقى ظاهراً بلا فحص مستوى */
  const base = (opts.councils || L.councils).filter(c => c && !c.deleted_at && (c._virtual || (L.has(c.id) && canSee(S(c.id)))));
  const kinds = full?.council_kinds || [];
  const all = base.map(c => councilCard(full, c, { today, seatsOn, reqsOn, kinds, pendingOf: opts.pendingOf }));
  if (opts.sort === 'incomplete') all.sort(byIncomplete);
  const counts = { complete: 0, needs: 0, late: 0 };
  for (const c of all) counts[c.status]++;
  const st = (status || []).filter(k => CARD_STATUS[k]);
  const cards = all.filter(c => (!st.length || st.includes(c.status))
    && textMatch(q, c.name, c.council?.name_ar, c.council?.description_ar, c.org?.name, c.brand?.name, c.kind?.label));
  let groups;
  if (grouping === 'type') groups = groupByType(cards, kinds, !!opts.other);
  else if (byEntity && L.top) {
    groups = groupByEntity(cards, c => c.id, full, { kindType: 'council' }).map(g => {
      const list = g.kindGroups.flatMap(k => k.items);
      return { key: g.key, name: g.name, org: g.org, kindGroups: g.kindGroups, cards: list, summary: groupSummary(list) };
    });
  } else groups = cards.length ? [{ key: L.orgId || 'all', name: '', org: null, cards, summary: groupSummary(cards) }] : [];
  return { cards, all, groups, grouping, counts, total: all.length, top: L.top };
}
