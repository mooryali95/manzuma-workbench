/**
 * finance-model.js  (v6.70)
 * «التكلفة والقيمة والمخاطر»: دوال نقية بلا DOM.
 *  • الميزانية والصرف الفعلي (رقم إجمالي يُحدَّث يدوياً) بالريال السعودي (SAR) فقط.
 *  • القيمة: مبلغ (SAR) أو مستوى نوعي (عالٍ/متوسط/منخفض) + مؤشر أثر اختياري (KPI).
 *  • سجل المخاطر: الاحتمال × الأثر (1–5)، والأحمر ≥ 15.
 * المبالغ لا تصل إلا لمن يملك صلاحية «المالية» (RLS على wb_item_finance)؛
 * maskFinance هنا دفاع إضافي للوضع المحلي والنسخة المحفوظة.
 */

export const AMBER = 80;        /* شريط الميزانية كهرماني من 80٪ */
export const RED_OVER = 100;    /* وأحمر فوق 100٪ */
export const AHEAD_GAP = 30;    /* «صرف يسبق الإنجاز»: الصرف٪ − الإنجاز٪ ≥ 30 نقطة */
export const RED_SCORE = 15;    /* الخطر الأحمر */
export const AMBER_SCORE = 8;

export const LEVELS = { high: 'عالٍ', medium: 'متوسط', low: 'منخفض' };
export const LEVEL_SCORE = { high: 3, medium: 2, low: 1 };
export const RISK_STATUS = { open: 'مفتوح', treating: 'تحت المعالجة', closed: 'مغلق' };
export const RISK_NOUN = ['خطر أحمر', 'خطران أحمران', 'مخاطر حمراء', 'خطراً أحمر'];

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const round1 = (v) => Math.round(v * 10) / 10;

/* نسبة الصرف من الميزانية (أو المحسوبة على الخادم لمن لا يرى المبالغ) */
export function spendPct(fin) {
  if (!fin) return null;
  const p = num(fin.spend_pct);
  if (p !== null && (fin._masked || num(fin.budget) === null)) return p;
  const b = num(fin.budget), s = num(fin.spent);
  if (b !== null && b > 0 && s !== null) return round1(s * 100 / b);
  return p;
}

export function budgetTone(pct) {
  const p = num(pct);
  if (p === null) return 'none';
  if (p > RED_OVER) return 'red';
  if (p >= AMBER) return 'amber';
  return 'ok';
}

export const spendAhead = (pct, progress) => num(pct) !== null && num(progress) !== null && num(pct) - num(progress) >= AHEAD_GAP;

export const riskScore = (l, i) => (Number(l) || 0) * (Number(i) || 0);
export function riskTone(score) {
  const s = Number(score) || 0;
  return s >= RED_SCORE ? 'red' : s >= AMBER_SCORE ? 'amber' : 'ok';
}
const scoreOf = (r) => num(r?.score) ?? riskScore(r?.likelihood, r?.impact);
export const isRedOpen = (r) => !!r && scoreOf(r) >= RED_SCORE && r.status !== 'closed' && !r.deleted_at;
export const needsMitigation = (r) => isRedOpen(r) && !String(r.mitigation || '').trim();
export const reviewDue = (r, today) => !!r && r.status !== 'closed' && !r.deleted_at && !!r.review_date && String(r.review_date).slice(0, 10) <= today;

/* حالة صفّ أحمر بعد التعديل (مطابق لمشغّل red_since في v6_70) */
export function redSinceFor(row, old = null, now = new Date().toISOString()) {
  const red = (r) => r && scoreOf(r) >= RED_SCORE && r.status !== 'closed' && !r.deleted_at;
  if (!red(row)) return null;
  if (!old || !red(old)) return now;
  return old.red_since || now;
}

export function riskSignals(risks = []) {
  const live = (risks || []).filter(r => r && !r.deleted_at);
  return {
    unmitigatedRed: live.filter(needsMitigation).length,
    redOpen: live.filter(isRedOpen).length
  };
}

/* ما يصل لمن لا يملك «المالية»: بلا مبالغ، مع النسبة المشتقة */
export function maskFinance(row, maxBudget = null) {
  if (!row) return row;
  const pct = spendPct(row);
  const { budget, spent, value_amount, spent_updated_by, updated_by, ...rest } = row;
  const b = num(budget);
  /* budget_w: الميزانية نسبةً إلى أكبر ميزانية مرئية (0..1) — وزن بلا مبلغ (مطابق لـ wb_finance_pct) */
  const bw = b !== null && b > 0 && num(maxBudget) > 0 ? Math.round(b * 1e6 / num(maxBudget)) / 1e6 : (b === null ? num(row.budget_w) : null);
  return {
    ...rest, spend_pct: pct, budget_w: bw, has_budget: b !== null ? b > 0 : !!row.has_budget,
    value_level: row.value_kind === 'amount' ? null : (row.value_level ?? null),
    value_hidden: row.value_kind === 'amount', _masked: true
  };
}

