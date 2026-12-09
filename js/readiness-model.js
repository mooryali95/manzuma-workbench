/**
 * readiness-model.js (S5 · جاهزية التشغيل · E8/م8)
 * وحدة نقية بلا DOM ولا شبكة (مختبرة):
 *   • الأعمال اليتيمة مصنفةً بالسبب، مع إصلاح مقترح (نقل إلى أقرب مفهوم حي، وإلا أرشفة)، وعمليات بمعاينة وتراجع.
 *     لا حذف إطلاقاً: النقل يغيّر الأب، والأرشفة حالة تُستعاد.
 *   • تقرير جاهزية مفتاح الصلاحيات (caps_enforce) من فروق wb_caps_switch_preview (switchDiff):
 *     لكل مستخدم ولكل مجلس ما يُفقد وما يُكتسب، وحكم «جاهز/غير جاهز»، ومنحة تسدّ كل فجوة.
 */
import { ownStatus } from './lifecycle-model.js';

export const ITEM_TABLES = ['products', 'initiatives', 'projects'];
const sid = (x) => String(x ?? '');
const nameOf = (r) => r?.name_ar || r?.name || r?.title || sid(r?.id);
const archived = (r) => !!r && (r.is_active === false || ownStatus(r) === 'archived');
const liveRow = (r) => !!r && !r.deleted_at && !archived(r);

/* ═══ 1) الأعمال اليتيمة ═══
   اليتيم = العمل الحي الذي يشير إلى أب لا وجود لسجله. المفهوم أو المحفظة المؤرشفان أو في السلة ليسا يُتماً:
   الأبناء يُخفون بالتوريث ويعودون مع الاستعادة (lifecycle-model)، ولا يُقترح «إنقاذهم» من أرشفة مقصودة.
   والعمل بلا أب ولا محفظة مُسندة مشروع على مستوى المجلس (brief-source وadmin-tabs-model)، لا يتيم. */
export const ORPHAN_REASONS = ['concept_deleted', 'portfolio_deleted'];
export const ORPHAN_REASON_LABEL = {
  concept_deleted: 'مفهومه محذوف نهائياً',
  portfolio_deleted: 'محفظته المُسندة محذوفة نهائياً'
};
export const ORPHAN_FIX_LABEL = { move: 'انقل', archive: 'أرشف' };

export function classifyOrphans(full = {}) {
  const concepts = new Set((full.concepts || []).map(c => sid(c.id)));
  const pfs = new Set((full.portfolios || []).map(p => sid(p.id)));
  const out = [];
  for (const t of ITEM_TABLES) for (const i of full[t] || []) {
    if (!liveRow(i)) continue;
    const hasParent = !!i.parent_id, hasPf = !!i.portfolio_override_id;
    if (!hasParent && !hasPf) continue;
    if ((hasParent && concepts.has(sid(i.parent_id))) || (hasPf && pfs.has(sid(i.portfolio_override_id)))) continue;
    out.push({ id: sid(i.id), table: t, name: nameOf(i), reason: hasParent ? 'concept_deleted' : 'portfolio_deleted',
      parent_id: hasParent ? sid(i.parent_id) : null, target: null, fix: 'archive' });
  }
  return out.sort((a, b) => ORPHAN_REASONS.indexOf(a.reason) - ORPHAN_REASONS.indexOf(b.reason) || a.name.localeCompare(b.name, 'ar'));
}

export function orphanCounts(rows = []) {
  const by = Object.fromEntries(ORPHAN_REASONS.map(r => [r, 0]));
  for (const r of rows) by[r.reason] = (by[r.reason] || 0) + 1;
  return { total: rows.length, by, move: rows.filter(r => r.fix === 'move').length, archive: rows.filter(r => r.fix === 'archive').length };
}

