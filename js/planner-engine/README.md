# محرك المخطِّط (نسخة مضمّنة)

نسخة حرفية من `src/engine/` في المستودع `mooryali95/Planner` (الإيداع `aef6cae`):
`scheduler.js` و`progress.js` و`planSummary.js` و`activity.js` و`ids.js` و`links.js`.

يستعملها محرر الخطة في اللوحة (`js/plan-ops.js`) ودالة `plan-edit` (نسخة في `supabase/functions/_shared/planner-engine/` يحرس تطابقها اختبار)، لتُجدوَل الخطة بعد التعديل **بمحرك المخطِّط نفسه**، وتكتب ملخصها
(`planner_plan_summaries`) وسجل كل بند (`activity`) بالصيغة التي يقرؤها المخطِّط.
فلا تُعدَّل هنا: إن تغيّر المحرك هناك، انسخ الملفات من جديد وحدّث رقم الإيداع.
