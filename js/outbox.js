/**
 * outbox.js
 * «الكتابة دون اتصال»: تخزين طابور التعديلات في IndexedDB، ومشغّل الإعادة بالترتيب.
 *
 * • قاعدة 'manzuma-outbox'، مخزن 'q' بمفتاح id وفهرس seq. بلا IndexedDB (وضع خاص مثلاً) يعمل الطابور
 *   في الذاكرة مع تنبيه أنه لا يبقى بعد إعادة التحميل (volatile).
 * • التبويبات: seq يُخصَّص داخل معاملة كتابة واحدة (max+1)، وBroadcastChannel ينبّه التبويبات الأخرى،
 *   والإعادة لتبويب واحد عبر navigator.locks (أو عقد إيجار في localStorage حين لا أقفال).
 * • المشغّل (runReplay) يأخذ remote والطابور حقناً، فيُختبر في node بطابور في الذاكرة.
 */

import { bySeq, same, coalesce, detectConflict, classifyError, errorText, goneText, nextDelay, isBlocked, block, FK_FIELDS } from './outbox-model.js';
const J = (x) => JSON.stringify(x ?? null);

const DB = 'manzuma-outbox', STORE = 'q';
const CHANNEL = 'mw-outbox', LOCK = 'mw-outbox-replay', LEASE = 'mw-outbox-lease';
const TAB = Math.random().toString(36).slice(2, 10);

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('seq', 'seq'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const done = (t) => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });

export class Outbox extends EventTarget {
  constructor({ memory = false } = {}) {
    super();
    this.memory = memory;
    this.volatile = memory;
    this.items = [];        /* مرآة متزامنة لكل المدخلات (كل المستخدمين) */
    this.userId = null;
    this.db = null;
    this.bc = null;
  }

  async open(userId) {
    if (!userId) throw new Error('outbox: userId مطلوب');
    this.userId = userId;
    if (!this.memory) {
      try { this.db = await idbOpen(); }
      catch { this.memory = true; this.volatile = true; }
    }
    await this.refresh();
    /* جهاز مشترك: ما في الطابور لمستخدم آخر (أو بلا مستخدم) يُحذف ولا يُعرض ولا يُعاد */
    for (const e of this.items.filter(x => x.userId !== userId)) await this.delete(e.id, false);
    /* ما توقف لانتهاء الجلسة يعود «بانتظار» بعد الدخول من جديد.
       أما «قيد الإرسال» فلا يُمس هنا: قد يرسله تبويب آخر الآن؛ يُستعاد داخل قفل الإعادة (runReplay) */
    for (const e of this.items.filter(x => x.status === 'auth')) await this.put({ ...e, status: 'pending' }, false);
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.bc = new BroadcastChannel(CHANNEL);
        this.bc.unref?.();   /* node (الاختبارات): لا يُبقي العملية حية */
        this.bc.onmessage = async (m) => {
          await this.refresh();
          this.dispatchEvent(new CustomEvent('change', { detail: { remote: true } }));
          if (m.data?.type) this.dispatchEvent(new CustomEvent('remote-' + m.data.type, { detail: m.data }));
        };
      }
    } catch { this.bc = null; }
    this._emit();
    return this;
  }

  _emit(type = 'changed', extra = {}) {
    this.dispatchEvent(new CustomEvent('change', { detail: { type } }));
    try { this.bc?.postMessage({ type, tab: TAB, ...extra }); } catch { /* لا شيء */ }
  }
  broadcast(type, extra = {}) { try { this.bc?.postMessage({ type, tab: TAB, ...extra }); } catch { /* لا شيء */ } }

  async refresh() {
    if (this.memory || !this.db) { this.items.sort(bySeq); return this.items; }
    try {
      const t = this.db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).getAll();
      await done(t);
      this.items = (req.result || []).sort(bySeq);
    } catch (e) { console.warn('outbox read failed:', e?.message || e); }
    return this.items;
  }

  /* مدخلات المستخدم الحالي بالترتيب (ما لغيره مخفي ولا يُعاد) */
  list() { return this.items.filter(e => this.userId != null && e.userId === this.userId).sort(bySeq); }
  get(id) { return this.items.find(e => e.id === id) || null; }
  count() { return this.list().length; }
  get active() { return this.list().filter(e => e.status === 'pending' || e.status === 'inflight'); }

  /* إضافة مع الدمج؛ القراءة والدمج وseq (أكبر seq + 1) كلها داخل معاملة كتابة واحدة،
     فلا يكتب تبويب فوق دمج تبويب آخر بحمولة قديمة */
  async enqueue(entry) {
    if (!entry?.userId || entry.userId !== this.userId) throw new Error('outbox: مدخل بلا مستخدم أو لمستخدم آخر');
    let ops;
    if (this.memory || !this.db) {
      ops = coalesce(this.list(), entry);
      const drop = new Set(ops.drop), put = new Map(ops.put.map(e => [e.id, e]));
      this.items = this.items.filter(e => !drop.has(e.id)).map(e => put.get(e.id) || e);
      if (ops.add) this.items.push({ ...ops.add, seq: Math.max(0, ...this.items.map(e => e.seq || 0)) + 1 });
      this.items.sort(bySeq);
    } else {
      const t = this.db.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      const all = s.getAll();
      all.onsuccess = () => {
        const rows = all.result || [];
        ops = coalesce(rows.filter(e => e.userId === this.userId).sort(bySeq), entry);
        for (const id of ops.drop) s.delete(id);
        for (const e of ops.put) s.put(e);
        if (ops.add) s.put({ ...ops.add, seq: Math.max(0, ...rows.map(e => e.seq || 0)) + 1 });
      };
      await done(t);
      await this.refresh();
    }
    this._emit();
    return ops;
  }

  async put(entry, emit = true) {
    if (this.memory || !this.db) {
      const i = this.items.findIndex(e => e.id === entry.id);
      if (i > -1) this.items[i] = entry; else this.items.push(entry);
    } else {
      const t = this.db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(entry);
      await done(t);
      const i = this.items.findIndex(e => e.id === entry.id);
      if (i > -1) this.items[i] = entry; else this.items.push(entry);
    }
    this.items.sort(bySeq);
    if (emit) this._emit();
  }
  async delete(id, emit = true) {
    if (!this.memory && this.db) {
      const t = this.db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).delete(id);
      await done(t);
    }
    this.items = this.items.filter(e => e.id !== id);
    if (emit) this._emit();
  }
  /* الخروج: يُفرَّغ الطابور كله (كل المستخدمين) — لا تبقى حمولات على الجهاز */
  async clearAll() {
    if (!this.memory && this.db) {
      const t = this.db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).clear();
      await done(t);
    }
    this.items = [];
    this._emit();
  }
}

