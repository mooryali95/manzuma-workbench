/* R5 «مكتب التشغيل»: أقسام «اليوم» وعدّاداتها، وتحويل المسارات القديمة (T2: في الوضعين) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DESK_KEYS, resolveDesk, deskRedirect, deskHref, deskCounts, deskTabs } from '../js/desk-model.js';
import { redirectHash, OPS_REDIRECTS, ADMIN_TOOL_ROUTES } from '../js/route-redirects.js';

test('الأقسام الأربعة بالترتيب، والقسم من dk', () => {
  assert.deepEqual(DESK_KEYS, ['today', 'tasks', 'projects', 'queue']);
  assert.equal(resolveDesk({ dk: 'queue' }), 'queue');
  assert.equal(resolveDesk({ dk: 'x' }), 'today');
  assert.equal(resolveDesk({}), 'today');
});

test('T2: المسارات القديمة ← قسمها في المكتب بكل معاملاتها، في الوضعين', () => {
  assert.deepEqual(deskRedirect('tasks', { f_o: 'o1' }), { view: 'today', params: { dk: 'tasks', f_o: 'o1' } });
  assert.deepEqual(deskRedirect('mine', {}), { view: 'today', params: { dk: 'projects' } });
  assert.deepEqual(deskRedirect('queue', { qk: 'reqs', dk: 'zz' }), { view: 'today', params: { dk: 'queue', qk: 'reqs' } });
  assert.equal(deskRedirect('today', {}), null);
  assert.deepEqual(OPS_REDIRECTS, [], 'لا تحويل بالوضع');
  for (const mode of ['lead', 'ops', '']) {
    assert.equal(redirectHash('#tasks', { mode }), '#today?dk=tasks', mode);
    assert.equal(redirectHash('#mine', { mode }), '#today?dk=projects', mode);
    assert.equal(redirectHash('#queue?qk=reqs', { mode }), '#today?dk=queue&qk=reqs', mode);
  }
});

test('روابط «الإدارة» القديمة للهيكل والوسوم ← #build و#tags في الوضعين', () => {
  assert.deepEqual(ADMIN_TOOL_ROUTES, { structure: 'build', tags: 'tags' });
  assert.equal(redirectHash('#admin?tab=structure&c=c1', { mode: 'lead' }), '#build?c=c1');
  assert.equal(redirectHash('#admin?tab=tags&status=paused'), '#tags?status=paused');
  assert.equal(redirectHash('#admin?tab=archive'), null);
});

test('رابط القسم يحمل النطاق والسياق لا معاملات القسم السابق', () => {
  assert.equal(deskHref('today', { dk: 'queue', f_o: 'o1', qk: 'reqs', per: 'q' }), '#today?f_o=o1&per=q');
  assert.equal(deskHref('queue', { f_o: 'o1' }), '#today?dk=queue&f_o=o1');
});

test('العدّادات من مصادرها: «اليوم» = المهام المستحقة المعروضة في صفحته (P1a: كان المتأخر + المعرّض من الأعمال)', () => {
  const c = deskCounts({ dueTasks: 5, openTasks: 4, myWorks: 1, queue: 0 });
  assert.deepEqual(c, { today: 5, tasks: 4, projects: 1, queue: 0 });
  assert.deepEqual(deskCounts({}), { today: null, tasks: null, projects: null, queue: null });
  const tabs = deskTabs('queue', c, { f_o: 'o1' });
  assert.deepEqual(tabs.map(t => [t.key, t.n, t.active]), [['today', 5, false], ['tasks', 4, false], ['projects', 1, false], ['queue', 0, true]]);
  assert.equal(tabs[0].href, '#today?f_o=o1');
  assert.deepEqual(deskTabs('tasks', c, {}, { tasksEnabled: false }).map(t => t.key), ['today', 'projects', 'queue'], 'بلا المهام: لا قسم «مهامي»');
});

/* R5 (مراجعة): عدّادا «مهامي» و«الطابور» بالدوال نفسها التي ترسم القسمين (حارس على المصدر الواحد) */
test('العدّادات من دوال الأقسام نفسها', async () => {
  const { readFile } = await import('node:fs/promises');
  const desk = await readFile(new URL('../js/views/desk.js', import.meta.url), 'utf8');
  const tasks = await readFile(new URL('../js/views/tasks.js', import.meta.url), 'utf8');
  const queue = await readFile(new URL('../js/views/queue.js', import.meta.url), 'utf8');
  assert.match(desk, /openTaskCount\(store, params\)/);
  assert.match(desk, /queueRows\(store, params\)\.rows\.length/);
  assert.match(tasks, /= taskLists\(store, params\);/, 'الصفحة تستعمل taskLists');
  assert.match(tasks, /openTaskCount = \(store, params = \{\}\) => \{[\s\S]*taskLists\(store, params\)/, 'والعدّاد كذلك');
  assert.match(queue, /= queueRows\(store, params\);/, 'الطابور يرسم من queueRows');
});
