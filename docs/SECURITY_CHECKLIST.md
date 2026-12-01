# قائمة أمان الإطلاق (v6.15)

إعدادات لا تُضبط من الكود، تُنفَّذ مرة واحدة من لوحة Supabase بحساب المالك.

## 1. قاعدة البيانات
1. SQL Editor: شغّل `supabase/migrations/v6_9_security.sql` (آمن للتكرار).
2. SQL Editor: شغّل `supabase/migrations/v6_9b_lock_anon.sql` (آمن للتكرار).
3. SQL Editor: شغّل `supabase/migrations/v6_18_permissions.sql` (الصلاحيات متعددة المستويات والدعوات، آمن للتكرار).
4. SQL Editor: شغّل `supabase/security_audit.sql`. النتيجة المطلوبة: لا صفوف. أي صف في البند 6 دالة يجب أن تضاف لها فحص دور.
5. Advisors › Security: عالج كل تحذير بمستوى ERROR أو WARN، عدا `wb_capture_history` المعروفة سابقاً.

## 2. المصادقة (Authentication)
1. URL Configuration › Site URL: رابط الإنتاج.
2. URL Configuration › Redirect URLs: أضف رابط الإنتاج ورابط المعاينة، مثلاً
   `https://<الدومين>/**` و `https://*.manzuma-workbench.pages.dev/**`. بدونها لا يعمل رابط استعادة كلمة المرور.
3. Providers › Email: فعّل Confirm email، واجعل Minimum password length = 8.
4. Attack Protection › Leaked password protection: فعّله (متاح في الخطة المدفوعة).
5. Rate limits: أبقِ حد إرسال البريد منخفضاً (مثلاً 4 في الساعة لكل عنوان).
6. SMTP: اربط مزوّد بريد للمؤسسة بدل البريد الافتراضي المحدود (2 رسالة في الساعة).
7. Passkeys: فعّلها واضبط Relying Party ID على نطاق الإنتاج قبل أن يسجل أحد مفتاحاً. التفاصيل في `docs/PERMISSIONS.md`.
8. (v6.62) الدعوة من الخادم: انشر دالة `invite` (يتولاها مسار النشر التلقائي، أو `supabase functions deploy invite --no-verify-jwt`) وجرّب دعوة بريد تجريبي من «الوصول» حتى يصل البريد.
9. (v6.62) بعد نجاح البند 8 فقط: Authentication › Sign In / Providers › User Signups: عطّل **Enable signups** (Allow new users to sign up).
   المتصفح لم يعد يُنشئ حسابات (`shouldCreateUser:false`)، والدعوة تُنشئها الدالة بمفتاح الخدمة، فلا يتأثر الأعضاء الحاليون ولا الدعوات.
   التحقق: من نافذة خاصة اطلب رابط دخول لبريد غير مسجَّل؛ المطلوب رسالة رفض لا حساب جديد.
10. (v6.62) Authentication › Multi-Factor: فعّل TOTP، ثم سجّل عاملاً ثانياً لحساب المالك (ومن يلزم من المحررين).
11. (v6.62) شغّل `supabase/migrations/v6_62d_capture_revoke.sql`: خفض دور أي عضو إلى مشاهد أو «بانتظار التفعيل» أو إزالته يحذف مفاتيح الالتقاط (سيري) الخاصة به، ودالة `capture` ترفض (403) من ليس مالكاً أو محرراً أو مقترِحاً. بعدها أعد توليد/نشر `capture` (`node scripts/gen-capture-single.mjs` ثم الصق `dashboard-single-file.ts`).
12. (v6.62) الموجز بالبريد يُرسل فقط لمستلمين لهم دور فعّال في `wb_user_roles` (لا «بانتظار التفعيل» ولا بريد خارجي)، والمستلمون والمستبعدون يُسجَّلون في `wb_brief_log.detail`.

## 3. النسخ الاحتياطي
1. Database › Backups: تأكد من وجود نسخة يومية.
2. اختبار الاستعادة مرة واحدة قبل الإطلاق: أنشئ مشروعاً تجريبياً واستعد إليه آخر نسخة، ثم افتح التطبيق عليه وتحقق من الأعداد.

## 4. GitHub
Settings › Branches: اجعل فحص `tests` شرطاً للدمج في `main`.
