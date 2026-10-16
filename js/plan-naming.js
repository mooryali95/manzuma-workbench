/**
 * plan-naming.js (v6.50)
 * اسم الخطة الجديدة في المخطِّط يُشتق من العنصر بصيغة عربية ثابتة:
 *   «خطة مشروع تطوير البوابة» · «خطة مبادرة …» · «خطة منتج …» · «خطة براند …»
 * لا يُكرَّر النوع إن بدأ به الاسم («مشروع تطوير» ← «خطة مشروع تطوير»)،
 * ولا تُكرَّر «خطة» إن بدأ بها.
 */
export const KIND_WORD = { projects: 'مشروع', initiatives: 'مبادرة', products: 'منتج', brands: 'براند' };

const clean = (s) => String(s ?? '').replace(/[‏‎]/g, '').trim().replace(/\s+/g, ' ');

export function planNameFor(table, itemName) {
  let name = clean(itemName);
  if (!name) return 'خطة جديدة';
  if (/^خط(ة|ه)\s/.test(name)) return name.slice(0, 120);
  const word = KIND_WORD[table];
  if (word && !name.startsWith(word + ' ') && name !== word) name = `${word} ${name}`;
  return `خطة ${name}`.slice(0, 120);
}
