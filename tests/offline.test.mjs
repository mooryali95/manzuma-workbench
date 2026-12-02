/* اختبارات القراءة دون اتصال وعامل الخدمة (v6.32). تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { snapshotFrom, snapshotUsable, ageAr, OfflineAuth, SnapshotAdapter, MAX_AGE_DAYS } from '../js/offline.js';
import { APP } from '../config.js';

const NOW = Date.parse('2026-10-15T09:00:00Z');
const auth = { user: { id: 'u1', email: 'a@x.sa' }, role: 'editor', allowedViews: null, councilRows: [{ council_id: 'c1', role: null }] };
const store = { full: { concepts: [{ id: 'c' }], features: { clients: true } }, plans: new Map([['P', { id: 'P', overall_pct: 40 }]]), planData: new Map([['P', { tasks: [] }]]) };

test('اللقطة: نسخة مستقلة تحمل المستخدم والدور والبيانات والخطط', () => {
  const s = snapshotFrom(store, auth, NOW);
  assert.equal(s.user.id, 'u1');
  assert.equal(s.role, 'editor');
  assert.deepEqual(s.plans, [['P', { id: 'P', overall_pct: 40 }]]);
  s.data.concepts.push({ id: 'x' });
  assert.equal(store.full.concepts.length, 1, 'لا تشارك المتجر مراجعه');
  assert.equal(snapshotFrom(store, { user: null }), null);
});

test('الصلاحية: المستخدم نفسه، دور فعّال، وعمر أقل من الحد', () => {
  const s = snapshotFrom(store, auth, NOW);
  assert.ok(snapshotUsable(s, 'u1', NOW));
  assert.ok(snapshotUsable(s, null, NOW), 'بلا جلسة دون اتصال: آخر مستخدم على الجهاز');
  assert.ok(!snapshotUsable(s, 'u2', NOW), 'لا تُفتح لمستخدم آخر');
  assert.ok(!snapshotUsable({ ...s, role: 'pending' }, 'u1', NOW));
  assert.ok(!snapshotUsable(s, 'u1', NOW + (MAX_AGE_DAYS + 1) * 86400000));
  assert.ok(!snapshotUsable(null));
});

test('العمر بالعربية', () => {
  assert.equal(ageAr(NOW - 30000, NOW), 'الآن');
  assert.equal(ageAr(NOW - 2 * 60000, NOW), 'قبل دقيقتين');
  assert.equal(ageAr(NOW - 3 * 3600000, NOW), 'قبل 3 ساعات');
  assert.equal(ageAr(NOW - 26 * 3600000, NOW), 'قبل يوم');
});

test('دون اتصال: الكتابة تتبع دور اللقطة (تُطابَر)، ولا اقتراح، والقراءة من اللقطة', async () => {
  const s = snapshotFrom(store, auth, NOW);
  const a = new OfflineAuth(s);
  assert.equal(a.canWrite, true, 'المحرر يكتب دون اتصال');
  assert.equal(a.canWriteIn('c1'), true);
  for (const role of ['viewer', 'contributor']) {
    const v = new OfflineAuth({ ...s, role });
    assert.equal(v.canWrite, false, role);
    assert.equal(v.canWriteIn('c1'), false, role);
  }
  assert.equal(new OfflineAuth({ ...s, role: 'owner' }).canWrite, true);
  assert.equal(new OfflineAuth({ ...s, councilRows: [{ council_id: 'c1', role: 'viewer' }] }).canWriteIn('c1'), false, 'دور المجلس يحدّ الكتابة');
  assert.equal(a.canPropose, false);
  assert.equal(a.isOwner, false);
  assert.equal(a.canRead, true);
  const ad = new SnapshotAdapter(s);
  assert.deepEqual((await ad.loadAll()).concepts, [{ id: 'c' }]);
  assert.equal((await ad.getPlans(['P', 'Q'])).size, 1);
  await assert.rejects(() => ad.update('concepts', 'c', {}), (e) => e.name === 'TypeError' && /غير متصل/.test(e.message), 'خطأ شبكة يُطابَر');
});

test('عامل الخدمة: الإصدار يطابق التطبيق، والقائمة تطابق ملفات js وcss', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(sw.match(/const VERSION = '([^']+)'/)[1], APP.version, 'شغّل node scripts/gen-sw.mjs');
  const listed = new Set([...sw.matchAll(/^\s+'(\/[^']*)',?$/gm)].map(m => m[1]));
  const walk = (d) => readdirSync(d).flatMap(f => statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]);
  const root = new URL('..', import.meta.url).pathname;
  const files = [...walk(root + 'js').filter(f => f.endsWith('.js')), ...walk(root + 'css').filter(f => f.endsWith('.css'))]
    .map(f => '/' + f.slice(root.length));
  for (const f of files) assert.ok(listed.has(f), `شغّل node scripts/gen-sw.mjs (${f} ناقص)`);
  for (const f of listed) if (/^\/(js|css)\//.test(f)) assert.ok(files.includes(f), `${f} في ASSETS غير موجود`);
  assert.ok(!/supabase\.co/.test(sw.split('const ASSETS')[1].split('];')[0]), 'لا تخزين لطلبات Supabase');
});
