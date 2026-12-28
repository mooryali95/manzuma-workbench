/**
 * seat-affiliation.js (v6_115): «تراجع» عن فعل على مقعد يعيد انتماء الفرد في كيان المجلس كما كان بالضبط.
 * القاعدة تجعل من ثُبّت له مقعد داخلياً، وتعيد ما كان حين لا يبقى له مقعد مثبت. فإن كان المالك جعله خارجياً (أو أزاله) مع مقعد
 * قائم، بقي داخلياً بعد إرجاع المقعد؛ هنا نطلب المحفوظ (wb_seat_undo). لا نرسل انتماءً: القاعدة تعيد ما حفظته هي وحده.
 */
import { sharingOn } from './task-core.js';
import { membership } from './governance-model.js';
import { nameText as nm } from './terms.js';
import { toastError } from './components/toast.js';

const inside = (store, orgId, id) => membership(store.full, id, orgId)?.affiliation === 'internal';

/* pairs: [{ council, id }] قبل الفعل. تعيد دالة تُستدعى بعد إرجاع المقعد وقراءة الانتماء */
export function keepAffiliation(store, pairs) {
  if (!sharingOn(store.full)) return async () => {};
  const watch = pairs.filter(({ council, id }) => id != null && council?.org_id != null && !inside(store, council.org_id, id));
  return async () => {
    const wrong = watch.filter(({ council, id }) => inside(store, council.org_id, id));
    if (!wrong.length) return;
    for (const { council, id } of wrong) {
      try { await store.adapter.seatUndo(String(council.id), String(id)); }
      catch (e) {
        const p = (store.full.individuals || []).find(x => String(x.id) === String(id));
        toastError(`عاد المقعد، ولم يعد انتماء «${nm(p?.name_ar) || 'الفرد'}» إلى الكيان كما كان: ${e?.message || e}`);
      }
    }
    await store.reload().catch(() => {});
  };
}
