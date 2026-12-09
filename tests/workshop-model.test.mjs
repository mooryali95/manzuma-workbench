import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newWorkshop, newCard, moveCard, addCard, cardsIn, wsCounts, fromMiMeeting, suggestFromText, matchEntity, matchWork,
  summaryText, filterWorkshops, cleanTranscript, workshopTag, workshopEntries, patchCard } from '../js/workshop-model.js';

const mk = () => { let i = 0; return () => 'c' + (i++); };

test('newCard: العمود والعنوان من الاقتباس عند غيابه', () => {
  assert.throws(() => newCard('nope', { title: 'x' }));
  assert.throws(() => newCard('ideas', {}));
  const c = newCard('tasks', { id: 'a', quote: 'مخاطبة الجمعية', due: 'bad' });
  assert.equal(c.title, 'مخاطبة الجمعية'); assert.equal(c.due, null); assert.equal(c.state, 'proposed');
});

test('moveCard: نقل وترتيب، والمعتمدة لا تغيّر عمودها', () => {
  let cards = [];
  for (const t of ['أ', 'ب', 'ج']) cards = addCard(cards, newCard('ideas', { id: t, title: t }));
  cards = moveCard(cards, 'ج', 'ideas', 'أ');
  assert.deepEqual(cardsIn(cards, 'ideas').map(c => c.id), ['ج', 'أ', 'ب']);
  cards = moveCard(cards, 'أ', 'works');
  assert.deepEqual(cardsIn(cards, 'works').map(c => c.id), ['أ']);
  assert.deepEqual(cardsIn(cards, 'ideas').map(c => c.id), ['ج', 'ب']);
  cards = patchCard(cards, 'ب', { state: 'approved' });
  assert.throws(() => moveCard(cards, 'ب', 'tasks'), /معتمدة/);
});

test('wsCounts: الساقطة لا تُعدّ', () => {
  const ws = { cards: [newCard('ideas', { id: 1, title: 'x' }), { ...newCard('tasks', { id: 2, title: 'y' }), state: 'dropped' }, { ...newCard('works', { id: 3, title: 'z' }), state: 'approved' }] };
  const c = wsCounts(ws);
  assert.equal(c.total, 2); assert.equal(c.approved, 1); assert.equal(c.proposed, 1); assert.equal(c.tasks, 0);
});

test('fromMiMeeting: القرارات والتكليفات بطاقات مقترحة بالمسؤول والتاريخ', () => {
  const r = fromMiMeeting({ id: 'm1', title: 'اجتماع', started_at: '2026-12-01T10:00:00Z', summary: 'ملخص', transcript: 'نص',
    decisions: [{ text: 'قرار أ' }, { text: ' ' }], actions: [{ text: 'مهمة', owner: 'سارة', due: '2026-12-20' }] }, mk());
  assert.equal(r.held_on, '2026-12-01'); assert.equal(r.source, 'mi'); assert.equal(r.mi_meeting_id, 'm1');
  assert.equal(r.cards.length, 2);
  const t = r.cards.find(c => c.col === 'tasks'); assert.equal(t.owner, 'سارة'); assert.equal(t.due, '2026-12-20');
});

test('suggestFromText: النقاط تحت العناوين إلى أعمدتها، بلا تكرار', () => {
  const text = 'الجهات:\n- جمعية إنسان\n- شركة نهر\n## القرارات\n- اعتماد المسار\nالمهام:\n1. مخاطبة الوزارة\nكلام عابر\n- فكرة حرة';
  const s = suggestFromText(text, [newCard('entities', { id: 'x', title: 'جمعيه انسان' })], mk());
  assert.deepEqual(s.map(c => [c.col, c.title]), [['entities', 'شركة نهر'], ['decisions', 'اعتماد المسار'], ['tasks', 'مخاطبة الوزارة'], ['tasks', 'فكرة حرة']]);
});

test('matchEntity بالاسم المطبَّع، وmatchWork تقريبي', () => {
  const ents = [{ id: 'e1', name_ar: 'جمعية إنسان' }, { id: 'e2', name_ar: 'محذوفة', deleted_at: 'x' }];
  assert.equal(matchEntity(ents, ' جمعيه انسان ')?.id, 'e1');
  assert.equal(matchEntity(ents, 'محذوفة'), null);
  assert.equal(matchWork([{ id: 'w', name: 'بناء الأهلية' }], 'مبادرة بناء الاهلية للأيتام')?.id, 'w');
});

test('summaryText والوسم', () => {
  const ws = { title: 'الأيتام', held_on: '2026-12-09', summary: 'خلاصة', cards: [{ ...newCard('works', { id: 1, title: 'بناء الأهلية' }), state: 'approved' }, newCard('ideas', { id: 2, title: 'إطار' })] };
  assert.equal(workshopTag(ws, 'منظومة'), 'ورشة الأيتام · 2026-12-09 · منظومة');
  const t = summaryText(ws, { resultName: () => 'مبادرة جديدة' });
  assert.match(t, /بناء الأهلية ← مبادرة جديدة/); assert.match(t, /إطار \(مقترحة\)/);
});

test('filterWorkshops وworkshopEntries (المنتهية فقط للمكتبة)', () => {
  const rows = [{ id: 'a', title: 'ورشة الأيتام', status: 'done', held_on: '2026-12-01', org_id: 'o1', cards: [newCard('ideas', { id: 1, title: 'منحة' })] },
    { id: 'b', title: 'أخرى', status: 'draft', held_on: '2026-12-05' }, { id: 'c', title: 'محذوفة', status: 'done', deleted_at: 'x' }];
  assert.deepEqual(filterWorkshops(rows).map(r => r.id), ['b', 'a']);
  assert.deepEqual(filterWorkshops(rows, { q: 'منحه' }).map(r => r.id), ['a']);
  assert.deepEqual(filterWorkshops(rows, { status: 'draft' }).map(r => r.id), ['b']);
  const e = workshopEntries({ workshops: rows, orgs: [{ id: 'o1', name_ar: 'منظومة' }] });
  assert.equal(e.length, 1); assert.equal(e[0].kind, 'workshop'); assert.equal(e[0].orgName, 'منظومة'); assert.ok(e[0].readOnly); assert.match(e[0].href, /workshop\?id=a/);
});

test('cleanTranscript يزيل توقيت VTT', () => {
  assert.equal(cleanTranscript('a.vtt', 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nمرحباً\n'), 'مرحباً');
  assert.equal(cleanTranscript('a.txt', 'x --> y'), 'x --> y');
  assert.equal(newWorkshop({ id: 'w' }).title, 'ورشة بلا عنوان');
});

test('undoCreated: الخط الافتراضي لا يُحذف إن صار أباً لعمل آخر', async () => {
  const { undoCreated } = await import('../js/workshop-actions.js');
  const removed = [];
  const full = { concepts: [{ id: 'L' }], initiatives: [{ id: 'A', parent_id: 'L' }, { id: 'B', parent_id: 'L' }], projects: [], products: [] };
  const store = { full, taskRemove: async () => {}, actRemove: async (t, id) => { removed.push(id); full[t] = full[t].filter(x => x.id !== id); } };
  await undoCreated(store, [{ table: 'concepts', id: 'L' }, { table: 'initiatives', id: 'A' }]);
  assert.deepEqual(removed, ['A']);
  await undoCreated(store, [{ table: 'concepts', id: 'L' }, { table: 'initiatives', id: 'B' }]);
  assert.deepEqual(removed, ['A', 'B', 'L']);
});
