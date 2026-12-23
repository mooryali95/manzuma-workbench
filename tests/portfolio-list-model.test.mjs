/* «كل المحافظ» ومحافظ الكيان — node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oneSourceSeed } from './fixtures/one-source-seed.mjs';
import { lensContext } from '../js/lenses-model.js';
import { lifeOf } from '../js/lifecycle-model.js';
import { verdictOfData } from '../js/health-model.js';
import { riyadhToday } from '../js/dates.js';
import { portfolioGroups } from '../js/portfolio-list-model.js';

const TODAY = riyadhToday();
const seed = (edit = () => {}) => { const f = oneSourceSeed(TODAY); edit(f); return f; };
const ctxOf = (full, opts = {}) => lensContext(full, { today: TODAY, orgs: full.orgs, healthOf: (r) => verdictOfData(full, r, TODAY, lifeOf(full)), ...opts });
const rowOf = (G, id) => G.groups.flatMap(g => g.rows).find(r => r.id === id);

test('الأنواع بترتيبها، و«أخرى» مجموعة واحدة آخراً، والمجموع = الأعمال المعدودة', () => {
  const full = seed(f => { f.portfolio_kinds = [{ id: 'lab', label_ar: 'مختبر' }]; f.portfolios.push({ id: 'pf_x', name_ar: 'محفظة س', council_id: 'c_m_exec', kind: 'lab' }); });
  const G = portfolioGroups(ctxOf(full));
  assert.deepEqual(G.groups.map(g => [g.label, g.n]), [['تأسيس', 4], ['نمو', 4], ['رؤية', 4], ['أخرى', 1]]);
  assert.equal(G.groups.reduce((a, g) => a + g.works, 0) + G.outside, G.total);
  assert.equal(G.total, 37);
  assert.equal(G.outside, 0);
});

test('المرتبط يُسرد باسم كيانه ولا يُعدّ', () => {
  const r = rowOf(portfolioGroups(ctxOf(seed())), 'pf_m_exec');
  assert.deepEqual([r.works, r.linked, r.links[0].orgName, r.links[0].linked], [4, 1, 'الأهلية للأيتام', true]);
  assert.ok(!r.own.some(w => w.id === r.links[0].id));
});

test('خارج الفترة باهت ولا يُعدّ، وما ليس للبراند لا يُذكر', () => {
  const full = seed(), keep = (r) => r.id !== 'w_m_exec_late';
  const r = rowOf(portfolioGroups(ctxOf(full, { keep })), 'pf_m_exec');
  assert.deepEqual([r.works, r.late, r.dimmed.map(w => w.id)], [3, 0, ['w_m_exec_late']]);
  assert.deepEqual(rowOf(portfolioGroups(ctxOf(full, { keep, within: () => false })), 'pf_m_exec').dimmed, []);
});

test('الأكثر تأخراً ثم المعرّض ثم ترتيب الكيان', () => {
  const full = seed(f => { for (const id of ['w_q_exec_risk', 'w_q_exec_ok']) f.project_phases.find(p => p.item_id === id && !p.is_milestone).end_date = '2020-01-01'; });
  const g = portfolioGroups(ctxOf(full)).groups.find(x => x.kind === 'growth');
  assert.equal(g.rows[0].id, 'pf_q_exec');
  assert.deepEqual(g.rows.slice(1).map(r => r.org), ['منظومة', 'CMO', 'الأهلية للأيتام']);
});

test('مرتبط بالمجلس مباشرة بلا محفظة: يُسرد في الكيان المستضيف ولا يُعدّ', () => {
  const full = seed(f => { f.item_links.push({ id: 'lk9', item_id: 'w_c_exec_ok', target_kind: 'council', target_id: 'c_q_exec', target_council_id: 'c_q_exec', role: 'serves' }); });
  const G = portfolioGroups(ctxOf(full), { orgId: 'org_q' });
  assert.deepEqual(G.direct.map(w => [w.id, w.orgName]), [['w_c_exec_ok', 'CMO']]);
  assert.equal(G.total, 9);
  assert.equal(G.groups.length, 3);
});

test('البحث بالمحفظة أو الكيان، وبلا سطر «بلا محفظة» وهو مصفّى', () => {
  const G = portfolioGroups(ctxOf(seed()), { q: 'ملكة' });
  assert.equal(G.n, 3);
  assert.equal(G.outside, 0);
});
