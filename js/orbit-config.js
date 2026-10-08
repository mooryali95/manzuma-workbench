/**
 * orbit-config.js (v6.3)
 * إعدادات المدار في مكان واحد. القيم مؤقتة حتى يعتمدها المالك
 * (انظر docs/orbit/ORBIT_BRIEF_v2.md القسم 5).
 */
export const ORBIT = {
  /* المحطات من الداخل إلى الخارج — المفتاح يُخزَّن، الاسم يُعرض.
     هذه القيم الافتراضية؛ المعتمدة تُقرأ من جدول wb_orbit_stages وتُطبَّق بـ applyStages.
     الأولى = بداية الرحلة، الأخيرة = التسليم (تُستثنى من العنق والحِمل). */
  stages: [
    { key:'define',  label:'تعريف' },
    { key:'plan',    label:'تخطيط' },
    { key:'execute', label:'تنفيذ' },
    { key:'review',  label:'مراجعة' },
    { key:'deliver', label:'تسليم' }
  ],
  /* حدود العمر بالأيام */
  age: { normal: 7, medium: 14 },   /* ≤7 عادي · 8–14 متوسط · ≥15 متأخر */
  /* حدّ العمل الجاري الافتراضي لكل قطاع (المجلس يملك قيمته الخاصة) */
  wipDefault: 5,
  /* أنواع العناصر التي تُعدّ مبادرات في القرص */
  kinds: ['projects', 'initiatives'],
  importance: { 1:'عادية', 2:'مهمة', 3:'حرجة' },
  minStages: 3,
  maxStages: 8
};

export const DEFAULT_STAGES = ORBIT.stages.map(s => ({ ...s }));

/* تطبيق المحطات المعتمدة من القاعدة (النشطة، مرتبة). القائمة الناقصة تُتجاهل. */
export function applyStages(rows) {
  const list = (rows || []).filter(r => r.is_active !== false && r.key && r.label)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(r => ({ key: r.key, label: r.label }));
  ORBIT.stages = list.length >= ORBIT.minStages ? list : DEFAULT_STAGES.map(s => ({ ...s }));
  return ORBIT.stages;
}

export const stageKeys = () => ORBIT.stages.map(s => s.key);
export const finalStage = () => ORBIT.stages[ORBIT.stages.length - 1].key;
