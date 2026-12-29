/**
 * cockpit-model.js (Q1 «لوحة القيادة»)
 * «نظرة» صفحة الهبوط: ثلاث طبقات تتبع شريط المستوى (Value › الكيان › البراند):
 *   1. العام: هدف السنة والمستهدفات (من deckTargets) بحلقات تقدّم وحالة اعتماد.
 *   2. المحافظ: تأسيس · نمو · رؤية (resolveKind + resolveHome): العدد، شريط الصحة، معالم 30 يوماً،
 *      وفي القمة توزيع على الكيانات.
 *   3. «يحتاج قرارك»: قائمة واحدة مرتبة (متأخر ← مقاعد ← متطلبات ← اعتماد ← MI ← مهام اليوم).
 * نموذج نقي: لا DOM ولا متجر؛ الصحة والكتابة والمهام تُمرَّر بدوال. بلا مبالغ مالية.
 */
import { fixCouncilName } from './terms.js';   /* اسم المجلس للعرض: «مجلس الأمناء» */
import { applyLevel, TOP } from './level-model.js';
import { miBadge } from './mi-model.js';
import { resolveKind } from './kind-model.js';
import { resolveHome } from './hierarchy-model.js';
import { seatsOf, seatSummary } from './seats-model.js';
import { reqsOf } from './reqs-model.js';
import { plansWaiting, waitingText, waitingHref, inCouncils } from './plan-waiting-model.js';
import { dayDiff, addDays } from './dates.js';
import { isRedOpen } from './finance-model.js';
import { DONE } from './scope-model.js';
import { isDone } from './metrics.js';
import { count, forDays } from './ar.js';
import { isPendingDecision, decisionRow } from './kpi-model.js';   /* T1 */
import { hasBaseline, countedWork, needsFormalClose, worstOverdue, reasonText } from './health-model.js';   /* P1a: سبب الحكم من مصدر واحد */
import { visibleWorks, seesPortfolios } from './visible-works.js';
import { councilHref } from './council-card-model.js';   /* T4 */
   /* L3: المصفاة الواحدة */
import { ctxHref, activeFilter, isDefaultCtx } from './context-model.js';
import { orgHref } from './created-by-model.js';
import { dueOf, isMine, isOpenTask, levelTest } from './task-core.js';
import { taskCouncilId } from './task-pf-model.js';

const S = (v) => (v == null ? '' : String(v));
const nameOf = (r) => r?.name_ar || r?.name || '';
const enc = encodeURIComponent;

export const KIND_CARDS = [
  { id: 'founding', label: 'تأسيس', icon: '🏗', tone: 'gold' },
  { id: 'growth', label: 'نمو', icon: '🌱', tone: 'teal' },
  { id: 'vision', label: 'رؤية', icon: '🔭', tone: 'rose' }
];
export const NEED_TYPES = {
  late:     { icon: '⏰', label: 'متأخر', action: 'افتح', rank: 0 },
  /* L1: معلم أو مرحلة فات موعدها على عمل حكمه غير «متأخر»: يُعرض منفصلاً ولا يُعدّ في «متأخر» */
  milestone_late: { icon: '◆', label: 'معلم متأخر', action: 'افتح', rank: 1 },
  seats:    { icon: '🪑', label: 'مقاعد شاغرة', action: 'اطلب الإكمال', rank: 2 },
  reqs:     { icon: '📋', label: 'متطلبات ناقصة', action: 'أسند', rank: 3 },
  approval: { icon: '⚖', label: 'بانتظار الاعتماد', action: 'اعتمد', rank: 4 },
  mi:       { icon: '📥', label: 'اجتماعات MI جديدة', action: 'راجع', rank: 5 },
  task:     { icon: '✅', label: 'مهمة مستحقة', action: 'افتح', rank: 6 },
  /* C1: الإغلاق مقابل المخطِّط */
  close_gap:   { icon: '⚠', label: 'فرق مع المخطِّط', action: 'افتح في المخطِّط', rank: 7 },
  close_ready: { icon: '✅', label: 'جاهز للإغلاق', action: 'أغلق', rank: 8 },
  /* D1: مكتمل بالحالة القديمة (completed) ولم يُغلق رسمياً: خارج العدّ أصلاً، والحاجة تنظيف السجل */
  close_formal: { icon: '📁', label: 'أغلقه رسمياً', action: 'أغلقه رسمياً', rank: 9 }
};
export const NEED_LIMIT = 7;
export const SOON_DAYS = 30;
export const PLAN_ADMIN_HREF = '#admin?tab=plan2027';

