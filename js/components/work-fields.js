/**
 * components/work-fields.js (v6.29)
 * حقول الهيكلة والعميل في نماذج الإضافة والتعديل:
 * المنتج الذي يتبعه العمل، والعميل (الجهة) من القائمة أو جديد، وحالته.
 * النوع يُشتق من حالة العميل: محتمل ← مبادرة، متعاقد ← مشروع.
 */

import { uid } from '../models.js';
import { CLIENT_STATUS, kindForStatus, validateWork, productOptions, SECTORS } from '../hierarchy-model.js';
import { toastError } from './toast.js';
import { fieldError } from './modal.js';

export const clientsEnabled = (store) => !!store.full?.features?.clients;

/* الحقول (تُلحق بنموذج openForm). item اختياري للتعديل */
export function workFields(store, conceptId, item = null) {
  if (!clientsEnabled(store)) return [];
  const prods = productOptions(store.full || store.state, conceptId).filter(p => !item || p.id !== String(item.id));
  const ents = [...(store.state.entities || [])].sort((a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
  return [
    { name: '_product', label: 'المنتج الذي يتبعه', type: 'select', value: item?.parent_item_id ? String(item.parent_item_id) : '',
      options: [{ value: '', label: '— بلا منتج (يحتاج ضبطاً) —' }, ...prods.map(p => ({ value: p.id, label: p.label }))],
      help: 'للمبادرة والمشروع فقط. المفهوم ← المنتج ← المبادرة أو المشروع.' },
    { name: '_client', label: 'العميل', type: 'select', value: item?.entity_id ? String(item.entity_id) : '',
      options: [{ value: '', label: '— بلا عميل بعد —' }, ...ents.map(e => ({ value: String(e.id), label: e.name_ar }))] },
    { name: '_client_new', label: 'أو أضف عميلاً جديداً', placeholder: 'اسم الجهة، يُضاف إلى القائمة' },
    { name: '_client_status', label: 'حالة العميل', type: 'select', value: item?.client_status || '',
      options: [{ value: '', label: '— لم يُحدَّد —' },
        { value: 'prospect', label: `${CLIENT_STATUS.prospect} ← مبادرة` },
        { value: 'contracted', label: `${CLIENT_STATUS.contracted} ← مشروع` }],
      help: 'العميل المحتمل يجعله مبادرة، والمتعاقد يجعله مشروعاً ويلزم معه تحديد العميل.' }
  ];
}

/**
 * يقرأ الحقول ويعيد { patch, kind } أو null عند خطأ تحقق (يعرض رسالته).
 * kind: النوع النهائي بعد الاشتقاق (product | initiative | project).
 * ينشئ العميل الجديد إن كُتب اسمه، ويعيده في newClient (ليُزيله «تراجع» مع العمل)؛ والعميل القائم لا يُعاد.
 */
export async function readWork(store, data, kind) {
  if (!clientsEnabled(store)) return { patch: {}, kind };
  if (kind === 'product') return { patch: { client_status: null }, kind };
  let clientId = data._client || null, newClient = null;
  const status = data._client_status || null;
  const finalKind = kindForStatus(status) || kind;
  const err = validateWork({ kind: finalKind, productId: data._product, clientId: clientId || (data._client_new ? 'new' : null), clientStatus: status });
  /* P1b: الخطأ على حقل العميل نفسه (العميل إلزامي حين يُختار «متعاقد» وحده) */
  if (err) { if (!(status === 'contracted' && fieldError('_client', err))) toastError(err); return null; }
  const newName = String(data._client_new || '').trim();
  if (newName) {
    const same = (store.state.entities || []).find(e => String(e.name_ar).trim() === newName);
    if (same) clientId = String(same.id);
    else {
      const row = await store.actCreate('entities', { id: uid('ent'), name_ar: newName, kind: 'عميل' });
      if (!row) return null;
      clientId = String(row.id);
      newClient = row;
      await store.logAudit({ action: 'entity_create', entity_type: 'entity', summary_ar: `إضافة عميل: «${newName}»` });
    }
  }
  return { patch: { parent_item_id: data._product || null, entity_id: clientId, client_status: status }, kind: finalKind, newClient };
}

/* نموذج عميل (إضافة أو تعديل) — حقول openForm */
export function clientFields(e = null) {
  return [
    { name: 'name_ar', label: 'اسم الجهة', required: true, value: e?.name_ar || '' },
    { name: 'sector', label: 'القطاع', type: 'select', value: e?.sector || '',
      options: [{ value: '', label: '—' }, ...SECTORS.map(s => ({ value: s, label: s }))] },
    { name: 'contact', label: 'جهة التواصل (اختياري)', value: e?.contact || '', placeholder: 'الاسم أو الهاتف أو البريد' },
    { name: 'notes', label: 'ملاحظات', type: 'textarea', value: e?.notes || '' }
  ];
}
