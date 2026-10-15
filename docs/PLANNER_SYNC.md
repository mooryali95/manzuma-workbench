# ربط المخطِّط: وضع مفتاح الخدمة (خطوة المالك)

التطبيقان على قاعدتين مختلفتين:
- المخطِّط على المشروع `eormhcupwgwpllhrfxxg`.
- طاولة العمل على المشروع `urdgaplsjirwqovpncbn`.

لتقرأ طاولة العمل خطط المخطِّط تحتاج دالة المزامنة مفتاحاً سرّياً من قاعدة المخطِّط. هذا المفتاح لا يُكتب في الكود ولا يُرسل في محادثة.

## 1. انسخ المفتاح من قاعدة **المخطِّط**
1. افتح https://supabase.com/dashboard وسجّل الدخول.
2. اختر مشروع **المخطِّط**، وهو الذي يظهر في عنوانه `eormhcupwgwpllhrfxxg`.
   الرابط المباشر: https://supabase.com/dashboard/project/eormhcupwgwpllhrfxxg/settings/api-keys
3. من القائمة الجانبية: **Project Settings** (رمز الترس) ثم **API Keys**.
4. في قسم **Secret keys** (أو تبويب **Legacy API keys** ثم **service_role**) اضغط **Reveal** ثم **Copy**.
   - المفتاح الجديد يبدأ بـ `sb_secret_`، والقديم يبدأ بـ `eyJ` وهو طويل.
   - إن لم يوجد مفتاح سرّي اضغط **Create new secret key** وسمّه `manzuma-sync`.

## 2. ضعه في أسرار قاعدة **طاولة العمل**
1. ارجع لقائمة المشاريع واختر مشروع **طاولة العمل** (`urdgaplsjirwqovpncbn`).
   الرابط المباشر: https://supabase.com/dashboard/project/urdgaplsjirwqovpncbn/functions/secrets
2. من القائمة الجانبية: **Edge Functions** ثم **Secrets** (أو **Manage secrets**).
3. اضغط **Add new secret** وأضف سرّين:

| Name | Value |
|---|---|
| `PLANNER_SERVICE_KEY` | المفتاح الذي نسخته في الخطوة 1 |
| `PLANNER_URL` | `https://eormhcupwgwpllhrfxxg.supabase.co` |

4. اضغط **Save**.

## 3. أخبرني فقط: «وضعت المفتاح»
بعدها أبني دالة `planner-sync` وجدول `wb_plans`، وتتحقق الدالة بنفسها من أن المفتاح يعمل دون أن يظهر في أي مكان.

## تنبيهات
- هذا المفتاح يتجاوز صلاحيات القاعدة كلها، فلا تضعه في `config.js` ولا في أي ملف في GitHub ولا في رسالة.
- الدالة **تقرأ فقط** من المخطِّط، ولا تكتب فيه.
- إن شككت يوماً في تسرّب المفتاح: من الصفحة نفسها في الخطوة 1 احذفه وأنشئ غيره، ثم حدّث السر في الخطوة 2.