/* الكيان المصنّف له اجتماع MI: المستورد له، أو المقترح المؤكد (mi-model.miBadge)؛ وإلا '' */
function miOrgOf(r, full) {
  if (r.entity_key) return S(r.entity_key);
  const b = miBadge(r, full);
  return b.kind === 'sure' ? S(b.key) : '';
}
const done = (p) => DONE.has(S(p.status));   /* المكتمل والملغى والمغلق: لا تأخر ولا «خلال 30 يوماً» */
const phaseDate = (p) => S(p.end_date || p.start_date).slice(0, 10);

/* حلقة المستهدف: نسبة 0..100 أو null */
export function ringOf(t) {
  return { ...t, ring: t.percent == null ? null : Math.max(0, Math.min(100, Math.round(t.percent))) };
}

/**
 * buildCockpit(full, opts) → { top, level, year, goal, targets, kinds, needs }
 * opts: { level, today, year, owner, canWrite(cid), canFinance, healthOf(raw), targets (deckTargets), goal,
 *         portfolioKinds, miRows, miOn, seatsOn, reqsOn, tasksOn, me (صاحب المهام), limit, access }
 * L3: access { canSee(key), canSeeCouncil?(cid) } يحصر ما يُسرد (الرؤية)؛ canWrite يقرر زر الفعل وحده:
 *   ما يُرى ولا يُكتب فيه يبقى مسروداً «للمتابعة» (follow: true) بلا زر، ولا يُعدّ في «يحتاج قرارك».
 */
