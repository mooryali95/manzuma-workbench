/* اختبارات مراقبة الأخطاء والملاحظات (v6.28). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrub, fingerprint, fromEvent, createGate, feedbackReport, sortReports } from '../js/report-model.js';

test('الإخفاء: الرموز والمفاتيح والبريد لا تصل للجدول', () => {
  const s = scrub('fail eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop at x?access_token=abc123&v=1 key sb_publishable_abcdefghij from a.b@x.sa');
  assert.ok(!s.includes('eyJ'));
  assert.ok(s.includes('access_token=[…]'));
  assert.ok(s.includes('[key]'));
  assert.ok(s.includes('[email]'));
});

test('البصمة: الأرقام المتغيرة لا تغيّرها، والرسالة المختلفة تغيّرها', () => {
  assert.equal(fingerprint('item 12 not found', 'app.js:10'), fingerprint('item 99 not found', 'app.js:10'));
  assert.notEqual(fingerprint('item not found'), fingerprint('plan not found'));
});

test('الحدث: خطأ حقيقي يصبح بلاغاً، والضجيج يُتجاهل', () => {
  const err = new TypeError('x is undefined');
  const r = fromEvent({ error: err, message: err.message, filename: 'https://a/js/app.js', lineno: 5 }, 'orbit?c=1');
  assert.equal(r.kind, 'error');
  assert.match(r.message, /^TypeError: x is undefined/);
  assert.match(r.detail, /app\.js:5/);
  assert.equal(r.page, 'orbit?c=1');
  assert.equal(fromEvent({ message: 'ResizeObserver loop limit exceeded' }), null);
  assert.equal(fromEvent({ message: 'Script error.' }), null);
  assert.equal(fromEvent({ reason: new Error('boom') }).message, 'boom');
});

test('المرشّح: لا تكرار خلال دقيقة، وحد أقصى للجلسة', () => {
  const gate = createGate({ perSession: 3, repeatMs: 60000 });
  const a = { fingerprint: 'a' }, b = { fingerprint: 'b' };
  assert.equal(gate(a, 0), true);
  assert.equal(gate(a, 1000), false);
  assert.equal(gate(a, 61000), true);
  assert.equal(gate(b, 61000), true);
  assert.equal(gate({ fingerprint: 'c' }, 62000), false);   /* بلغ الحد */
  assert.equal(gate(null), false);
});

test('الملاحظة: تحقق برسالة عربية', () => {
  assert.ok(feedbackReport('  ').error);
  assert.ok(feedbackReport('x'.repeat(2001)).error);
  const r = feedbackReport(' زر الحفظ لا يعمل ', 'tasks');
  assert.equal(r.message, 'زر الحفظ لا يعمل');
  assert.equal(r.kind, 'feedback');
});

test('الترتيب: الجديد أولاً ثم الأحدث', () => {
  const rows = [
    { id: 1, status: 'done', last_seen: '2026-10-15' },
    { id: 2, status: 'new', last_seen: '2026-10-10' },
    { id: 3, status: 'new', last_seen: '2026-10-14' }];
  assert.deepEqual(sortReports(rows).map(r => r.id), [3, 2, 1]);
});
