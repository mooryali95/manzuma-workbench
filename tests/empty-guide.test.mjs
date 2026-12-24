import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUIDES, NAV_KEYS, emptyGuideFor, hasData } from '../js/empty-guide-model.js';

test('كل صفحة في nav-model لها دليل بجملة وأول فعل وزر', () => {
  for (const k of NAV_KEYS) {
    const g = GUIDES[k];
    assert.ok(g, k);
    assert.ok(g.text && g.first && g.label, k);
  }
});
test('فارغة ← دليل؛ ببيانات ← لا شيء', () => {
  assert.equal(emptyGuideFor('today', {}).key, 'today');
  assert.equal(emptyGuideFor('today', { projects: [{ id: 'p' }] }), null);
  assert.equal(emptyGuideFor('board?f_c=x', {}).key, 'board');
  for (const r of ['item?id=x', 'portfolio?pf=x', 'council?id=x', 'org?o=x', 'build', 'tags', 'reqs?tpl=1']) assert.equal(emptyGuideFor(r, {}), null, 'صفحة السجل لها رسالتها: ' + r);
  assert.equal(emptyGuideFor('councils?gv=tree&f_o=', {}).key, 'tree', 'T4: دليل «الشجرة» مع زرها في «الكيانات»');
  assert.equal(emptyGuideFor('item?id=x', {}), null);
  assert.equal(emptyGuideFor('admin?tab=data', {}).key, 'admin');
  assert.equal(emptyGuideFor('workbench', { projects: [{ id: 'p' }] }).key, 'workbench');
});
test('المحذوف وغير النشط لا يُعدّ بيانات', () => {
  assert.equal(hasData('works', { projects: [{ id: 'p', deleted_at: 'x' }, { id: 'q', is_active: false }] }), false);
});
test('القارئ لا يرى زر الكتابة، ويرى زر القراءة', () => {
  const r = emptyGuideFor('today', {}, { canWrite: false });
  assert.equal(r.action, null);
  assert.ok(r.first);
  assert.equal(emptyGuideFor('risks', {}, { canWrite: false }).action.kind, 'href');
  /* وجهة «الإدارة» لإنشاء تشكيل كتابية: تُخفى عن القارئ */
  assert.equal(emptyGuideFor('workbench', {}, { canWrite: false }).action, null);
  assert.equal(emptyGuideFor('workbench', {}, { canWrite: true }).action.kind, 'href');
  assert.equal(emptyGuideFor('today', {}, { canWrite: true }).action.kind, 'new');
});
