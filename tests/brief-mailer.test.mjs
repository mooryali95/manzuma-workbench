/* اختبارات الموجز بالبريد (v6.27): الجدولة والحدود، الموجز من صفوف القاعدة،
   الرسالة، وتطابق نسخ الخادم. تشغيل: node --test tests/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { riyadh, parseRecipients, validateSettings, shouldSend, manualAllowed, nextSend, statusLine, DEFAULTS } from '../js/brief-schedule.js';
import { briefFromRows, briefIsEmpty } from '../js/brief-source.js';
import { briefEmail, briefSubject } from '../js/brief-email.js';
import { buildOrbit } from '../js/orbit-model.js';
import { buildBrief } from '../js/brief-model.js';
import { Store } from '../js/store.js';

/* الأحد 11 أكتوبر 2026، 7:00 صباحاً بتوقيت الرياض = 04:00 UTC */
const SUN7 = Date.parse('2026-10-11T04:00:00Z');
const H = 3600000, D = 24 * H;
const on = { ...DEFAULTS, enabled: true, recipients: ['a@x.sa', 'b@x.sa'], send_days: [0], send_hour: 7 };
const sent = (t, kind = 'scheduled', status = 'sent') => ({ sent_at: new Date(t).toISOString(), kind, status });

test('توقيت الرياض: اليوم والساعة بعد إضافة ثلاث ساعات', () => {
  assert.deepEqual(riyadh(SUN7), { dow: 0, hour: 7, date: '2026-10-11' });
  assert.deepEqual(riyadh(Date.parse('2026-10-10T22:30:00Z')), { dow: 0, hour: 1, date: '2026-10-11' });
});

test('المستلمون: تنظيف وإزالة التكرار وفصل غير الصالح', () => {
  const r = parseRecipients(' A@X.sa, a@x.sa\nb@y.com؛ bad،c@z.org ;x@y');
  assert.deepEqual(r.ok, ['a@x.sa', 'b@y.com', 'c@z.org']);
  assert.deepEqual(r.bad, ['bad', 'x@y']);
});

test('تحقق الإعدادات: الحدود ورسائل عربية واضحة', () => {
  assert.equal(validateSettings(on), null);
  assert.match(validateSettings({ ...on, send_days: [] }), /يوماً واحداً/);
  assert.match(validateSettings({ ...on, max_recipients: 51 }), /بين 1 و50/);
  assert.match(validateSettings({ ...on, max_recipients: 1 }), /المستلمون 2 والحد المسموح 1/);
  assert.match(validateSettings({ ...on, recipients: [] }), /قبل التشغيل/);
  assert.equal(validateSettings({ ...on, enabled: false, recipients: [] }), null);
  assert.match(validateSettings({ ...on, send_days: [0, 3] }), /اخترت يومين والحد رسالة واحدة في الأسبوع/);
  assert.equal(validateSettings({ ...on, send_days: [0, 3], max_per_week: 2 }), null);
  assert.match(validateSettings({ ...on, manual_daily_cap: 11 }), /بين 0 و10/);
});

test('الإرسال المجدول: فقط في يومه وساعته، ومرة واحدة، وضمن حد الأسبوع', () => {
  assert.deepEqual(shouldSend(on, [], SUN7), { send: true, reason: '' });
  assert.equal(shouldSend({ ...on, enabled: false }, [], SUN7).reason, 'متوقف');
  assert.equal(shouldSend(on, [], SUN7 + H).reason, 'ليس موعد الإرسال');
  assert.equal(shouldSend(on, [], SUN7 + D).reason, 'ليس موعد الإرسال');
  assert.equal(shouldSend(on, [sent(SUN7 - 10 * 60000)], SUN7).reason, 'أُرسل اليوم');
  /* المحاولة الفاشلة والإرسال اليدوي لا يمنعان المجدول */
  assert.equal(shouldSend(on, [sent(SUN7 - 60000, 'scheduled', 'failed'), sent(SUN7 - 60000, 'manual')], SUN7).send, true);
  /* حد الأسبوع: يومان مختاران وحد 1 */
  const two = { ...on, send_days: [0, 3], max_per_week: 1 };
  const wed = SUN7 + 3 * D;
  assert.equal(shouldSend(two, [sent(SUN7)], wed).reason, 'بلغ حد الأسبوع');
  assert.equal(shouldSend({ ...two, max_per_week: 2 }, [sent(SUN7)], wed).send, true);
  /* الأسبوع التالي في الموعد نفسه مسموح */
  assert.equal(shouldSend(on, [sent(SUN7)], SUN7 + 7 * D).send, true);
});

