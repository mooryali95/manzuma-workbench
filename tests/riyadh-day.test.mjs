// v6.58 (RC-02): «اليوم» يوم الرياض في القرارات والمهام والموجز وaddMonths — مستقل عن TZ الجهاز.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actionState, daysLeft, dueAr } from '../js/decisions-model.js';
import { todayISO } from '../js/tasks-model.js';
import { buildBrief } from '../js/brief-model.js';
import { addMonths } from '../js/utils.js';
import { riyadhToday } from '../js/dates.js';

const AT_01_RIYADH = Date.parse('2026-12-01T22:00:00Z');   // 2026-12-02 01:00 بالرياض

test('D-01: تكليف استحق 2026-12-01 متأخر يوماً عند 01:00 بالرياض في 2 ديسمبر', () => {
  const d = { action: 'x', action_due: '2026-12-01' };
  assert.equal(daysLeft(d, AT_01_RIYADH), -1);
  assert.equal(actionState(d, AT_01_RIYADH), 'overdue');
  assert.notEqual(dueAr(d, AT_01_RIYADH), 'يستحق اليوم');
  assert.equal(daysLeft({ action: 'x', action_due: '2026-12-02' }, AT_01_RIYADH), 0);
  // قبل منتصف ليل الرياض بدقيقة: ما زال 1 ديسمبر
  assert.equal(daysLeft(d, Date.parse('2026-12-01T20:59:00Z')), 0);
  assert.equal(daysLeft(d, new Date(AT_01_RIYADH)), -1);
});

test('tasks todayISO = riyadhToday', () => {
  assert.equal(todayISO(AT_01_RIYADH), '2026-12-02');
  assert.equal(todayISO(Date.parse('2026-12-01T20:59:00Z')), '2026-12-01');
  assert.equal(todayISO(AT_01_RIYADH), riyadhToday(AT_01_RIYADH));
});

test('brief: حدود المدة بيوم الرياض', () => {
  const b = buildBrief({ m: { items: [] }, now: AT_01_RIYADH, days: 7 });
  assert.equal(b.to, '2026-12-02');
  assert.equal(b.from, '2026-11-25');
});

test('ND-02: addMonths بتوقيت UTC ويُثبَّت على آخر الشهر', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-03-31', 1), '2026-04-30');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonths('2026-01-01', -1), '2025-12-01');
  assert.equal(addMonths('2026-05-31', 12), '2027-05-31');
  assert.equal(addMonths('2026-01-01T00:00:00Z', 1), '2026-02-01');
  assert.equal(addMonths('', 1), '');
});

test('D-16: ترحيل v6.58 يستبدل CURRENT_DATE بيوم الرياض فقط', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_58_riyadh_day.sql', import.meta.url), 'utf8');
  const body = sql.replace(/^--.*$/gm, '');
  assert.ok(!/CURRENT_DATE/i.test(body));
  assert.match(body, /\(now\(\) AT TIME ZONE 'Asia\/Riyadh'\)::date/);
  assert.match(body, /SECURITY DEFINER SET search_path = public/);
  assert.match(body, /GRANT EXECUTE ON FUNCTION public\.wb_clickup_list_stats\(\) TO authenticated/);
});
