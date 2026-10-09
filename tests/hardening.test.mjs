/* اختبارات التحصين (v6.6.1) — تشغيل: node --test 'tests/*.test.mjs' */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyError } from '../js/components/toast.js';

console.warn = () => {};

test('أخطاء الشبكة والصلاحيات تُترجم مع إبقاء السياق العربي', () => {
  assert.equal(friendlyError('فشل: TypeError: Failed to fetch'), 'فشل: تعذّر الوصول للخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة');
  assert.equal(friendlyError('فشل: new row violates row-level security policy for table "wb_items"'), 'فشل: ليست لديك صلاحية لهذه العملية');
  assert.equal(friendlyError('JWT expired'), 'انتهت جلستك. أعد تحميل الصفحة وسجّل الدخول مجدداً');
  assert.equal(friendlyError('فشل الاعتماد: duplicate key value violates unique constraint'), 'فشل الاعتماد: يوجد سجل بالقيمة نفسها مسبقاً');
});

test('الرسالة العربية تبقى كما هي حتى لو فيها اسم ملف', () => {
  assert.equal(friendlyError('تعذّر الحفظ'), 'تعذّر الحفظ');
  assert.equal(friendlyError('طبّق ترحيل المحطات أولاً (v6_4_orbit_stages.sql)'), 'طبّق ترحيل المحطات أولاً (v6_4_orbit_stages.sql)');
});

test('نص تقني غير معروف يصير عبارة عامة لا إنجليزية خام', () => {
  assert.match(friendlyError('فشل: something odd happened'), /^فشل: حدث خطأ غير متوقع/);
});