test('الإرسال اليدوي محدود في اليوم', () => {
  const log = [sent(SUN7 - H, 'test'), sent(SUN7 - 2 * H, 'manual'), sent(SUN7 - 2 * D, 'manual'), sent(SUN7 - H, 'test', 'failed')];
  assert.deepEqual(manualAllowed({ ...on, manual_daily_cap: 3 }, log, SUN7), { ok: true, used: 2, cap: 3 });
  assert.equal(manualAllowed({ ...on, manual_daily_cap: 2 }, log, SUN7).ok, false);
  assert.equal(manualAllowed({ ...on, manual_daily_cap: 0 }, [], SUN7).ok, false);
});

test('الموعد القادم ووصف الحالة', () => {
  assert.equal(nextSend({ ...on, enabled: false }, SUN7), null);
  assert.equal(nextSend(on, SUN7 - H), SUN7);
  assert.equal(nextSend(on, SUN7), SUN7 + 7 * D);
  assert.equal(nextSend({ ...on, send_days: [0, 3] }, SUN7 + H), SUN7 + 3 * D);
  assert.equal(statusLine({ ...on, enabled: false }), 'متوقف. لن يُرسل شيء حتى تشغّله.');
  assert.equal(statusLine(on, SUN7 - H), 'مفعّل. الإرسال القادم الأحد 7:00 صباحاً إلى مستلمَين.');
  assert.match(statusLine({ ...on, send_hour: 19, recipients: ['a@x.sa'] }, SUN7), /الأحد 7:00 مساءً إلى مستلم واحد/);
});

/* بيانات صغيرة تغطي حالات حصر المجلس كلها */
const NOW = Date.parse('2026-10-11T12:00:00Z');
const ago = (d) => new Date(NOW - d * D).toISOString();
const dayStr = (d) => new Date(NOW + d * D).toISOString().slice(0, 10);
const rows = {
  councils: [
    { id: 'council_manzuma', name_ar: 'منظومة', sort_order: 1 },
    { id: 'c_a', name_ar: 'مهر', sort_order: 2 },
    { id: 'c_b', name_ar: 'التقنية', sort_order: 3 },
    { id: 'c_off', name_ar: 'موقوف', sort_order: 4, is_active: false }
  ],
  portfolios: [{ id: 'p1', name_ar: 'الولاء', council_id: 'c_a' }, { id: 'p2', name_ar: 'المنصات', council_id: 'c_b' }],
  concepts: [
    { id: 'k1', name: 'برنامج', portfolio_id: 'p1' },
    { id: 'k2', name: 'بنية', council_id: 'c_b' },
    { id: 'k3', name: 'ملغى', portfolio_id: 'p1', is_active: false }
  ],
  items: [
    { id: 'i1', name: 'منصة الولاء', entity_type: 'مبادرة', parent_id: 'k1', orbit_stage_at: ago(2) },
    { id: 'i2', name: 'بوابة الموردين', entity_type: 'مشروع', parent_id: 'k2', orbit_stage_at: ago(40), orbit_decision: 'اعتماد الميزانية', orbit_decision_at: ago(5) },
    { id: 'i3', name: 'بلا مفهوم', entity_type: 'منتج', parent_id: null, orbit_stage_at: ago(1) },
    { id: 'i4', name: 'محوّل', entity_type: 'مبادرة', parent_id: 'k2', portfolio_override_id: 'p1', orbit_stage_at: ago(3) },
    { id: 'i5', name: 'محذوف', entity_type: 'مبادرة', parent_id: 'k1', is_active: false }
  ],
  project_phases: [],
  decisions: [
    { id: 'd1', item_id: 'i1', council_id: 'c_a', outcome: 'اعتماد المرحلة', decided_at: ago(2), action: 'خطة التنفيذ', action_owner: 'سارة', action_due: dayStr(-1) },
    { id: 'd2', item_id: 'i2', council_id: 'c_b', outcome: 'متابعة', decided_at: ago(3), action: 'عرض', action_due: dayStr(2) },
    { id: 'd3', item_id: 'i5', outcome: 'لعنصر محذوف', decided_at: ago(1) }
  ],
  orbit_stages: []
};

