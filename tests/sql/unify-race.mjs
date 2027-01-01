/* «وحّد» والتراجع عنه مع من يكتب في اللحظة نفسها، على PostgreSQL 16 محلي باتصالات حقيقية (PGlite اتصال واحد). يُشغَّل يدوياً قبل الإصدار، على عنقود مؤقت فارغ وحده:
     initdb -D <مجلد> -U postgres -A trust && pg_ctl -D <مجلد> -o "-c listen_addresses='' -k <مجلد> -c max_connections=60" start
     RACE_SOCKET=<مجلد>/.s.PGSQL.5432 RACE_SECONDS=60 node tests/sql/unify-race.mjs
   ينجح حين: لا 40P01 عند أحد، وكل رد إما نجاح أو رفض معروف، وكل صف أُكد حفظه موجود، ولا صف على السجل المخفي والتوحيد قائم. */
import net from 'node:net';
import { assert, broken120, ME, SEED } from './fixtures/unify-db.mjs';
import { cardDb, SQL119, U } from './fixtures/card-db.mjs';

/* عميل صغير لبروتوكول PostgreSQL عبر المقبس المحلي: exec لنص من عبارات، وquery بوسائط */
class Pg {
  static async open(path) { const c = new Pg(); c.buf = Buffer.alloc(0); c.jobs = []; c.s = net.connect(path); c.s.on('data', d => c.read(d)); c.s.on('error', e => { c.dead = e; c.jobs.shift()?.fail(e); });
    const b = Buffer.from('\0\x03\0\0user\0postgres\0database\0postgres\0\0', 'latin1'), h = Buffer.alloc(4); h.writeInt32BE(b.length + 4); await c.job(Buffer.concat([h, b])); return c; }
  msg(t, ...parts) { const b = Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p + '\0') : p))), h = Buffer.alloc(5); h.write(t); h.writeInt32BE(b.length + 4, 1); return Buffer.concat([h, b]); }
  job(bytes) { return new Promise((done, fail) => { this.jobs.push({ done, fail, rows: [], cols: [], err: null }); this.s.write(bytes); }); }
  async exec(sql) { await this.job(this.msg('Q', sql)); }
  async query(sql, params = []) {
    const i16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; }, i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
    const vals = (params || []).flatMap(v => { if (v == null) return [i32(-1)]; const b = Buffer.from(String(v)); return [i32(b.length), b]; });
    return { rows: await this.job(Buffer.concat([this.msg('P', '', sql, i16(0)), this.msg('B', '', '', i16(0), i16((params || []).length), ...vals, i16(0)), this.msg('D', Buffer.from('P\0')), this.msg('E', '', i32(0)), this.msg('S')])) };
  }
  read(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 5) {
      const n = this.buf.readInt32BE(1) + 1; if (this.buf.length < n) return; const t = String.fromCharCode(this.buf[0]), b = this.buf.subarray(5, n), j = this.jobs[0]; this.buf = this.buf.subarray(n);
      if (t === 'T') { j.cols = []; for (let i = 0, p = 2; i < b.readInt16BE(0); i++) { const z = b.indexOf(0, p); j.cols.push([b.toString('utf8', p, z), b.readInt32BE(z + 7)]); p = z + 19; } }
      else if (t === 'D') { const r = {}; let p = 2; for (const [k, o] of j.cols) { const len = b.readInt32BE(p); p += 4; if (len < 0) { r[k] = null; continue; } const v = b.toString('utf8', p, p + len); p += len; r[k] = [114, 3802].includes(o) ? JSON.parse(v) : [20, 21, 23].includes(o) ? Number(v) : o === 16 ? v === 't' : v; } j.rows.push(r); }
      else if (t === 'E') { const f = Object.fromEntries(b.toString().split('\0').filter(Boolean).map(x => [x[0], x.slice(1)])); j.err ||= Object.assign(new Error(f.M), { code: f.C, hint: f.H, where: f.W }); }
      else if (t === 'Z') { this.jobs.shift(); if (j.err) j.fail(j.err); else j.done(j.rows); }
    }
  }
  close() { this.s.end(); }
}
const path = process.env.RACE_SOCKET, ms = Number(process.env.RACE_SECONDS || 60) * 1000; if (!path) { console.error('RACE_SOCKET: مقبس عنقود مؤقت'); process.exit(2); }
/* UNIFY_BREAK=key_share: بلا انتظار الإشارة للتوحيد الجاري يبقى صف على المخفي */
const SQL120 = broken120({ key_share: ['SELECT i.unified_into INTO dst FROM wb_items i WHERE i.id = id_ FOR KEY SHARE;', 'SELECT i.unified_into INTO dst FROM wb_items i WHERE i.id = id_;'] });
const root = await Pg.open(path); if ((await root.query(`select to_regclass('public.wb_items') t`)).rows[0].t) { console.error('القاعدة ليست فارغة. استعمل عنقوداً جديداً'); process.exit(2); }
await root.exec(`do $$ begin create role authenticated; create role anon; create role service_role; exception when duplicate_object then null; end $$`).catch(() => {});
const T = await cardDb({ on: root }); await root.exec(SQL119); await root.exec(SQL120); await root.exec(SEED(T.day));
await root.exec(`update wb_settings set value=value; insert into wb_council_access(user_id,council_id,role) values('${ME(2)}','a2',null),('${ME(2)}','a',null) on conflict do nothing;
  insert into wb_ruya_change_orders(id,item_id,ruya_project_id,status,as_of) values('bbbbbbbb-0000-4000-8000-000000000001','old','aaaaaaaa-0000-4000-8000-000000000001','pending',now());
  insert into wb_card_reqs(id,item_id,kind,title,sort_order) values('qt','plan','text','نص',5),('qm','plan','members','أعضاء',6); alter database postgres set search_path=public,extensions`);
