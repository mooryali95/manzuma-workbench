-- قراءة فقط: سجلات اعتُمدت من ورشة اجتماع MI قبل هذا الإصدار وما زال فيها نصه أو عنوانه، ويقرؤها غيرك. نظّف ما تشاء من صفحة كل سجل.
WITH made AS (
  SELECT c -> 'result' ->> 'table' AS tb, c -> 'result' ->> 'id' AS id, w.title AS workshop
  FROM wb_workshops w CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(w.cards) = 'array' THEN w.cards ELSE '[]' END) c
  WHERE w.mi_meeting_id IS NOT NULL AND c ->> 'state' = 'approved' AND (c -> 'result' ->> 'linked') IS DISTINCT FROM 'true'
)
SELECT 'فرد' AS kind, r.id, r.name_ar AS name, r.notes AS old_text, m.workshop FROM made m JOIN wb_individuals r ON m.tb = 'individuals' AND r.id = m.id WHERE btrim(coalesce(r.notes, '')) <> ''
UNION ALL SELECT 'جهة', r.id, r.name_ar, r.notes, m.workshop FROM made m JOIN wb_entities r ON m.tb = 'entities' AND r.id = m.id WHERE btrim(coalesce(r.notes, '')) <> ''
UNION ALL SELECT 'عمل', r.id, r.name, r.description, m.workshop FROM made m JOIN wb_items r ON m.tb IN ('initiatives', 'projects') AND r.id = m.id WHERE btrim(coalesce(r.description, '')) <> ''
ORDER BY 1, 3;