export function buildCockpit(full = {}, opts = {}) {
  const { level = TOP, today = '', year = 2027, owner = false, canWrite = () => owner, canFinance = false,
    healthOf = () => 'noplan', targets = [], goal = '', portfolioKinds = [], miRows = [], miOn = false,
    seatsOn = false, reqsOn = false, tasksOn = false, me = null, limit = NEED_LIMIT, access = null,
    closeOf = null, closeCan = null,   /* C1: closeOf(raw) ← open | ready | closed | closed_pending */
    /* P1a: reasonOf(raw) ← سبب الحكم من المتجر (verdictReason)؛ onlyCouncils: وسم المجلس في شريط السياق يصفّي كل مكوّنات الرقم */
    reasonOf = null, onlyCouncils = null } = opts;
  const cxC = onlyCouncils?.length ? new Set(onlyCouncils.map(S)) : null;
  const inCx = (cid) => !cxC || (cid != null && cxC.has(S(cid)));
  const seePf = seesPortfolios(access);
  const L = applyLevel(full, level);
  const may = (cid) => owner || (cid != null && !!canWrite(S(cid)));
  const councils = new Map((full.councils || []).map(c => [S(c.id), c]));
  const pfs = new Map((full.portfolios || []).map(p => [S(p.id), p]));
  const orgs = new Map((full.orgs || []).map(o => [S(o.id), o]));
  const kindOf = (pf) => resolveKind('portfolio', pf, { kinds: portfolioKinds, council: councils.get(S(pf?.council_id)) });
  const soonEnd = addDays(today, SOON_DAYS);
  const phasesBy = new Map();
  for (const p of full.project_phases || []) {
    if (p.deleted_at) continue;
    const k = S(p.item_id);
    (phasesBy.get(k) || phasesBy.set(k, []).get(k)).push(p);
  }

  /* ─── 2. المحافظ ─── */
  /* L3: بلا «المحافظ» لا أعمال ولا بطاقات محافظ ولا أرقام مشتقة منها */
  /* R1: العمل المعدود = حيّ مرئي في المستوى وغير منجز (health-model.worksAtLevel بالتعريف نفسه) */
  const live = visibleWorks(full, access, { level });
  const works = live.filter(countedWork);   /* C1: المغلق خارج العدّ والتأخر */
  const cards = new Map(KIND_CARDS.map(k => [k.id, { ...k, n: 0, health: { on_track: 0, at_risk: 0, late: 0, noplan: 0, paused: 0 },
    soon: 0, pfIds: new Set(), split: new Map(), finance: canFinance ? { redRisks: 0 } : null }]));
  const workInfo = [];
  for (const w of works) {
    const home = resolveHome(w, full);
    const pf = home.portfolioId ? pfs.get(S(home.portfolioId)) : null;
    const cid = S(home.councilId || pf?.council_id || '');
    const h = healthOf(w);
    workInfo.push({ w, cid, h });
    const card = pf ? cards.get(kindOf(pf)) : null;
    if (!card) continue;
    card.n++;
    card.health[card.health[h] != null ? h : 'noplan']++;
    card.pfIds.add(S(pf.id));
    const oid = S(councils.get(cid)?.org_id || '');
    if (oid) card.split.set(oid, (card.split.get(oid) || 0) + 1);
    for (const p of phasesBy.get(S(w.id)) || []) {
      const d = phaseDate(p);
      if (p.is_milestone && !done(p) && d && d >= today && d <= soonEnd) card.soon++;   /* «خلال 30 يوماً» نافذة صريحة في عنوانها، لا الفترة */
    }
    if (card.finance) card.finance.redRisks += (full.risks || []).filter(r => S(r.item_id) === S(w.id) && isRedOpen(r)).length;
  }
  const lv = { ...(L.orgId ? { f_o: L.orgId } : { f_o: '' }), ...(L.brandId ? { f_b: L.brandId } : {}) };
  const kinds = [...cards.values()].map(c => ({
    id: c.id, label: c.label, icon: c.icon, tone: c.tone, n: c.n, pfs: c.pfIds.size, health: c.health, soon: c.soon, finance: c.finance,
    split: L.top ? [...c.split].map(([id, n]) => ({ id, name: nameOf(orgs.get(id)), n }))
      .sort((a, b) => b.n - a.n || (orgs.get(a.id)?.sort_order ?? 0) - (orgs.get(b.id)?.sort_order ?? 0)) : [],
    href: '#board?' + new URLSearchParams({ ...lv, ...(c.pfIds.size ? { f_pf: [...c.pfIds].join(',') } : {}) }).toString()
  }));

  /* ─── 3. يحتاج قرارك ─── */
  const needs = [];
  /* ⏰ المتأخر: حكم الصحة الموحّد وحده (healthOf = verdictOf)، فيساوي عددُه «متأخر» في البطاقات والمجالس؛
     وأسوأ مرحلة أو معلم متأخر يشرحه. L1: المعلم أو المرحلة الفائتة على عمل حكمه غير «متأخر» ← «معلم متأخر» */
  for (const { w, cid, h } of workInfo) {
    if (h === 'paused') continue;   /* الموقوف (بنفسه أو بأبيه) لا يُعدّ متأخراً */
    const late = h === 'late';
    const worst = worstOverdue(phasesBy.get(S(w.id)) || [], today);
    if (!worst && !late) continue;
    const text = (worst ? '' : reasonOf?.(w)) || reasonText(late ? h : 'on_track', { worst, today, baseline: hasBaseline(w) });
    needs.push({ type: late ? 'late' : 'milestone_late', key: (late ? 'late:' : 'ms:') + S(w.id), weight: worst ? worst.days : 0, days: worst ? worst.days : null,
      title: nameOf(w), sub: text,
      href: '#item?id=' + enc(S(w.id)) + '&tab=plan', follow: !may(cid), cids: cid ? [cid] : [], ref: S(w.id) });
  }
  /* 🪑 المقاعد الشاغرة */
  if (seatsOn) for (const c of L.councils.filter(c => inCx(c.id))) {
    const sm = seatSummary(seatsOf(full, c));
    if (!sm.vacant) continue;
    needs.push({ type: 'seats', key: 'seats:' + S(c.id), weight: sm.vacant, title: fixCouncilName(nameOf(c)),
      sub: `${sm.vacant} من ${sm.total} مقاعد شاغرة`, href: councilHref(c.id, 'seats'), follow: !may(c.id), cids: [S(c.id)], ref: S(c.id) });
  }
  /* 📋 المتطلبات الناقصة: مجمّعة بالعنوان عبر المجالس */
  if (reqsOn) {
    const byTitle = new Map();
    for (const c of L.councils.filter(c => inCx(c.id))) {
      const follow = !may(c.id);   /* L3: المجموعة القابلة للفعل منفصلة عن «للمتابعة» */
      for (const r of reqsOf(full, c, today)) {
        if (r.status === 'done' || r.status === 'na') continue;
        const t = S(r.title).trim(), k = (follow ? 'f:' : 'a:') + t;
        const g = byTitle.get(k) || byTitle.set(k, { title: t, councils: [], overdue: 0, follow }).get(k);
        if (!g.councils.some(x => S(x.id) === S(c.id))) g.councils.push(c);
        if (r.overdue) g.overdue++;
      }
    }
    for (const g of byTitle.values()) {
      const one = g.councils.length === 1;
      needs.push({ type: 'reqs', key: (g.follow ? 'reqs-f:' : 'reqs:') + g.title, follow: g.follow, weight: g.councils.length + g.overdue, title: g.title,
        sub: one ? `ناقص في ${fixCouncilName(nameOf(g.councils[0]))}` : `ناقص في ${g.councils.length === 2 ? 'مجلسين' : count(g.councils.length, 'council')}`,
        href: one ? councilHref(g.councils[0].id, 'reqs') : level.orgId ? orgHref(level.orgId, { tab: 'councils', cv: 'reqs', ...(level.brandId ? { f_b: S(level.brandId) } : {}) })
          : '#councils?' + new URLSearchParams({ gv: 'councils', cv: 'reqs', f_o: '', ...(level.brandId ? { f_b: S(level.brandId) } : {}) }), cids: g.councils.map(c => S(c.id)), ref: g.title, overdue: g.overdue });
    }
  }
  /* ⚖ الخطة المقترحة: للمالك وحده (الاعتماد من لوحة المجلس) */
  if (owner) {
    /* S4: المجالس المنتظرة من plan-waiting-model (مصدر «لوحة المجلس» نفسه). مجلس واحد ← لوحته مباشرة، وأكثر ← قائمتها */
    const wait = plansWaiting(full, { level: L, access, year, only: onlyCouncils });
    if (!wait.empty) {
      needs.push({ type: 'approval', key: 'approval', weight: wait.counts.items + wait.counts.phases + wait.counts.milestones, title: `خطة ${year} المقترحة`,
        sub: waitingText(wait.counts) + (wait.n > 1 ? ` في ${inCouncils(wait.n)}` : '') + ' بانتظار الاعتماد', cids: wait.councils.map(c => c.id),   /* فلتر «المجلس» في «الطابور» يبقيه لمجلس منتظر */
       
        href: waitingHref(year, L, wait.n === 1 ? wait.councils[0].id : '') });
    }
  }
  /* 📥 اجتماعات MI الجديدة: للمالك وحده، ومن المحفوظ محلياً.
     P1a: في القمة كلها، وفي الكيان ما صُنّف له مؤكداً وحده (لا يُنسب اجتماع بلا كيان إلى كل كيان)؛ والاجتماع بلا مجلس، فوسم المجلس يخرجه */
  if (owner && miOn && !cxC && !L.brandId) {
    const fresh = (miRows || []).filter(r => !r.deleted_at && (r.state || 'new') === 'new')
      .filter(r => !L.orgId || miOrgOf(r, full) === S(L.orgId));
    const n = fresh.length;
    if (n) needs.push({ type: 'mi', key: 'mi', weight: n, title: `${n === 1 ? 'اجتماع جديد' : count(n, ['اجتماع جديد', 'اجتماعان جديدان', 'اجتماعات جديدة', 'اجتماعاً جديداً'])} من MI`,
      sub: 'بانتظار المراجعة والاستيراد', href: '#workshops?sub=mi', cids: [], ids: fresh.map(r => S(r.id)) });
  }
  /* ✅ المهام المستحقة: مهام اليوم والمتأخرة المفتوحة (P1a: المتأخرة كانت خارج الطابور) */
  /* مهام المستخدم نفسه: لا تُحجب بصلاحية الكتابة؛ وداخل المستوى بقاعدة «اليوم» نفسها، إلا غير المربوطة ففي القمة وحدها */
  const taskIn = tasksOn ? levelTest(full, L, { loose: false }) : null;
  if (tasksOn) for (const t of full.tasks || []) {
    const due = dueOf(t);
    if (!isOpenTask(t) || !isMine(t, me, full) || !due || due > today || !taskIn(t)) continue;
    const cid = taskCouncilId(full, t);
    if (!inCx(cid)) continue;
    const lateBy = due < today ? dayDiff(due, today) : 0;
    needs.push({ type: 'task', key: 'task:' + S(t.id), weight: lateBy * 10 + (Number(t.priority) || 2), title: S(t.title), overdue: lateBy,
      sub: (lateBy ? `متأخرة ${forDays(lateBy)}` : 'مستحقة اليوم') + (t.assignee ? ` ← ${S(t.assignee)}` : ''), href: '#tasks', cids: cid != null ? [S(cid)] : [], ref: S(t.id), due });
  }
  /* C1: المغلق هنا والمخطِّط ما زال مفتوحاً ← «فرق مع المخطِّط»؛ المفتوح وكل مهامه منجزة ← «جاهز للإغلاق» */
  /* D1: المكتمل بالحالة القديمة بلا closed_at ← «أغلقه رسمياً» (الفعل الجماعي «أغلق الكل» في الطابور) */
  if (closeOf) for (const w of live) {
    if (!needsFormalClose(w) || w.entity_type === 'منتج' || (full.products || []).some(p => S(p.id) === S(w.id))) continue;
    const home = resolveHome(w, full);
    const cid = S(home.councilId || pfs.get(S(home.portfolioId))?.council_id || '');
    const tb = (full.initiatives || []).some(x => S(x.id) === S(w.id)) ? 'initiatives' : 'projects';
    needs.push({ type: 'close_formal', key: 'close-formal:' + S(w.id), weight: 0, title: nameOf(w), sub: 'حالته «مكتمل» ولم يُغلق رسمياً',
      href: '#item?id=' + enc(S(w.id)) + '&act=close', follow: closeCan ? !closeCan(w) : !may(cid), cids: cid ? [cid] : [], ref: S(w.id), tb });
  }
  if (closeOf) for (const w of live) {
    if (isDone(w.status) || w.entity_type === 'منتج') continue;
    const st = closeOf(w);
    if (st !== 'closed_pending' && st !== 'ready') continue;
    const home = resolveHome(w, full);
    const cid = S(home.councilId || pfs.get(S(home.portfolioId))?.council_id || '');
    const id = enc(S(w.id));
    const cantClose = closeCan ? !closeCan(w) : !may(cid);   /* الصلاحية الواحدة لصفحة العمل (canCloseWork) */
    needs.push(st === 'closed_pending'
      ? { type: 'close_gap', key: 'close-gap:' + S(w.id), weight: 0, title: nameOf(w), sub: 'مغلق هنا ومهامه مفتوحة في المخطِّط',
          href: '#item?id=' + id + '&act=open-plan', acts: [{ label: 'أعد فتح هنا', href: '#item?id=' + id + '&act=reopen' }],
          follow: cantClose, cids: cid ? [cid] : [], ref: S(w.id) }
      : { type: 'close_ready', key: 'close-ready:' + S(w.id), weight: 0, title: nameOf(w), sub: 'كل مهامه منجزة ولم يُغلق بعد',
          href: '#item?id=' + id + '&act=close', follow: cantClose, cids: cid ? [cid] : [], ref: S(w.id) });
  }
  needs.sort((a, b) => NEED_TYPES[a.type].rank - NEED_TYPES[b.type].rank || b.weight - a.weight || a.title.localeCompare(b.title, 'ar'));
  for (const n of needs) Object.assign(n, { icon: NEED_TYPES[n.type].icon, label: NEED_TYPES[n.type].label, action: NEED_TYPES[n.type].action, follow: !!n.follow });
  /* L3: «يحتاج قرارك» = ما يقدر على فعله وحده (فيبقى «ينتظر قراري» صادقاً)؛ «للمتابعة» مجموعة بعددها */
  const act = needs.filter(n => !n.follow), follow = needs.filter(n => n.follow);
  /* L5 «قمرة القيادة»: الأرقام الثلاثة وقوائمها من مصدر واحد؛ العدد = طول القائمة (لا عدّ منفصل) */
  const riskRows = workInfo.filter(x => x.h === 'at_risk').map(({ w, cid }) => ({ type: 'risk', key: 'risk:' + S(w.id), ref: S(w.id), title: nameOf(w),
    sub: reasonOf?.(w) || 'معرّض للخطر بحكم الصحة', href: '#item?id=' + enc(S(w.id)) + '&tab=plan', follow: !may(cid) }))
    .sort((a, b) => a.title.localeCompare(b.title, 'ar'));
  /* P1a «كل رقم يفتح قائمته»: «على المسار» و«بلا خطة» و«موقوف» قوائم بالحكم نفسه (بلاطات «اليوم») */
  const rowsOf = (v, sub) => workInfo.filter(x => x.h === v).map(({ w, cid }) => ({ type: v, key: v + ':' + S(w.id), ref: S(w.id), title: nameOf(w),
    sub, href: '#item?id=' + enc(S(w.id)) + '&tab=plan', follow: !may(cid) })).sort((a, b) => a.title.localeCompare(b.title, 'ar'));
  const pulse = { late: needs.filter(n => n.type === 'late'), risk: riskRows, need: act,
    ok: rowsOf('on_track', 'على المسار'), noplan: rowsOf('noplan', 'بلا خطة مربوطة ولا مراحل'), paused: rowsOf('paused', 'موقوف: خارج عدّ التأخر') };

  /* ─── 1. العام ─── */
  const rings = targets.map(ringOf);
  const st = { approved: 0, proposed: 0, tbd: 0 };
  for (const t of rings) if (st[t.state] != null) st[t.state]++;
  const measured = rings.filter(t => t.ring != null);
  const overall = measured.length ? Math.round(measured.reduce((s, t) => s + t.ring, 0) / measured.length) : null;

  return {
    top: L.top, orgId: L.orgId, brandId: L.brandId, year, goal: S(goal),
    targets: { list: rings, empty: !rings.length, states: st, overall, adminHref: owner ? PLAN_ADMIN_HREF : null },
    kinds: seePf ? kinds : [], portfolios: seePf, works: works.length,
    pfTotal: seePf ? new Set([...cards.values()].flatMap(c => [...c.pfIds])).size : 0,   /* T3: «3 مسارات · 15 محفظة» */
    /* L1: عدد «متأخر» = عدد احتياجات «متأخر» (الحكم الموحّد)؛ L3: القابلة للفعل و«للمتابعة» معاً كما في #board */
    late: pulse.late.length,
    /* T1: المحدِّد الواحد (kpi-model.kpisOf) يقرأ هذه: «بلا خطة» بالحكم الموحّد، والقرارات الرسمية وحدها */
    noPlan: workInfo.filter(x => x.h === 'noplan').length,
    decisions: { works: works.filter(isPendingDecision).length, plans: needs.some(n => n.type === 'approval') ? 1 : 0,
      /* T1: القائمة نفسها التي عُدّت (أعمال حية غير منجزة بما فيها المنتجات) + الخطة للمالك */
      rows: works.filter(isPendingDecision).map(decisionRow),
      planHref: needs.find(n => n.type === 'approval')?.href || '' },
    pulse, counts: { late: pulse.late.length, risk: pulse.risk.length, need: pulse.need.length },
    needs: { all: act, top: act.slice(0, limit), more: Math.max(0, act.length - limit), empty: !act.length },
    follow: { all: follow, n: follow.length, empty: !follow.length }
  };
}

