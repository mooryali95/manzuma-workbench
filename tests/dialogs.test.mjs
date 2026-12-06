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

test('UF-5: project delete states the real retention via store.retentionOf', () => {
  const s = readFileSync('js/views/project.js', 'utf8');
  assert.match(s, /retentionOf\(tbl\)/);
  assert.ok(!/هل أنت متأكد/.test(s));
});