/* عمليات الإصلاح لما حُدّد: كل عملية تحفظ «قبل» للتراجع. لا remove إطلاقاً */
export function orphanOps(rows = [], full = {}) {
  return rows.map(r => {
    const row = (full[r.table] || []).find(x => sid(x.id) === sid(r.id)) || {};
    if (r.fix === 'move' && r.target) {
      return { table: r.table, id: r.id, fix: 'move', patch: { parent_id: r.target.id, portfolio_override_id: null },
        before: { parent_id: row.parent_id ?? null, portfolio_override_id: row.portfolio_override_id ?? null } };
    }
    /* الأرشفة بالمسار القياسي store.setStatus (لقطة «قبل فعل حساس» والاستعادة)، والتراجع إلى الحالة السابقة */
    return { table: r.table, id: r.id, fix: 'archive', status: 'archived', prev: ownStatus(row) };
  });
}
export const undoOps = (ops = []) => ops.slice().reverse().map(o => o.fix === 'move'
  ? { table: o.table, id: o.id, fix: 'move', patch: o.before }
  : { table: o.table, id: o.id, fix: 'archive', status: o.prev === 'paused' ? 'paused' : 'active' });

export function orphanSummary(ops = []) {
  const m = ops.filter(o => o.fix === 'move').length, a = ops.filter(o => o.fix === 'archive').length;
  const parts = [];
  if (m) parts.push(`سيُنقل ${m}`);
  if (a) parts.push(`سيُؤرشف ${a}`);
  return parts.length ? parts.join(' و') + '، ولا يُحذف شيء.' : 'لا شيء محدد.';
}

/* ═══ 2) جاهزية مفتاح الصلاحيات ═══ */
export const CONFIRM_WORD = 'تفعيل';
export const READY_GAP_REASON = 'سدّ فجوة جاهزية مركز الصلاحيات';

/* rows: مخرجات previewCapsSwitch (user_id, email, role, scope_type, scope_id, cap, legacy, caps) */
export function capsReadiness(rows = []) {
  const lose = rows.filter(r => r.legacy && !r.caps);
  const gain = rows.filter(r => !r.legacy && r.caps);
  const users = new Map();
  const councils = new Map();
  for (const r of rows) {
    const u = users.get(sid(r.user_id)) || { user_id: sid(r.user_id), email: r.email || null, role: r.role || null, lose: [], gain: [] };
    (r.legacy && !r.caps ? u.lose : u.gain).push(r);
    users.set(u.user_id, u);
    if (r.scope_type === 'council') {
      const c = councils.get(sid(r.scope_id)) || { id: sid(r.scope_id), lose: 0, gain: 0, losers: new Set() };
      if (r.legacy && !r.caps) { c.lose++; c.losers.add(sid(r.user_id)); } else c.gain++;
      councils.set(c.id, c);
    }
  }
  const byUser = [...users.values()].sort((a, b) => b.lose.length - a.lose.length || a.user_id.localeCompare(b.user_id));
  const byCouncil = [...councils.values()].map(c => ({ id: c.id, lose: c.lose, gain: c.gain, losers: c.losers.size }))
    .sort((a, b) => b.lose - a.lose || a.id.localeCompare(b.id));
  const losers = new Set(lose.map(r => sid(r.user_id))).size;
  const ready = lose.length === 0;
  const verdict = ready
    ? (gain.length ? `جاهز: لا أحد سيفقد صلاحية؛ ${gain.length} صلاحية تُكتسب بالمنح.` : 'جاهز: تكافؤ تام، لا يتغيّر وصول أي مستخدم.')
    : `غير جاهز: ${losers} مستخدماً سيفقدون ${lose.length} صلاحية عند التفعيل.`;
  return { ready, verdict, lose: lose.length, gain: gain.length, losers, byUser, byCouncil };
}

/* منحة تسدّ فجوة «يفقد»: القدرة نفسها على النطاق نفسه، سماح بلا انتهاء */
export function gapGrant(r, reason = READY_GAP_REASON) {
  if (!r || !(r.legacy && !r.caps)) return null;
  return { op: 'grant', user_id: r.user_id, scope_type: r.scope_type, scope_id: r.scope_type === 'platform' ? null : r.scope_id,
    cap: r.cap, effect: 'allow', expires_at: null, reason };
}

/* التفعيل وهو «غير جاهز» يتطلب كتابة الكلمة حرفياً (بعد قص المسافات) */
export const confirmOk = (typed) => String(typed ?? '').trim() === CONFIRM_WORD;
