/**
 * task-share.js (v6_115): من يرى المهمة؟ دالة واحدة للافتراض، وجملة واحدة تقوله في كل مكان. نقية بلا DOM.
 * القاعدة: يُشارك افتراضاً حيث يقرأ الكاتب الجملة قبل الحفظ، وما يُكتب بنقرة أو آلياً خاص بكاتبه.
 * القرار للقاعدة (wb_tasks_share_guard)، وهذه تصفه. بلا الترحيل: لا شيء يُرسل ولا يتغير نص.
 */
import { isWriter, sentToMe, sharingOn, myPerson } from './task-core.js';
import { fixCouncilName } from './terms.js';

const S = (v) => (v == null ? '' : String(v));
const same = (a, b) => a != null && b != null && S(a) === S(b);
const KINDS = { products: 'المنتج', initiatives: 'المبادرة', projects: 'المشروع' };
const live = (rows, id) => (rows || []).find(r => same(r.id, id) && !r.deleted_at) || null;

/* العمل المربوط ونوعه بأل التعريف: { row, the } أو null */
export function linkedWork(full, t) {
  if (t?.link_level !== 'item') return null;
  for (const [tb, the] of Object.entries(KINDS)) { const row = live(full?.[tb], t.link_id); if (row) return { row, the }; }
  return null;
}
export const personName = (full, id) => live(full?.individuals, id)?.name_ar || '';
export const hasAccount = (full, personId) => personId != null && (full?.person_accounts || []).some(a => same(a.individual_id, personId));
/* v6_115: قائمة الحسابات لم تُقرأ (اتصال). فلا يُقال «لا حساب»، ومن أُرسلت إليه المهمة يبقى كما هو */
const unread = (full) => !!full?.features?.accountsUnknown;
const reaches = (full, personId) => hasAccount(full, personId) || (personId != null && unread(full));
const councilName = (full, id) => { const c = live(full?.councils, id); return c ? fixCouncilName(c.name_ar) : ''; };
/* المجلس الذي يتابعه: من المهمة، وإلا من عملها في المسودة (القاعدة تملؤه عند الحفظ) */
export const councilOfTask = (full, t) => t?.follow_council_id ?? (t?.follow_work && !t.id ? linkedWork(full, t)?.row.follow_council_id ?? null : null);

/**
 * shareDefault(full, me, task, { auto }) → ما يُرسل مع المهمة الجديدة:
 * على منتج أو مبادرة يتابعه مجلس: follow_work؛ وعلى مجلس مباشرة: ذلك المجلس؛ وغيرهما خاصة. ومن له حساب تُرسل إليه.
 * auto: بنقرة واحدة أو آلياً (سيري، الصورة، الاجتماع، الورشة، الخطر، الطابور، الاستيراد): خاصة أياً كان ربطها.
 */
export function shareDefault(full, me, task = {}, { auto = false } = {}) {
  if (!sharingOn(full) || auto) return {};
  const w = linkedWork(full, task), who = task.assignee_individual_id;
  return {
    ...(w && w.the !== KINDS.projects && w.row.follow_council_id != null ? { follow_work: true }
      : task.link_level === 'council' && live(full.councils, task.link_id) ? { follow_council_id: S(task.link_id) } : {}),
    ...(hasAccount(full, who) && !same(who, myPerson(full, me)) ? { share_person_id: S(who) } : {})
  };
}

/* الاختيار في «من يراها؟»: work (مجلس العمل) · me · معرّف مجلس */
export const reachOf = (t) => (t?.follow_work ? 'work' : t?.follow_council_id != null ? S(t.follow_council_id) : 'me');
/* الحقول التي يكتبها الاختيار. لا follow_council_id مع follow_work: القاعدة تملؤه */
export function reachPatch(choice, { existing = false } = {}) {
  if (choice === 'work') return { follow_work: true };
  if (choice === 'me') return existing ? { follow_work: false, follow_council_id: null } : {};
  return { ...(existing ? { follow_work: false } : {}), follow_council_id: S(choice) };
}

/* نقل المهمة إلى عمل آخر يُسقط مرحلتها ومتابعة مجلس عملها: ما يُحفظ قبله (linkWas) وما يكتبه «تراجع» (linkBack).
   لا follow_council_id: القاعدة تملؤه من العمل. والمرحلة إن بقيت */
export const linkWas = (full, t) => (!sharingOn(full) ? {} : { ...(t.phase_id != null ? { phase_id: t.phase_id } : {}), ...(t.follow_work ? { follow_work: true } : {}) });
export function linkBack(full, patch) {
  if (patch.phase_id == null || (full?.project_phases || []).some(p => same(p.id, patch.phase_id))) return patch;
  const { phase_id, ...rest } = patch;
  return rest;
}
/* المسؤول كما كان، ومن أُرسلت إليه: لا يعود الاسم وحده */
export const assigneeWas = (full, t) => ({ assignee: t.assignee ?? null, ...(sharingOn(full) ? { assignee_individual_id: t.assignee_individual_id ?? null, share_person_id: t.share_person_id ?? null } : {}) });

/* مهمة لا يراها إلا كاتبها */
export const isPrivate = (full, t) => councilOfTask(full, t) == null && !reaches(full, t?.share_person_id);

