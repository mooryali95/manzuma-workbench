/**
 * deck-move-model.js — هل يتم الإفلات فوراً أم بعد معاينة؟ دالة نقية فوق movePlan (move-model.js)، بلا كتابة.
 * القاعدة: لا نسأل إلا حين يكون في النقل ما يُقرَّر: مجلس أو كيان آخر، أو ما يبقى خلفه، أو أعمال أخرى للبراند.
 */
import { movePlan, movingText, quoted } from './move-model.js';
import { brandHome, brandWorks, stagesOf } from './brand-journey-model.js';
import { count } from './ar.js';
import { inPlan } from './council-board-model.js';
import { planStateOf } from './plan-deck-model.js';
const S = (v) => (v == null ? '' : String(v));
const at = (rows, id) => (rows || []).find(r => S(r.id) === S(id)) || null;
const workOf = (full, id) => ['products', 'initiatives', 'projects'].map(t => at(full[t], id)).find(Boolean) || null;

/* مرحلة واحدة ليوم واحد: السحب المتكرر يستبدل مرحلة اليوم، والعودة إلى الأصل تزيل ما أضافته هذه الشاشة */
export const MOVED = 'نُقل من شاشة الخطة', BORN = 'نشأ';
export function stagePlan(full, brand, dest, { today, me = null, dayOf }) {
  const all = stagesOf(full, brand.id), mine = all.filter(s => s.reason === MOVED && S(s.started_on).slice(0, 10) === today && (!s.created_by || S(s.created_by) === S(me)));
  const rest = all.filter(s => !mine.includes(s)), seed = mine.length && rest.length === 1 && rest[0].reason === BORN && dayOf(rest[0].created_at) === today ? rest[0] : null;
  const origin = mine.length ? S(rest.at(-1)?.portfolio_id) : null;
  if (origin && origin === S(dest)) return { remove: [...mine, ...(seed ? [seed] : [])], add: [] };
  return { remove: mine, add: [...(!all.length && brand.portfolio_id ? [[S(brand.portfolio_id), dayOf(brand.created_at) || today, BORN]] : []), [S(dest), today, MOVED]] };
}

export function moveVerdict(full, id, dest, opts) {
  const plan = movePlan(full, { kind: 'work', id, dest }, opts), row = workOf(full, id);
  const orgOf = (cid) => at(full.councils, cid)?.org_id ?? null;
  const brand = row?.card_type === 'brand' ? at(full.brands, row.brand_id) : null, gone = new Set([S(id), ...plan.moving.map(x => x.id)]);
  const homeFollows = !!brand && brandHome(full, brand) === S(plan.from.portfolioId);   /* موطن البراند يتبع بطاقته ما داما في مكان واحد */
  const rest = brand ? brandWorks(full, brand.id).filter(w => !gone.has(w.id)) : [];
  const others = rest.filter(w => w.portfolioId === S(plan.from.portfolioId)), away = rest.length - others.length;   /* away: أعماله في محافظ غيرها، لا تتحرك */
  const why = [];
  if (S(orgOf(plan.from.councilId)) !== S(orgOf(plan.dest.councilId))) why.push('org');
  if (S(plan.from.councilId) !== S(plan.dest.councilId)) why.push('council');
  if (plan.staying.length) why.push('staying');
  if (others.length) why.push('brand');
  return { plan, row, brand, homeFollows, others, away, why, mode: plan.same ? 'none' : why.length ? 'ask' : 'now',
    orgName: at(full.orgs, brand?.org_id)?.name_ar || '', approved: planStateOf(row, (full.project_phases || []).filter(p => S(p.item_id) === S(id))) === 'approved', inPlan: inPlan(row), withText: movingText(plan.moving) };
}
/* ما يتغير فعلاً، بجمل قصيرة، للمعاينة */
export function moveFacts(v) {
  const out = [], P = v.plan;
  if (v.why.includes('council')) out.push(['who', 'من يحرّره', 'محرّرو المجلس الجديد. من كان يحرّره في المجلس الحالي وحده يفقد ذلك.']);
  if (v.approved && v.why.includes('council')) out.push(['base', 'خط الأساس', 'العمل معتمد. يظهر «محذوفاً» في مقارنة خط المجلس الحالي، ولا خط له في المجلس الجديد حتى تعتمده فيه.']);
  else if (v.why.includes('council') && v.inPlan) out.push(['base', 'الاعتماد', 'يُعتمد مع خطة المجلس الجديد.']);
  if (P.moving.length) out.push(['with', 'ينتقل معه', `${v.withText}: ${quoted(P.moving)}`]);
  if (v.homeFollows) out.push(['home', 'موطن البراند', 'يتبع بطاقته إلى المحفظة الجديدة.']);
  if (v.brand && v.why.includes('org')) out.push(['org', 'كيان البراند', `يبقى «${v.orgName}» كياناً أساساً. تغييره من صفحة البراند.`]);
  if (P.staying.length) out.push(['stay', 'يبقى في مكانه', count(P.staying.length, 'work') + ' لأن محفظته المحددة غير هذه']);
  if (v.away) out.push(['away', 'أعماله الأخرى', `للبراند خارج هذه المحفظة: ${count(v.away, 'work')}. لا يتغير شيء هناك.`]);
  out.push(['same', 'لا يتغير', 'المراحل والمواعيد والمطلوبات، والمسؤول، ورابط صاحب البطاقة، والمشاركات.']);
  return out;
}
