/* توليد معاملة تجربة أو تطبيق من المصدر نفسه. لا يتصل بقاعدة بيانات. */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const migrations = ['v6_106_governance.sql','v6_107_work_home.sql'];
export function governanceSql({ apply = false } = {}) {
  const sql = migrations.map(name => {
    const s = readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
    if (!/^BEGIN;$/m.test(s) || !/^COMMIT;\s*$/m.test(s)) throw new Error(name);
    return '-- ' + name + '\n' + s.replace(/^BEGIN;$/m, '').replace(/^COMMIT;\s*$/m, '');
  });
  return [
    apply ? '-- اعتماد الترحيلين في معاملة واحدة' : '-- تجربة فقط. تُلغى التغييرات في نهاية المعاملة.',
    "BEGIN;\nSET LOCAL lock_timeout='5s';",
    ...sql,
    `-- ملخص بلا أسماء أو مبالغ
SELECT source, count(*) AS work_count FROM public.wb_work_homes
 WHERE valid_until IS NULL GROUP BY source ORDER BY source;
SELECT count(*) AS active_items,
 count(h.id) AS recorded_items,
 count(*) FILTER (WHERE h.council_id IS NULL) AS unresolved,
 count(*) FILTER (WHERE h.council_id IS DISTINCT FROM c.council_id) AS different_from_concept
 FROM public.wb_items i LEFT JOIN public.wb_concepts c ON c.id=i.parent_id
 LEFT JOIN public.wb_work_homes h ON h.item_id=i.id AND h.valid_until IS NULL
 WHERE i.deleted_at IS NULL AND i.is_active IS NOT FALSE AND i.status IS DISTINCT FROM 'archived';
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.wb_items i LEFT JOIN public.wb_work_homes h ON h.item_id=i.id AND h.valid_until IS NULL
 WHERE i.deleted_at IS NULL AND h.id IS NULL) THEN RAISE EXCEPTION 'سجل الموطن غير مكتمل'; END IF;
END $$;`,
    apply ? "NOTIFY pgrst, 'reload schema';\nCOMMIT;" : 'ROLLBACK;', ''
  ].join('\n');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.stdout.write(governanceSql({ apply: process.argv.includes('--apply') }));
}
