-- ═══════════════════════════════════════════════════════════════
-- v6.27b · مؤقت الموجز: يستدعي دالة brief-mailer كل ساعة
-- يُشغَّل بعد نشر الدالة وضبط سر BRIEF_CRON_SECRET. آمن للتكرار.
--
-- قبل التشغيل استبدل القيمتين:
--   <PROJECT_REF>   معرّف مشروع Supabase (من رابط المشروع)
--   <CRON_SECRET>   السر نفسه الذي ضبطته في أسرار الدوال BRIEF_CRON_SECRET
--
-- المؤقت لا يرسل شيئاً بنفسه: الدالة تقرأ الإعدادات كل ساعة وترسل فقط
-- إن كان الموجز مفعّلاً وحان يومه وساعته ولم يُتجاوز الحد. الإيقاف من
-- التطبيق يكفي؛ لا حاجة لحذف المؤقت.
-- ═══════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- السر يُحفظ في Vault لا في نص المهمة
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'brief_cron_secret') THEN
    PERFORM vault.update_secret((SELECT id FROM vault.secrets WHERE name = 'brief_cron_secret'), '<CRON_SECRET>');
  ELSE
    PERFORM vault.create_secret('<CRON_SECRET>', 'brief_cron_secret');
  END IF;
END $$;

SELECT cron.unschedule('wb-brief-mailer') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'wb-brief-mailer');

SELECT cron.schedule('wb-brief-mailer', '0 * * * *', $job$
  SELECT net.http_post(
    url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/brief-mailer',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'brief_cron_secret')),
    body    := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 30000);
$job$);

-- للتحقق: SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'wb-brief-mailer';
