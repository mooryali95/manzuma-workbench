/* W2: النموذج النقي للتحليل التلقائي — المطابقة والدمج ومنع التكرار والتقسيم والوسم والتراجع */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arNorm, nameScore, matchCard, dedupeCards, mergeChunks, splitText, autoTag, aiBoardCards, lastBatch, undoBatch, cleanAiCard, AI_COLS, resolveMatch } from '../js/workshop-match-model.js';
import { WS_COLS } from '../js/workshop-model.js';

const sources = {
  entities: [{ id: 'e1', name_ar: 'جمعية إنسان' }, { id: 'e2', name_ar: 'شركة نهر', deleted_at: '2026-01-01' }],
  individuals: [{ id: 'p1', name_ar: 'خالد العتيبي' }],
  works: [{ id: 'w1', name: 'منصة الرعاية' }, { id: 'w2', name: 'بناء الأهلية' }]
};

test('التطبيع العربي', () => {
  assert.equal(arNorm('جمعيّة الإنسان!'), arNorm('جمعيه انسان'));
  assert.equal(arNorm('مُبادرة'), 'مبادره');
});
test('درجة التشابه', () => {
  assert.equal(nameScore('جمعية إنسان', 'جمعيه انسان'), 1);
  assert.ok(nameScore('منصة الرعاية الرقمية', 'منصة الرعاية') >= 0.6);
  assert.equal(nameScore('شيء', 'آخر مختلف'), 0);
});
test('المطابقة بحسب العمود', () => {
  assert.deepEqual(matchCard({ col: 'entities', title: 'جمعية انسان' }, sources), { matchId: 'e1', matchKind: 'entity', score: 1, label: 'جمعية إنسان' });
  assert.equal(matchCard({ col: 'entities', title: 'شركة نهر' }, sources), null, 'المحذوف مستبعد');
  assert.equal(matchCard({ col: 'people', title: 'خالد العتيبى' }, sources).matchId, 'p1');
  assert.equal(matchCard({ col: 'works', title: 'منصة الرعاية' }, sources).matchKind, 'work');
  assert.equal(matchCard({ col: 'tasks', title: 'إعداد التقرير', entity_hint: 'بناء الأهلية' }, sources).matchId, 'w2');
  assert.equal(matchCard({ col: 'ideas', title: 'صندوق جديد' }, sources), null);
});
test('منع التكرار مع اللوحة وفيما بينها', () => {
  const ex = [{ col: 'entities', title: 'جمعية إنسان' }];
  const out = dedupeCards([{ col: 'entities', title: 'جمعيه انسان' }, { col: 'works', title: 'جمعية إنسان' }, { col: 'works', title: 'جمعية انسان' }], ex);
  assert.equal(out.length, 1); assert.equal(out[0].col, 'works');
});
test('تنظيف بطاقة النموذج', () => {
  assert.equal(cleanAiCard({ col: 'x', title: 'a' }), null);
  const c = cleanAiCard({ col: 'tasks', title: ' مهمة ', confidence: 3, due: '2026/1/1', owner: '' });
  assert.equal(c.title, 'مهمة'); assert.equal(c.confidence, 1); assert.equal(c.due, null); assert.equal(c.owner, null);
});
test('دمج القطع: الأعلى ثقة ويكمل الحقول', () => {
  const m = mergeChunks([[{ col: 'tasks', title: 'إعداد التقرير', confidence: 0.4, owner: 'سالم' }], [{ col: 'tasks', title: 'اعداد التقرير', confidence: 0.9, due: '2026-12-30' }, { col: 'people', title: 'سالم', confidence: 0.7 }]]);
  assert.equal(m.length, 2);
  const t = m.find(x => x.col === 'tasks');
  assert.equal(t.confidence, 0.9); assert.equal(t.owner, 'سالم'); assert.equal(t.due, '2026-12-30');
});
test('التقسيم لا يتجاوز الحد ولا يفقد نصاً', () => {
  const para = 'جملة عربية قصيرة. '.repeat(50);
  const text = Array.from({ length: 10 }, () => para).join('\n\n');
  const parts = splitText(text, 1000);
  assert.ok(parts.length > 1 && parts.every(p => p.length <= 1000));
  assert.equal(parts.join(' ').replace(/\s+/g, ''), text.replace(/\s+/g, ''));
  assert.deepEqual(splitText('قصير', 1000), ['قصير']);
  assert.deepEqual(splitText('   '), []);
  assert.ok(splitText('x'.repeat(2500), 1000).every(p => p.length <= 1000));
});
test('الوسم التلقائي', () => {
  assert.equal(autoTag({ title: 'الأيتام', held_on: '2026-12-01' }, 'منظومة'), 'ورشة الأيتام · 2026-12-01 · منظومة');
  assert.equal(autoTag({ title: 'الأيتام' }), 'ورشة الأيتام');
});
test('بطاقات اللوحة: مقترحة بالأصل والثقة والمطابقة والدفعة، والتراجع يزيل المقترح فقط', () => {
  const existing = [{ id: 'a', col: 'entities', title: 'جمعية إنسان', state: 'approved' }];
  const raw = [{ col: 'entities', title: 'جمعية انسان', confidence: 0.9 }, { col: 'people', title: 'خالد العتيبي', quote: 'تحدث خالد', confidence: 0.7 }, { col: 'works', title: 'منصة الرعاية', confidence: 0.8 }];
  let i = 0;
  const out = aiBoardCards(raw, { existing, sources, batch: 'aib_1', makeId: () => 'n' + i++ });
  assert.equal(out.length, 2);
  const p = out.find(c => c.col === 'people');
  assert.equal(p.state, 'proposed'); assert.equal(p.origin, 'ai'); assert.equal(p.ai_batch, 'aib_1'); assert.equal(p.match.id, 'p1'); assert.equal(p.quote, 'تحدث خالد');
  const all = [...existing, ...out.map((c, k) => k === 0 ? { ...c, state: 'approved' } : c)];
  assert.equal(lastBatch(all), 'aib_1');
  const left = undoBatch(all, 'aib_1');
  assert.equal(left.length, 2, 'المعتمدة من الدفعة تبقى');
  assert.deepEqual(aiBoardCards(raw, { existing: all, sources, batch: 'aib_2' }), [], 'إعادة التحليل لا تكرر');
});
test('أعمدة النموذج تطابق أعمدة اللوحة، والتوأم الخادمي مطابق', () => {
  assert.deepEqual(AI_COLS, WS_COLS.map(c => c.key));
  assert.equal(readFileSync(new URL('../supabase/functions/_shared/workshop-match-model.js', import.meta.url), 'utf8'), readFileSync(new URL('../js/workshop-match-model.js', import.meta.url), 'utf8'));
});