const token = await T.link('r2'); await T.calm(); await root.exec(`create or replace function race_calm() returns void language sql security definer as 'update wb_card_links set min_n=0, day_n=0'`);

const BUSY = /المنصة مشغولة الآن/, out = {}, kept = []; let stop = false, live = 0, seq = 0;
const note = (name, k) => { (out[name] ||= {})[k] = (out[name][k] || 0) + 1; };
/* المعروف من الرفض لكل كاتب: كلام يراه المستخدم ويعيد بعده، لا رمز قاعدة */
const KNOWN = /stale|busy|unified|تغيّر|وُحّد|تراجعت عنه|لم يعد|ليس موحّداً|item is not linked to Ruya|بلا محفظة|أحد العملين|superseded|موحّد|قرار ينتظر وصوله|مربوط بـ«رؤية»/;
async function worker(name, n, step, pause = 120) {
  const c = await Pg.open(path), as = async (sql, p = []) => { await c.exec('begin'); try { await c.query(`select set_config('request.jwt.claims',$1,true)`, [n ? JSON.stringify({ role: 'authenticated', sub: ME(n) }) : '{"role":"service_role"}']); await c.exec(`set local role ${n ? 'authenticated' : 'service_role'}`);
    const r = (await c.query(sql, p)).rows; await c.exec('commit'); return r; } catch (e) { await c.exec('rollback'); throw e; } };
  live++;
  while (!stop) { const id = `r${++seq}`; try { const r = await step(as, id, c); if (r !== false) note(name, r || 'نجح'); } catch (e) {
    if (e.code === '40P01') { note(name, '40P01'); console.error('✗ تعارض أقفال عند', name, e.where); } else if (BUSY.test(e.message)) note(name, 'مشغولة'); else if (KNOWN.test(`${e.hint} ${e.message}`)) note(name, 'رفض معروف'); else { note(name, 'خطأ'); if (out[name]['خطأ'] < 4) console.error('✗', name, e.code, e.hint, e.message, e.where); } }
    await new Promise(r => setTimeout(r, Math.random() * pause)); }
  live--; c.close();
}
const one = (r) => Object.values(r[0] || {})[0], J = JSON.stringify, call = (as, fn, ...a) => as(`select ${fn}(${a.map((_, i) => '$' + (i + 1)).join()})`, a.map(x => (x && typeof x === 'object' ? J(x) : x))).then(one);
const unify = async (as, opts) => { const p = await call(as, 'wb_unify_preview', 'old', 'plan', opts); if (p.stop.length) return 'موحّد'; const pick = Object.fromEntries([...p.ask, ...((opts.brand && p.brand?.ask) || [])].map(a => [a.key, Math.random() < .5 ? 'old' : 'plan'])); const r = await call(as, 'wb_unify_do', 'old', 'plan', opts, pick, p.seal); return r.again ? 'الرد نفسه' : 'نجح'; };
const undo = async (as) => { const s = await call(as, 'wb_unify_state'); if (!s.done.length) return false; await call(as, 'wb_unify_undo', 'old', s.done[0].run); return 'نجح'; };
const OPTS = [{}, { brand: true }, { phases: true }, { brand: true, phases: true }], any = (l) => l[Math.floor(Math.random() * l.length)], pick = () => any(['old', 'plan']);
const save = async (t, f) => { const r = await f(); kept.push([t, typeof r === 'string' ? r : r]); };
const jobs = [
  worker('وحّد', 1, (as) => unify(as, any(OPTS)), 5), worker('وحّد الزوج نفسه', 1, (as) => unify(as, any(OPTS)), 5), worker('تراجع', 1, undo, 60),
  worker('إرسال بطاقة', 0, async (as, id, c) => { await c.exec('select race_calm()'); const k = U(1e6 + seq), r = await call(as, 'wb_card_send', token, { key: k, cards: [{ id: 'plan', done: 'عمل ' + id, ask: 'طلب ' + id, entries: [{ req: 'qt', id: U(2e6 + seq), text: 'نص ' + id }] }] }); if (r.ok === false) { if (!KNOWN.test(r.code + ' ' + r.error)) throw new Error(J(r)); return 'رفض معروف'; } kept.push(['wb_card_updates', k, 'send_key'], ['wb_asks', k, 'send_key']); }),
  worker('إضافة مهمة', 2, (as, id) => save('wb_tasks', async () => { await as(`insert into wb_tasks(id,owner_id,title,link_level,link_id) values($1,$2,'مهمة','item',$3)`, [id, ME(2), pick()]); return id; })),
  worker('مهمة البراند', 2, (as, id) => save('wb_tasks', async () => { await as(`insert into wb_tasks(id,owner_id,title,link_level,link_id) values($1,$2,'مهمة','brand',$3)`, [id, ME(2), any(['bs', 'bp'])]); return id; })),
  worker('نقل مهمة', 1, async (as) => { await as(`update wb_tasks set link_id=$1 where id='kz'`, [any(['old', 'zz', 'plan'])]); }),
  worker('تعديل الرأس', 2, async (as) => { const b = (await as(`select name, goal_title from (select i.*, to_jsonb(i)->>'card_partner' goal_title from wb_items i where id='plan') x`))[0], to = 'جهة ' + seq; await call(as, 'wb_card_edit', 'plan', { partner: to }, { partner: b.goal_title }); }),
  worker('قرار مسجّل', 1, async (as) => { const r = await as(`select (wb_record_decision($1,'قرار')).id`, [pick()]); kept.push(['wb_decisions', r[0].id]); }),
  worker('قرار تغيير', 1, async (as) => { const it = pick(), r = await as(`select (wb_record_change_decision($1,'bbbbbbbb-0000-4000-8000-000000000001','approved','اعتماد')).id`, [it]); kept.push(['wb_decisions', r[0].id]); }, 400),
  worker('تسليم القرار', 1, async (as, id, c) => { await c.exec(`set session_replication_role=replica; update wb_decisions set ruya_change_order_id=null,change_verdict=null where ruya_change_order_id is not null; set session_replication_role=origin`); }, 60),
  worker('الميزانية', 1, async (as) => { await as(`update wb_item_finance set kpi_actual=$1 where item_id in ('old','plan')`, [String(seq)]); }),
  worker('خطر ومرحلة', 2, async (as, id) => { await as(`insert into wb_risks(id,item_id,title,likelihood,impact) values($1,$2,'خطر',1,1)`, [id, pick()]); kept.push(['wb_risks', id]); await as(`update wb_project_phases set progress=(progress+1)::int%100 where item_id=$1`, [pick()]); }),
  worker('مكان القديم', 1, async (as) => { await as(`update wb_items set parent_id=$1 where id='old'`, [any(['ca', 'cc'])]); }),
  worker('مهمة على مرحلة', 2, (as, id) => save('wb_tasks', async () => { await as(`insert into wb_tasks(id,owner_id,title,link_level,link_id,phase_id) select $1,$2,'مهمة','item',p.item_id,p.id from wb_project_phases p where p.id=$3`, [id, ME(2), any(['ph1', 'ph2'])]); return id; })),
  worker('اسم العمل', 2, async (as) => { await as(`update wb_items set description=$1 where id=$2`, ['وصف ' + seq, pick()]); }),
];
/* كل لحظة يُقرأ فيها: التوحيد قائم ⇒ لا صف على المخفي */
const LEFT = `select string_agg(t||' '||id,', ') from (select 'task' t, x.id from wb_tasks x where (link_level,link_id) in (('item','old')) union all select 'brandtask', x.id from wb_tasks x, wb_brands b where link_level='brand' and link_id=b.id and b.unified_into is not null union all select 'risk', id from wb_risks where item_id='old' union all select 'decision', id from wb_decisions where item_id='old' union all select 'finance', item_id from wb_item_finance where item_id='old' union all select 'link', item_id from wb_finance_links where item_id='old') l where exists (select 1 from wb_items where id='old' and unified_into is not null) or t='brandtask'`;
let looks = 0; const end = Date.now() + ms; while (Date.now() < end) { const left = one((await root.query(LEFT)).rows); assert.equal(left, null, 'صف على السجل المخفي'); looks++; await new Promise(r => setTimeout(r, 40)); }
stop = true; await Promise.all(jobs); assert.equal(one((await root.query(LEFT)).rows), null);
console.table(out);
let lost = 0; for (const [t, id, k = 'id'] of kept) if (!(await root.query(`select 1 from ${t} where ${k}::text=$1`, [id])).rows.length) { lost++; if (lost < 5) console.error('✗ ضاع', t, id); }
const bad = Object.values(out).reduce((n, r) => n + (r['40P01'] || 0) + (r['خطأ'] || 0), 0), dead = Number(one((await root.query(`select deadlocks::int from pg_stat_database where datname='postgres'`)).rows));
/* ثم يُتراجع عن القائم إن وُجد: السجل الباقي والقديم كلٌّ بمكانه */
const s = await T.call('wb_unify_state', 1); if (s.done.length) await T.call('wb_unify_undo', 1, 'old', s.done[0].run); assert.equal(await T.val(`select count(*)::int from wb_items where unified_into is not null`), 0);
console.log(`قراءات ${looks} · صفوف أُكد حفظها ${kept.length} · ضاع ${lost} · 40P01 في القاعدة ${dead} · أخطاء ${bad}`); if (lost || bad || dead) { console.log('unify-race: فشل'); process.exit(1); } console.log('unify-race: تم'); process.exit(0);