/** جملة واحدة: من يراها، ومن ينجزها، وهل تصل إلى المسؤول عنها. '' بلا الترحيل */
export function reachText(full, t, me) {
  if (!sharingOn(full) || !t) return '';
  const out = [], cid = councilOfTask(full, t), w = linkedWork(full, t), sent = reaches(full, t.share_person_id);
  const c = cid == null ? null : live(full.councils, cid);
  const who = t.assignee_individual_id, name = who != null ? personName(full, who) : S(t.assignee).trim();
  const self = who != null && same(who, myPerson(full, me));
  if (cid != null) {
    out.push(!c ? 'مجلسها لا يظهر لك، وقد يراها محرروه.'
      : c.members_see_tasks ? `يراها أعضاء «${councilName(full, cid)}»، وينجزها محرروه.` : `يراها محررو «${councilName(full, cid)}» وينجزونها.`);
    if (t.follow_work && w) out.push(`وإن تغيّر مجلس ${w.the} انتقلت معه.`);
  } else if (t.follow_work) {
    const back = councilName(full, w?.row.follow_prev_id);
    out.push(back ? `🔒 خاصة الآن، وتعود إلى «${back}» إن عاد يتابع ${w.the}.` : '🔒 خاصة الآن.');
  } else if (!sent || self) out.push('🔒 تراها أنت وحدك.');
  if (name && !self) {
    if (who == null) out.push(`«${name}» اسم للتذكير فقط، ولا تصل إليه.`);
    else if (!sent && unread(full)) out.push(`تعذّرت قراءة الحسابات الآن، فلن تُرسل إلى ${name}.`);
    else if (!sent && !hasAccount(full, who)) out.push(`لن تصل إلى ${name} قبل ربط الحساب.`);
    else if (sent) out.push(`${out.length ? 'وتظهر' : 'تراها أنت، وتظهر'} في «مهامي» عند ${name} للإنجاز، بلا إشعار.`);
    else out.push(`لن تظهر في «مهامي» عند ${name}: لم تُرسل.`);
  }
  const place = t.link_level === 'org' ? live(full.orgs, t.link_id) : t.link_level === 'brand' ? live(full.brands, t.link_id) : null;
  if (place && (cid != null || (sent && !self))) out.push(`وسيعرف من يراها أنها على «${place.name_ar || place.name || ''}».`);
  return out.join(' ');
}
/* لمن كُتبت له أو يتابعها: «من: فلان»، ولا بريد أبداً. '' لما كتبتُه */
export function writerName(full, t) {
  const id = (full?.person_accounts || []).find(a => same(a.user_id, t?.owner_id))?.individual_id;
  return personName(full, id) || 'عضو آخر';
}
export const fromText = (full, t, me) => (sharingOn(full) && !isWriter(t, me) ? `من: ${writerName(full, t)}` : '');

/* المسؤول ومن كتبها في سطر واحد؛ ومن كتبها لنفسه يُسمّى مرة */
export function namesText(full, t, me) {
  const from = fromText(full, t, me), id = from && (full.person_accounts || []).find(a => same(a.user_id, t.owner_id))?.individual_id;
  return [t.assignee, from && !(id != null && same(id, t.assignee_individual_id)) ? from : ''];
}

/* سطر السجل بأسمائه لمن يحق له قراءتها: القاعدة تحفظ في المهمة المشاركة المعرّفات وحدها */
export function historyText(full, e) {
  const text = S(e?.text);
  if (!sharingOn(full) || !e) return text;
  const name = (rows, id) => { const r = live(rows, id); return r?.name_ar || r?.title || r?.name || ''; };
  if (e.workshop != null) { const n = name(full.workshops, e.workshop); return n ? `من ورشة «${n}»` : text; }
  if (e.mi_meeting != null) { const n = name(full.mi_meetings, e.mi_meeting); return n ? `من اجتماع «${n}»` : text; }
  if (e.risk_id != null) { const n = name(full.risks, e.risk_id); return n ? `من سجل المخاطر: «${n}»` : text; }
  if (e.to || e.from) {
    const at = (key) => {
      const i = S(key).indexOf(':'), lv = S(key).slice(0, i), id = S(key).slice(i + 1);
      return name({ council: full.councils, portfolio: full.portfolios, concept: full.concepts, brand: full.brands, org: full.orgs,
        item: Object.keys(KINDS).flatMap(k => full[k] || []) }[lv], id);
    };
    const to = at(e.to), from = at(e.from);
    if (to && /^نُقلت\s*$/.test(text)) return `نُقلت${from ? ` من «${from}»` : ''} إلى «${to}»`;
  }
  return text;
}

/* ─── ما وصلني ولم أفتحه على هذا الجهاز (معرّفات محفوظة محلياً لكل مستخدم) ─── */
const seenKey = (me) => 'mw_tasks_seen:' + S(me);
const readSeen = (me) => { try { return new Set(JSON.parse(globalThis.localStorage?.getItem(seenKey(me)) || '[]')); } catch { return new Set(); } };
export function arrived(store) {
  const { full, myUserId: me } = store;
  if (!sharingOn(full) || me == null) return [];
  const seen = readSeen(me);
  return (full.tasks || []).filter(t => !t.deleted_at && !t.done && !isWriter(t, me) && sentToMe(t, me, full) && !seen.has(S(t.id)));
}
export function markSeen(store, tasks) {
  const me = store.myUserId;
  if (!tasks.length || me == null) return;
  const here = new Set((store.full.tasks || []).map(t => S(t.id))), seen = readSeen(me);
  for (const t of tasks) seen.add(S(t.id));
  try { localStorage.setItem(seenKey(me), JSON.stringify([...seen].filter(id => here.has(id)))); } catch { /* محجوب: تبقى جديدة */ }
}

/* جملة مهام المجلس (الاجتماع والإكمال والمتطلب) في نوافذها. '' بلا الترحيل */
export function councilReach(store, council, who = {}) {
  const t = { ...who, link_level: 'council', link_id: S(council?.id) };
  return reachText(store.full, { ...t, ...shareDefault(store.full, store.myUserId, t), follow_council_id: council?.id }, store.myUserId);
}
