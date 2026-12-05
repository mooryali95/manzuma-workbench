/**
 * push-model.js (v6.68)
 * إشعارات الدفع (Web Push): من يُشعَر بماذا، والتجميع، وساعات الهدوء، ومفاتيح منع التكرار.
 * وحدة نقية بلا استيراد: نسختها المطابقة في supabase/functions/_shared/push-model.js
 * تستعملها دالة push-send، فما يُختبر هنا هو ما يُرسل (tests/push-model.test.mjs).
 * swClickTarget وpickClient منسوختان نصاً في sw.js (عامل الخدمة لا يستورد وحدات)، ويحرسهما الاختبار.
 */

export const PUSH_TYPES = ['decision_pending', 'action_assigned', 'action_due', 'task_critical_late', 'proposal_pending', 'risk_red', 'risk_review', 'fin_stale'];
export const TYPE_LABELS = {
  decision_pending: 'قرار بانتظارك',
  action_assigned: 'تكليف أُسند إليك',
  action_due: 'تكليف مستحق اليوم أو متأخر',
  task_critical_late: 'مهمة حرجة متأخرة',
  proposal_pending: 'مقترح بانتظار الاعتماد',
  risk_red: 'خطر تحوّل إلى أحمر',          /* v6.70 */
  risk_review: 'موعد مراجعة خطر',
  fin_stale: 'مزامنة «رؤية» متوقفة',      /* WP1: للمالك وحده، بلا مبالغ */
};
/* أنواع للمالك وحده */
export const OWNER_ONLY = ['proposal_pending', 'fin_stale'];
/* أدوار المجلس التي تحسم القرار وتتابع الخطط (canWrite في المجلس: المالك والمحرر) */
export const DECIDE_ROLES = ['owner', 'editor'];
/* نافذة «أُسند حديثاً» */
export const ASSIGNED_WINDOW_MS = 24 * 3600000;

export const DEFAULT_PREFS = {
  types: { decision_pending: true, action_assigned: true, action_due: true, task_critical_late: true, proposal_pending: true, risk_red: true, risk_review: true, fin_stale: true },
  quiet_start: '22:00', quiet_end: '07:00', tz: 'Asia/Riyadh',
};

/* ─── الوقت (الرياض UTC+3 بلا توقيت صيفي، مطابق لـ riyadhToday في js/dates.js) ─── */
const DAY = 86400000;
const RIYADH_MS = 3 * 3600000;
const ms = (now) => (now instanceof Date ? now.getTime() : Number(now));
const pad = (n) => String(n).padStart(2, '0');
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)/;
const toMin = (s) => { const m = HHMM.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

export function riyadhDayISO(now = Date.now()) {
  const x = new Date(ms(now) + RIYADH_MS);
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
const dayStart = (now) => Date.parse(riyadhDayISO(now));

/* دقائق اليوم في المنطقة الزمنية */
export function minutesInTz(now = Date.now(), tz = 'Asia/Riyadh') {
  const t = ms(now);
  if (!tz || tz === 'Asia/Riyadh') return Math.floor(((t + RIYADH_MS) % DAY + DAY) % DAY / 60000);
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t));
    const h = Number(parts.find(p => p.type === 'hour').value) % 24, m = Number(parts.find(p => p.type === 'minute').value);
    return h * 60 + m;
  } catch { return Math.floor(((t + RIYADH_MS) % DAY + DAY) % DAY / 60000); }
}

export function normalizePrefs(row) {
  const r = row || {};
  const types = { ...DEFAULT_PREFS.types };
  const src = r.types && typeof r.types === 'object' ? r.types : {};
  for (const k of PUSH_TYPES) if (typeof src[k] === 'boolean') types[k] = src[k];
  const hm = (v, d) => { const m = HHMM.exec(String(v || '')); return m ? `${m[1]}:${m[2]}` : d; };
  return {
    types,
    quiet_start: hm(r.quiet_start, DEFAULT_PREFS.quiet_start),
    quiet_end: hm(r.quiet_end, DEFAULT_PREFS.quiet_end),
    tz: typeof r.tz === 'string' && r.tz ? r.tz : DEFAULT_PREFS.tz,
  };
}

