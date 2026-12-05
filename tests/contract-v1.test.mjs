/* WP3 (R10): عقد التكامل المشترك v1 — المتجه الذهبي نفسه في المستودعين.
   tests/contract/contract-v1.json مطابق بايتاً ببايت لـ src/test/fixtures/contract-v1.json في «رؤية»؛
   البصمة أدناه مثبّتة في اختبار الطرفين، فأي تعديل يُنسخ إلى الطرف الآخر وتُحدَّث البصمتان معاً. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { signFeed, feedMessage, feedHeaders, contractError, CONTRACT_VERSION, MAX_IDS } from '../js/ruya-model.js';
import { feedErrorMessage } from '../supabase/functions/_shared/ruya-sync-core.js';

const RAW = readFileSync(fileURLToPath(new URL('./contract/contract-v1.json', import.meta.url)));
const G = JSON.parse(RAW.toString('utf8'));
export const GOLDEN_SHA256 = 'd1763ea778387153ca4284af3c4090bc68683c51713900b1fb8bfa956d7ed9d0';

test('المتجه الذهبي: البصمة المشتركة مع «رؤية»', () => {
  assert.equal(createHash('sha256').update(RAW).digest('hex'), GOLDEN_SHA256, 'عدّلت المتجه؟ انسخه إلى sightb وحدّث البصمة في الطرفين');
});

test('ثابت الإصدار CONTRACT_VERSION = v1 ويطابق المتجه', () => {
  assert.equal(CONTRACT_VERSION, 'v1');
  assert.equal(G.contract, CONTRACT_VERSION);
  assert.equal(G.summaries_response.contract, CONTRACT_VERSION);
  assert.equal(G.signature.max_ids, MAX_IDS);
  assert.ok(G.secret.length >= G.signature.min_secret_bytes);
});

test('التوقيع: كل متجه يطابق، والرسالة v1:ts:nonce:body', async () => {
  assert.ok(G.vectors.length >= 4);
  for (const v of G.vectors) {
    assert.equal(feedMessage(G.ts, G.nonce, v.body), v.message, v.name);
    assert.equal(await signFeed(G.secret, G.ts, G.nonce, v.body), v.sig, v.name);
  }
  const h = await feedHeaders(G.secret, G.vectors[0].body, { now: Number(G.ts) * 1000, nonce: G.nonce });
  assert.equal(h[G.signature.header], G.vectors[0].sig);
  assert.equal(h[G.signature.ts_header], G.ts);
  assert.equal(h[G.signature.nonce_header], G.nonce);
});

test('فحص الإصدار: summaries بلا v1 مرفوضة، والكتالوج يقبل الغياب لا الاختلاف', () => {
  assert.equal(contractError('summaries', G.summaries_response), null);
  assert.match(contractError('summaries', { ...G.summaries_response, contract: 'v2' }), /v2/);
  assert.match(contractError('summaries', { ok: true }), /بلا إصدار/);
  assert.equal(contractError('companies', { ok: true }), null);
  assert.match(contractError('projects', { ok: true, contract: 'v0' }), /v0/);
});

test('رموز أخطاء «رؤية»: لكل رمز رسالة عربية', () => {
  for (const [code, status] of Object.entries(G.error_status)) {
    const m = feedErrorMessage(status, { ok: false, error: code });
    assert.ok(m && /[ء-ي]/.test(m), code);
  }
  assert.match(feedErrorMessage(401, { error: 'bad_signature' }), /التوقيع مرفوض/);
  assert.match(feedErrorMessage(409, { error: 'replay' }), /replay/);
});

/* RD-2 (v6.75): عملية record_decision إضافية في v1 — المتجه الذهبي المشترك لا يتغيّر (بصمته أعلاه)،
   والجسم يُوقَّع بالصيغة نفسها ويطابق قيود parseOp في «رؤية» (UUID لأمر التغيير، GOV_ID_RE للمعرّفين). */
import { recordDecisionBody, GOV_ID_RE, DECISION_OK } from '../js/ruya-model.js';
test('record_decision: جسم صالح يُوقَّع بصيغة v1، والمعرّفات غير الصالحة لا تُرسل', async () => {
  const CO = '22222222-2222-4222-8222-222222222222';
  const body = recordDecisionBody({ change_order_id: CO.toUpperCase(), gov_item_id: 'it_1', gov_decision_id: 'dec_9' });
  assert.deepEqual(body, { op: 'record_decision', change_order_id: CO, gov_item_id: 'it_1', gov_decision_id: 'dec_9' });
  const raw = JSON.stringify(body);
  assert.equal(feedMessage(G.ts, G.nonce, raw), `v1:${G.ts}:${G.nonce}:${raw}`);
  assert.match(await signFeed(G.secret, G.ts, G.nonce, raw), /^v1=[0-9a-f]{64}$/);
  assert.equal(recordDecisionBody({ change_order_id: 'x', gov_item_id: 'it_1', gov_decision_id: 'd' }), null);
  assert.equal(recordDecisionBody({ change_order_id: CO, gov_item_id: 'it_1', gov_decision_id: 'a b' }), null);
  assert.equal(recordDecisionBody({ change_order_id: CO, gov_item_id: 'it_1' }), null);
  assert.ok(GOV_ID_RE.test('3f2c1a7e-0000-4000-8000-000000000000'), 'معرّف قرار uuid مقبول');
  assert.deepEqual(DECISION_OK, ['recorded', 'unchanged']);
  assert.equal(contractError('record_decision', { ok: true, op: 'record_decision', result: 'recorded' }), null, 'ردّ بلا إصدار مقبول');
});