/* المرجع: Store الحقيقي بنفس البيانات */
function viaStore(scope) {
  const st = new Store({});
  const by = (t) => rows.items.filter(i => i.is_active !== false && i.entity_type === t);
  st.full = { portfolios: rows.portfolios, concepts: rows.concepts.filter(c => c.is_active !== false), project_phases: [],
    products: by('منتج'), initiatives: by('مبادرة'), projects: by('مشروع'), decisions: rows.decisions };
  let councils = rows.councils.filter(c => c.is_active !== false);
  if (scope?.length) councils = councils.filter(c => scope.includes(c.id));
  const store = { councils, planSignals: null, scopeFor: (cid) => st.scopeFor(cid) };
  const level = councils.length === 1 ? { type: 'council', councilId: councils[0].id } : { type: 'all' };
  return buildBrief({ m: buildOrbit(store, level, NOW), decisions: rows.decisions, now: NOW, title: 'x' });
}
const strip = (b) => ({ ...b, title: 'x' });

test('الموجز من صفوف القاعدة يطابق ما يبنيه التطبيق (كل المجالس، مجلس، مجلسان)', () => {
  for (const scope of [[], ['c_a'], ['c_b'], ['c_a', 'council_manzuma']]) {
    assert.deepEqual(strip(briefFromRows(rows, { scope, now: NOW })), strip(viaStore(scope)), 'scope ' + scope);
  }
});

test('الموجز من الصفوف: العنوان والحصر والفراغ', () => {
  const all = briefFromRows(rows, { now: NOW });
  assert.equal(all.title, 'كل المجالس');
  assert.deepEqual(all.decided.map(d => d.id).sort(), ['d1', 'd2']);
  assert.equal(all.counts.waiting, 1);
  assert.equal(briefFromRows(rows, { scope: ['c_a'], now: NOW }).title, 'مهر');
  assert.equal(briefFromRows(rows, { scope: ['c_a', 'c_b'], now: NOW }).title, 'مهر، التقنية');
  const a = briefFromRows(rows, { scope: ['c_a'], now: NOW });
  assert.deepEqual(a.decided.map(d => d.id), ['d1']);
  assert.equal(briefIsEmpty(a), false);
  assert.equal(briefIsEmpty(briefFromRows({ ...rows, decisions: [], items: [] }, { now: NOW })), true);
});

test('رسالة البريد: عنوان يلخص، HTML آمن من الحقن، ونص بديل ورابط', () => {
  const b = briefFromRows(rows, { now: NOW });
  assert.equal(briefSubject(b), 'الموجز الأسبوعي: كل المجالس · 1 متأخر');
  const mail = briefEmail(b, { appUrl: 'https://app.example', prefix: 'موجز المجالس' });
  assert.match(mail.subject, /^موجز المجالس: /);
  assert.match(mail.html, /dir="rtl"/);
  assert.match(mail.html, /خطة التنفيذ/);
  assert.match(mail.html, /href="https:\/\/app.example"/);
  assert.match(mail.text, /افتح المنصة: https:\/\/app.example$/);
  const evil = briefFromRows({ ...rows, decisions: [{ ...rows.decisions[0], outcome: '<img src=x onerror=alert(1)>' }] }, { now: NOW });
  const h = briefEmail(evil).html;
  assert.doesNotMatch(h, /<img/);
  assert.match(h, /&lt;img src=x/);
  assert.doesNotMatch(briefEmail(b).html, /افتح المنصة<\/a>/);
});

test('نسخ دالة الخادم مطابقة لملفات التطبيق', () => {
  for (const f of ['orbit-config', 'orbit-model', 'decisions-model', 'brief-model', 'brief-source', 'brief-schedule', 'brief-email', 'lifecycle-model']) {
    const a = readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8');
    const b = readFileSync(new URL(`../supabase/functions/_shared/${f}.js`, import.meta.url), 'utf8');
    assert.equal(a, b, `${f}.js: انسخه إلى supabase/functions/_shared/`);
  }
});

test('الحدود في القاعدة تطابق حدود التطبيق', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v6_27_brief_mailer.sql', import.meta.url), 'utf8');
  assert.match(sql, /max_recipients BETWEEN 1 AND 50/);
  assert.match(sql, /max_per_week BETWEEN 1 AND 7/);
  assert.match(sql, /manual_daily_cap BETWEEN 0 AND 10/);
  assert.match(sql, /DEFAULT 15 CHECK/);
});