/* ─── قفل الإعادة: تبويب واحد يعيد في كل لحظة ─── */
export async function withReplayLock(fn) {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => (lock ? fn() : null));
  }
  if (typeof localStorage === 'undefined') return fn();
  try {
    const cur = JSON.parse(localStorage.getItem(LEASE) || 'null');
    if (cur && cur.tab !== TAB && cur.until > Date.now()) return null;
  } catch { /* عقد تالف: نأخذه */ }
  const renew = () => { try { localStorage.setItem(LEASE, JSON.stringify({ tab: TAB, until: Date.now() + 10000 })); } catch { /* لا شيء */ } };
  renew();
  const t = setInterval(renew, 5000);
  try { return await fn(); }
  finally { clearInterval(t); try { localStorage.removeItem(LEASE); } catch { /* لا شيء */ } }
}

/* ─── تنفيذ مدخل واحد على الخادم ─── */
export async function applyEntry(remote, e) {
  const p = e.payload || {};
  switch (e.op) {
    case 'create': return { ok: true, row: await remote.create(e.table, p) };
    case 'update': {
      if (e.base && remote.fetchRow) {
        const server = await remote.fetchRow(e.table, e.key);
        if (!server) return { failed: goneText(e.table) };
        const diffs = detectConflict(e, server);
        if (diffs && diffs.length) return { conflict: { server, diffs } };
      }
      const row = await remote.update(e.table, e.key, p);
      if (row == null && remote.fetchRow) return { failed: goneText(e.table) };
      return { ok: true, row };
    }
    case 'remove': {
      /* لا يُحذف ما عدّله غيرك بعد آخر نسخة رأيتها دون سؤال */
      if (e.base && remote.fetchRow) {
        const server = await remote.fetchRow(e.table, e.key);
        if (!server) return { ok: true };
        if (e.base.updated_at != null && server.updated_at != null && server.updated_at !== e.base.updated_at) {
          return { conflict: { server, remove: true, diffs: [{ field: 'updated_at', mine: 'حذف', base: e.base.updated_at, theirs: server.updated_at }] } };
        }
      }
      await remote.remove(e.table, e.key); return { ok: true };
    }
    case 'upsert': {   /* v6.70: المالية — صف واحد لكل عمل بالمفتاح item_id */
      if (e.base && remote.fetchFinance) {
        const server = await remote.fetchFinance(e.key);
        const diffs = server ? detectConflict(e, server) : null;
        if (diffs && diffs.length) return { conflict: { server, diffs } };
      }
      return { ok: true, row: await remote.saveFinance(e.key, p) };
    }
    case 'reorder': await remote.upsertOrder(e.table, p.rows || []); return { ok: true };
    case 'member_add': await remote.addMember(p.formation_id, p.individual_id, p.sort_order); return { ok: true };
    case 'member_remove': await remote.removeMember(p.formation_id, p.individual_id); return { ok: true };
    case 'fent_add': await remote.addFormationEntity(p.formation_id, p.entity_id, p.sort_order); return { ok: true };
    case 'fent_remove': await remote.removeFormationEntity(p.formation_id, p.entity_id); return { ok: true };
    case 'decision': {
      /* القرار لا يحمل معرّفنا إلى الخادم، فإعادته قد تكرره. إن احتمل أنه وصل (محاولة سابقة أو انقطع وهو قيد الإرسال)
         نبحث عنه أولاً؛ وبلا وسيلة بحث لا نعيده تلقائياً */
      if ((e.attempts || 0) > 0 || e.uncertain) {
        if (!remote.findDecision) return { failed: 'تحقق قبل الإعادة: ربما سُجّل القرار على الخادم' };
        const found = await remote.findDecision(p.itemId, p.input?.outcome, new Date(e.ts - 60000).toISOString());
        if (found) return { ok: true, row: found };
      }
      return { ok: true, row: await remote.recordDecision(p.tb, p.itemId, p.input) };
    }
    case 'snap_capture': {   /* v6.90 (م6): يُنفَّذ في الخادم بالحالة وقت التنفيذ؛ client_ref يمنع التكرار عند الإعادة */
      if (!remote.captureSnapshotQueued) return { failed: 'الالتقاط المؤجّل غير مدعوم' };
      return { ok: true, row: await remote.captureSnapshotQueued(p.scopeType, p.scopeId, p.name, p.note ?? null, p.requested_at, p.client_ref) };
    }
    default: return { failed: 'عملية غير معروفة: ' + e.op };
  }
}