/* ─── L5 «قمرة القيادة»: الجملة والأرقام الثلاثة والأسهم ─── */
export const PULSE_KEYS = ['late', 'risk', 'need'];
export const PULSE = {
  late: { label: 'متأخر', icon: '⏰', title: 'الأعمال المتأخرة' },
  risk: { label: 'معرّض', icon: '⚠', title: 'الأعمال المعرّضة للخطر' },
  need: { label: 'يحتاج انتباهك', icon: '⚖', title: 'ما يحتاج انتباهك' },   /* T1: حجم الطابور، لا القرارات الرسمية */
  ok: { label: 'على المسار', icon: '✓', title: 'الأعمال على المسار' },
  noplan: { label: 'بلا خطة', icon: '📋', title: 'أعمال بلا خطة' },
  paused: { label: 'موقوف', icon: '⏸', title: 'الأعمال الموقوفة' }
};
/* P1a: قوائم أحكام الصحة كلها (بلاطات «اليوم»)؛ الأرقام الكبيرة الثلاثة تبقى PULSE_KEYS */
export const PULSE_LIST_KEYS = [...PULSE_KEYS, 'ok', 'noplan', 'paused'];
export const isPulseKey = (k) => PULSE_LIST_KEYS.includes(S(k));
/* حكم الصحة ← مفتاح قائمته */
export const HEALTH_LIST = Object.freeze({ late: 'late', at_risk: 'risk', on_track: 'ok', noplan: 'noplan', paused: 'paused' });
/* القائمة المستهدفة لرقم: الصفوف نفسها التي عُدّ منها الرقم */
export const pulseRows = (m, key) => (isPulseKey(key) && m?.pulse ? m.pulse[key] : []);

