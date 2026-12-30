/* محفظة جديدة: العمود key إلزامي في القاعدة الحية (بلا قيمة تلقائية)، والنموذج لا يسأل عنه */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseAdapter } from '../js/data/supabase-adapter.js';

const create = async (table, record) => {
  let sent;
  const chain = (r) => { sent = r; return { select: () => ({ single: async () => ({ data: r, error: null }) }) }; };
  await SupabaseAdapter.prototype.create.call({ client: { from: () => ({ insert: chain }) } }, table, record);
  return sent;
};
test('المحفظة الجديدة تحمل مفتاحاً، ومفتاح القالب يبقى، وغيرها لا يُمس', async () => {
  assert.equal((await create('portfolios', { id: 'pf_x', name_ar: 'م' })).key, 'pf_x');
  assert.equal((await create('portfolios', { id: 'pf_y', key: 'growth', name_ar: 'م' })).key, 'growth');
  assert.ok(!('key' in await create('councils', { id: 'c', name_ar: 'م' })));
});
