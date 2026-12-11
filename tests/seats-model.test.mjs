import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seatsOf, seatSummary, arcPoints, nextStates, personSeatIn, seatsOfPerson, completionTask, councilsSeatBoard, seatCount } from '../js/seats-model.js';

const F = () => ({
  councils: [{ id: 'c1', name_ar: 'مجلس الأهلية' }, { id: 'c2', name_ar: 'التنفيذي', seat_count: 3 }],
  individuals: [{ id: 'p1', name_ar: 'سارة', affiliation: 'internal' }, { id: 'p2', name_ar: 'خالد', affiliation: 'external' }, { id: 'p3', name_ar: 'محذوف', deleted_at: '2026-01-01' }],
  council_seats: [
    { id: 's1', council_id: 'c1', seat_no: 1, status: 'confirmed', individual_id: 'p1', title: 'رئيس المجلس' },
    { id: 's2', council_id: 'c1', seat_no: 2, status: 'proposed', individual_id: 'p2' },
    { id: 's3', council_id: 'c1', seat_no: 3, status: 'invited', individual_id: 'p3' },          /* فرد محذوف ← شاغر */
    { id: 's4', council_id: 'c1', seat_no: 8, status: 'confirmed', individual_id: 'p2' },       /* فوق العدد */
    { id: 's5', council_id: 'c1', seat_no: 4, status: 'confirmed', individual_id: 'p1', deleted_at: '2026-02-02' },
    { id: 's6', council_id: 'c2', seat_no: 1, status: 'confirmed', individual_id: 'p1' },
    { id: 's7', council_id: 'c2', seat_no: 2, status: 'confirmed', individual_id: 'p2' },
    { id: 's8', council_id: 'c2', seat_no: 3, status: 'confirmed', individual_id: 'p1' }]
});

test('المقاعد: 6 افتراضياً، والفرد المحذوف شاغر، والزائد فوق العدد يظهر', () => {
  const S = seatsOf(F(), F().councils[0]);
  assert.equal(seatCount({}), 6);
  assert.deepEqual(S.map(s => s.no), [1, 2, 3, 4, 5, 6, 8]);
  assert.deepEqual(S.map(s => s.status), ['confirmed', 'proposed', 'vacant', 'vacant', 'vacant', 'vacant', 'confirmed']);
  assert.equal(S[0].title, 'رئيس المجلس');
  assert.equal(S[1].affiliation, 'external');
  assert.equal(S.at(-1).over, true);
});

test('الملخّص والحكم', () => {
  const s1 = seatSummary(seatsOf(F(), F().councils[0]));
  assert.equal(s1.line, 'مثبت 1 من 6 · مقترح 1 · شاغر 4');
  assert.equal(s1.verdict.key, 'needs');
  assert.equal(s1.over, 1);
  const s2 = seatSummary(seatsOf(F(), F().councils[1]));
  assert.equal(s2.complete, true);
  assert.equal(s2.verdict.ar, 'مكتمل');
  const f = F(); f.council_seats = f.council_seats.map(s => s.council_id === 'c2' && s.seat_no === 3 ? { ...s, status: 'invited' } : s);
  assert.equal(seatSummary(seatsOf(f, f.councils[1])).verdict.key, 'pending');
});

test('القوس والانتقالات والتكرار', () => {
  const p = arcPoints(6, 200, 110, 16);
  assert.equal(p.length, 6);
  assert.ok(p[0].x > p[5].x, 'المقعد 1 على اليمين');
  assert.equal(arcPoints(1).length, 1);
  assert.deepEqual(nextStates('vacant'), ['proposed']);
  assert.deepEqual(nextStates('proposed'), ['invited', 'confirmed']);
  assert.equal(personSeatIn(F(), 'c1', 'p2', 2)?.seat_no, 8);
  assert.equal(personSeatIn(F(), 'c1', 'p1', 1), null);
  assert.deepEqual(seatsOfPerson(F(), 'p1').map(s => s.council.name_ar).sort(), ['التنفيذي', 'التنفيذي', 'مجلس الأهلية'].sort());
});

test('مهمة الإكمال ولوحة المجالس الأحوج أولاً', () => {
  const t = completionTask(F().councils[0], seatsOf(F(), F().councils[0]));
  assert.match(t, /^أكمل مقاعد «مجلس الأهلية»: 5 من 6 غير مثبتة — 2: مقترح · خالد، 3: شاغر/);
  assert.ok(t.length <= 300);
  assert.deepEqual(councilsSeatBoard(F(), F().councils).map(b => b.council.id), ['c1', 'c2']);
});