test('أحدث دفعة فيها مقترح: التراجع يصل إلى بقايا الدفعة الأقدم', () => {
  const cards = [{ origin: 'ai', ai_batch: 'aib_1', state: 'proposed' }, { origin: 'ai', ai_batch: 'aib_2', state: 'approved' }];
  assert.equal(lastBatch(cards), 'aib_1');
  assert.equal(lastBatch([{ origin: 'ai', ai_batch: 'aib_2', state: 'approved' }]), null);
});
test('المطابقة المخزّنة: المؤرشف والمحذوف بلا مطابقة، والمسح الصريح', () => {
  const rows = [{ id: 'a' }, { id: 'b', status: 'archived' }, { id: 'c', deleted_at: 'x' }];
  assert.equal(resolveMatch({ match: { kind: 'entity', id: 'a' } }, rows, 'entity').row.id, 'a');
  assert.deepEqual(resolveMatch({ match: { kind: 'entity', id: 'b' } }, rows, 'entity'), {});
  assert.deepEqual(resolveMatch({ match: { kind: 'entity', id: 'c' } }, rows, 'entity'), {});
  assert.deepEqual(resolveMatch({ match: { none: true } }, rows, 'entity'), { cleared: true });
  assert.equal(matchCard({ col: 'entities', title: 'جمعية إنسان' }, { entities: [{ id: 'z', name_ar: 'جمعية إنسان', status: 'archived' }] }), null);
});
