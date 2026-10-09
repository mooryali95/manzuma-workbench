/* اختبارات سياسة كلمة المرور وقراءة روابط البريد (v6.9) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem, readAuthLink, PASSWORD_MIN } from '../js/auth.js';

test('كلمة المرور: الطول والحروف والأرقام والتطابق', () => {
  assert.match(passwordProblem('a1'), new RegExp(String(PASSWORD_MIN)));
  assert.ok(passwordProblem('abcdefgh'));          /* بلا أرقام */
  assert.ok(passwordProblem('12345678'));          /* بلا حروف */
  assert.equal(passwordProblem('manzuma2026'), null);
  assert.equal(passwordProblem('منظومة2026'), null); /* الحروف العربية مقبولة */
  assert.ok(passwordProblem('manzuma2026', 'manzuma2027'));
  assert.equal(passwordProblem('manzuma2026', 'manzuma2026'), null);
});

test('رابط الاستعادة يُعرف من العنوان قبل أن يمسحه العميل', () => {
  assert.deepEqual(readAuthLink('#access_token=x&refresh_token=y&type=recovery'), { kind: 'recovery' });
  assert.deepEqual(readAuthLink('', '?code=abc&type=recovery'), { kind: 'recovery' });
  assert.deepEqual(readAuthLink('#access_token=x&type=signup'), { kind: 'link' });   /* v6.18: يعرض إضافة مفتاح مرور */
  assert.equal(readAuthLink('#portfolios'), null);
  assert.equal(readAuthLink('#project?id=p1'), null);
});

test('رابط منتهٍ يعطي رسالة عربية واضحة', () => {
  const r = readAuthLink('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  assert.equal(r.kind, 'error');
  assert.match(r.message, /انتهت صلاحية الرابط/);
  assert.equal(readAuthLink('', '?error=server_error').kind, 'error');
});
