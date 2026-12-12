/* U1: مصدر النطاق الواحد (js/scope.js) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { resolveScope, scopeCouncilIds, parentScope, setScope } = await import('../js/scope.js');

const store = {
  councils: [{ id: 'c1', name_ar: 'التنفيذي', org_id: 'o1' }, { id: 'c2', name_ar: 'الأمناء', org_id: 'o1' }, { id: 'c3', name_ar: 'نهر', org_id: 'o2' }],
  orgs: [{ id: 'o1', name_ar: 'منظومة' }, { id: 'o2', name_ar: 'نهر' }],
  full: { portfolios: [{ id: 'p1', name_ar: 'النمو', council_id: 'c1' }] },
  orgOf(id) { const c = this.councils.find(x => x.id === id); return c ? this.orgs.find(o => o.id === c.org_id) : null; }
};

test('الرابط يغلب المحفوظ، وحقل فارغ صريح يعني «الكل»', () => {
  setScope(store, { c: ['c1'] });
  assert.equal(resolveScope('tasks', {}, store).label.text, '● التنفيذي', 'المحفوظ يرافق كل الصفحات');
  assert.equal(resolveScope('tasks', { f_c: 'c3' }, store).label.text, '● نهر');
  assert.equal(resolveScope('tasks', { f_c: '' }, store).label.kind, 'all');
});

test('التتابع التنازلي: الكيان يمسح المجلس، والمحفظة تضبط مجلسها، و«الكل» يمسح الكل', () => {
  assert.deepEqual(setScope(store, { o: ['o1'] }), { f_o: 'o1', f_c: '', f_pf: '', f_b: '' });
  const s = resolveScope('seats', {}, store);
  assert.equal(s.label.kind, 'org'); assert.deepEqual(scopeCouncilIds(store, s), ['c1', 'c2']);
  assert.deepEqual(setScope(store, { pf: ['p1'] }), { f_o: '', f_c: 'c1', f_pf: 'p1', f_b: '' });
  assert.equal(resolveScope('relations', {}, store).label.kind, 'portfolio');
  setScope(store, {});
  assert.equal(resolveScope('relations', {}, store).label.kind, 'all');
  assert.deepEqual(scopeCouncilIds(store, resolveScope('relations', {}, store)), []);
});

test('عدة مجالس تبقى مجالس، ومجلس محذوف يُسقط', () => {
  setScope(store, { c: ['c1', 'c3', 'gone'] });
  const s = resolveScope('today', {}, store);
  assert.equal(s.label.text, '● مجلسان'); assert.deepEqual(scopeCouncilIds(store, s), ['c1', 'c3']);
});

test('✕ يصعد مستوى واحداً', () => {
  assert.deepEqual(parentScope(store, resolveScope('x', { f_pf: 'p1' }, store)), { c: ['c1'] });
  assert.deepEqual(parentScope(store, resolveScope('x', { f_c: 'c1' }, store)), { o: ['o1'] });
  assert.deepEqual(parentScope(store, resolveScope('x', { f_o: 'o1' }, store)), {});
});

test('النطاق يُحفظ في localStorage فيعود بعد إعادة الفتح', () => {
  setScope(store, { c: ['c2'] });
  assert.match(mem.get('mi_scope') || '', /c2/);
});
