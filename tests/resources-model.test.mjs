import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normName, whereOf, whereLine, filterResources, dupCandidates, affHistory, representatives, inScope, mergePlan, kindKey } from '../js/resources-model.js';

const F = () => ({
  councils: [{ id: 'c1', name_ar: 'مجلس الأهلية' }, { id: 'c2', name_ar: 'التنفيذي' }],
  concepts: [{ id: 'k1', council_id: 'c2' }],
  individuals: [{ id: 'p1', name_ar: 'سارة أحمد', affiliation: 'internal', sector: 'خاص', entity_id: 'e1' }, { id: 'p2', name_ar: 'ساره احمد', affiliation: 'external' },
    { id: 'p3', name_ar: 'خالد', deleted_at: '2026-01-01' }, { id: 'p4', name_ar: 'نورة' }],
  entities: [{ id: 'e1', name_ar: 'مؤسسة الإنماء', roles: ['donor', 'partner'], affiliation: 'external', sector: 'غير ربحي' }, { id: 'e2', name_ar: 'وزارة', roles: ['government'], affiliation: 'internal' }],
  council_seats: [{ id: 's1', council_id: 'c1', seat_no: 1, status: 'confirmed', individual_id: 'p1' }, { id: 's2', council_id: 'c1', seat_no: 2, status: 'vacant', individual_id: 'p2' },
    { id: 's3', council_id: 'c1', seat_no: 3, status: 'proposed', individual_id: 'p2' }],
  formations: [{ id: 'f1', name_ar: 'فريق التمويل', concept_id: 'k1' }],
  formation_members: [{ formation_id: 'f1', individual_id: 'p1' }],
  formation_entities: [{ formation_id: 'f1', entity_id: 'e1' }],
  tasks: [{ id: 't1', title: 'تواصل', assignee: 'ساره أحمد ' }],
  affiliation_log: [
    { id: 'a1', subject_kind: 'individual', subject_id: 'p1', from_aff: null, to_aff: 'external', created_at: '2026-01-01T00:00:00Z' },
    { id: 'a2', subject_kind: 'individual', subject_id: 'p1', from_aff: 'external', to_aff: 'internal', reason: 'انضم', created_at: '2026-05-01T00:00:00Z' },
    { id: 'a3', subject_kind: 'entity', subject_id: 'p1', to_aff: 'internal', created_at: '2026-06-01T00:00:00Z' }]
});

test('تطبيع الاسم العربي', () => {
  assert.equal(normName('  أحمد   إبراهيم آل مكّة '), normName('احمد ابراهيم ال مكه'));
  assert.equal(kindKey('entities'), 'ent');
  assert.equal(kindKey(undefined), 'ind');
});

test('أين يعمل: المقاعد غير الشاغرة والتشكيلات (بمجلس المفهوم) والمهام بالاسم', () => {
  const f = F();
  f.individuals[1].name_ar = 'اسم مختلف';
  const w = whereOf(f, 'ind', 'p1');
  assert.equal(w.seats.length, 1);
  assert.equal(w.seats[0].council.name_ar, 'مجلس الأهلية');
  assert.equal(w.formations.length, 1);
  assert.equal(w.formations[0].councilId, 'c2');
  assert.equal(w.tasks.length, 1);
  assert.deepEqual(w.councilIds.sort(), ['c1', 'c2']);
  assert.equal(whereLine(w), '1 مقعد · 1 تشكيل · 1 مهمة');
  assert.equal(whereOf(F(), 'ind', 'p2').seats.length, 1, 'الشاغر لا يُحسب');
  const we = whereOf(F(), 'ent', 'e1');
  assert.equal(we.seats.length, 0);
  assert.equal(we.formations.length, 1);
  assert.equal(whereLine(whereOf(F(), 'ind', 'p4')), 'لا يعمل في شيء بعد');
});

test('الفلترة والمكرر والسجل والممثلون', () => {
  const f = F();
  assert.deepEqual(filterResources(f.individuals.filter(x => !x.deleted_at), { aff: 'external' }).map(r => r.id).sort(), ['p2'], 'G: بلا انتماء ليس خارجياً');
  assert.deepEqual(filterResources(f.individuals.filter(x => !x.deleted_at), { aff: 'unset' }).map(r => r.id).sort(), ['p4'], 'G: بلا انتماء ⇒ «غير محدد»');
  assert.deepEqual(filterResources(f.entities, { role: 'donor' }).map(r => r.id), ['e1']);
  assert.deepEqual(filterResources(f.entities, { sector: 'غير ربحي' }).map(r => r.id), ['e1']);
  assert.deepEqual(filterResources(f.individuals, { q: 'ساره' }).map(r => r.id).sort(), ['p1', 'p2']);
  const d = dupCandidates(f.individuals);
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].map(r => r.id).sort(), ['p1', 'p2']);
  assert.deepEqual(affHistory(f, 'ind', 'p1').map(r => r.id), ['a2', 'a1']);
  assert.deepEqual(representatives(f, 'e1').map(r => r.id), ['p1']);
});

test('النطاق ومعاينة الدمج', () => {
  const f = F();
  assert.equal(inScope(f, 'ind', { id: 'p1' }, []), true);
  assert.equal(inScope(f, 'ind', { id: 'p1' }, ['c2']), true);
  assert.equal(inScope(f, 'ind', { id: 'p4' }, ['c1']), false);
  const plan = mergePlan(f, 'ind', { id: 'p2' }, { id: 'p1' });
  assert.equal(plan.seats.length, 2);
  assert.equal(plan.clash.length, 1, 'p3 في مقعد بالمجلس نفسه');
  assert.equal(mergePlan(f, 'ind', { id: 'p1' }, { id: 'p1' }), null);
  const pe = mergePlan(f, 'ent', { id: 'e1' }, { id: 'e2' });
  assert.equal(pe.reps.length, 1);
  assert.equal(pe.members.length, 1);
  assert.match(pe.line, /1 تشكيل · 1 ممثل/);
});

test('mergePlan: الأعمال التي الجهة عميلها تنتقل', async () => {
  const { mergePlan } = await import('../js/resources-model.js');
  const full = { entities: [{ id: 'a' }, { id: 'b' }], projects: [{ id: 'p1', entity_id: 'a' }, { id: 'p2', entity_id: 'b' }], initiatives: [{ id: 'i1', entity_id: 'a', deleted_at: '2026-01-01' }] };
  const p = mergePlan(full, 'ent', { id: 'a' }, { id: 'b' });
  assert.deepEqual(p.items, [{ tb: 'projects', id: 'p1' }]);
  assert.match(p.line, /1 عمل/);
});

test('تشابه الاسم بعد التطبيع يحجب تفاصيل المهمة عن الموردين ولا يضيف إلى العدّ', () => {
  const f = F();
  for (const id of ['p1', 'p2']) {
    const w = whereOf(f, 'ind', id);
    assert.equal(w.ambiguous, true);
    assert.deepEqual(w.tasks, []);
    assert.equal(w.count, w.seats.length + w.formations.length);
    assert.match(whereLine(w), /تشابه/);
  }
  f.individuals[1].deleted_at = '2027-01-02';
  assert.equal(whereOf(f, 'ind', 'p1').tasks.length, 1);
  f.entities[0].name_ar = f.individuals[0].name_ar;
  assert.equal(whereOf(f, 'ent', 'e1').tasks.length, 0);
  assert.equal(whereOf(f, 'ind', 'p1').tasks.length, 0);
});
