import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { softFail } from '../js/soft-fail.js';

test('softFail: logAudit رافض يُصدر تحذيراً ولا يرمي', async () => {
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a);
  try {
    const store = { logAudit: () => Promise.reject(new Error('audit down')) };
    const caller = async () => { await store.logAudit({ action: 'x' }).catch(softFail('store:test')); return 'ok'; };
    assert.equal(await caller(), 'ok');
  } finally { console.warn = orig; }
  assert.equal(warns.length, 1);
  assert.match(String(warns[0][0]), /store:test/);
  assert.match(String(warns[0][1]), /audit down/);
});

test('softFail: لا ابتلاع صامت في الملفات المنقولة', () => {
  for (const f of ['store.js', 'push.js', 'components/outbox-ui.js', 'views/portfolio.js', 'views/today.js', 'views/orbit.js',
    'components/meeting-mode.js', 'components/brief.js', 'components/reorder.js', 'components/audit-panel.js']) {
    const src = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\.catch\??\.?\(\(\) => \{\}\)/, f);
  }
});
