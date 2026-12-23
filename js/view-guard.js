/**
 * view-guard.js (v4.8، ووُحّد في T4)
 * هل تفتح هذه الصفحة لهذا المستخدم؟ مصدر واحد: الموجّه يمنع به، والصفحات لا ترسم رابطاً يُخرج صاحبه منها.
 * ga: حارس الحساب (auth أو مرآته المحلية) أو null (بلا حصر).
 */
const VIEW_KEY = { tree: 'tree', portfolios: 'portfolios', portfolio: 'portfolios', board: 'portfolios', risks: 'portfolios',
  snapshots: 'portfolios', snapshot: 'portfolios', compare: 'portfolios', workbench: 'workbench', workshops: 'workbench', workshop: 'workbench' };
/* v6.33: صفحة العنصر والهيكل لمن يرى الشجرة أو المحافظ؛ S5: #home كالهيكل.
   و«الكيانات» (#councils) وصفحة الكيان (#org) لكل من دخل: الصفحة نفسها لا ترسم إلا ما يراه (views/org.js) */
const ITEM_VIEWS = ['item', 'project', 'structure', 'concept', 'roadmap', 'map', 'relations', 'home'];

export function canOpenView(view, params = {}, ga = null, store = null) {
  if (!ga) return true;
  if (VIEW_KEY[view] && !ga.canSee(VIEW_KEY[view])) return false;
  const any = ga.canSee('tree') || ga.canSee('portfolios');
  if (['admin', 'build', 'tags'].includes(view) && !(ga.canWrite || ga.canPropose || any)) return false;
  /* v6.74: مدير العمل يفتح عمله */
  return !ITEM_VIEWS.includes(view) || any || (['item', 'project'].includes(view) && !!store?.isPmOf?.(params?.id));
}
export function canOpenHref(href, ga = null, store = null) {
  const [view, qs = ''] = String(href || '').replace(/^#/, '').split('?');
  return canOpenView(view, Object.fromEntries(new URLSearchParams(qs)), ga, store);
}