/* 23505 عند الإنشاء يعني عادةً أن سجلنا وصل من قبل. إلا الخط الافتراضي (واحد لكل محفظة، uq_wb_concepts_default_line): قد يكون غيرنا
   أنشأه، فمعرّفنا لا وجود له. عندها يُستعمل خطه، وما في الطابور من إشارات إلى معرّفنا يُحوَّل إليه */
async function onDuplicate(outbox, remote, e) {
  if (e.op !== 'create' || e.table !== 'concepts' || !e.payload?.is_default_line || !remote.fetchRow || await remote.fetchRow('concepts', e.key)) return { ok: true };
  const line = await remote.findDefaultLine?.(e.payload.portfolio_id);
  if (!line) return { failed: 'أنشأ غيرك خط المحفظة العام، وتعذّرت قراءته، فالأعمال المنقولة إليه تنتظر. أعد المحاولة، أو تجاهل هذا التعديل وأعد النقل' };
  /* خط في المحذوفات أو مؤرشف يبقى محجوزاً بالفهرس الفريد، والإلحاق به يُخفي العمل: يُستعاد أولاً */
  if (line.deleted_at || line.is_active === false || line.archived_at || line.status === 'archived') {
    await remote.update('concepts', line.id, { is_active: true, ...(line.deleted_at ? { deleted_at: null, deleted_by: null, deleted_batch: null } : {}),
      ...(line.archived_at || line.status === 'archived' ? { status: 'active', archived_at: null, archived_by: null, archived_batch: null } : {}) });
  }
  const swap = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, FK_FIELDS.includes(k) && String(v) === e.key ? line.id : v]));
  for (const x of outbox.list()) {
    const y = { ...x, payload: swap(x.payload), base: x.base && { ...x.base, fields: swap(x.base.fields) } };
    if (x.id !== e.id && !same(x, y)) await outbox.put(y, false);
  }
  return { ok: true, row: line };
}

/* ─── المشغّل: تمريرة واحدة بالترتيب ───
   يعيد { applied, conflicts, failed, network, auth, nextAt }.
   المفتاح الفاشل يحجب ما بعده على المفتاح نفسه وما يعتمد عليه (FK)، والباقي يستمر.
   خطأ الشبكة يوقف التمريرة كلها. */
