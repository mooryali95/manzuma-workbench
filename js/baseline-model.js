/**
 * baseline-model.js  (م1 «الأساس الآمن» — docs/BASELINE_CONCEPT.md §7.4)
 * دوال نقية بلا DOM للقطات (Snapshots): التطبيع (canonical JSON) والبصمة (SHA-256) وشجرة العضوية والتجميع (roll-up).
 * مرآة wb_snap_capture في supabase/migrations/v6_85_snap_core.sql:
 *  - canonical(v) يطابق نص jsonb في Postgres (jsonb::text): المفاتيح مرتّبة بطول بايتات UTF-8 ثم بايتياً،
 *    والفواصل «, » و«: ». فالبصمة المحسوبة هنا للأعداد الصحيحة والنصوص والتواريخ النصية تطابق بصمة الخادم.
 *    (العشري غير الصحيح قد يختلف تمثيله بين JS وnumeric؛ الحقول الملتقطة اليوم نصوص وأعداد صحيحة.)
 *  - الإسقاطة القانونية تحذف المتطاير (VOLATILE) فلا تتغير البصمة بلا تغيير حقيقي.
 *  - بصمة الجذر: SHA-256 لأسطر «entity:row_id:row_hash» مرتّبة بالكيان ثم المعرّف، مفصولة بسطر جديد.
 *  - التجميع: لكل عقدة = نفسها + مجموع أبنائها (مجموع الأبناء = الأب).
 * لا مبالغ مالية في م1 (المالية في م4 مع القناع).
 */
import { latePhase } from './metrics.js';

export const SNAP_SCOPES = ['org', 'council', 'portfolio', 'project'];
export const SNAP_SCOPE_LABEL = { org: 'الكيان', council: 'المجلس', portfolio: 'المحفظة', project: 'العمل' };
export const SNAP_KIND_LABEL = { manual: 'يدوية', scheduled: 'دورية', event: 'حدث حوكمي', pre_action: 'قبل فعل حساس', migrated: 'مُرحَّلة' };
/* v6.89 (م5): سبب اللقطة التلقائية من trigger_ref */
export const SNAP_EVENT_LABEL = { decision: 'اعتماد قرار', phase_gate: 'بوابة مرحلة', milestone_gate: 'بوابة معلم', archive: 'قبل الأرشفة', restore: 'بعد الاستعادة' };
export const SNAP_CADENCE_LABEL = { weekly: 'أسبوعية', monthly: 'شهرية' };
export function snapCause(snap) {
  const r = snap?.trigger_ref || null;
  if (!r) return null;
  if (r.legacy_id) return `من خط أساس قديم${r.legacy_name ? ` «${r.legacy_name}»` : ''}`;   /* v6.90 (م6) */
  if (r.queued) return 'طُلبت دون اتصال';
  if (r.event && SNAP_EVENT_LABEL[r.event]) return SNAP_EVENT_LABEL[r.event];
  if (r.cadence && SNAP_CADENCE_LABEL[r.cadence]) return `${SNAP_CADENCE_LABEL[r.cadence]}${r.period ? ` ${r.period}` : ''}`;
  return null;
}
export const ENTITY_LABEL = { org: 'كيان', council: 'مجلس', portfolio: 'محفظة', concept: 'خط', item: 'عمل', phase: 'مرحلة' };
/* حقول متطايرة لا تدخل البصمة (تطابق v_drop في wb_snap_capture) */
export const VOLATILE = ['updated_at', 'updated_by'];
export const NAME_MAX = 200;
export const NOTE_MAX = 2000;

const enc = new TextEncoder();
function byteCmp(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return x.length - y.length;   /* Postgres jsonb: الأقصر أولاً */
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/* نص jsonb القانوني */
export function canonical(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(', ') + ']';
  if (typeof v === 'object') {
    const keys = Object.keys(v).filter(k => v[k] !== undefined).sort(byteCmp);
    return '{' + keys.map(k => JSON.stringify(k) + ': ' + canonical(v[k])).join(', ') + '}';
  }
  return 'null';
}

/* الإسقاطة: بلا المتطاير ولا الحقول المشتقة في العميل (_x) */
export function projectRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (v === undefined || k.startsWith('_') || VOLATILE.includes(k)) continue;
    out[k] = v;
  }
  return out;
}

