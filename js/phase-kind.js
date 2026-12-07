/**
 * phase-kind.js  (S1 — docs/ROADMAP_2027.md، E1)
 * نوع المرحلة كما في «الجدول الزمني 2027»: تصميم، بناء، تشغيل، مستمر، CMO، EMO.
 *  - المصرَّح به (wb_project_phases.kind، v6_93) يغلب دائماً.
 *  - وإلا يُستنتج من الاسم بكلمات مفتاحية موثّقة هنا؛ ما لا يطابق ← null («بلا نوع»)، لا تخمين.
 *  - الألوان رموز --ph-* في css/tokens.css.
 */

export const PHASE_KINDS = {
  design:     { label: 'تصميم', token: '--ph-design' },
  build:      { label: 'بناء',  token: '--ph-build' },
  operate:    { label: 'تشغيل', token: '--ph-operate' },
  continuous: { label: 'مستمر', token: '--ph-continuous' },
  cmo:        { label: 'CMO',   token: '--ph-cmo' },
  emo:        { label: 'EMO',   token: '--ph-emo' },
};

/* الترتيب مهم: الأخص أولاً (CMO/EMO قبل «تشغيل»، و«تصميم» قبل «بناء» لأن «تصميم البناء» تصميم) */
const RULES = [
  ['cmo',        /\bcmo\b/i],
  ['emo',        /\bemo\b/i],
  ['design',     /تصميم|التصميم|design|discovery|اكتشاف|دراسة|تخطيط|plan(ning)?\b/i],
  ['build',      /بناء|البناء|تطوير|تنفيذ|build|develop|implementation|تجهيز/i],
  ['operate',    /تشغيل|التشغيل|إطلاق|الإطلاق|operat|launch|go[- ]?live/i],
  ['continuous', /مستمر|مستمرة|دوري|continuous|ongoing|bau\b/i],
];

export const isKind = (k) => typeof k === 'string' && Object.hasOwn(PHASE_KINDS, k);

export function inferKind(name) {
  const s = String(name ?? '').trim();
  if (!s) return null;
  for (const [k, re] of RULES) if (re.test(s)) return k;
  return null;
}

/* phase: { kind?, name_ar?, name? } ← { kind, source: 'set'|'inferred'|null } */
export function phaseKindOf(phase) {
  if (isKind(phase?.kind)) return { kind: phase.kind, source: 'set' };
  const k = inferKind(phase?.name_ar ?? phase?.name);
  return { kind: k, source: k ? 'inferred' : null };
}
export const phaseKind = (phase) => phaseKindOf(phase).kind;

/* خيارات حقل «النوع» في نافذة المرحلة */
export const kindOptions = () => [{ value: '', label: 'تلقائي (من الاسم)' },
  ...Object.entries(PHASE_KINDS).map(([value, v]) => ({ value, label: v.label }))];

/* شارة صغيرة للتسمية */
export function kindChip(phase, esc = (x) => x) {
  const { kind, source } = phaseKindOf(phase);
  if (!kind) return '';
  const k = PHASE_KINDS[kind];
  return `<span class="ph-kind" data-kind="${kind}" style="--phk:var(${k.token})" title="${esc(source === 'set' ? 'نوع المرحلة' : 'نوع مستنتج من الاسم')}">${esc(k.label)}${source === 'inferred' ? '؟' : ''}</span>`;
}
