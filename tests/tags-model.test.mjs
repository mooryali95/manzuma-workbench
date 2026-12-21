/* C3 «الإضافة والتصنيف»: نموذج الوسوم الحرة */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normTag, tagKey, sameTag, cleanTags, tagStats, suggestTags, worksWithTag, retagPlan, matchesTags, parseTagFilter, canonicalTag } from '../js/tags-model.js';
import { resolveList, parseListKey, listDr } from '../js/drill-model.js';

const full = () => ({
  portfolios: [{ id: 'pf1', name_ar: 'محفظة' }],
  initiatives: [
    { id: 'i1', name: 'أ مبادرة', status: 'in_progress', tags: ['إدارة', 'تعليم'] },
    { id: 'i2', name: 'ب مبادرة', status: 'in_progress', tags: ['اداره'] },
    { id: 'i3', name: 'ج منجزة', status: 'completed', tags: ['إدارة'] },
    { id: 'i4', name: 'د محذوفة', status: 'in_progress', tags: ['إدارة'], deleted_at: '2026-01-01' }
  ],
  projects: [{ id: 'p1', name: 'مشروع', status: 'in_progress', tags: ['  تعليم   عام ', 'إدارة'] }]
});

test('normTag: قص وضغط المسافات وحذف الفواصل المحجوزة', () => {
  assert.equal(normTag('  تعليم   عام '), 'تعليم عام');
  assert.equal(normTag('a:b|c,d#'), 'a b c d');
  assert.equal(normTag(''), '');
  assert.ok(normTag('x'.repeat(80)).length <= 40);
});

test('tagKey يوحّد الهمزة والألف والتاء المربوطة والياء ويحفظ صيغة العرض', () => {
  assert.equal(tagKey('إدارة'), tagKey('اداره'));
  assert.equal(tagKey('مستشفى'), tagKey('مستشفي'));
  assert.equal(tagKey('مسؤول'), tagKey('مسوول'));
  assert.ok(sameTag('أمانة', 'امانه'));
  assert.deepEqual(cleanTags(['إدارة', 'اداره', ' تعليم ']), ['إدارة', 'تعليم']);
});

test('tagStats: العدد = المعدود (countedWork) وصيغة العرض الأكثر استعمالاً', () => {
  const s = tagStats(full());
  const idara = s.find(t => t.key === tagKey('إدارة'));
  assert.equal(idara.tag, 'إدارة');
  assert.equal(idara.count, 3);   /* i1 وi2 وp1؛ المنجزة خارج العدّ والمحذوفة خارج الحي */
  assert.equal(idara.used, 4);
  assert.equal(s[0].key, idara.key);
});

test('suggestTags: البادئة أولاً بلا الموجود', () => {
  const s = tagStats(full());
  assert.deepEqual(suggestTags(s, 'تع'), ['تعليم', 'تعليم عام']);
  assert.ok(!suggestTags(s, '', { exclude: ['اداره'] }).includes('إدارة'));
});

test('worksWithTag ودرج c:tag:…:works: الصفوف = العدد', () => {
  const f = full();
  assert.equal(worksWithTag(f, 'اداره').length, 3);
  assert.ok(parseListKey('tag:إدارة:works'));
  const r = resolveList(f, 'tag:إدارة:works');
  assert.equal(r.count, r.rows.length);
  assert.equal(r.count, tagStats(f).find(t => t.tag === 'إدارة').count);
  assert.equal(r.rows[0].table, 'projects');
  assert.equal(listDr('tag', 'إدارة', 'works'), 'c:tag:إدارة:works');
  assert.equal(canonicalTag(f, 'اداره'), 'إدارة');
});

test('matchesTags وparseTagFilter', () => {
  const f = full();
  assert.deepEqual(parseTagFilter('إدارة,تعليم'), ['إدارة', 'تعليم']);
  assert.ok(matchesTags(f.initiatives[0], ['اداره', 'تعليم']));
  assert.ok(!matchesTags(f.initiatives[1], ['تعليم']));
  assert.ok(matchesTags(f.initiatives[1], []));
});

test('retagPlan: إعادة التسمية والدمج بقبل/بعد ويشمل المنجز', () => {
  const f = full();
  const p = retagPlan(f, 'إدارة', 'حوكمة');
  assert.equal(p.changes.length, 4);   /* i1 i2 i3 p1 */
  const i1 = p.changes.find(c => c.id === 'i1');
  assert.deepEqual(i1.before, ['إدارة', 'تعليم']);
  assert.deepEqual(i1.after, ['حوكمة', 'تعليم']);
  const m = retagPlan(f, ['تعليم عام', 'تعليم'], 'تعليم');
  assert.deepEqual(m.changes.find(c => c.id === 'p1').after, ['تعليم', 'إدارة']);
  assert.ok(retagPlan(f, 'إدارة', '').error);
  assert.ok(retagPlan(f, 'لا شيء', 'x').error);
});

import { pageContext, levelPrefill } from '../js/quick-create-model.js';
import { planNewEntity } from '../js/graduation-model.js';
test('levelPrefill: سياق الصفحة بحسب المستوى، بلا تسرب معرّف العمل', () => {
  const st = { concepts: [{ id: 'cn', portfolio_id: 'pf' }], products: [{ id: 'pr', parent_id: 'cn' }], initiatives: [{ id: 'w', parent_id: 'cn', portfolio_override_id: 'pf2' }], projects: [] };
  const fromItem = pageContext({ view: 'item', params: { id: 'w' } });
  assert.deepEqual(levelPrefill(st, fromItem, 'project'), { parentId: 'w' });
  assert.deepEqual(levelPrefill(st, fromItem, 'product'), { parentId: 'cn' });
  assert.deepEqual(levelPrefill(st, fromItem, 'concept'), { parentId: 'pf2' });
  const fromProd = pageContext({ view: 'item', params: { id: 'pr' } });
  assert.deepEqual(levelPrefill(st, fromProd, 'concept'), { parentId: 'pf' });
  const fromConcept = pageContext({ view: 'concept', params: { id: 'cn' } });
  assert.deepEqual(levelPrefill(st, fromConcept, 'initiative'), { conceptId: 'cn' });
  assert.deepEqual(levelPrefill(st, fromConcept, 'product'), { parentId: 'cn' });
  assert.deepEqual(levelPrefill(st, pageContext({ view: 'portfolio', params: { pf: 'pf' } }), 'product'), {});
});
test('planNewEntity: بلا v6_111 لا أعمدة born_* ولا مفاتيح فارغة', () => {
  const full = { orgs: [{ id: 'o1', name_ar: 'أم' }], councils: [], portfolio_kinds: [] };
  const off = planNewEntity(full, { name: 'ك', relation: 'subsidiary', parentOrgId: 'o1', graduation: false }).ops[0].record;
  assert.ok(!Object.keys(off).some(k => k.startsWith('born_')) && off.created_by_org_id === 'o1');
  assert.ok(!Object.values(off).some(v => v == null));
  const solo = planNewEntity(full, { name: 'ك2', graduation: true }).ops[0].record;
  assert.ok(!('created_by_org_id' in solo) && !('born_relation' in solo));
  const on = planNewEntity(full, { name: 'ك3', relation: 'subsidiary', parentOrgId: 'o1', graduation: true });
  assert.equal(on.ops[0].record.born_relation, 'subsidiary');
  assert.equal(on.ops.filter(o => o.table === 'councils').length, 3);
});