export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(String(text)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const rowHash = (data) => sha256Hex(canonical(data));

const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function rootLines(members) {
  return [...members].sort((a, b) => ord(a.entity, b.entity) || ord(String(a.row_id), String(b.row_id)))
    .map(m => `${m.entity}:${m.row_id}:${m.row_hash}`).join('\n');
}
export const rootHash = (members) => sha256Hex(rootLines(members));

/* الصيغة الست عشرية من bytea في PostgREST (\x…) */
export const hexOf = (h) => (h == null ? null : String(h).replace(/^\\x/, '').toLowerCase());

/* النطاق من فلاتر الصفحة (parseScoped): الأضيق المفرد أولاً */
export function captureScopeFrom(f = {}) {
  const one = (a) => (Array.isArray(a) && a.length === 1 ? String(a[0]) : null);
  if (one(f.pf)) return { scope_type: 'portfolio', scope_id: one(f.pf) };
  if (one(f.c) && !f._cFromO) return { scope_type: 'council', scope_id: one(f.c) };
  if (one(f.o)) return { scope_type: 'org', scope_id: one(f.o) };
  if (one(f.c)) return { scope_type: 'council', scope_id: one(f.c) };
  return null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dateOf = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
const progressOf = (v) => (/^\d{1,3}$/.test(String(v ?? '')) ? Math.min(100, Number(v)) : null);
const alive = (r) => r && r.is_active !== false && !r.deleted_at;
const S = (v) => (v == null ? null : String(v));

/**
 * أعضاء اللقطة من حالة بشكل المخزن المحلي (orgs, councils, portfolios, concepts, products|initiatives|projects, project_phases).
 * يعيد [{ key, entity, row_id, parent_key, council_id, data }] أو null إن لم يوجد النطاق.
 * الشجرة (كما في wb_snap_capture): كيان ← مجالس ← محافظ ← خطوط (تحت محفظتها إن كانت في النطاق وإلا تحت المجلس) ← أعمال ← مراحل.
 * opts.defaultCouncil: مجلس السجلات بلا council_id (المحلي: council_manzuma).
 */
export function buildMembers(state, scopeType, scopeId, { defaultCouncil = null } = {}) {
  const st = state || {};
  const id = S(scopeId);
  const out = [];
  const keys = new Set();
  const add = (entity, row, parentKey, councilId) => {
    const key = `${entity}:${row.id}`;
    if (keys.has(key)) return;
    keys.add(key);
    out.push({ key, entity, row_id: S(row.id), parent_key: parentKey, council_id: S(councilId), data: projectRow(row) });
  };
  const has = (k) => keys.has(k);
  const kc = (k) => S(k.council_id ?? defaultCouncil);
  const pc = (p) => S(p.council_id ?? defaultCouncil);
  const items = ['products', 'initiatives', 'projects'].flatMap(t => st[t] || []).filter(alive);
  const concepts = (st.concepts || []).filter(alive);

  if (scopeType === 'org') {
    const o = (st.orgs || []).find(x => S(x.id) === id && !x.deleted_at);
    if (!o) return null;
    add('org', o, null, null);
    for (const c of (st.councils || []).filter(c => S(c.org_id) === id && !c.deleted_at)) add('council', c, `org:${id}`, c.id);
  } else if (scopeType === 'council') {
    const c = (st.councils || []).find(x => S(x.id) === id && !x.deleted_at);
    if (!c) return null;
    add('council', c, null, c.id);
  } else if (scopeType === 'portfolio') {
    const p = (st.portfolios || []).find(x => S(x.id) === id && !x.deleted_at);
    if (!p) return null;
    add('portfolio', p, null, pc(p));
    for (const k of concepts.filter(k => S(k.portfolio_id) === id)) add('concept', k, `portfolio:${id}`, kc(k));
  } else if (scopeType === 'project') {
    const it = items.find(x => S(x.id) === id);
    if (!it) return null;
    const k = (st.concepts || []).find(x => S(x.id) === S(it.parent_id));
    add('item', it, null, k ? kc(k) : defaultCouncil);
  } else return null;

  if (scopeType === 'org' || scopeType === 'council') {
    const cs = new Set(out.filter(m => m.entity === 'council').map(m => m.row_id));
    for (const p of (st.portfolios || []).filter(p => !p.deleted_at && cs.has(pc(p)))) add('portfolio', p, `council:${pc(p)}`, pc(p));
    for (const k of concepts.filter(k => cs.has(kc(k))))
      add('concept', k, has(`portfolio:${k.portfolio_id}`) ? `portfolio:${k.portfolio_id}` : `council:${kc(k)}`, kc(k));
  }
  if (scopeType !== 'project') {
    const byConcept = new Map((st.concepts || []).map(k => [S(k.id), k]));
    for (const it of items) {
      const k = byConcept.get(S(it.parent_id));
      if (!k) continue;
      const inScope = scopeType === 'portfolio'
        ? S(it.portfolio_override_id ?? k.portfolio_id) === id
        : has(`concept:${k.id}`);
      if (!inScope) continue;
      add('item', it, has(`concept:${k.id}`) ? `concept:${k.id}` : `portfolio:${id}`, kc(k));
    }
  }
  const itemCouncil = new Map(out.filter(m => m.entity === 'item').map(m => [m.row_id, m.council_id]));
  for (const ph of st.project_phases || []) {
    const iid = S(ph.item_id);
    if (itemCouncil.has(iid)) add('phase', ph, `item:${iid}`, itemCouncil.get(iid));
  }
  return withPaths(out);
}

/* المسار المادي من الجذر (key/key/…)؛ ما لا يصل إلى الجذر يُسقط */
export function withPaths(members) {
  const byKey = new Map(members.map(m => [m.key, m]));
  const path = new Map();
  const resolve = (m, seen = new Set()) => {
    if (path.has(m.key)) return path.get(m.key);
    if (seen.has(m.key)) return null;
    seen.add(m.key);
    let p = null;
    if (m.parent_key == null) p = m.key;
    else { const par = byKey.get(m.parent_key); const pp = par ? resolve(par, seen) : null; p = pp ? `${pp}/${m.key}` : null; }
    path.set(m.key, p);
    return p;
  };
  return members.map(m => ({ ...m, path: resolve(m) })).filter(m => m.path)
    .sort((a, b) => ord(a.path, b.path));
}

/* الأعمدة المستخرجة (تطابق wb_snap_member) */
export function extracted(data) {
  return { start_date: dateOf(data?.start_date), end_date: dateOf(data?.end_date),
    status: data?.status == null ? null : String(data.status).slice(0, 40),
    health: data?.health == null ? null : String(data.health).slice(0, 40), progress: progressOf(data?.progress) };
}

const ZERO = () => ({ items: 0, phases: 0, phases_done: 0, phases_late: 0 });
function countSelf(m, today) {
  const c = ZERO();
  if (m.entity === 'item') c.items = 1;
  if (m.entity === 'phase') {
    c.phases = 1;
    const x = extracted(m.data || m);
    const status = m.status ?? x.status, end = m.end_date ?? x.end_date;
    if (status === 'completed') c.phases_done = 1;
    else if (today && latePhase({ status, end_date: end, reported_on: (m.data || m).reported_on }, today)) c.phases_late = 1;
  }
  return c;
}
const addTo = (a, b) => { for (const k of Object.keys(a)) a[k] += b[k] || 0; return a; };

/* لكل عقدة: نفسها + كل ما تحتها. members تحمل path. */
export function rollupTree(members, today) {
  const map = new Map();
  for (const m of members) map.set(m.key ?? `${m.entity}:${m.row_id}`, ZERO());
  for (const m of members) {
    const self = countSelf(m, today);
    for (const seg of String(m.path).split('/')) if (map.has(seg)) addTo(map.get(seg), self);
  }
  return map;
}

/* رأس اللقطة: المجاميع + الأبناء المباشرون للجذر (مرتّبون بالمفتاح) */
export function rollup(members, today) {
  const total = ZERO();
  let maxEnd = null;
  const kids = new Map();
  for (const m of members) {
    const self = countSelf(m, today);
    addTo(total, self);
    const end = m.entity === 'phase' ? (m.end_date ?? extracted(m.data).end_date) : null;
    if (end && (!maxEnd || end > maxEnd)) maxEnd = end;
    const segs = String(m.path).split('/');
    if (segs.length >= 2) {
      if (!kids.has(segs[1])) kids.set(segs[1], ZERO());
      addTo(kids.get(segs[1]), self);
    }
  }
  const children = [...kids.entries()].sort((a, b) => ord(a[0], b[0])).map(([key, c]) => ({ key, ...c }));
  return { method: 'count', ...total, max_end: maxEnd, children };
}

/* هل مجموع الأبناء = الأب؟ (الجذر نفسه قد يكون عملاً في نطاق «العمل») */
export function rollupConsistent(r, rootEntity) {
  const sum = r.children.reduce((a, c) => addTo(a, c), ZERO());
  if (rootEntity === 'item') sum.items += 1;
  return ['items', 'phases', 'phases_done', 'phases_late'].every(k => sum[k] === r[k]);
}

/* التحقق من بنية مدخلات الالتقاط (يطابق رسائل الخادم) */
export function validateCapture({ scope_type, scope_id, name, note } = {}) {
  if (!SNAP_SCOPES.includes(scope_type) || !String(scope_id ?? '').trim()) return 'اختر نطاقاً واحداً (كياناً أو مجلساً أو محفظة أو عملاً)';
  const n = String(name ?? '').trim();
  if (!n) return 'اسم اللقطة مطلوب';
  if (n.length > NAME_MAX) return `الاسم أطول من ${NAME_MAX} حرف`;
  if (String(note ?? '').trim().length > NOTE_MAX) return `الملاحظة أطول من ${NOTE_MAX} حرف`;
  return null;
}

/* تجميع المكتبة بالشهر (الأحدث أولاً). monthKey من taken_at بتوقيت الرياض يُحسب بالمستدعي إن لزم */
export function groupByMonth(snaps, monthOf = (s) => String(s.taken_at || '').slice(0, 7)) {
  const sorted = [...(snaps || [])].sort((a, b) => ord(String(b.taken_at), String(a.taken_at)));
  const groups = [];
  for (const s of sorted) {
    const k = monthOf(s);
    if (!groups.length || groups.at(-1).month !== k) groups.push({ month: k, snaps: [] });
    groups.at(-1).snaps.push(s);
  }
  return groups;
}

/* ═══ م2: المقارنة وآلة الزمن (docs/BASELINE_CONCEPT.md §5) ═══
   الأعضاء بشكل wb_snap_rows أو buildMembers: { entity, row_id, parent_id|parent_key, path, row_hash?, data }.
   نوع الفرق: added ＋ · removed − · changed ● · moved ↪ (تغيّر الأب، فرق هيكلي لا يُحسب انحرافاً). */
export const DIFF_KINDS = ['added', 'removed', 'changed', 'moved'];
export const DIFF_MARK = { added: '＋', removed: '−', changed: '●', moved: '↪' };
export const DIFF_LABEL = { added: 'مضاف', removed: 'محذوف', changed: 'متغيّر', moved: 'منقول' };
/* حقول المقارنة مع الحالي الحي (أشكال السجلات في العميل قد تختلف عن القاعدة، فلا مقارنة بالبصمة) */
export const LIVE_FIELDS = ['name', 'name_ar', 'status', 'health', 'progress', 'start_date', 'end_date', 'entity_type', 'stage', 'priority'];
const IGNORE = new Set(['id', ...VOLATILE]);
const keyOf = (m) => `${m.entity}:${m.row_id}`;
const parentOf = (m) => S(m.parent_id ?? (m.parent_key == null ? null : String(m.parent_key).slice(String(m.parent_key).indexOf(':') + 1)));
const same = (a, b) => canonical(a ?? null) === canonical(b ?? null);

/* فروق الحقول بين جسمين؛ fields = null تعني كل المفاتيح */
export function fieldDiff(a = {}, b = {}, fields = null) {
  const keys = fields || [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => !IGNORE.has(k) && !k.startsWith('_'));
  return keys.filter(k => !same(a?.[k], b?.[k])).sort().map(k => ({ field: k, old: a?.[k] ?? null, new: b?.[k] ?? null }));
}

/**
 * diffMembers(A, B, { live }) → { rows, summary }
 * A = الأقدم (الخط/اللقطة)، B = الأحدث (لقطة أو الحالي). live: B من الحالة الحية → المقارنة بـ LIVE_FIELDS.
 * rows: [{ key, entity, row_id, kind, path, fields, a, b }] مرتّبة بالمسار. summary: { [entity]: {added, removed, changed, moved} } و total.
 */
export function diffMembers(A = [], B = [], { live = false } = {}) {
  const ma = new Map(A.map(m => [keyOf(m), m])), mb = new Map(B.map(m => [keyOf(m), m]));
  const rows = [];
  for (const [k, a] of ma) {
    const b = mb.get(k);
    if (!b) { rows.push({ key: k, entity: a.entity, row_id: S(a.row_id), kind: 'removed', path: a.path, fields: [], a, b: null }); continue; }
    if (parentOf(a) !== parentOf(b))
      rows.push({ key: k, entity: a.entity, row_id: S(a.row_id), kind: 'moved', path: b.path, fields: [{ field: 'parent', old: parentOf(a), new: parentOf(b) }], a, b });
    if (!live && a.row_hash && b.row_hash && a.row_hash === b.row_hash) continue;
    const fields = fieldDiff(a.data, b.data, live ? LIVE_FIELDS : null);
    if (fields.length) rows.push({ key: k, entity: a.entity, row_id: S(a.row_id), kind: 'changed', path: b.path, fields, a, b });
  }
  for (const [k, b] of mb) if (!ma.has(k)) rows.push({ key: k, entity: b.entity, row_id: S(b.row_id), kind: 'added', path: b.path, fields: [], a: null, b });
  rows.sort((x, y) => ord(String(x.path), String(y.path)) || ord(x.kind, y.kind));
  const summary = { total: { added: 0, removed: 0, changed: 0, moved: 0 } };
  for (const r of rows) {
    (summary[r.entity] ||= { added: 0, removed: 0, changed: 0, moved: 0 })[r.kind]++;
    summary.total[r.kind]++;
  }
  return { rows, summary };
}

/* انحراف الجدول لكل عمل/مرحلة موجود في الطرفين: أيام (موجب = تأخر)، أو null إن غاب تاريخ (مبدأ الأمانة) */
export function scheduleVariance(A = [], B = []) {
  const mb = new Map(B.map(m => [keyOf(m), m]));
  const d = (x, y) => (x && y ? Math.round((Date.parse(y + 'T00:00:00Z') - Date.parse(x + 'T00:00:00Z')) / 86_400_000) : null);
  const out = [];
  for (const a of A) {
    if (a.entity !== 'item' && a.entity !== 'phase') continue;
    const b = mb.get(keyOf(a));
    if (!b) continue;
    const ea = extracted(a.data || a), eb = extracted(b.data || b);
    out.push({ key: keyOf(a), entity: a.entity, row_id: S(a.row_id), path: b.path,
      name: b.data?.name ?? b.data?.name_ar ?? a.data?.name ?? null,
      base: { start: ea.start_date, end: ea.end_date }, cur: { start: eb.start_date, end: eb.end_date },
      start_var: d(ea.start_date, eb.start_date), finish_var: d(ea.end_date, eb.end_date) });
  }
  return out;
}

/* زحف النطاق % = (مضاف − محذوف) ÷ عدد أعمال الخط ×100؛ null بلا أعمال */
export function scopeCreep(summary, baseItems) {
  const s = summary?.item || { added: 0, removed: 0 };
  return baseItems ? Math.round(((s.added - s.removed) / baseItems) * 1000) / 10 : null;
}

/* الحفر: الفروق مجمّعة بأبناء عقدة (المسار يبدأ بـ prefix)، مرتّبة بالمساهمة (عدد الفروق) تنازلياً */
export function drillGroups(rows, prefix = '') {
  const depth = prefix ? prefix.split('/').length : 0;
  const groups = new Map();
  for (const r of rows) {
    const p = String(r.path || '');
    if (prefix && p !== prefix && !p.startsWith(prefix + '/')) continue;
    const segs = p.split('/');
    const head = segs.slice(0, depth + 1).join('/');
    if (!head || head === prefix) continue;
    const g = groups.get(head) || { path: head, key: segs[depth], count: 0, kinds: { added: 0, removed: 0, changed: 0, moved: 0 } };
    g.count++; g.kinds[r.kind]++;
    groups.set(head, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || ord(a.path, b.path));
}

/* معامل المقارنة ?cmp=<a>..<b> (b قد تكون live) */
export function parseCmp(v) {
  const m = /^([^.]+)\.\.([^.]+)$/.exec(String(v || ''));
  return m ? { a: m[1], b: m[2] } : null;
}
export const cmpParam = (a, b) => `${a}..${b}`;

/* ═══ م3: خطوط الأساس وإعادة التأسيس (docs/BASELINE_CONCEPT.md §8) — مرآة wb_baseline في v6_87 ═══ */
export const BL_REASONS = { initial: 'خط أول', scope_change: 'تغيير نطاق معتمد', council_decision: 'قرار مجلس',
  ruya_change_order: 'أمر تغيير من «رؤية»', external: 'ظرف خارجي', data_fix: 'تصحيح بيانات', other: 'أخرى' };
export const BL_STATE = { proposed: 'مقترح', approved: 'ساري', rejected: 'مرفوض', superseded: 'مستبدَل' };
export const blLabel = (seq) => `BL${Number(seq) || 0}`;
/* الانتقالات المسموحة (تطابق wb_baseline_transition_guard) */
export const BL_TRANSITIONS = { proposed: ['approved', 'rejected'], approved: ['superseded'], rejected: [], superseded: [] };
export const canTransition = (from, to) => (BL_TRANSITIONS[from] || []).includes(to);

export function validateProposal({ reason_code, reason } = {}) {
  if (!Object.prototype.hasOwnProperty.call(BL_REASONS, reason_code)) return 'اختر سبب الاقتراح';
  const r = String(reason ?? '').trim();
  if (r.length < 3) return 'اكتب سبب الاقتراح';
  if (r.length > 2000) return 'السبب أطول من 2000 حرف';
  return null;
}
export function validateReject(reason) {
  const r = String(reason ?? '').trim();
  if (r.length < 3) return 'اكتب سبب الرفض';
  if (r.length > 2000) return 'السبب أطول من 2000 حرف';
  return null;
}
/* الخط الساري لنطاق، والأول (BL0)، وخط كل لقطة */
export const activeBaseline = (list, t, id) => (list || []).find(b => b.scope_type === t && String(b.scope_id) === String(id) && b.state === 'approved') || null;
export const firstBaseline = (list, t, id) => (list || []).filter(b => b.scope_type === t && String(b.scope_id) === String(id) && b.state !== 'rejected' && b.state !== 'proposed')
  .sort((a, b) => a.seq - b.seq)[0] || null;
export function baselineBySnap(list) {
  const m = new Map();
  for (const b of list || []) if (b.state !== 'rejected') { const cur = m.get(String(b.snap_id)); if (!cur || b.seq > cur.seq) m.set(String(b.snap_id), b); }
  return m;
}
/* التسلسل التالي (BL0 أولاً) */
export const nextSeq = (list, t, id) => (list || []).filter(b => b.scope_type === t && String(b.scope_id) === String(id))
  .reduce((m, b) => Math.max(m, b.seq + 1), 0);

/* ─── v6.90 (م6): ترحيل wb_baselines القديم — مرآة wb_snap_legacy_fill وwb_snap_seal_fin_hist ───
   النسخة القديمة حالة كاملة (store.full) لكل المجالس؛ تُرحَّل لقطةً «مُرحَّلة» لكل مجلس فيها. */
const arrOf = (v) => (Array.isArray(v) ? v : []);
/* المجالس في النسخة: الحية منها، ومجالس خطوطها (الخط بلا مجلس ← الافتراضي) */
export function legacyCouncils(data, defaultCouncil) {
  const d = data && typeof data === 'object' ? data : {};
  const ids = new Set();
  for (const c of arrOf(d.councils)) if (c?.id != null && !c.deleted_at) ids.add(String(c.id));
  for (const k of arrOf(d.concepts)) { const c = k?.council_id ?? defaultCouncil; if (c != null && c !== '') ids.add(String(c)); }
  return [...ids].sort(ord);
}
/* حالة صالحة لـ buildMembers(state, 'council', id): جذر المجلس من النسخة وإلا الحي وإلا {id}، والمراحل القديمة (project_id) ← item_id */
export function legacyState(data, councilId, liveCouncil = null) {
  const d = data && typeof data === 'object' ? data : {};
  const id = String(councilId);
  const own = arrOf(d.councils).find(c => String(c?.id) === id);
  const root = { ...(own || liveCouncil || { id }), id: (own || liveCouncil)?.id ?? id };
  delete root.deleted_at;
  return { ...d, councils: [root],
    project_phases: arrOf(d.project_phases).filter(Boolean).map(ph => (ph.item_id == null && ph.project_id != null ? { ...ph, item_id: ph.project_id } : ph)) };
}
/* رقم من حمولة «رؤية» المحفوظة (مرآة wb_snap_num): العدد يبقى، والنص الرقمي يُحوَّل، وغيره null */
export function finNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v.trim());
  return null;
}
/* ختم من السجل: لكل عمل آخر صف حتى وقت اللقطة، بالريال وحده؛ الحقول كما في الختم الحي مع source=history */
export function finFromHistory(history, itemIds, takenAt) {
  const t = Date.parse(takenAt);
  const want = new Set([...(itemIds || [])].map(String));
  const best = new Map();
  for (const h of history || []) {
    const id = String(h?.item_id ?? '');
    if (!want.has(id) || !(Date.parse(h.as_of) <= t)) continue;
    const cur = best.get(id);
    if (!cur || Date.parse(h.as_of) > Date.parse(cur.as_of)) best.set(id, h);
  }
  const out = [];
  for (const [id, h] of best) {
    const p = h.payload || {};
    if ((p.currency ?? 'SAR') !== 'SAR') continue;
    out.push({ item_id: id, as_of: h.as_of, data: { item_id: id, ruya_project_id: h.ruya_project_id ?? p.project_id ?? null, currency: 'SAR',
      contract_value: finNum(p.contract_value), effective_contract_value: finNum(p.effective_contract_value), bac: finNum(p.bac),
      counted_expenses: finNum(p.counted_expenses), pv: finNum(p.pv), ev: finNum(p.ev), cpi: finNum(p.cpi), eac: finNum(p.eac),
      data_quality_flags: Array.isArray(p.data_quality_flags) ? [...p.data_quality_flags] : [], as_of: h.as_of,
      computed_at: p.computed_at ?? h.as_of, source: 'history' } });
  }
  return out.sort((a, b) => ord(a.item_id, b.item_id));
}

/* ─── v6.90 (م6): غلاف diffFromBaseline — صفوف diffMembers بالشكل القديم { table, kind, id, baseline, current } ───
   الجدول من الكيان (والعمل من entity_type)، والنوع: مضاف ← add، محذوف ← remove، متغيّر/منقول ← modify (صف واحد لكل عنصر). */
const ENTITY_TABLE = { org: 'orgs', council: 'councils', portfolio: 'portfolios', concept: 'concepts', phase: 'project_phases' };
const ITEM_TYPE_TABLE = { 'منتج': 'products', 'مبادرة': 'initiatives', 'مشروع': 'projects' };
const LEGACY_KIND = { added: 'add', removed: 'remove', changed: 'modify', moved: 'modify' };
export function toLegacyChanges(rows = []) {
  const out = new Map();
  for (const r of rows) {
    const row = r.b?.data ?? r.a?.data ?? {};
    const table = r.entity === 'item' ? (ITEM_TYPE_TABLE[row.entity_type] || 'projects') : (ENTITY_TABLE[r.entity] || r.entity);
    const key = `${table}:${r.row_id}`;
    const cur = out.get(key);
    if (cur) { cur.fields.push(...(r.fields || [])); continue; }
    out.set(key, { table, kind: LEGACY_KIND[r.kind] || 'modify', id: String(r.row_id), baseline: r.a?.data ?? null, current: r.b?.data ?? null,
      fields: [...(r.fields || [])], source: 'snap' });
  }
  return [...out.values()];
}