/* رابط القائمة: #structure?fh=…&f_o=…[&f_b=…] بالمستوى صريحاً (فتُبنى القائمة بالمستوى نفسه) */
export function pulseHref(key, level = {}) {
  const q = new URLSearchParams({ fh: key, f_o: S(level.orgId || '') });
  if (level.brandId) q.set('f_b', S(level.brandId));
  return ctxHref('#structure?' + q.toString());   /* P1a: بسياق الصفحة دائماً */
}

/* «العودة» من قائمة رقم إلى الصفحة التي فُتحت منها (bk) بالمستوى نفسه: «الكيانات»، أو صفحة الكيان، وإلا الملخص.
   بالسياق الافتراضي رابط الصفحة نفسه؛ وبغيره يحمله */
export function pulseBack({ orgId = '', brandId = '', orgName = '' } = {}, bk = '') {
  const lv = { f_o: S(orgId), ...(brandId ? { f_b: S(brandId) } : {}) };
  const [view, p, label] = bk === 'councils' ? ['councils', { ...lv, f_o: '' }, 'الكيانات'] : bk === 'org' && orgId ? ['org', { o: S(orgId), ...lv }, orgName || 'الكيان'] : ['home', lv, 'الملخص'];
  const href = `#${view}?` + new URLSearchParams(p).toString();
  return { href: isDefaultCtx(activeFilter()?.ctx) ? href : ctxHref(href), label: 'العودة إلى ' + label };
}