/* حجب مجموعة صفوف معاً ليُحسب الوزن من أكبر ميزانية فيها */
export function maskFinanceAll(rows = []) {
  const max = Math.max(0, ...(rows || []).map(r => num(r?.budget) || 0));
  return (rows || []).map(r => maskFinance(r, max || null));
}

/* وزن الكلفة دون مبالغ: الميزانية لمن يراها، وbudget_w لغيره (والتطبيع بعدها لا يتأثر بالمقياس) */
export function costWeight(f) {
  if (!f) return null;
  const b = num(f.budget);
  if (!f._masked && b !== null) return b > 0 ? b : null;
  const w = num(f.budget_w);
  return w !== null && w > 0 ? w : null;
}

/* المؤشر (KPI): نسبة الفعلي من المستهدف */
export function kpiPct(fin) {
  const t = num(fin?.kpi_target), a = num(fin?.kpi_actual);
  if (t === null || a === null || t === 0) return null;
  return Math.max(0, Math.round(a * 100 / t));
}

/* ملخص المحفظة: works عناصر حية؛ finByItem/risksByItem خرائط بالمعرّف */
export function portfolioFinance(works = [], finByItem = new Map(), risksByItem = new Map(), { canFinance = false } = {}) {
  let budget = 0, spent = 0, valueAmount = 0, hasData = false, redRisks = 0, wSum = 0, wPct = 0;
  const valueLevels = { high: 0, medium: 0, low: 0 };
  for (const w of works) {
    const id = String(w.id);
    const f = finByItem.get(id);
    for (const r of risksByItem.get(id) || []) if (isRedOpen(r)) { redRisks++; hasData = true; }
    if (!f) continue;
    hasData = true;
    /* نسبة مرجّحة بالميزانية، بالصيغة نفسها لكل الأدوار (فلا تختلف النسبة ولا اللون بين مستخدمَين) */
    const p = spendPct(f), cw = costWeight(f);
    if (p !== null && cw !== null) { wSum += cw; wPct += p * cw; }
    if (canFinance && !f._masked) {
      const b = num(f.budget), s = num(f.spent);
      if (b !== null && b > 0) { budget += b; spent += s || 0; }
      if (f.value_kind === 'amount' && num(f.value_amount) !== null) valueAmount += num(f.value_amount);
    }
    if (f.value_kind === 'level' && valueLevels[f.value_level] !== undefined) valueLevels[f.value_level]++;
  }
  const pct = wSum > 0 ? round1(wPct / wSum) : null;
  return {
    budget: canFinance ? budget : null, spent: canFinance ? spent : null, pct, tone: budgetTone(pct),
    redRisks, valueAmount: canFinance ? valueAmount : null, valueLevels, hasData
  };
}

/* نقاط مصفوفة القيمة مقابل التكلفة: x وزن الكلفة (الميزانية أو budget_w؛ التطبيع يجعلهما واحداً لكل الأدوار)، y القيمة */
export function valueCostPoints(works = [], finByItem = new Map(), { canFinance = false } = {}) {
  const rows = [];
  for (const w of works) {
    const f = finByItem.get(String(w.id));
    if (!f) continue;
    const y = f.value_kind === 'amount' ? (canFinance && !f._masked ? num(f.value_amount) : null)
      : LEVEL_SCORE[f.value_level] ?? null;
    const x = costWeight(f);
    if (x === null && y === null) continue;
    rows.push({ id: String(w.id), name: w.name || w.name_ar || '', x, y, kind: f.value_kind || null });
  }
  /* القيمة النوعية والمبلغ لا يجتمعان على محور واحد: نحوّل كلاً إلى رتبة 0..1 */
  const norm = (vals) => {
    const xs = vals.filter(v => v !== null);
    const lo = Math.min(...xs), hi = Math.max(...xs);
    return (v) => v === null ? 0.5 : hi === lo ? 0.5 : (v - lo) / (hi - lo);
  };
  const nx = norm(rows.map(r => r.x)), ny = norm(rows.map(r => r.y));
  return rows.map(r => ({ ...r, nx: nx(r.x), ny: ny(r.y) }));
}

/* ربع المصفوفة: قيمة عالية وتكلفة منخفضة = مكسب سريع */
export const QUADRANTS = { quick: 'مكسب سريع', strategic: 'استثمار استراتيجي', rethink: 'أعد النظر', avoid: 'تجنّب' };
export function quadrantOf(p) {
  const hiV = p.ny >= 0.5, hiC = p.nx >= 0.5;
  return hiV ? (hiC ? 'strategic' : 'quick') : (hiC ? 'avoid' : 'rethink');
}

