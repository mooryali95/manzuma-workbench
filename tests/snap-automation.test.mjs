/* tests/snap-automation.test.mjs — م5 «الأتمتة والاستبقاء» (v6_89 وsnapCause) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { snapCause, SNAP_KIND_LABEL } from '../js/baseline-model.js';

const sql = readFileSync(new URL('../supabase/migrations/v6_89_snap_events_schedule.sql', import.meta.url), 'utf8');

test('سبب اللقطة: الحدث أو الإيقاع، وnull لليدوية', () => {
  assert.equal(snapCause({ trigger_ref: { event: 'decision' } }), 'اعتماد قرار');
  assert.equal(snapCause({ trigger_ref: { event: 'phase_gate' } }), 'بوابة مرحلة');
  assert.equal(snapCause({ trigger_ref: { event: 'archive' } }), 'قبل الأرشفة');
  assert.equal(snapCause({ trigger_ref: { cadence: 'weekly', period: '2026-W49' } }), 'أسبوعية 2026-W49');
  assert.equal(snapCause({ trigger_ref: { cadence: 'monthly' } }), 'شهرية');
  assert.equal(snapCause({ trigger_ref: null }), null);
  assert.equal(snapCause({ trigger_ref: { event: 'x' } }), null);
  assert.equal(SNAP_KIND_LABEL.pre_action, 'قبل فعل حساس');
});

test('v6_89: الأحداث الثلاثة وحدها (قرار المالك)، ولا مشغّل على أوامر «رؤية»', () => {
  assert.match(sql, /AFTER INSERT ON public\.wb_decisions/);
  assert.match(sql, /AFTER UPDATE OF status ON public\.wb_project_phases[\s\S]*?WHEN \(OLD\.status IS DISTINCT FROM NEW\.status\)/);
  assert.match(sql, /BEFORE UPDATE OF status ON public\.wb_items[\s\S]*?NEW\.status = 'archived'/);
  assert.match(sql, /AFTER UPDATE OF status ON public\.wb_items[\s\S]*?OLD\.status = 'archived'/);
  assert.doesNotMatch(sql, /ON public\.wb_ruya_change_orders/);
});

test('v6_89: الدورية لكل مجلس بتوقيت الرياض، والاستبقاء 12 أسبوعاً لا يمس الخطوط', () => {
  assert.match(sql, /'wb-snap-weekly',\s+'5 21 \* \* 6'/, 'الأحد 00:05 بالرياض');
  assert.match(sql, /extract\(day FROM v_day\) <> 1/);
  assert.match(sql, /AT TIME ZONE 'Asia\/Riyadh'/);
  assert.match(sql, /FROM wb_councils w/);
  assert.match(sql, /interval '12 weeks'/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM wb_baseline b WHERE b\.snap_id = s\.id AND b\.state <> 'rejected'\)/);
  assert.match(sql, /trigger_ref ->> 'cadence' = 'weekly'/, 'الشهرية دائمة');
});

test('v6_89: النواة والطابور والإخفاء للنظام وحده', () => {
  for (const f of ['wb_snap_capture_core(text, text, text, text, text, jsonb, uuid, timestamptz)', 'wb_snap_queue_run(int)',
    'wb_snap_enqueue(text, text, text, text, jsonb)', 'wb_snap_prune()', 'wb_snap_schedule_run(text)', 'wb_snap_seal_fin(uuid)'])
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${f} FROM public, anon, authenticated`), f);
  assert.match(sql, /wb_snap_capture\(p_scope_type[\s\S]*?wb_has_cap\(p_scope_type, v_sid, 'snapshot\.capture'\)[\s\S]*?wb_snap_capture_core/, 'اليدوي يبقى بفحص القدرة');
  assert.match(sql, /OLD\.hidden_at IS NULL AND NEW\.hidden_at IS NOT NULL\s+AND \(to_jsonb\(NEW\) - 'hidden_at'\) = \(to_jsonb\(OLD\) - 'hidden_at'\)/);
  assert.match(sql, /wb_snap_queue_pending ON public\.wb_snap_queue \(scope_type, scope_id, kind, trigger_ref\) WHERE done_at IS NULL/);
  assert.match(sql, /attempts \+ 1 >= 3/);
});
