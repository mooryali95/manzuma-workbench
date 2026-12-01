/**
 * capture-scope.js  (v6.55)
 * منطق نقي لدالة الالتقاط بلا اعتماديات، ليُختبر في node ويُستورد في Deno.
 *  - itemCouncil: مجلس العنصر في الهيكل المسطّح: محفظة العنصر المباشرة
 *    (portfolio_override_id) أولاً، وإلا محفظة مفهومه، وإلا مجلس المفهوم.
 *  - scopeItems: العناصر المسموح ربطها بحسب مجالس المستخدم.
 *    v6.64: وتُسقط العنصر المؤرشف أو المحذوف، وما كان مفهومه أو محفظته أو مجلسه مؤرشفاً أو محذوفاً.
 *  - rateFromCounts / rateCheck: حدّ الطلبات لكل مفتاح (بالدقيقة وباليوم).
 */

export const RATE = { perMinute: 20, perDay: 300 };

/* v6.64: حيّ = ليس مؤرشفاً بنفسه ولا محذوفاً (السجل بلا status قبل الترحيل = نشط) */
export const liveRow = (r) => !!r && (r.status ?? 'active') !== 'archived' && !r.archived_at && !r.deleted_at;

/* مجلس العنصر أو null إن تعذّر تحديده */
export function itemCouncil(item, conceptsById, pfCouncil) {
  if (item.portfolio_override_id) return pfCouncil.get(item.portfolio_override_id) ?? null;
  const k = item.parent_id ? conceptsById.get(item.parent_id) : null;
  if (!k) return null;
  return (k.portfolio_id ? pfCouncil.get(k.portfolio_id) : k.council_id) ?? null;
}

/*
 * items: [{ id, parent_id, portfolio_override_id }]
 * concepts: [{ id, council_id, portfolio_id }]  · portfolios: [{ id, council_id }]
 * okCouncil(cid): صلاحية المستخدم على المجلس (null = المكتب الأم كما في الدالة)
 * العنصر بلا مفهوم ولا محفظة يبقى مسموحاً كما كان قبل التسطيح.
 */
export function scopeItems(items, concepts, portfolios, okCouncil, { councils = null } = {}) {
  /* v6.64: المجلس المؤرشف أو المحذوف يُسقط محافظه ومفاهيمه؛ المحفظة المؤرشفة تُسقط مفاهيمها وعناصرها */
  const deadCouncil = new Set((councils || []).filter((c) => !liveRow(c)).map((c) => c.id));
  const livePf = portfolios.filter((p) => liveRow(p) && !deadCouncil.has(p.council_id));
  const pfCouncil = new Map(livePf.map((p) => [p.id, p.council_id]));
  const deadPf = new Set(portfolios.filter((p) => !pfCouncil.has(p.id)).map((p) => p.id));
  const liveConcepts = concepts.filter((k) => liveRow(k) && !(k.portfolio_id ? deadPf.has(k.portfolio_id) : deadCouncil.has(k.council_id)));
  const conceptsById = new Map(liveConcepts.map((k) => [k.id, k]));
  const deadConcept = new Set(concepts.filter((k) => !conceptsById.has(k.id)).map((k) => k.id));
  return items.filter((i) => {
    if (!liveRow(i)) return false;
    if (i.parent_id && deadConcept.has(i.parent_id)) return false;
    if (i.portfolio_override_id && deadPf.has(i.portfolio_override_id)) return false;
    if (!i.portfolio_override_id && !i.parent_id) return true;
    if (i.portfolio_override_id ? !pfCouncil.has(i.portfolio_override_id) : !conceptsById.has(i.parent_id)) return false;
    return okCouncil(itemCouncil(i, conceptsById, pfCouncil));
  });
}

/*
 * stamps: أوقات إنشاء مهام الالتقاط للمستخدم خلال آخر ٢٤ ساعة.
 * صورة المحضر تُدرج صفوفها دفعة واحدة بوقت واحد، فالطلب = وقت فريد.
 * الرد: null إن سُمح، أو رسالة عربية لـ 429.
 */
/* v6.55: الحكم من عدّادين (طلبات آخر دقيقة وآخر ٢٤ ساعة، بما فيها الحالي) */
export function rateFromCounts(minute, day, rate = RATE) {
  if (day > rate.perDay) return `بلغت حد الالتقاط اليومي (${rate.perDay} طلب)، حاول غداً`;
  if (minute > rate.perMinute) return "طلبات كثيرة في دقيقة واحدة، انتظر قليلاً ثم أعد المحاولة";
  return null;
}

/* احتياط قبل ترحيل v6_55_capture_log: العدّ من أوقات مهام الالتقاط */
export function rateCheck(stamps, now = Date.now(), rate = RATE) {
  const reqs = [...new Set(stamps.map((s) => new Date(s).getTime()))];
  const day = reqs.filter((t) => now - t < 86_400_000).length;
  const minute = reqs.filter((t) => now - t < 60_000).length;
  if (day >= rate.perDay) return `بلغت حد الالتقاط اليومي (${rate.perDay} طلب)، حاول غداً`;
  if (minute >= rate.perMinute) return "طلبات كثيرة في دقيقة واحدة، انتظر قليلاً ثم أعد المحاولة";
  return null;
}
