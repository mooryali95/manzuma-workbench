import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });

test('UX-2: no window.prompt / bare prompt() anywhere in js/', () => {
  for (const f of walk('js')) {
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/\bwindow\.prompt\s*\(|(^|[^.\w])prompt\s*\(/.test(code), `prompt() في ${f}`);
  }
});

test('UX-2: modal confirm has no generic default message/label', () => {
  const s = readFileSync('js/components/modal.js', 'utf8');
  assert.ok(!/هل أنت متأكد؟/.test(s));
  assert.match(s, /export function reasonDialog/);
});

/* P3: الحذف من صفحة العمل وورقة «الإدارة…» كلاهما confirmImpact (portfolio.js: deleteItem)، ونصه من impactOf */
test('UF-5: حذف العمل يذكر مدة الاحتفاظ الحقيقية من الإعداد', async () => {
  assert.match(readFileSync('js/views/portfolio.js', 'utf8'), /function deleteItem[^}]*confirmImpact\(\{[^}]*action: 'delete'/);
  const { impactOf } = await import('../js/admin-model.js');
  for (const [days, re] of [[30, /خلال 30 يوماً/], [90, /خلال 90 يوماً/]]) {
    const s = { projects: [{ id: 'w', name: 'عمل' }], initiatives: [], products: [], concepts: [], portfolios: [], councils: [], settings: { trash_retention_days: days }, features: { trash: true } };
    const im = impactOf(s, 'work', 'w', { today: '2026-12-20' });
    assert.equal(im.retentionDays, days); assert.match(im.notes.join(' '), re);
  }
  for (const f of ['js/views/project.js', 'js/components/impact-dialog.js']) assert.ok(!/هل أنت متأكد/.test(readFileSync(f, 'utf8')), f);
});
