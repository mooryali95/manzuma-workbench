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

## 3. انشر دالة المزامنة (تلقائياً من GitHub، مرة واحدة للإعداد)

النشر صار آلياً: كل دمج يغيّر الدوال ينشرها GitHub بنفسه. يلزمه سرّ واحد:

1. **أنشئ رمز وصول لحسابك في Supabase:**
   https://supabase.com/dashboard/account/tokens ← **Generate new token** ← سمّه `github-deploy` ← انسخه.
2. **ضعه في GitHub:**
   https://github.com/mooryali95/manzuma-workbench/settings/secrets/actions/new
   - Name: `SUPABASE_ACCESS_TOKEN`
   - Secret: الرمز ← **Add secret**.
3. **شغّل النشر الأول:**
   https://github.com/mooryali95/manzuma-workbench/actions/workflows/deploy-functions.yml ← **Run workflow** ← **Run workflow**.
   بعد دقيقة تقريباً تظهر علامة ✓ خضراء، وآخر خطوة فيها تقول `planner-sync → 200`.

بعدها لا نسخ ولا لصق: أي تعديل على الدوال يُنشر وحده عند الدمج.

<details><summary>بديل يدوي (إن لم ترد إضافة السر)</summary>

- **بسطر أوامر Supabase CLI:**
  ```
  supabase functions deploy planner-sync --no-verify-jwt --project-ref urdgaplsjirwqovpncbn
  ```
- **من لوحة Supabase:**
  1. افتح **Edge Functions** ← **Deploy a new function** ← **Via Editor**.
  2. سمّها `planner-sync` بالحرف. الاسم الافتراضي يكون عشوائياً، فغيّره.
  3. الصق `supabase/functions/planner-sync/index.ts` كاملاً واضغط **Deploy**.
  4. من إعدادات الدالة أطفئ **Enforce JWT verification**.
</details>

## 4. شغّل الترحيل
**SQL Editor** في مشروع طاولة العمل ← الصق `supabase/migrations/v6_30_planner_sync.sql` ← **Run**.
لا قيم تستبدلها: الملف ينشئ جدول النسخة وسر المؤقت ومؤقتاً كل 15 دقيقة.

## 5. تحقّق
1. افتح أي مشروع في التطبيق ← قسم الخطة ← **⟳ حدّث الآن**.
   يظهر «حُدِّثت N خطة»، وتحت السطر «حُدِّث من المخطِّط الآن».
2. إن ظهر خطأ فهو يقول السبب بالعربية:
   - «مفتاح المخطِّط غير صحيح»: أعد الخطوة 1 و2.
   - «دالة المزامنة غير منشورة»: أعد الخطوة 3.
   - «جدول wb_plans غير موجود»: أعد الخطوة 4.
3. في SQL Editor: `SELECT * FROM wb_plan_sync;` يعرض آخر تشغيل ونتيجته.
   و`supabase/launch_check.sql` يعرض البندين 33 و34 بعلامة ✓.

## كيف تعمل
- كل 15 دقيقة يستدعي المؤقت الدالة. تقرأ أختام الخطط فقط، ثم تجلب كاملة **ما تغيّر وحده**.
- تواريخ المهام تُؤخذ بهذا الترتيب: المحفوظة في الخطة، ثم ملخص المخطِّط نفسه
  (`planner_plan_summaries`، بجدولته الحقيقية)، ثم جدولة مبسطة بأيام العمل والتبعيات.
  صفحة المشروع تذكر المصدر إن لم تكن التواريخ محفوظة.
- الخطة التي تُحذف من المخطِّط تُعلَّم «محذوفة» ولا تُمسح، فلا ينكسر ربط قائم.
- «ربط خطة» و«أنشئ خطة لهذا المشروع» يحدّثان النسخة قبل البحث، فالخطة التي أنشأتها للتو تظهر فوراً.

## تنبيهات
- هذا المفتاح يتجاوز صلاحيات القاعدة كلها، فلا تضعه في `config.js` ولا في أي ملف في GitHub ولا في رسالة.
- `planner-sync` **تقرأ فقط**. ومنذ v6.41 تكتب دالة واحدة أخرى، `plan-edit`، حين يحفظ محرّر تعديلاً على خطة من اللوحة (انظر «التعديل من اللوحة» أدناه).
- إن شككت يوماً في تسرّب المفتاح: من الصفحة نفسها في الخطوة 1 احذفه وأنشئ غيره، ثم حدّث السر في الخطوة 2.

## التعديل من اللوحة (v6.41)
- زر **✏️ تعديل الخطة** في صفحة المشروع يفتح محرراً يحفظ في المخطِّط نفسه عبر الدالة `plan-edit` (تُنشر آلياً مع `planner-sync`، وتستعمل السر نفسه).
- لا يكتب المتصفح في قاعدة المخطِّط. الدالة تتحقق أن المستخدم محرّر في اللوحة، وأن بريده في `planner_profiles` مالك الخطة أو محرّر فيها (`planner_project_shares`).
- تُرسل اللوحة عمليات لا الخطة كاملة (`js/plan-ops.js`)، وكل تغيير حقل يحمل قيمته التي رآها المستخدم. إن تغيّرت في المخطِّط بينهما يُعاد «تعارض» ولا يُكتب شيء.
- الكتابة مشروطة بختم `updated` كما يفعل المخطِّط نفسه، فمن يفتح الخطة في المخطِّط أثناء ذلك يرى لوحة التعارض والدمج التي فيه، ولا يُمحى عمله.
- بعد الحفظ: تُعاد الجدولة بمحرك المخطِّط (`js/planner-engine/`، نسخة حرفية من مستودعه)، ويُحدَّث `planner_plan_summaries` ونسخة `wb_plans` فوراً، ويُسجَّل التعديل في سجل البند داخل المخطِّط وفي `wb_audit_log`.

## الإشعارات والتحديث الفوري (v6.43) — خطوتان مرة واحدة
1. **في طاولة العمل** (`urdgaplsjirwqovpncbn`) ← SQL Editor ← الصق `supabase/migrations/v6_43_plan_events.sql` ← **Run**.
   ينشئ جدول الأحداث `wb_plan_events` ويضيفه مع `wb_plans` إلى البث الفوري.
2. **في المخطِّط** (`eormhcupwgwpllhrfxxg`) ← SQL Editor ← الصق `supabase/planner_hook.sql` ← **Run**.
   يضيف منبّهاً يستدعي `planner-sync` بوضع `push` لخطة واحدة عند كل حفظ. سرّه يُولَّد في Vault المخطِّط وتقرؤه الدالة بمفتاح الخدمة، فلا نسخ ولا لصق.
- للتحقق: احفظ أي تعديل في المخطِّط، ثم في المخطِّط: `SELECT status_code FROM net._http_response ORDER BY created DESC LIMIT 3;` يعرض 200.
- وفي طاولة العمل: `SELECT * FROM wb_plan_events ORDER BY at DESC LIMIT 10;`.
- أول وصول لخطة لا يُنشئ أحداثاً من تاريخها القديم، والأحداث تُحذف بعد 90 يوماً.
