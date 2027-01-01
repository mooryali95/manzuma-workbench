/* قاعدة فحص البطاقات (PGlite): ترحيلات الريبو حتى v6_118، وقيود أشد كما في القاعدة الحية. لا تُشغَّل على المنصة.
   يستعملها tests/sql/card-answers.mjs وcard-gates.mjs. أسماء مخترعة وحدها. */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const ROOT = new URL('../../../', import.meta.url);
const require = createRequire(process.env.PGLITE_ROOT ? process.env.PGLITE_ROOT + '/package.json' : import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { btree_gist } = require('@electric-sql/pglite/contrib/btree_gist');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');

/* الخطأ في سطر، لا مصدر المكتبة كله */
process.on('uncaughtException', (e) => { console.error('✗', e.code || '', String(e.message).slice(0, 1200), e.where ? String(e.where).slice(0, 500) : '', String(e.stack).split('\n').filter(l => /tests\/sql\//.test(l)).slice(0, 4).join('\n')); process.exit(1); });

export const text = (p) => readFile(new URL(p, ROOT), 'utf8');
export const ok = (m) => console.log('✓ ' + m);
export const U = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const no = (p, re) => assert.rejects(p, (e) => re.test(`${e.code} ${e.hint || ''} ${e.message}`) || (console.error('رفض آخر:', e.code, e.hint, e.message), false));
export const SQL119 = await text('supabase/migrations/v6_119_card_answers.sql');
/* CARD_BREAK=اسم كسر: يفسد سطراً من الترحيل قصداً، ولا بد أن يفشل به الفحص. وCARD_BREAK=list يسرد الأسماء */
export function broken(breaks) {
  const k = process.env.CARD_BREAK; if (!k) return SQL119;
  if (k === 'list') { console.log(Object.keys(breaks).join(' ')); process.exit(0); }
  const [a, b] = breaks[k]; if (SQL119.split(a).length !== 2) { console.error('الكسر لا يجد سطره مرة واحدة'); process.exit(2); }
  return SQL119.replace(a, () => b);
}
export const VERIFY = await text('docs/sql/v6_119_verify.sql');
export const ROLLBACK = await text('docs/sql/v6_119_rollback.sql');

/* load: نسخة من قاعدة بُنيت من قبل (dump)، فلا يُعاد البناء لكل سيناريو. وon: اتصال بقاعدة PostgreSQL أخرى (unify-race.mjs) */
export async function cardDb({ load = null, on = null } = {}) {
  const db = on || new PGlite({ extensions: { btree_gist, pgcrypto }, ...(load ? { loadDataDir: load } : {}) });
  if (load) await db.exec('set search_path=public,extensions;'); else {
  await db.exec(await text('tests/sql/fixtures/activity-base.sql'));
  await db.exec('alter database postgres set search_path=public,extensions; set search_path=public,extensions;');
  await db.exec('alter table wb_individuals add column sector text, add column notes text;');
  await db.exec(`do $$ declare t text; begin foreach t in array array['wb_portfolios','wb_items','wb_project_phases','wb_formations','wb_formation_members','wb_formation_entities','wb_individuals','wb_entities'] loop
    execute format('alter table %I enable row level security',t);
    execute format('create policy %I on %I for select to authenticated using((select wb_can_read()))',t||'_read',t);
    execute format('create policy %I on %I for all to authenticated using((select wb_can_write())) with check((select wb_can_write()))',t||'_write',t); end loop; end $$;`);
  const LAST = 'v6_118_plan_cards.sql', order = new Intl.Collator('en', { numeric: true }).compare;
  for (const f of (await readdir(new URL('supabase/migrations', ROOT))).filter(f => f.endsWith('.sql') && order(f, LAST) < 0).sort(order)) {
    if (f === 'v6_115_people_sharing.sql') await db.exec(await text('tests/sql/fixtures/people-seed.sql'));
    try { await db.exec(await text('supabase/migrations/' + f)); } catch { try { await db.exec('ROLLBACK'); } catch { /* */ } }
  }
  /* الجداول الحية أشد من بديلاتها هنا */
  await db.exec(`alter table wb_portfolios add column key text; update wb_portfolios set key=id; alter table wb_portfolios alter key set not null, alter name_ar set not null, add unique(key);
    alter table wb_individuals alter name_ar set not null; alter table wb_project_phases alter item_id set not null, alter progress set not null, add constraint live_dates check(start_date<=end_date);
    alter table wb_items alter sort_order set not null;`);
  await db.exec(await text('supabase/migrations/' + LAST));
  }

  const q = async (s, p) => (await db.query(s, p)).rows;
  const val = async (s, p) => Object.values((await q(s, p))[0] || {})[0];
  /* تنفيذ بهوية مستخدم n (0 = الخادم) */
  const who = (n) => db.query(`select set_config('request.jwt.claims',$1,false)`, [n === null ? '' : n ? JSON.stringify({ role: 'authenticated', sub: `00000000-0000-0000-0000-00000000000${n}` }) : '{"role":"service_role"}']);
  async function as(n, s, p = []) {
    await who(n); await db.exec(`set role ${n ? 'authenticated' : 'service_role'}`);
    try { return Object.values((await db.query(s, p)).rows[0] || {})[0]; } finally { await db.exec('reset role'); await who(null); }
  }
  const verify = async (m = '') => { const r = (await q(VERIFY))[0]; assert.deepEqual(Object.entries(r).filter(([, v]) => v !== true), [], 'التحقق ' + m); return r; };
  const today = await val(`select (now() at time zone 'Asia/Riyadh')::date::text`);
  const day = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  let key = 500000;
  const call = (fn, n, ...a) => as(n, `select ${fn}(${a.map((_, i) => '$' + (i + 1)).join()})`, a.map(x => x && typeof x === 'object' ? JSON.stringify(x) : x));
  const api = {
    db, dump: () => db.dumpDataDir('none'), q, val, as, verify, today, day, call,
    nextKey: () => U(key++),
    calm: () => db.exec('update wb_card_links set min_n=0, day_n=0'),
    link: async (p) => (await as(1, `select wb_card_link('new',$1,current_date+30)`, [p])).token,
    send: async (token, cards, k = U(key++)) => { await api.calm(); return as(0, 'select wb_card_send($1,$2)', [token, JSON.stringify({ key: k, cards: [].concat(cards) })]); },
    open: async (token) => { await api.calm(); return as(0, 'select wb_card_open($1)', [token]); },
    office: (item, person, card, n = 2, k = U(key++)) => call('wb_card_office_send', n, item, person, k, card),
    decide: (rows, reason = null, n = 2) => call('wb_card_decide', n, rows, reason),
    edit: (item, patch, seen, n = 2) => call('wb_card_edit', n, item, patch, seen),
    undo: (u, n = 2) => call('wb_card_undo', n, u),
    dates: (req, seen, pick, why = null, n = 2) => call('wb_card_dates', n, req, seen, pick, why),
    days: (req) => q(`select id, value_on::text "on", value_text "text" from wb_card_entries where req_id=$1 and state='proposed'`, [req]),
    entry: async (id) => (await q(`select state, name, title, org, stage, value_on::text "on", value_text "text", time_text "time", choice, offer_seen::text offer, ok_at is not null ok, reason from wb_card_entries where id=$1`, [id]))[0],
    gate: async (id) => (await q(`select start_date::text s, end_date::text e, status from wb_project_phases where id=$1`, [id]))[0],
  };
  /* ما تراه شاشة المكتب من السطر، بلا الفارغ */
  api.seen = async (id) => { const e = await api.entry(id); return Object.fromEntries(['name', 'on', 'text', 'time', 'choice', 'org'].filter(k => e[k] !== null).map(k => [k, e[k]])); };
  api.rowsOf = async (...ids) => Promise.all(ids.map(async (entry) => ({ entry, seen: await api.seen(entry) })));
  return api;
}