/* ساعات الهدوء: [البداية، النهاية) وتلتف بعد منتصف الليل؛ البداية = النهاية تعني بلا هدوء */
export function inQuietHours(prefs, now = Date.now()) {
  const p = normalizePrefs(prefs);
  const s = toMin(p.quiet_start), e = toMin(p.quiet_end);
  if (s === null || e === null || s === e) return false;
  const m = minutesInTz(now, p.tz);
  return s < e ? (m >= s && m < e) : (m >= s || m < e);
}

/* متى ينتهي الهدوء (ISO)، أو الآن إن لم يكن هدوءاً */
export function nextAllowedAt(prefs, now = Date.now()) {
  const t = ms(now);
  if (!inQuietHours(prefs, t)) return new Date(t).toISOString();
  const p = normalizePrefs(prefs);
  const m = minutesInTz(t, p.tz), e = toMin(p.quiet_end);
  const wait = ((e - m) % 1440 + 1440) % 1440;
  return new Date(Math.floor(t / 60000) * 60000 + wait * 60000).toISOString();
}

/* ─── العدد بالعربية: نسخة مطابقة لـ count في js/ar.js (اختبار تطابق) ─── */
export const FORMS = {
  task: ['مهمة', 'مهمتان', 'مهام', 'مهمة'],
  decision: ['قرار', 'قراران', 'قرارات', 'قراراً'],
  action: ['تكليف', 'تكليفان', 'تكليفات', 'تكليفاً'],
  day: ['يوم', 'يومان', 'أيام', 'يوماً'],
  proposal: ['مقترح', 'مقترحان', 'مقترحات', 'مقترحاً'],
  item: ['عنصر', 'عنصران', 'عناصر', 'عنصراً'],
  alert: ['تنبيه', 'تنبيهان', 'تنبيهات', 'تنبيهاً'],
  risk: ['خطر', 'خطران', 'مخاطر', 'خطراً'],
};
const oneWord = (w) => /[ةى]$/.test(w.split(' ')[0]) ? 'واحدة' : 'واحد';
export function countAr(n, forms) {
  const f = typeof forms === 'string' ? FORMS[forms] : forms;
  if (!f) return String(n);
  const [one, two, few, many = one] = f;
  n = Number(n) || 0;
  if (n === 0) return `لا ${few}`;
  if (n === 1) return `${one} ${oneWord(one)}`;
  if (n === 2) return two;
  const mod = n % 100;
  if (mod >= 3 && mod <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
/* الصفة (أو الفعل) بعد العدد: [مفرد، مثنى، جمع 3–10، تمييز منصوب 11 فأكثر]؛ يتبع countAr (mod 100) */
export const adj = (n, [s, d, p = s, acc = s]) => {
  n = Number(n) || 0;
  const mod = n % 100;
  if (n === 1) return s;
  if (n === 2) return d;
  if (mod >= 3 && mod <= 10) return p;
  return n > 10 ? acc : s;
};

/* ─── الهيكل: المجلس والمحفظة للعنصر (مطابق لـ deriveCouncil في decisions-model) ─── */
function indexSnap(snap) {
  if (snap._idx) return snap._idx;
  const byId = (arr) => new Map((arr || []).map(r => [String(r.id), r]));
  const idx = { I: byId(snap.items), P: byId(snap.portfolios), C: byId(snap.concepts) };
  Object.defineProperty(snap, '_idx', { value: idx, enumerable: false });
  return idx;
}
/* { councilId, portfolioId } أو nulls */
export function placeOf(itemId, snap) {
  const { I, P, C } = indexSnap(snap);
  let cur = itemId == null ? null : String(itemId);
  const seen = new Set();
  while (cur && !seen.has(cur) && seen.size < 12) {
    seen.add(cur);
    const it = I.get(cur);
    if (!it) break;
    const pf = it.portfolio_override_id != null ? P.get(String(it.portfolio_override_id)) : null;
    if (pf?.council_id) return { councilId: pf.council_id, portfolioId: String(pf.id) };
    const c = it.parent_id != null ? C.get(String(it.parent_id)) : null;
    if (c) {
      const cpf = c.portfolio_id != null ? P.get(String(c.portfolio_id)) : null;
      const cc = c.council_id || cpf?.council_id;
      if (cc) return { councilId: cc, portfolioId: cpf ? String(cpf.id) : null };
    }
    cur = it.parent_item_id != null ? String(it.parent_item_id) : null;
  }
  return { councilId: null, portfolioId: null };
}

/* ─── المهام الحرجة المتأخرة: فرع الحرجة من planTaskSignals في health-model ─── */
const isSummaryAt = (tasks, i) => !!(tasks[i + 1] && (tasks[i + 1].level || 0) > (tasks[i].level || 0));
const isSummaryTask = (tasks, i) => typeof tasks?.[i]?.isSummary === 'boolean' ? tasks[i].isSummary : isSummaryAt(tasks, i);
export function lateCriticalTasks(planData, today) {
  const tasks = (planData?.tasks || []).filter(Boolean);
  const out = [];
  tasks.forEach((t, i) => {
    if (isSummaryTask(tasks, i) || (Number(t.percent) || 0) >= 100 || !(t.finish && t.finish < today)) return;
    if (t.critical) out.push({ uid: String(t.id ?? t.uid ?? i), name: String(t.name || ''), finish: t.finish });
  });
  return out;
}

/* ─── مفاتيح منع التكرار ─── */
export function hashStr(s) {
  let h = 5381;
  const x = String(s || '');
  for (let i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const DAILY = ['action_due', 'task_critical_late', 'risk_review', 'fin_stale'];
/* الأنواع اليومية تُكرَّر مرة في اليوم؛ غيرها مرة واحدة (والقرار المنتظر يتجدد إن تغيّر نصه) */
export function dedupeKey(type, id, dayISO, extra = '') {
  if (DAILY.includes(type)) return `${type}:${id}:${dayISO}`;
  return extra ? `${type}:${id}:${extra}` : `${type}:${id}`;
}

/* ─── الروابط (صيغة الموجّه: #view?key=value، و«council» يضبط النطاق في deriveScope) ─── */
const qs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
export function deepLink(ev) {
  if (!ev) return '/';
  if (ev.type === 'proposal_pending') return '/#admin?' + qs({ modal: 'proposals' });
  if (ev.type === 'fin_stale') return '/#admin?' + qs({ tab: 'ruya' });
  if (ev.itemId != null) {
    const tab = ev.type === 'task_critical_late' ? 'plan' : (ev.type === 'risk_red' || ev.type === 'risk_review') ? 'finance' : 'decisions';
    return '/#item?' + qs({ id: ev.itemId, council: ev.councilId, tab });
  }
  if (ev.portfolioId) return '/#portfolio?' + qs({ pf: ev.portfolioId, council: ev.councilId });
  if (ev.councilId) return '/#orbit?' + qs({ c: ev.councilId });
  return '/#today';
}

/* ─── من يُشعَر بماذا ─── */
/* user: { id, isOwner, councils: { [cid]: councilRole } }؛ snapshot: { items, concepts, portfolios, decisions, plans, proposals } */
export function roleIn(user, cid) {
  if (user?.isOwner) return 'owner';
  if (cid == null) return null;
  return (user?.councils && user.councils[cid]) || null;
}
const clip = (s, n) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };

/* v6.69: دورة الحياة (v6.64) — life = lifeOf({orgs, councils, portfolios, concepts}) من lifecycle-model تمرّره push-send
   (v6.71: أرشفة الكيان تُخفي مجالسه؛ والجمهور يشمل منح الكيان عبر wb_council_role_for في الخادم)
   (الوحدة بلا استيراد). المؤرشف والمحذوف (بالوراثة أيضاً) خارج كل الإشعارات، والموقوف خارج تذكيرات التأخر. */
const ITEM_TB = 'projects';
function itemLife(snap, life) {
  const { I } = indexSnap(snap);
  const memo = new Map();
  const st = (id, depth = 0) => {
    const k = String(id);
    if (memo.has(k)) return memo.get(k);
    const it = I.get(k);
    let r = it ? 'active' : 'gone';
    if (it && (it.is_active === false || it.deleted_at)) r = 'gone';
    else if (it && life) r = !life.isLive(ITEM_TB, it) ? 'gone' : life.isPaused(ITEM_TB, it) ? 'paused' : 'active';
    if (r !== 'gone' && it?.parent_item_id != null && depth < 12) {
      const up = st(it.parent_item_id, depth + 1);
      if (up === 'gone' && I.has(String(it.parent_item_id))) r = 'gone';
      else if (up === 'paused') r = 'paused';
    }
    memo.set(k, r);
    return r;
  };
  return { live: (id) => st(id) !== 'gone', paused: (id) => st(id) === 'paused' };
}

export function eventsFor(user, snap, now = Date.now(), { decideRoles = DECIDE_ROLES, life = null } = {}) {
  const out = [];
  if (!user?.id || !snap) return out;
  const L = itemLife(snap, life);
  const deadCouncil = (cid) => cid != null && (snap.councils || []).some(c => String(c.id) === String(cid) && (c.deleted_at || (life && !life.isLive('councils', c))));
  const day = riyadhDayISO(now);
  const t0 = dayStart(now);
  const { P } = indexSnap(snap);
  const pfName = (id) => (id != null && P.get(String(id))?.name_ar) || '';
  const canDecide = (cid) => decideRoles.includes(roleIn(user, cid));
  const push = (ev) => out.push({ ...ev, portfolioName: pfName(ev.portfolioId), url: deepLink(ev) });

  /* القرار المنتظر */
  for (const it of snap.items || []) {
    const q = String(it.orbit_decision || '').trim();
    if (!q || !L.live(it.id)) continue;
    const pl = placeOf(it.id, snap);
    if (!pl.councilId || !canDecide(pl.councilId)) continue;
    push({ type: 'decision_pending', key: dedupeKey('decision_pending', it.id, day, hashStr(q)), councilId: pl.councilId, portfolioId: pl.portfolioId,
      itemId: String(it.id), title: clip(it.name, 80), detail: clip(q, 120) });
  }

  /* التكليفات: لصاحبها بالمعرّف فقط، والمُبطَل والمُصحَّح خارجها */
  const superseded = new Set((snap.decisions || []).filter(d => d.supersedes_id != null && !d.voided_at).map(d => String(d.supersedes_id)));
  for (const d of snap.decisions || []) {
    if (!d.action || d.action_done_at || d.voided_at || superseded.has(String(d.id))) continue;
    if (!d.action_owner_id || String(d.action_owner_id) !== String(user.id)) continue;
    if (d.item_id != null && !L.live(d.item_id)) continue;
    const pl = d.item_id != null ? placeOf(d.item_id, snap) : { councilId: null, portfolioId: null };
    const cid = d.council_id || pl.councilId;
    if (!roleIn(user, cid) || deadCouncil(cid)) continue;
    const base = { councilId: cid, portfolioId: pl.portfolioId, itemId: d.item_id != null ? String(d.item_id) : null, title: clip(d.action, 100), decisionId: String(d.id) };
    const at = Date.parse(d.decided_at || d.created_at || d.updated_at || '');
    const assignedKey = dedupeKey('action_assigned', d.id, day, String(d.action_owner_id));
    const recent = Number.isFinite(at) && ms(now) - at <= ASSIGNED_WINDOW_MS && ms(now) >= at - 60000;
    const left = d.action_due ? Math.round((Date.parse(d.action_due) - t0) / DAY) : NaN;
    /* تكليف واحد = إشعار واحد: المستحق يغني عن «أُسند حديثاً»، ويُسجَّل المفتاحان معاً */
    if (Number.isFinite(left) && left <= 0) {
      push({ ...base, type: 'action_due', key: dedupeKey('action_due', d.id, day), left,
        alsoKeys: recent ? [assignedKey] : [],
        detail: left === 0 ? 'مستحق اليوم' : `متأخر ${countAr(-left, 'day')}` });
    } else if (recent) {
      push({ ...base, type: 'action_assigned', key: assignedKey });
    }
  }

  /* المهام الحرجة المتأخرة: لمن يحسم في مجلس العنصر */
  const plans = new Map((snap.plans || []).filter(p => p && !p.is_deleted).map(p => [String(p.id), p]));
  for (const it of snap.items || []) {
    if (!it.planner_project_id || !L.live(it.id) || L.paused(it.id)) continue;
    const plan = plans.get(String(it.planner_project_id));
    if (!plan) continue;
    const pl = placeOf(it.id, snap);
    if (!pl.councilId || !canDecide(pl.councilId)) continue;
    for (const t of lateCriticalTasks(plan.data, day)) {
      push({ type: 'task_critical_late', key: dedupeKey('task_critical_late', `${it.id}/${t.uid}`, day), councilId: pl.councilId, portfolioId: pl.portfolioId,
        itemId: String(it.id), title: clip(t.name, 80), detail: clip(it.name, 60) });
    }
  }

  /* v6.70: المخاطر — لمن يحسم في مجلس العمل (ولصاحب الخطر المسمّى إن طابق اسمه). لا مبالغ في الإشعارات.
     المؤرشف والمحذوف والموقوف (بنفسه أو تبعاً لأبيه) خارجها. */
  for (const r of snap.risks || []) {
    if (!r || r.deleted_at || r.status === 'closed') continue;
    if (!L.live(r.item_id) || L.paused(r.item_id)) continue;
    const it = indexSnap(snap).I.get(String(r.item_id));
    if (!it) continue;
    const pl = placeOf(it.id, snap);
    if (!pl.councilId || deadCouncil(pl.councilId)) continue;
    const named = user.name && r.owner_name && String(r.owner_name).trim() === String(user.name).trim() && roleIn(user, pl.councilId);
    if (!canDecide(pl.councilId) && !named) continue;
    const base = { councilId: pl.councilId, portfolioId: pl.portfolioId, itemId: String(it.id), riskId: String(r.id) };
    const score = Number(r.score ?? (Number(r.likelihood) || 0) * (Number(r.impact) || 0));
    const redDay = r.red_since ? riyadhDayISO(Date.parse(r.red_since)) : null;
    if (score >= 15 && redDay === day) {
      push({ ...base, type: 'risk_red', key: dedupeKey('risk_red', r.id, day, redDay), title: `خطر أحمر: ${clip(r.title, 80)} — ${clip(it.name, 60)}`, detail: `الدرجة ${score}` });
    }
    if (r.review_date && String(r.review_date).slice(0, 10) <= day) {
      push({ ...base, type: 'risk_review', key: dedupeKey('risk_review', r.id, day), title: `موعد مراجعة خطر: ${clip(r.title, 80)}`, detail: clip(it.name, 60) });
    }
  }

  /* WP1: صحة مزامنة «رؤية» — المالك وحده، مرة في اليوم ما دامت متوقفة؛ لا مبالغ ولا أسماء أعمال */
  if (user.isOwner && snap.ruyaSync) {
    const h = finSyncHealth(snap.ruyaSync, now);
    if (h.stale) {
      push({ type: 'fin_stale', key: dedupeKey('fin_stale', 'ruya', day), councilId: null, portfolioId: null, itemId: null,
        title: h.reason === 'fails' ? `${countAr(h.fails, FIN_FAIL_FORMS)} ${adj(h.fails, ['متتالٍ', 'متتاليان', 'متتالية', 'متتالياً'])} في مزامنة «رؤية»` : 'بيانات «رؤية» أقدم من ساعتين',
        detail: 'افتح «الإدارة ← رؤية» وشغّل «حدّث الآن»' });
    }
  }

  /* المقترحات: المالك وحده */
  if (user.isOwner) {
    for (const p of snap.proposals || []) {
      if (p.status !== 'pending') continue;
      push({ type: 'proposal_pending', key: dedupeKey('proposal_pending', p.id, day), councilId: null, portfolioId: null, itemId: null,
        title: clip(p.summary_ar || p.target_table || 'مقترح', 80) });
    }
  }
  return out;
}

/* ─── WP1: صحة مزامنة «رؤية» من سجلها (wb_ruya_sync_log، الأحدث أولاً) ───
   متوقفة إن فشلت آخر FIN_MAX_FAILS محاولات متتالية، أو مضى على آخر نجاح أكثر من FIN_MAX_AGE_MS.
   بلا سجل إطلاقاً = الربط لم يُفعَّل بعد (لا تنبيه). الكتالوج لا يُحتسب (ليس مزامنة أرقام). */
export const FIN_MAX_FAILS = 3;
export const FIN_MAX_AGE_MS = 2 * 3600000;
const FIN_FAIL_FORMS = ['إخفاق', 'إخفاقان', 'إخفاقات', 'إخفاقاً'];
export function finSyncHealth(log, now = Date.now(), { maxFails = FIN_MAX_FAILS, maxAgeMs = FIN_MAX_AGE_MS } = {}) {
  const rows = (log || []).filter(r => r && r.mode !== 'catalog' && r.mode !== 'check')
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  if (!rows.length) return { stale: false, reason: null, fails: 0, lastOkAt: null };
  let fails = 0;
  for (const r of rows) { if (r.ok) break; fails++; }
  const okRow = rows.find(r => r.ok);
  const lastOkAt = okRow ? okRow.at : null;
  const age = lastOkAt ? ms(now) - Date.parse(lastOkAt) : Infinity;
  if (fails >= maxFails) return { stale: true, reason: 'fails', fails, lastOkAt };
  if (age > maxAgeMs) return { stale: true, reason: 'age', fails, lastOkAt };
  return { stale: false, reason: null, fails, lastOkAt };
}

export function filterByPrefs(events, prefs) {
  const p = normalizePrefs(prefs);
  return (events || []).filter(e => p.types[e.type] !== false);
}

/* ─── التجميع: نوع × محفظة؛ واحد = رسالة مفردة، وأكثر = «3 مهام متأخرة في محفظة النمو» ─── */
const pfPhrase = (name) => !name ? '' : (/^محفظة/.test(name) ? name : 'محفظة ' + name);
function groupText(type, n, pf) {
  const where = pf ? ` في ${pf}` : '';
  switch (type) {
    case 'decision_pending': return `${countAr(n, 'decision')} ${adj(n, ['ينتظر', 'ينتظران', 'تنتظر', 'ينتظر'])} قرارك${where}`;
    case 'action_assigned': return `${countAr(n, 'action')} ${adj(n, ['جديد', 'جديدان', 'جديدة', 'جديداً'])} ${adj(n, ['أُسند', 'أُسندا', 'أُسندت', 'أُسند'])} إليك${where}`;
    case 'action_due': return `${countAr(n, 'action')} ${adj(n, ['مستحق', 'مستحقان', 'مستحقة', 'مستحقاً'])} أو ${adj(n, ['متأخر', 'متأخران', 'متأخرة', 'متأخراً'])}${where}`;
    case 'task_critical_late': return `${countAr(n, 'task')} ${adj(n, ['متأخرة', 'متأخرتان', 'متأخرة', 'متأخرة'])}${where}`;
    case 'proposal_pending': return `${countAr(n, 'proposal')} بانتظار الاعتماد`;
    case 'risk_red': return `${countAr(n, 'risk')} ${adj(n, ['تحوّل', 'تحوّلا', 'تحوّلت', 'تحوّل'])} إلى الأحمر${where}`;
    case 'risk_review': return `${countAr(n, 'risk')} ${adj(n, ['يستحق', 'يستحقان', 'تستحق', 'يستحق'])} المراجعة${where}`;
    case 'fin_stale': return 'مزامنة «رؤية» متوقفة';
    default: return countAr(n, 'item');
  }
}
export function groupEvents(events) {
  const groups = new Map();
  for (const e of events || []) {
    const g = `${e.type}:${e.portfolioId || e.councilId || '-'}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(e);
  }
  const out = [];
  for (const [tag, evs] of groups) {
    const first = evs[0];
    const keysOf = (list) => list.flatMap(e => [e.key, ...(e.alsoKeys || [])]);
    const label = TYPE_LABELS[first.type] || 'إشعار';
    if (evs.length === 1) {
      out.push({ type: first.type, title: label, body: [first.title, first.detail].filter(Boolean).join(' · '), url: first.url, tag, keys: keysOf(evs), count: 1 });
    } else {
      const pf = pfPhrase(first.portfolioName);
      const sameItem = evs.every(e => e.itemId && e.itemId === first.itemId);
      const url = first.type === 'proposal_pending' ? first.url
        : sameItem ? first.url
        : deepLink({ type: first.type, portfolioId: first.portfolioId, councilId: first.councilId });
      out.push({ type: first.type, title: label, body: groupText(first.type, evs.length, pf), url, tag, keys: keysOf(evs), count: evs.length });
    }
  }
  return out;
}

export function payloadFor(group, now = Date.now()) {
  const p = { title: clip(group.title, 80), body: clip(group.body, 240), url: String(group.url || '/').slice(0, 600), tag: String(group.tag || '').slice(0, 120), ts: ms(now) };
  return p;
}
/* topic في Web Push: حتى 32 حرفاً من أبجدية base64url */
export const topicOf = (tag) => ('t' + hashStr(tag) + hashStr('x' + tag)).slice(0, 32);

/* ─── سقف لكل مستخدم في الدورة: أكثر من MAX_GROUPS مجموعة تُطوى في ملخص واحد ─── */
export const MAX_GROUPS = 3;
const SUMMARY_FORMS = {
  decision_pending: 'decision', action_assigned: 'action', action_due: 'action', task_critical_late: 'task', proposal_pending: 'proposal',
  risk_red: 'risk', risk_review: 'risk', fin_stale: 'alert',
};
const SUMMARY_ADJ = {
  decision_pending: ['ينتظر', 'ينتظران', 'تنتظر', 'ينتظر'],
  action_assigned: ['جديد', 'جديدان', 'جديدة', 'جديداً'],
  action_due: ['مستحق', 'مستحقان', 'مستحقة', 'مستحقاً'],
  task_critical_late: ['متأخرة', 'متأخرتان', 'متأخرة', 'متأخرة'],
  proposal_pending: ['معلّق', 'معلّقان', 'معلّقة', 'معلّقاً'],
  risk_red: ['أحمر', 'أحمران', 'حمراء', 'أحمر'],
  risk_review: ['للمراجعة', 'للمراجعة', 'للمراجعة', 'للمراجعة'],
  fin_stale: ['مالي', 'ماليان', 'مالية', 'مالياً'],
};
export function summarizeGroups(groups) {
  const by = new Map();
  for (const g of groups || []) by.set(g.type, (by.get(g.type) || 0) + (g.count || 1));
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  const parts = PUSH_TYPES.filter(t => by.has(t)).map(t => `${countAr(by.get(t), SUMMARY_FORMS[t])} ${adj(by.get(t), SUMMARY_ADJ[t])}`);
  return {
    type: 'summary', title: `${countAr(total, 'alert')} ${adj(total, ['جديد', 'جديدان', 'جديدة', 'جديداً'])}`,
    body: parts.join('، '), url: '/#today', tag: 'summary', keys: (groups || []).flatMap(g => g.keys), count: total,
  };
}
export function capGroups(groups, max = MAX_GROUPS) {
  return (groups || []).length > max ? [summarizeGroups(groups)] : (groups || []);
}

/* ─── أول اشتراك: الأحداث «مرة واحدة» القائمة قبل الاشتراك تُسجَّل بلا إرسال (الجديد وحده يُشعَر به) ─── */
export const SEED_KEY = 'seed';
export const isDailyKey = (k) => /^(action_due|task_critical_late|risk_review|fin_stale|test):/.test(String(k || ''));

/* ─── الخطة الكاملة لدورة إرسال (الدالة تنفّذ الإدخال والإخراج فقط) ───
   audience: [{ user_id, role, councils }]؛ prefsMap: Map(uid → صف)؛ logged: Map(uid → Set(keys))
   مستخدم بلا SEED_KEY في سجله جديد: يُعاد له seedKeys (مفاتيح «مرة واحدة» + SEED_KEY) لتُسجَّل بلا إرسال،
   ويُرسل له اليومي وحده (المستحق والمتأخر حقيقي اليوم).
   يعيد [{ userId, quiet, seedKeys, groups:[{ payload, keys, topic }] }] */
export function planSends(audience, prefsMap, snap, logged, now = Date.now(), opts = {}) {
  const out = [];
  for (const a of audience || []) {
    const user = { id: a.user_id, isOwner: a.role === 'owner', councils: a.councils || {} };
    const prefs = normalizePrefs(prefsMap?.get?.(a.user_id));
    if (inQuietHours(prefs, now)) { out.push({ userId: a.user_id, quiet: true, groups: [] }); continue; }
    const seen = logged?.get?.(a.user_id) || new Set();
    const all = eventsFor(user, snap, now, opts);
    let seedKeys = [];
    let fresh = all;
    if (!seen.has(SEED_KEY)) {
      const once = all.filter(e => !isDailyKey(e.key));
      seedKeys = [SEED_KEY, ...once.flatMap(e => [e.key, ...(e.alsoKeys || [])])];
      fresh = all.filter(e => isDailyKey(e.key));
    }
    const evs = filterByPrefs(fresh, prefs).filter(e => !seen.has(e.key));
    const groups = capGroups(groupEvents(evs), opts.maxGroups ?? MAX_GROUPS)
      .map(g => ({ payload: payloadFor(g, now), keys: g.keys, topic: topicOf(g.tag) }));
    out.push({ userId: a.user_id, quiet: false, seedKeys, groups });
  }
  return out;
}

/* ─── حالة نافذة الإعدادات ─── */
export function pushSettingsState({ supported = false, permission = 'default', ios = false, standalone = false, subscribed = false, isOwner = false } = {}) {
  const types = PUSH_TYPES.filter(t => isOwner || !OWNER_ONLY.includes(t));
  let mode;
  if (ios && !standalone) mode = 'ios-install';
  else if (!supported) mode = 'unsupported';
  else if (permission === 'denied') mode = 'blocked';
  else mode = subscribed ? 'on' : 'off';
  return { mode, showIosGuide: mode === 'ios-install', canToggle: mode === 'on' || mode === 'off', types };
}

/* ─── عامل الخدمة: منسوختان نصاً في sw.js ─── */
export function swClickTarget(data, origin) {
  try {
    const u = new URL(String((data && data.url) || '/'), origin);
    return u.origin === origin ? u.href : origin + '/';
  } catch (e) { return origin + '/'; }
}

export function pickClient(clients, targetUrl) {
  let origin = '';
  try { origin = new URL(targetUrl).origin; } catch (e) { return null; }
  const same = (clients || []).filter(function (c) { try { return new URL(c.url).origin === origin; } catch (e) { return false; } });
  return same.find(function (c) { return c.focused; }) || same.find(function (c) { return c.visibilityState === 'visible'; }) || same[0] || null;
}
