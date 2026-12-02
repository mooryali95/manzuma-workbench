// audit-v669.test.mjs (v6.69) — إصلاحات تدقيق v6.62→v6.68 التي لا يغطيها اختبار نموذج
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineGuard } from '../js/components/outbox-ui.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* زر مزيّف بالحد الأدنى لما يقرؤه offlineGuard */
function fakeBtn(attrs = {}) {
  const a = { ...attrs };
  return {
    disabled: false, dataset: {}, title: attrs.title || '',
    classList: { contains: (c) => c === 'os-item' },
    getAttribute: (k) => (k in a ? a[k] : null), setAttribute: (k, v) => { a[k] = String(v); if (k === 'title') this.title = v; },
    removeAttribute: (k) => { delete a[k]; },
    querySelector: () => null, append() {}, after() {}, nextElementSibling: null, attrs: a
  };
}

test('UX2: offlineGuard يعيد aria-disabled الأصلي ولا يضيف سبباً ثانياً', () => {
  const btn = fakeBtn({ 'aria-disabled': 'true' });
  let online = false;
  const store = { get online() { return online; }, offlineReason: () => 'دمج المجالس يحتاج اتصالاً' };
  offlineGuard(btn, 'merge', store);
  assert.equal(btn.disabled, true);
  assert.equal(btn.attrs['aria-describedby'], undefined, 'لا ملاحظة ثانية فوق سبب «غير مسموح»');
  online = true;
  offlineGuard(btn, 'merge', store);
  assert.equal(btn.disabled, false);
  assert.equal(btn.attrs['aria-disabled'], 'true', 'يبقى غير مسموح بعد العودة');
});

test('UX1: حوار التعارض فوق الحوارات العادية', () => {
  const css = read('css/components.css');
  assert.match(css, /\.oq-sheet\.oq-conflict\{\s*z-index:calc\(var\(--z-modal\) \+ 5\)/);
  assert.match(css, /\.oq-backdrop\.oq-cf-back\{\s*z-index:calc\(var\(--z-modal\) \+ 4\)/);
  assert.match(read('js/components/outbox-ui.js'), /oq-backdrop oq-cf-back/);
});

test('UX6: كتلة الطابور بلا أحجام خط حرفية ولا نصف قطر من المسافات', () => {
  const css = read('css/components.css');
  const blk = css.slice(css.indexOf('«الكتابة دون اتصال»'), css.indexOf('.oq-b-short{'));
  assert.doesNotMatch(blk, /font-size:1[123]px/);
  assert.doesNotMatch(blk, /border-radius:var\(--s-/);
  const tok = read('css/tokens.css');
  assert.ok(tok.indexOf('--scrim') < tok.indexOf('Z-index'), '--scrim مع الأسطح');
});

test('SEC-1/T3/UX3: كل خروج يلغي اشتراك الإشعارات، والتأكيد بحوار التطبيق', () => {
  const app = read('js/app.js');
  assert.match(app, /SIGNED_OUT'\) \{ await pushUnsubscribe\(/);
  assert.match(app, /pushReconcileOwner\(auth\.user\.id\)/);
  assert.doesNotMatch(app, /window\.confirm\(/);
  const push = read('js/push.js');
  assert.match(push, /export async function reconcileOwner/);
  assert.match(read('js/components/push-settings.js'), /push\.subscribe\(client, userId\)/);
});

test('UX4/UX5: نافذة الإشعارات تحصر التركيز وتعيده، ولا حفظ مزدوج', () => {
  const s = read('js/components/push-settings.js');
  assert.match(s, /e\.key !== 'Tab'/);
  assert.match(s, /back\.focus\?\.\(\)/);
  assert.match(s, /async function save\(\) \{\s*if \(busy\) return;/);
  assert.match(s, /id="push-test-why"/);
});

test('UX7: قائمة الطابور تحصر Tab وEsc على مستوى الوثيقة', () => {
  const s = read('js/components/outbox-ui.js');
  assert.match(s, /document\.addEventListener\('keydown', sheet\._key\)/);
  assert.match(s, /trapTab\(box, e\)/);
});

test('PMO-3/PMO-4: بطاقة المجلس تستثني الموقوف من التأخر وتحصر التكليفات في الأعمال الحية', () => {
  const s = read('js/views/councils.js');
  assert.match(s, /store\.life\?\.isPaused\?\.\(it\._tb, it\)/);
  assert.match(s, /followUp\(s\.decisions \|\| \[\], items\.map\(i => i\.id\)\)/);
});

test('L1–L7: صياغة العدّ والمصطلحات', async () => {
  const dt = read('js/components/data-tools.js');
  assert.doesNotMatch(dt, /\} مفهوم ·|\} عنصر ·|\} فرد ·/);
  assert.match(dt, /count\(n\('concepts'\), 'line'\)/);
  assert.doesNotMatch(read('js/components/impact-dialog.js'), /\$\{n - rows\.length\} أُرشفت/);
  assert.doesNotMatch(read('js/components/scope-switcher.js'), /paused\} موقوفة/);
  const { SENSITIVE_REASON } = await import('../js/outbox-model.js');
  assert.equal(SENSITIVE_REASON.void, 'إبطال القرار يحتاج اتصالاً');
  assert.match(read('js/components/outbox-ui.js'), /pending: 'بانتظار الاتصال'/);
});
