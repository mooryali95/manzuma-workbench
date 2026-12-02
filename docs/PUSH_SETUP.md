# إشعارات الدفع (Web Push): خطوات الإعداد للمالك

تصل الإشعارات إلى الجوال والحاسب حتى والمنصة مغلقة، في هذه الحالات:
- قرار ينتظرك في مجلس تحسم فيه (مالك أو محرر).
- تكليف أُسند إليك، أو تكليف لك مستحق اليوم أو متأخر.
- مهمة حرجة متأخرة في خطة عمل بمجلس تحسم فيه.
- مقترح ينتظر الاعتماد (للمالك وحده).

كل مستخدم يضبط الأنواع وساعات الهدوء من قائمة الحساب ← «الإشعارات». الافتراضي هدوء من 22:00 إلى 07:00 بتوقيت الرياض. الإشعارات المتشابهة تصل مجمّعة، مثل «3 مهام متأخرة في محفظة النمو»، والضغط عليها يفتح الصفحة المعنية.

المفاتيح والأسرار لا تُحفظ في المستودع أبداً.

## 1. توليد مفاتيح VAPID (مرة واحدة)

```bash
npx web-push generate-vapid-keys
```

يطبع مفتاحين: عاماً (Public Key) وخاصاً (Private Key). احفظ الخاص في مكان آمن.

## 2. الأسرار في Supabase

من Supabase ← Edge Functions ← Secrets أضف:

| الاسم | القيمة |
|---|---|
| `VAPID_PUBLIC_KEY` | المفتاح العام من الخطوة 1 |
| `VAPID_PRIVATE_KEY` | المفتاح الخاص من الخطوة 1 |
| `VAPID_SUBJECT` | `mailto:بريدك@manzoma.sa` |
| `PUSH_CRON_SECRET` | سر عشوائي: `openssl rand -hex 32` |

أو من سطر الأوامر بملف مؤقت (لا تكتب الأسرار في سطر الأمر نفسه فتبقى في سجل الطرفية):

```bash
# push.env خارج git، ويُحذف فور الانتهاء
cat > push.env   # الصق الأسطر الأربعة NAME=value ثم Ctrl+D
supabase secrets set --env-file ./push.env --project-ref urdgaplsjirwqovpncbn
rm push.env
```

`SUPABASE_URL` و`SUPABASE_SERVICE_ROLE_KEY` تضبطهما Supabase تلقائياً.

## 3. الترحيل

شغّل محتوى `supabase/migrations/v6_68_push.sql` في محرر SQL (SQL Editor). الترحيل آمن للتكرار. ينشئ:
- `wb_push_subscriptions`: أجهزة كل مستخدم، وكل مستخدم يرى صفوفه وحده.
- `wb_push_prefs`: تفضيلات كل مستخدم.
- `wb_push_log`: سجل منع التكرار، للخادم وحده.
- دوال الرؤية للخادم (`wb_can_see_council_for` و`wb_council_role_for` و`wb_push_audience`) ودالة التنظيف `wb_push_log_prune`.

## 4. نشر الدالة

الدالة تُنشر تلقائياً عند الدمج في `main` عبر Actions ← deploy-functions. للنشر يدوياً:

```bash
supabase functions deploy push-send --no-verify-jwt --project-ref urdgaplsjirwqovpncbn
```

## 5. الجدولة كل 15 دقيقة

فعّل الامتدادين `pg_cron` و`pg_net` من Database ← Extensions، ثم شغّل في محرر SQL (ضع السر نفسه الذي في `PUSH_CRON_SECRET`):

```sql
SELECT vault.create_secret('<PUSH_CRON_SECRET نفسه>', 'push_cron_secret');

SELECT cron.unschedule('wb-push-send') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-push-send');
SELECT cron.schedule('wb-push-send', '*/15 * * * *', $job$
  SELECT net.http_post(
    url := 'https://urdgaplsjirwqovpncbn.supabase.co/functions/v1/push-send',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'push_cron_secret')),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 30000);
$job$);

SELECT cron.unschedule('wb-push-log-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-push-log-prune');
SELECT cron.schedule('wb-push-log-prune', '23 3 * * *', 'SELECT public.wb_push_log_prune(30, 180)');
```

إن غيّرت السر لاحقاً: `SELECT vault.update_secret((SELECT id FROM vault.secrets WHERE name = 'push_cron_secret'), '<السر الجديد>');`

## 6. التحقق

1. `curl https://urdgaplsjirwqovpncbn.supabase.co/functions/v1/push-send` يعيد `{"publicKey":"..."}`.
2. في المنصة: قائمة الحساب ← «الإشعارات» ← فعّل «تفعيل الإشعارات على هذا الجهاز» ← اسمح في المتصفح ← «أرسل إشعاراً تجريبياً».
3. آخر تشغيلات المؤقت:
   ```sql
   SELECT status, return_message, start_time FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
   ```
4. ما أُرسل: `SELECT key, sent_at FROM wb_push_log ORDER BY sent_at DESC LIMIT 20;`

## 7. الآيفون والآيباد

تعمل إشعارات الويب على iOS 16.4 أو أحدث، وبعد «أضف إلى الشاشة الرئيسية» فقط: افتح المنصة في سفاري (Safari)، ثم زر المشاركة (Share)، ثم «أضف إلى الشاشة الرئيسية» (Add to Home Screen)، وافتحها من أيقونتها. نافذة «الإشعارات» تعرض هذا الإرشاد تلقائياً على الآيفون.

## 8. اختياري: إرسال فوري عند الحدث

المؤقت كل 15 دقيقة يكفي. لإرسال أسرع يمكن استدعاء الدالة من مُشغِّل (Trigger) بالترويسة نفسها والجسم `{"mode":"event","type":"...","id":"..."}`. الدورة نفسها تعمل، وسجل منع التكرار يمنع إرسال الإشعار مرتين. هذا المُشغِّل غير مثبّت افتراضياً.

## ملاحظات

- لا يُشعَر أحد إلا بما يراه: الرؤية والدور في كل مجلس من `wb_push_audience`، بالقواعد نفسها التي يطبّقها التطبيق.
- الخروج من الحساب يلغي اشتراك الجهاز.
- الجهاز الذي يرد عليه المزوّد بـ 404 أو 410 يُحذف اشتراكه. ويُحذف كذلك بعد 5 إخفاقات متتالية.
- الاحتفاظ بالسجل: المفاتيح اليومية (المستحق والمتأخر والتجريبي) 30 يوماً، ومفاتيح «مرة واحدة» (القرار والمقترح والتكليف المُسند) 180 يوماً، فلا يُعاد إشعار عنصر ما زال معلّقاً. الدالة تقرأ السجل كله بصفحات.
- أول اشتراك لمستخدم: القرارات والمقترحات المعلّقة قبله تُسجَّل بلا إرسال، فلا يُشعَر إلا بالجديد (والمستحق اليوم).
- أكثر من 3 مجموعات لمستخدم في دورة واحدة تُطوى في إشعار ملخّص واحد يفتح «اليوم».
- في ساعات الهدوء لا يُرسل شيء ولا يُسجَّل، فيصل ما فات مجمّعاً بعد انتهائها.
