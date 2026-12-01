/* v6.57: تجميع إشعارات المتجر وثبات الهيكل المحفوظ — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../js/store.js';

const mk = () => {
  const s = new Store({ async setSetting() {} });
  s.full = { portfolios: [{ id: 'pf1' }], concepts: [{ id: 'c', portfolio_id: 'pf1' }],
    products: [{ id: 'p', parent_id: 'c' }], initiatives: [], projects: [],
    features: { flatPortfolio: true }, settings: {} };
  s.logAudit = async () => {};
  return s;
};
const tick = () => new Promise(r => setTimeout(r, 0));

test('ثلاثة emit في الدورة نفسها = إشعار واحد، والحالة محدّثة فوراً', async () => {
  const s = mk(); let n = 0; s.subscribe(() => n++);
  s.emit(); s.emit(); s.emit();
  assert.ok(s.state, 'الإسقاط فوري');
  assert.equal(n, 0);
  await tick();
  assert.equal(n, 1);
  s.emit(); await tick();
  assert.equal(n, 2);
});

test('flushEmit يُشعر فوراً ولا يكرر الإشعار المؤجل', async () => {
  const s = mk(); let n = 0; s.subscribe(() => n++);
  s.emit(); s.flushEmit();
  assert.equal(n, 1);
  await tick();
  assert.equal(n, 1);
});

test('الهيكل ثابت الهوية بين القراءات ويتجدد بعد invalidate وsetFlat', async () => {
  const s = mk(); s.emit();
  const h1 = s.hierarchy;
  assert.equal(s.hierarchy, h1);
  s.invalidate();
  const h2 = s.hierarchy;
  assert.notEqual(h2, h1);
  assert.equal(s.hierarchy, h2);
  await s.setFlat(true);
  assert.equal(s.flat, true);
  assert.notEqual(s.hierarchy, h2);
});
