/**
 * labels.js
 * خرائط التسميات العربية للأفعال والأنواع (نُقلت من store.js دون تغيير).
 */

/* فعل تغيير الحالة في سجل التدقيق */
export const STATUS_VERB = Object.freeze({ archived: 'أرشفة', paused: 'إيقاف', active: 'تنشيط' });

/* نوع العنصر بالعربية (منتج ⇄ مبادرة ⇄ مشروع) */
export const ITEM_KIND_AR = Object.freeze({ product: 'منتج', initiative: 'مبادرة', project: 'مشروع' });

/* جدول كل نوع عنصر */
export const ITEM_KIND_TABLE = Object.freeze({ product: 'products', initiative: 'initiatives', project: 'projects' });

/* الجدول المنطقي → entity_type بالعربية (اقتراح المقترِح على wb_items) */
export const TABLE_KIND_AR = Object.freeze({ products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع' });