/* السهم مقابل السابق؛ بلا سابق ← null (لا سهم). كل الثلاثة: النقص تحسّن */
export function pulseArrow(now, prev) {
  if (prev == null || !Number.isFinite(Number(prev))) return null;
  const d = Number(now) - Number(prev);
  if (d > 0) return { dir: 'up', glyph: '↑', delta: d, label: `ارتفع ${d} عن السابق`, good: false };
  if (d < 0) return { dir: 'down', glyph: '↓', delta: -d, label: `انخفض ${-d} عن السابق`, good: true };
  return { dir: 'same', glyph: '=', delta: 0, label: 'بلا تغيّر عن السابق', good: null };
}

/* مفتاح الختم: المستخدم وبصمة صلاحيته والمستوى، فلا يُقارن رقم مستخدم برقم غيره على الجهاز نفسه */
export function pulseStampKey({ userId = '', role = '', views = null, councils = null } = {}, level = {}) {
  const fp = [S(role), views ? [...views].map(S).sort().join(',') : '*', councils ? [...councils].map(S).sort().join(',') : '*'].join('|');
  let h = 0;
  for (const ch of fp) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const lv = level.brandId ? `o:${level.orgId}:b:${level.brandId}` : level.orgId ? `o:${level.orgId}` : 'top';
  return `u:${S(userId) || 'anon'}#${h.toString(36)}#${lv}`;
}

