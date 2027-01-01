/**
 * work-merge-actions.js (v6_120 «وحّد»): أفعال التوحيد خارج Store (واجهته ثابتة) وبلا DOM إلا الرسالة و«تراجع».
 * الخادم وحده يوحّد ويتراجع في معاملة واحدة؛ هنا البوابة والاتصال والطابور والقراءة بعد الفعل وسطر السجل.
 * state وpreview قراءة: تبقيان في «القيادة» ولا تُعدّان كتابة (cards-live.js وoutbox-adapter.js).
 */
import { isCardOwner } from './cards-actions.js';
import { isLeadView } from './components/hub-tabs.js';
import { toastError, toastInfo, toastSuccess, toastWarn } from './components/toast.js';
import { offerUndo } from './components/undo.js';
import { riyadhToday } from './dates.js';
import { inOneOp } from './one-op.js';
import { own } from './own-action.js';
import { isObject, prefs } from './prefs.js';
import { softFail } from './soft-fail.js';
import { nameText as nm } from './terms.js';
import { keptText, unifyOn } from './work-merge-model.js';

const S = (v) => (v == null ? '' : String(v));
const LATER_KEY = 'mw-merge-later', KEEP = 60;
const row = (store, id) => ['products', 'initiatives', 'projects'].flatMap(t => store.full?.[t] || []).find(r => S(r.id) === S(id));
const nameOf = (store, id) => nm(row(store, id)?.name || '');
const why = (e) => S(e?.message || e) || 'خطأ غير معروف';
/* رد ضاع في الطريق: لا رمز من القاعدة، فلا نعرف هل وصل الطلب */
const lost = (e) => !e?.hint && (e?.name === 'TypeError' || e?.name === 'AbortError' || [0, 408, 502, 503, 504].includes(Number(e?.status ?? NaN)) || /Failed to fetch|NetworkError|Load failed|timeout/i.test(why(e))) && e?.code !== 'OFFLINE_SENSITIVE';
const answer = (e) => (e?.hint === 'stale' ? { stale: why(e) } : e?.hint === 'busy' ? { busy: why(e) } : { error: why(e) });
const QUEUED = 'لديك تعديلات بانتظار الإرسال. أرسلها أو احسمها قبل التوحيد';

export const canUnify = (store) => unifyOn(store?.full) && isCardOwner(store) && !isLeadView();

/* ما قُرر من قبل. يُحفظ لكل متجر حتى يتغيّر شيء أو يُطلب من جديد */
const states = new WeakMap();
export async function loadState(store, { force = false } = {}) {
  if (!unifyOn(store?.full) || !isCardOwner(store)) return { not: [], done: [] };
  if (!force && states.has(store)) return states.get(store);
  try {
    const r = await store.adapter.unifyCall('state', {}), got = { not: r?.not || [], done: r?.done || [] };
    states.set(store, got);
    return got;
  } catch (e) { return { error: why(e) }; }
}
export async function preview(store, from, into, opts = {}) {
  try { return await store.adapter.unifyCall('preview', { p_from: S(from), p_into: S(into), p_opts: { brand: !!opts.brand, phases: !!opts.phases } }); }
  catch (e) { return { error: why(e) }; }
}

const open = (store) => { store.markLocalWrite(); store.assertOnline('unify'); if (store.pendingWrites > 0) throw Object.assign(new Error(QUEUED), { code: 'OUTBOX_PENDING' }); };
const reload = (store) => { states.delete(store); return own.during(() => store.reload().catch(softFail('unify:reload'))); };
const log = (s, action, id, text, data) => Promise.resolve(s.logAudit({ action, entity_type: 'products', entity_id: S(id), after_data: data, summary_ar: text })).catch(softFail('unify:log'));

