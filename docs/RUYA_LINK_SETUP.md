# الربط بـ«رؤية» (المرحلة 2): الإعداد

القاعدة: الحوكمة تملك هوية الكيانات والأعمال، و«رؤية» تملك الأرقام المالية فقط. القراءة باتجاه واحد (رؤية ← الحوكمة)، ولا تكتب الحوكمة في «رؤية» شيئاً.

| الجزء | المكان |
|---|---|
| الترحيل | `supabase/migrations/v6_72_ruya_link.sql` |
| الدالة | `supabase/functions/ruya-sync` (تُنشر آلياً من `deploy-functions.yml`) |
| المنطق النقي | `js/ruya-model.js`، ونسخته الحرفية `supabase/functions/_shared/ruya-model.js` (يحرس التطابق اختبار) |
| الواجهة | `js/ruya-link.js`: «الإدارة ← الربط بـ«رؤية»» (للمالك)، وبطاقة الأرقام في تبويب المالية للعمل |
| عقد التكامل | دالة «رؤية» `finance-feed` بتوقيع HMAC-SHA256 (العقد v1) |

## 1. الترتيب

1. في «رؤية»: يطبّق المالك كتلة SQL الخاصة بها (`gov_org_id` و`gov_item_id` و`ext_feed_nonces` والدالتان)، وتُنشر `finance-feed` في بناء Lovable التالي.
2. في الحوكمة: شغّل `v6_72_ruya_link.sql` في محرر SQL (بعد v6_70 وv6_71). آخر سطر يعيد صفاً واحداً `ruya_link_ok = true`. الترحيل متكرر بأمان.
3. السر في المشروعين (الخطوة 2 أدناه).
4. ادمج إلى `main` ليُنشر `ruya-sync`، أو انشره يدوياً:
   ```bash
   supabase functions deploy ruya-sync --no-verify-jwt --project-ref urdgaplsjirwqovpncbn
   ```
5. المؤقت (الخطوة 3).
6. من «الإدارة ← الربط بـ«رؤية»»: «تحميل كتالوج رؤية والاقتراحات»، ثم اربط الكيانات بالشركات، واعتمد الاقتراحات أو اختر يدوياً أو «بلا مالية»، ثم «مزامنة الآن».

## 2. السر `RUYA_FEED_SECRET` (في المشروعين، القيمة نفسها)

ولّد سراً عشوائياً (32 بايتاً على الأقل):

```bash
openssl rand -hex 32
```

- الحوكمة (`urdgaplsjirwqovpncbn`): Edge Functions ← Secrets ← `RUYA_FEED_SECRET`. واختيارياً `RUYA_FEED_URL` (الافتراضي `https://krhvqowmhthokqvmnvxj.supabase.co/functions/v1/finance-feed`).
- «رؤية» (`krhvqowmhthokqvmnvxj`، Lovable Cloud): أضف السر `RUYA_FEED_SECRET` بالقيمة نفسها من إعدادات الأسرار في Lovable.

لا يُلصق السر في محادثة ولا في ملف في المستودع. عند تغييره: غيّره في المشروعين معاً، وإلا ردّت «رؤية» بـ `bad_signature` وظهر ذلك في «حال المزامنة».

## 3. المؤقت كل 15 دقيقة

فعّل `pg_cron` و`pg_net` من Database ← Extensions، ثم في محرر SQL للحوكمة (سر المؤقت غير سر التوقيع):

```sql
SELECT vault.create_secret('<سر عشوائي للمؤقت>', 'ruya_sync_secret');

SELECT cron.unschedule('wb-ruya-sync') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-ruya-sync');
SELECT cron.schedule('wb-ruya-sync', '*/15 * * * *', $job$
  SELECT net.http_post(
    url := 'https://urdgaplsjirwqovpncbn.supabase.co/functions/v1/ruya-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT public.wb_ruya_sync_secret())),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 60000);
$job$);
```

تغيير سر المؤقت: `SELECT vault.update_secret((SELECT id FROM vault.secrets WHERE name = 'ruya_sync_secret'), '<الجديد>');`

## 4. ما يراه كل دور

| | المالك | من يملك «المالية» | البقية |
|---|---|---|---|
| صفحة الربط | نعم | لا | لا |
| شارة الحالة 🔗 / ⏳ / — / ⚠ | نعم | نعم | نعم (بلا مبالغ) |
| الأرقام من `wb_fin_snapshot` | نعم | نعم | لا (RLS تعيد صفر صفوف) |
| تقرير الفروقات (التشغيل الموازي) | نعم (ومعه «المالية») | لا | لا |

- «بيانات قديمة»: حين يمضي على `as_of` أكثر من ساعة.
- «غير متاح في رؤية»: مشروع مرتبط لم يعد في الكتالوج؛ تبقى آخر لقطة.
- قرار المالك نهائي: المزامنة لا تنشئ اقتراحاً لعمل له قرار، ولا لمشروع مربوط بعمل آخر.
- العملة SAR وحدها؛ ما عداها لا يُكتب في اللقطة.
- «صحة البيانات ← متعاقد بلا ربط»: عمل متعاقد أو في كيان له مالية، بلا ربط ولا «بلا مالية».

## 5. التشغيل الموازي (أسبوعان)

«تقرير الفروقات» في صفحة الربط يقارن اليدوي القديم (`wb_item_finance`: الموازنة والصرف) بأرقام «رؤية» (`bac` و`counted_expenses`)، ويظلل الفرق فوق 5٪، ويُصدَّر CSV. العرض `wb_fin_parallel` (security_invoker) يعيد الشيء نفسه للمالك ومعه «المالية». بعد أسبوعين يقرر المالك إسقاط الأرقام اليدوية.

## 6. التحقق

```sql
SELECT * FROM public.wb_ruya_sync_log ORDER BY id DESC LIMIT 5;
SELECT status, count(*) FROM public.wb_finance_links GROUP BY 1;
SELECT status, return_message, start_time FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
```

أو من الصفحة: «حال المزامنة» (هل السر موضوع، وآخر سجل).

## 7. التراجع

في رأس الترحيل `v6_72_ruya_link.sql`، ثم `SELECT cron.unschedule('wb-ruya-sync');`.

## مصدر الربط والتعارض
- الربط مخزّنه واحد: `wb_finance_links` في الحوكمة (قرار المالك). `finance-feed` يردّ أرقام كل مشروع مطلوب موجود، ويعيد `gov_item_id` كما في «رؤية».
- إن ذكرت «رؤية» عملاً آخر للمشروع (`gov_item_id` مختلف) لا تُكتب الأرقام، وتُعدّ «تعارض ربط» (`n_conflict` في `wb_ruya_sync_log`).
- مشروع غاب من «رؤية» أو صارت عملته غير SAR: تُفرَّغ مبالغ لقطته وتُوسم (`missing_in_ruya` / `non_sar_currency`) فتظهر «غير متاح» لا «قديمة».
- «المتبقي من العقد غير المفوتر (Unbilled contract)» = قيمة العقد الفعلية − المحصّل − المفوتر؛ المستحقات (AR) هي «المفوتر».