export async function runReplay({ outbox, remote, userId = null, refreshAuth = null, online = () => true, now = () => Date.now(), onApplied = null, force = false }) {
  const res = { applied: 0, conflicts: [], failed: 0, network: false, auth: false, nextAt: 0 };
  const blocked = new Set();
  /* داخل القفل: لا يرسل تبويب آخر الآن، فما بقي «قيد الإرسال» من جلسة انقطعت يعود «بانتظار»
     مع وسم «غير مؤكد» (ربما وصل الخادم) */
  for (const e of outbox.list().filter(x => x.status === 'inflight')) await outbox.put({ ...e, status: 'pending', uncertain: true }, false);
  const queue = outbox.list().slice().sort(bySeq);
  for (const e0 of queue) {
    const e = outbox.get(e0.id);
    if (!e) continue;
    if (!userId || e.userId !== userId) continue;
    if (e.status !== 'pending' && e.status !== 'inflight') { block(e, blocked); continue; }
    if (isBlocked(e, blocked)) { block(e, blocked); continue; }
    /* المؤجَّل (تراجع أُسّي) يوقف التمريرة: الترتيب صارم. force (عودة الاتصال، طلب المستخدم) يتجاوز التأجيل */
    if (!force && e.nextAt && e.nextAt > now()) { res.nextAt = e.nextAt; break; }
    await outbox.put({ ...e, status: 'inflight' }, false);
    let r;
    try {
      try { r = await applyEntry(remote, e); }
      catch (err) { if (classifyError(err, e.op, online()) !== 'applied') throw err; r = await onDuplicate(outbox, remote, e); }
    } catch (err) {
      const cls = classifyError(err, e.op, online());
      if (cls === 'network') {
        const attempts = (e.attempts || 0) + 1;
        const at = now() + nextDelay(attempts - 1);
        await outbox.put({ ...e, status: 'pending', attempts, nextAt: at, lastError: errorText(err, e.table) });
        res.network = true; res.nextAt = at;
        break;
      } else if (cls === 'auth') {
        let ok = false;
        if (refreshAuth) { try { ok = !!(await refreshAuth()); } catch { ok = false; } }
        if (ok) {
          try { r = await applyEntry(remote, e); }
          catch (err2) { r = { failed: errorText(err2, e.table), auth: classifyError(err2, e.op) === 'auth' }; }
        } else {
          await outbox.put({ ...e, status: 'auth', lastError: 'انتهت الجلسة؛ سجّل الدخول ليُرسَل' });
          res.auth = true;
          break;
        }
      } else {
        r = { failed: errorText(err, e.table) };
      }
    }
    if (r?.ok) {
      /* v6.69 (T4): سجل التغييرات المرافق لكتابة طوبرت دون اتصال يُكتب بعد وصولها */
      const sent = new Set();
      for (const a of e.audits || []) { sent.add(J(a)); try { await remote.logAudit?.(a); } catch { /* السجل لا يوقف الإعادة */ } }
      /* دُمج تعديل جديد في المدخل أثناء إرساله (تبويب أو معاملة أخرى): يبقى الفرق مدخلاً «بانتظار» */
      await outbox.refresh();
      const cur = outbox.get(e.id);
      const diff = cur && (e.op === 'create' || e.op === 'update')
        ? Object.keys(cur.payload || {}).filter(k => !same(cur.payload[k], (e.payload || {})[k])) : [];
      if (diff.length) {
        await outbox.put({ ...cur, op: 'update', status: 'pending', attempts: 0, nextAt: 0, audits: (cur.audits || []).filter(a => !sent.has(J(a))),
          payload: Object.fromEntries(diff.map(k => [k, cur.payload[k]])),
          base: { updated_at: r.row?.updated_at ?? null, fields: Object.fromEntries(diff.map(k => [k, r.row && k in r.row ? r.row[k] ?? null : (e.payload || {})[k] ?? null])) } });
        res.applied++;
        onApplied?.(e, r.row);
        continue;
      }
      await outbox.delete(e.id);
      res.applied++;
      onApplied?.(e, r.row);
    } else if (r?.conflict) {
      const c = { ...e, status: 'conflict', conflict: r.conflict, lastError: null };
      await outbox.put(c);
      res.conflicts.push(c);
      block(e, blocked);
    } else {
      await outbox.put({ ...e, status: r?.auth ? 'auth' : 'failed', lastError: r?.failed || 'فشل' });
      res.failed++;
      block(e, blocked);
    }
  }
  return res;
}