/* التوحيد: { ok, run } · { stale } · { busy } · { error }. المعاينة وأجوبتها وختمها كما رآها المالك */
export async function unify(store, from, into, opts, pick, seal, after) {
  const a = nameOf(store, from), b = nameOf(store, into);
  try {
    open(store);
    const r = await inOneOp(store, async (s) => {
      let got;
      try { got = await own.during(() => s.adapter.unifyCall('do', { p_from: S(from), p_into: S(into), p_opts: { brand: !!opts?.brand, phases: !!opts?.phases }, p_pick: pick || {}, p_seal: seal })); }
      catch (e) {
        if (!lost(e)) throw e;
        await reload(store);   /* الرد ضاع: السجل نفسه يقول هل تم، والإعادة مأمونة */
        if (S(row(store, from)?.unified_into) !== S(into)) return null;
        got = { ok: true, run: (await loadState(store, { force: true })).done?.find(d => S(d.from) === S(from))?.run ?? null };
      }
      if (!got.again) await log(s, 'unify', into, `وحّد «${a}» في «${b}»`, { from: S(from), into: S(into), run: got.run });
      return got;
    });
    if (!r) return { error: 'لم نعرف هل تم. أعد المحاولة' };
    await reload(store);
    offerUndo(`صار «${b}» سجلاً واحداً`, async () => { const u = await back(store, from, r.run); if (u.kept?.length) toastInfo(keptText(u.kept)); }, after);
    after?.();
    return { ok: true, run: r.run };
  } catch (e) { return answer(e); }
}
async function back(store, from, run) {
  open(store);
  const a = nameOf(store, from);
  const r = await inOneOp(store, async (s) => {
    const got = await own.during(() => s.adapter.unifyCall('undo', { p_from: S(from), p_run: run }));
    await log(s, 'unify_undo', from, `تراجع عن توحيد «${a}»`, { from: S(from), run });
    return got;
  });
  await reload(store);
  return r;
}
/* «تراجع عن التوحيد» من صفحة العمل أو الأرشيف: { ok, kept } · { busy } · { error } */
export async function undoUnify(store, from, run, after) {
  const a = nameOf(store, from);
  try {
    const r = await back(store, from, run), said = r.note || keptText(r.kept);
    if (said) toastWarn(said); else toastSuccess(`رجع «${a}» كما كان`);
    after?.();
    return { ok: true, kept: r.kept || [] };
  } catch (e) {
    if (lost(e)) { await reload(store); if (row(store, from) && row(store, from).unified_into == null) { toastSuccess(`رجع «${a}» كما كان`); after?.(); return { ok: true, kept: [] }; } }
    const x = answer(e), out = x.stale ? { error: x.stale } : x;
    toastError(out.busy || out.error); if (x.stale) await reload(store);
    return out;
  }
}
/* «ليسا واحداً» للأبد ولكل الأجهزة، ويُتراجع عنه */
export async function notSame(store, a, b, on = true, after = null) {
  const set = async (v) => {
    open(store);
    await inOneOp(store, async (s) => {
      await own.during(() => s.adapter.unifyCall('not', { p_a: S(a), p_b: S(b), p_on: !!v }));
      await log(s, v ? 'unify_not' : 'unify_not_undo', a, v ? `قال إن «${nameOf(store, a)}» و«${nameOf(store, b)}» ليسا واحداً` : `تراجع عن قوله إن «${nameOf(store, a)}» و«${nameOf(store, b)}» ليسا واحداً`, { a: S(a), b: S(b) });
    });
    states.delete(store);
    await loadState(store, { force: true });
  };
  try {
    await set(on);
    if (on) offerUndo('لن نسأل عنهما من جديد', () => set(false), after);
    await after?.();
    return { ok: true };
  } catch (e) { const r = answer(e); toastError(`لم يُحفظ: ${r.busy || r.stale || r.error}`); return r; }
}
/* «لاحقاً»: على هذا الجهاز وحده، ويُخفى 7 أيام (suggestions). القديم يُنظَّف */
export const laterPairs = () => prefs.getJSON(LATER_KEY, {}, isObject) || {};
export function later(pair, today = riyadhToday()) {
  const all = { ...laterPairs(), [pair]: today }, keep = Object.entries(all).sort((x, y) => S(y[1]).localeCompare(S(x[1]))).slice(0, KEEP);
  prefs.setJSON(LATER_KEY, Object.fromEntries(keep));
}
