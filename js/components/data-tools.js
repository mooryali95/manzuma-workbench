/**
 * components/data-tools.js (v6.65)
 * أدوات البيانات خرجت من app.js كي تُستدعى من قائمة ⚙ ومن تبويب «البيانات» في مركز الإدارة:
 * التصدير والاستيراد (معاينة الأعداد ثم تأكيد) وتثبيت خط الأساس، ومفتاح المحفظة المسطّحة،
 * وسجل فاتحات الحوكمة (المقترحات والسجل والصلاحيات والموجز والبلاغات) يسجّلها app.js عند الإقلاع.
 */

import { openForm, confirm as confirmDialog } from './modal.js';
import { toastError, toastSuccess } from './toast.js';
import { riyadhToday } from '../dates.js';
import { count } from '../ar.js';

/* فاتحات الحوكمة: { proposals, audit, users, briefMail, reports } */
export const govOpeners = {};
export function registerOpeners(o = {}) { Object.assign(govOpeners, o); }

/* تصدير JSON (v4.3) */
export function exportBackup(store) {
  try {
    const snap = store.exportSnapshot();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `manzuma-workbench-${riyadhToday()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toastSuccess('تم تصدير النسخة الاحتياطية');
  } catch (e) { toastError('فشل التصدير: ' + e.message); }
}

/* استيراد JSON (v4.3) — معاينة الأعداد ثم تأكيد قبل الدمج */
export function importBackup(store, router) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/json,.json';
  inp.addEventListener('change', () => {
    const file = inp.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try { parsed = JSON.parse(reader.result); }
      catch { toastError('ملف النسخة الاحتياطية غير صالح'); return; }
      if (parsed?.meta?.app !== 'manzuma-workbench' || !parsed.data) {
        toastError('الملف ليس نسخة احتياطية من الورشة');
        return;
      }
      const d = parsed.data;
      const n = (k) => (d[k] || []).length;
      const summary =
        `المصدر: ${parsed.meta.exported_at?.slice(0, 16).replace('T', ' ') || '—'}\n` +
        /* v6.69 (L1/L5): العدّ من ar.js، والمصطلحات «خط» و«عمل» */
        `${[count(n('portfolios'), 'portfolio'), count(n('concepts'), 'line'),
          count(n('products') + n('initiatives') + n('projects'), 'work'),
          count(n('project_phases'), 'phase'), count(n('formations'), 'formation'),
          count(n('individuals'), 'individual'), count(n('entities'), 'entity')].join(' · ')}.\n` +
        `سيتم الدمج بالمعرّف: السجلات المطابقة تُستبدل والجديدة تُضاف، ولا يُحذف شيء.`;
      confirmDialog({
        title: 'استيراد نسخة احتياطية',
        message: summary,
        confirmLabel: 'استيراد ودمج',
        onConfirm: async () => {
          try {
            await store.importSnapshot(parsed);
            await store.logAudit({ action: 'import_json', entity_type: 'system', summary_ar: 'استيراد نسخة احتياطية ودمجها' });
            toastSuccess('تم الاستيراد والدمج');
            router?.refresh?.();
          } catch (e) { toastError('فشل الاستيراد: ' + e.message); }
        }
      });
    };
    reader.readAsText(file);
  });
  inp.click();
}

export function pinBaseline(store, router) {
  openForm({
    title: 'تثبيت خط أساس جديد',
    fields: [
      { name: 'name', label: 'اسم خط الأساس', required: true, placeholder: 'مثل: «الربع الأول 2026»', help: 'لقطة للحالة الحالية تُقارن بها التغييرات لاحقاً' },
      { name: 'description', label: 'وصف (اختياري)', type: 'textarea' }
    ],
    confirm: async (data) => {
      if (!data.name) return false;
      try {
        const bl = await store.setBaseline(data.name, data.description);
        toastSuccess(`ثُبّت خط الأساس: ${bl.name}`);
        router?.refresh?.();
      } catch (e) { toastError('فشل: ' + e.message); }
    }
  });
}

/* v6.56: مفتاح المحفظة المسطّحة (للمالك، وبعد تطبيق الترحيل) */
export function toggleFlat(store, onDone = null) {
  const on = !store.flat;
  confirmDialog({
    title: on ? 'تفعيل المحفظة المسطّحة' : 'تعطيل المحفظة المسطّحة',
    message: on
      ? 'سيُخفى مستويا المفهوم والمنتج من الهيكل لدى الجميع، وتظهر الأعمال تحت المحفظة مباشرة مع الخط وسماً عليها.\nيمكن إعادة الوضع السابق في أي وقت من تبويب «الحوكمة».'
      : 'سيعود مستويا المفهوم والمنتج إلى الهيكل لدى الجميع.\nيمكن تفعيل المحفظة المسطّحة مجدداً في أي وقت.',
    confirmLabel: on ? 'تفعيل' : 'تعطيل',
    onConfirm: async () => {
      try {
        await store.setFlat(on);
        toastSuccess(on ? 'فُعّلت المحفظة المسطّحة' : 'عُطّلت المحفظة المسطّحة');
        onDone?.();
      } catch (e) { toastError('تعذّر التبديل: ' + (e?.message || '')); }
    }
  });
}
