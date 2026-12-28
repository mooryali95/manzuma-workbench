/* المهام في المتجر: الموضع لا يُحفظ عبر الانتظار، والصف لا يتكرر إن سبق البث رد الإنشاء — تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../js/store.js';

const gate = () => { let go, stop; const p = new Promise((a, b) => { go = a; stop = b; }); return { p, go, stop }; };
const base = () => ({ tasks: [{ id: 'A', title: 'أ', done: false }, { id: 'B', title: 'ب', done: false }], concepts: [], portfolios: [], products: [], initiatives: [], projects: [], project_phases: [] });
const build = (over = {}) => { const s = new Store({ async create(_t, r) { return { ...r }; }, async update(_t, id, p) { return { id, ...p }; }, async remove() {}, ...over }); s.full = base(); return s; };
const T = (s, id) => s.full.tasks.find(t => t.id === id);

test('إنجاز مهمة أثناء إضافة أخرى لا يكتب فوق غيرها', async () => {
  const g = gate(), s = build({ async update(_t, id, p) { await g.p; return { id, ...p, updated_at: 'س' }; } });
  const w = s.taskUpdate('A', { done: true });
  await s.taskCreate({ id: 'N', title: 'جديدة' });
  g.go(); await w;
  assert.deepEqual(s.full.tasks.map(t => [t.id, t.title, t.done]), [['N', 'جديدة', false], ['A', 'أ', true], ['B', 'ب', false]]);
  assert.equal(T(s, 'A').updated_at, 'س');
});

test('فشل الإنجاز أثناء إضافة أخرى يعيد المهمة نفسها وحدها', async () => {
  const g = gate(), s = build({ async update() { await g.p; } });
  const w = s.taskUpdate('A', { done: true });
  await s.taskCreate({ id: 'N', title: 'جديدة' });
  s.full = { ...s.full, tasks: s.full.tasks.map(t => ({ ...t })) };   /* وإعادة تحميل بين الأمرين */
  g.stop(new Error('انقطع'));
  await assert.rejects(w, /انقطع/);
  assert.deepEqual(s.full.tasks.map(t => [t.id, t.done]), [['N', false], ['A', false], ['B', false]]);
});

test('البث الحيّ قبل رد الإنشاء: صف واحد للمهمة وللمرحلة', async () => {
  for (const [tb, db, make] of [['tasks', 'wb_tasks', (s, r) => s.taskCreate(r)], ['project_phases', 'wb_project_phases', (s, r) => s.actCreate('project_phases', r)]]) {
    const s = build();
    s.adapter.create = async (_t, r) => { s.applyRemote({ table: db, eventType: 'INSERT', new: { ...r, updated_at: 'خ' } }); return { ...r, updated_at: 'خ' }; };
    await make(s, { id: 'X', title: 'س', name: 'س' });
    assert.equal(s.full[tb].filter(r => r.id === 'X').length, 1, tb);
  }
});
