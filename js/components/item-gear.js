/**
 * components/item-gear.js (v6.50)
 * ⚙ موحّد لعنصر (منتج، مبادرة، مشروع) أينما ظهر: المصفوفة، البحث، القوائم.
 * يقرأ السجل من store.full بالجدول والمعرّف، فيكفيه ما في عقدة الهرم.
 */

import { gearHtml } from './gear.js';
import { openEditItemModal } from '../views/portfolio.js';
import { openObjectSheet } from './object-sheet.js';
import { confirmImpact } from './impact-dialog.js';

export const ITEM_TBL = { product: 'products', initiative: 'initiatives', project: 'projects' };
const KIND_BY_TBL = { products: 'product', initiatives: 'initiative', projects: 'project' };

/* السجل الحي بصيغة نماذج التعديل والحذف ({ ...row, _kind }) */
export function itemRecord(store, table, id) {
  const row = (store.full?.[table] || []).find(r => String(r.id) === String(id));
  return row ? { ...row, _kind: KIND_BY_TBL[table] } : null;
}

export function itemGearHtml(store, table, id, name, { size = 'sm' } = {}) {
  if (!store.canWrite || store.isProposer) return '';
  return gearHtml([
    { a: 'open', icon: '↗', label: 'فتح' },
    { a: 'edit', icon: '✎', label: 'تعديل' },
    { a: 'manage', icon: '⚙', label: 'إدارة…' },
    { sep: true },
    { a: 'delete', icon: '🗑', label: 'حذف…', danger: true }
  ], name, { id, tb: table, k: 'item' }, { size });
}

/* v6.62: «إدارة…» يفتح ورقة الإجراءات، والحذف يمر بأثر الإجراء (confirmImpact) */
export function runItemAction(a, store, router, table, id, anchor = null) {
  const item = itemRecord(store, table, id);
  if (!item) return false;
  const done = () => router.refresh?.();
  if (a === 'open') router.navigate('item', { id });
  else if (a === 'edit') openEditItemModal(store, router, item);
  else if (a === 'manage') openObjectSheet({ store, router, kind: 'work', id, anchor, onDone: done });
  else if (a === 'delete') confirmImpact({ store, router, kind: 'work', ids: [id], action: 'delete', onDone: done });
  return true;
}