/* الختم المحلي السابق (حين لا يكفي ختم الصحة): مرة لكل يوم؛ «السابق» = آخر يوم قبل اليوم.
   stored: { day, cur:{late,risk,need}, prev:{…}|null, rule } أو null ← { prev, next }
   P3: rule إصدار قاعدة الحكم؛ إن غاب أو اختلف فسابق «متأخر» و«معرّض» من قاعدة أخرى: يُترك، ويبقى «يحتاج انتباهك» */
export function rollStamp(stored, today, counts, rule) {
  const same = stored?.rule === rule, tag = rule ? { rule } : {};
  const ok = (o) => o && PULSE_KEYS.every(k => Number.isFinite(Number(o[k])));
  const keep = (o) => (!o || !Number.isFinite(Number(o.need)) ? null : same ? o : { need: o.need });
  const cur = Object.fromEntries(PULSE_KEYS.map(k => [k, Number(counts?.[k]) || 0]));
  if (!stored || !ok(stored.cur) || !stored.day) return { prev: null, next: { day: today, cur, prev: null, ...tag } };
  if (S(stored.day) < S(today)) { const prev = keep(stored.cur); return { prev, next: { day: today, cur, prev, ...tag } }; }
  const prev = keep(stored.prev);
  return { prev, next: { day: S(stored.day), cur, prev, ...tag } };
}
