/**
 * orbit-config.js (v6.3)
 * إعدادات المدار في مكان واحد. القيم مؤقتة حتى يعتمدها المالك
 * (انظر docs/orbit/ORBIT_BRIEF_v2.md القسم 5).
 */
export const ORBIT = {
  /* المحطات الخمس من الداخل إلى الخارج — المفتاح يُخزَّن، الاسم يُعرض */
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
  importance: { 1:'عادية', 2:'مهمة', 3:'حرجة' }
};