/* «١٢٬٥٠٠ ر.س» بالأرقام اللاتينية (أسلوب المنصة) */
const NF = (() => { try { return new Intl.NumberFormat('ar-SA-u-nu-latn', { maximumFractionDigits: 0 }); } catch { return null; } })();
export function fmtSAR(n) {
  const v = num(n);
  if (v === null) return '—';
  return `${NF ? NF.format(v) : String(Math.round(v))} ر.س`;
}
export const fmtPct = (p) => (num(p) === null ? '—' : `${round1(num(p))}%`);

export const groupByItem = (rows = []) => {
  const m = new Map();
  for (const r of rows || []) { const k = String(r.item_id); (m.get(k) || m.set(k, []).get(k)).push(r); }
  return m;
};
export const indexFinance = (rows = []) => new Map((rows || []).map(r => [String(r.item_id), r]));

/* v6.75 (FIN-2 · SSOT): مصدر المبالغ للمجاميع.
   البند المربوط (wb_finance_links.status = 'linked') تؤخذ مبالغه من لقطة «رؤية» (wb_fin_snapshot) لا من الصف اليدوي:
   budget ← bac، spent ← counted_expenses، value_amount ← null (لا قيمة منفعة في «رؤية»؛ ويمنع v6_74 كتابتها يدوياً).
   بلا لقطة، أو لقطة «غير متاحة»، أو لقطة لمشروع آخر: المبالغ فارغة (لا رجوع إلى اليدوي القديم).
   الحقول النوعية (value_kind · value_level · kpi_*) وقناع الدور (_masked · budget_w) تبقى من الصف اليدوي.
   البند غير المربوط يبقى يدوياً حتى انتهاء التشغيل المتوازي. والمبالغ كلها تبقى مخفية بـ AMOUNTS_ENABLED. */
const SNAP_UNAVAILABLE = ['non_sar_currency', 'missing_in_ruya', 'link_conflict'];
export function financeIndexSSOT({ finance = [], links = [], snapshots = [] } = {}) {
  const idx = indexFinance(finance);
  const linked = new Map((links || []).filter(l => l && l.status === 'linked').map(l => [String(l.item_id), l]));
  if (!linked.size) return idx;
  const snaps = new Map((snapshots || []).map(s => [String(s.item_id), s]));
  for (const [id, l] of linked) {
    const m = idx.get(id) || { item_id: id };
    const s = snaps.get(id);
    const ok = !!s && String(s.ruya_project_id) === String(l.ruya_project_id)
      && !(s.data_quality_flags || []).some(f => SNAP_UNAVAILABLE.includes(f));
    const b = ok ? num(s.bac) : null, sp = ok ? num(s.counted_expenses) : null;
    const row = { ...m, budget: m._masked ? null : b, spent: m._masked ? null : sp, value_amount: null,
      _src: 'ruya', _snapshot_as_of: ok ? s.as_of || null : null };
    if (m.value_kind === 'amount') row.value_kind = null;
    idx.set(id, row);
  }
  return idx;
}

/* ─── v6.71: مصدر واحد للحقيقة (Single Source of Truth) ───
   الأرقام المالية (الموازنة، والصرف، والقيمة بالمبلغ) مصدرها «رؤية». الحوكمة لا تعرض مبلغاً ولا تحرّره؛
   بيانات wb_item_finance تبقى في قاعدتها للتشغيل الموازي في المرحلة 2. القيمة النوعية والمؤشر والمخاطر باقية. */
export const AMOUNTS_ENABLED = false;
export const FINANCE_PLACEHOLDER = 'المالية من رؤية — تُربط في المرحلة 2';

/* ملخص محفظة بلا مبالغ ولا نسبة صرف (النسبة مشتقة من المبالغ) */
export function withoutAmounts(F) {
  if (!F || AMOUNTS_ENABLED) return F;
  return { ...F, budget: null, spent: null, valueAmount: null, pct: null, tone: 'none' };
}

/* حالة ربط مالية الكيان: 🔗 مرتبط · ⏳ اقتراح · — بلا مالية · ⚠ له مالية بلا ربط */
export const FINANCE_SOURCE = {
  linked:   { badge: '🔗', label: 'مرتبط برؤية' },
  proposed: { badge: '⏳', label: 'اقتراح ربط بانتظار اعتماد المالك' },
  none:     { badge: '—',  label: 'بلا مالية' },
  unlinked: { badge: '⚠',  label: 'له مالية بلا ربط' }
};
export function financeSource(org, { proposal = null } = {}) {
  let status;
  if (!org || !org.has_finance) status = 'none';
  else if (org.ruya_company_id) status = 'linked';
  else if (proposal) status = 'proposed';
  else status = 'unlinked';
  return { status, ...FINANCE_SOURCE[status] };
}
