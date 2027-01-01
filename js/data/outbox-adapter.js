/**
 * outbox-adapter.js
 * «الكتابة دون اتصال»: غلاف حول المحوّل الحقيقي (remote).
 *  • القراءة تمر كما هي.
 *  • الكتابة القابلة للطابور: متصلٌ والطابور فارغ ← مباشرة؛ وإلا (أو عند خطأ شبكة) تُحفظ في الطابور
 *    ويُعاد سجل اصطناعي يطبّقه المتجر تفاؤلياً.
 *  • الأفعال الحساسة (الحذف النهائي، الدمج، الصلاحيات، الإعدادات…) تُرفض دون اتصال (OFFLINE_SENSITIVE).
 *  • replay() يعيد الطابور بالترتيب تحت قفل التبويب الواحد.
 */

import { fixCouncilName } from '../terms.js';   /* اسم المجلس للعرض */
import { makeEntry, entryId, baseOf, classifyError, defaultsFor, applyToState, DIRECT_TABLES, SENSITIVE_METHODS, offlineError, guardFinance, guardLinkedAmounts } from '../outbox-model.js';
import { Outbox, runReplay, withReplayLock } from '../outbox.js';
import { own } from '../own-action.js';

const nav = () => (typeof navigator !== 'undefined' ? navigator : { onLine: true });

const READ_CALLS = { cardCall: ['links_state', 'ties', 'removed'], unifyCall: ['state', 'preview'] };
/* كل ما لم يُعرَّف في المحوّل يُمرَّر إلى remote؛ والحساس منه يُرفض دون اتصال */
const face = (self) => new Proxy(self, {
  get: (t, p) => {
    if (p in t) { const own = Reflect.get(t, p); return typeof own === 'function' ? own.bind(t) : own; }
    const v = t.remote?.[p];
    if (typeof v !== 'function') return v;
    const reads = READ_CALLS[p];   /* أسماء داخل الدالة تقرأ ولا تكتب */
    if (reads) return (fn, args) => (reads.includes(fn) ? t._read(() => v.call(t.remote, fn, args)) : t._sensitive(SENSITIVE_METHODS[p], () => v.call(t.remote, fn, args)));
    const kind = SENSITIVE_METHODS[p];
    if (kind) return (...a) => t._sensitive(kind, () => v.apply(t.remote, a));
    return v.bind(t.remote);
  },
  has: (t, p) => p in t || (t.remote != null && p in t.remote)
});
/* لا يتبع عملية بعينها: الإعادة ترسل كتابات غيرها، والأحداث على الكائن الأصلي */
const SHARED = new Set(['schedule', 'replay', 'dispatchEvent', 'addEventListener', 'removeEventListener']);

export class OutboxAdapter extends EventTarget {
  constructor(remote, outbox = new Outbox({ memory: true }), { userId = null, refreshAuth = null } = {}) {
    super();
    this.remote = remote;
    this.outbox = outbox;
    this.userId = userId;
    this.refreshAuth = refreshAuth;
    this.netDown = false;
    this.store = null;
    this._timer = null;
    this._running = null;
    this._again = false;   /* طلب إعادة وصل أثناء تمريرة جارية */
    this.isOutbox = true;
    return face(this);
  }
  /* «سجل المنصة»: المحوّل نفسه لعملية واحدة: كتاباته المباشرة تحمل معرّفها (one-op.js)، والطابور وإعادته وأحداثه مشتركة */
  scoped(getOp) {
    if (typeof this.remote?.scoped !== 'function') return face(this);
    const remote = this.remote.scoped(getOp);
    return face(new Proxy(this, { get: (t, p, r) => {
      if (p === 'remote') return remote;
      const v = Reflect.get(t, p, r);
      return SHARED.has(p) ? v.bind(t) : v;
    } }));
  }

  attachStore(store) { this.store = store; }
  get online() { return nav().onLine !== false && !this.netDown; }
  setNetDown(v) {
    if (this.netDown === !!v) return;
    this.netDown = !!v;
    this.dispatchEvent(new CustomEvent('net', { detail: { online: this.online } }));
  }
  get pendingCount() { return this.outbox.count(); }
  get entries() { return this.outbox.list(); }

  async init() { return this.remote.init ? this.remote.init() : true; }
  async loadAll() { return this._read(() => this.remote.loadAll()); }
  async loadCards(...a) { return this._read(() => this.remote.loadCards(...a)); }
  /* القراءة لا تُعلن الانقطاع (تفشل وحدها لحظة العودة من النوم فتوقف كل فعل)، ونجاحها ينهيه */
  async _read(fn) { const r = await fn(); this.setNetDown(false); this.dispatchEvent(new Event('read')); return r; }
  _sensitive(kind, fn) { if (!this.online) throw offlineError(kind); return this._direct(fn); }

  /* بعد كل تحميل: إسقاط ما في الطابور على البيانات كي لا تختفي التعديلات المحلية */
  reapply(full) {
    for (const e of this.outbox.list()) { try { applyToState(full, e); } catch (err) { console.warn('outbox reapply:', err?.message); } }
    return full;
  }

  _row(table, id) {
    const full = this.store?.full;
    if (!full) return null;
    const tbs = ['products', 'initiatives', 'projects'].includes(table) ? [table, 'products', 'initiatives', 'projects'] : [table];
    for (const t of tbs) { const r = (full[t] || []).find(x => String(x.id) === String(id)); if (r) return r; }
    return null;
  }
  _ctx() {
    return { userId: this.userId, councilId: this.store?.councilId ?? null };
  }

  async _direct(fn) {
    try { const r = await fn(); this.setNetDown(false); return r; }
    catch (e) { if (classifyError(e, null, nav().onLine !== false) === 'network') this.setNetDown(true); throw e; }
  }

  /* هل يجب أن تمر هذه الكتابة بالطابور (حفظ الترتيب)؟ */
  _mustQueue(table, key) {
    if (!this.userId) return false;   /* بلا مستخدم معروف لا طابور (لا تُرسل كتابات بهوية غير مؤكدة) */
    if (!this.online) return true;
    return this.outbox.list().some(e => e.status === 'pending' || e.status === 'inflight' || (e.table === table && e.key === String(key)));
  }

  _write(desc, direct, synth) { return own.during(() => this._save(desc, direct, synth)); }   /* نهاية الكتابة هي نهاية فعل المستخدم */
  async _save(desc, direct, synth) {
    if (Object.hasOwn(DIRECT_TABLES, desc.table)) {   /* تُحفظ الآن أو تُرفض */
      if (!this.online) throw offlineError(DIRECT_TABLES[desc.table]);
      if (this._mustQueue(desc.table, desc.key)) throw Object.assign(new Error('تعديلات سابقة لم تصل بعد. انتظر وصولها ثم أعد'), { code: 'OFFLINE_SENSITIVE' });
      return this._direct(direct);
    }
    if (!this._mustQueue(desc.table, desc.key)) {
      try { const r = await direct(); this.setNetDown(false); return r; }
      catch (e) {
        if (classifyError(e, desc.op, nav().onLine !== false) !== 'network') throw e;
        this.setNetDown(true);
        if (!this.userId) throw e;
      }
    }
    const entry = makeEntry({ ...this._ctx(), ...desc });
    await this.outbox.enqueue(entry);
    this.dispatchEvent(new CustomEvent('queued', { detail: entry }));
    this.schedule(500);
    return typeof synth === 'function' ? synth() : synth;
  }

  /* v6.69 (T4): سجل التغييرات بعد كتابة في الطابور يُلحق بآخر مدخل ويُكتب بعد وصوله، لا يضيع دون اتصال */
  async logAudit(entry) {
    const mine = this.outbox.list();
    const last = mine[mine.length - 1];
    if (last && this.userId && (!this.online || last.status === 'pending' || last.status === 'inflight')) {
      await this.outbox.put({ ...last, audits: [...(last.audits || []), entry] });
      return { ...entry, id: 'al_' + last.id + '_' + (last.audits || []).length, _pending: true };
    }
    return this._direct(() => this.remote.logAudit(entry));
  }

  /* ─── الكتابات القابلة للطابور ─── */
  create(table, record) {
    return this._write({ op: 'create', table, key: record.id, payload: record, summary: summaryOf('create', table, record) },
      () => this.remote.create(table, record), () => ({ ...defaultsFor(table), ...record }));
  }
  update(table, id, patch) {
    const row = this._row(table, id);
    return this._write({ op: 'update', table, key: id, payload: patch, base: baseOf(row, patch), summary: summaryOf('update', table, { ...row, ...patch }, patch) },
      () => this.remote.update(table, id, patch), () => ({ ...(row || { id }), ...patch }));
  }
  remove(table, id) {
    const row = this._row(table, id);
    return this._write({ op: 'remove', table, key: id, base: row ? { updated_at: row.updated_at ?? null, fields: {} } : null, summary: summaryOf('remove', table, row) },
      () => this.remote.remove(table, id), true);
  }
  upsertOrder(table, rows = []) {
    return this._write({ op: 'reorder', table, key: '*', payload: { rows }, summary: `إعادة ترتيب (${rows.length})` },
      () => this.remote.upsertOrder(table, rows), rows.length);
  }
  addMember(formation_id, individual_id, sort_order = 0) {
    return this._write({ op: 'member_add', table: 'formation_members', key: `${formation_id}|${individual_id}`, payload: { formation_id, individual_id, sort_order }, summary: 'إضافة عضو إلى تشكيل' },
      () => this.remote.addMember(formation_id, individual_id, sort_order), true);
  }
  removeMember(formation_id, individual_id) {
    return this._write({ op: 'member_remove', table: 'formation_members', key: `${formation_id}|${individual_id}`, payload: { formation_id, individual_id }, summary: 'إزالة عضو من تشكيل' },
      () => this.remote.removeMember(formation_id, individual_id), true);
  }
  addFormationEntity(formation_id, entity_id, sort_order = 0) {
    return this._write({ op: 'fent_add', table: 'formation_entities', key: `${formation_id}|${entity_id}`, payload: { formation_id, entity_id, sort_order }, summary: 'ربط جهة بتشكيل' },
      () => this.remote.addFormationEntity(formation_id, entity_id, sort_order), true);
  }
  removeFormationEntity(formation_id, entity_id) {
    return this._write({ op: 'fent_remove', table: 'formation_entities', key: `${formation_id}|${entity_id}`, payload: { formation_id, entity_id }, summary: 'فك جهة من تشكيل' },
      () => this.remote.removeFormationEntity(formation_id, entity_id), true);
  }
  /* v6.70: المالية — upsert بالمفتاح item_id؛ بلا صلاحية «المالية» يُرفض قبل الطابور */
  saveFinance(itemId, patch) {
    guardFinance(this.store ? this.store.canFinance : true);
    guardLinkedAmounts(this.store?.full?.fin_links, itemId, patch);   /* v6.74 SSOT */
    const row = (this.store?.full?.finance || []).find(r => String(r.item_id) === String(itemId)) || null;
    return this._write({ op: 'upsert', table: 'finance', key: String(itemId), payload: patch, base: baseOf(row, patch), summary: 'تعديل المالية' },
      () => this.remote.saveFinance(itemId, patch), () => ({ ...(row || {}), ...patch, item_id: String(itemId) }));
  }
  /* القرار البسيط (بلا تصحيح ولا مسؤول مرتبط) يُطابَر؛ غيره عبر نداء القاعدة ويحتاج اتصالاً (في المتجر) */
  recordDecision(tb, itemId, input) {
    const item = this._row(tb, itemId);
    const now = new Date().toISOString();
    const row = {
      id: 'dc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), item_id: String(itemId),
      council_id: item?.council_id || this.store?.councilId || null, question: item?.orbit_decision || null,
      outcome: String(input.outcome || '').trim(), action: (input.action || '').trim() || null,
      action_owner: (input.owner || '').trim() || null, action_due: input.due || null, action_done_at: null,
      decided_by: null, decided_at: now, updated_at: now, _pending: true
    };
    return this._write({ op: 'decision', table: 'decisions', key: row.id, payload: { tb, itemId: String(itemId), input, row }, summary: `قرار: ${row.outcome.slice(0, 60)}` },
      () => this.remote.recordDecision(tb, itemId, input), row);
  }

  /* v6.90 (م6): الالتقاط دون اتصال طلبٌ في الطابور يُنفَّذ في الخادم عند عودة الاتصال (requested_at = وقت الطلب).
     لا تُرفع لقطة بناها العميل؛ والنتيجة الاصطناعية { queued: true } بلا معرّف. */
  captureSnapshot(scopeType, scopeId, name, note = null) {
    if (typeof this.remote?.captureSnapshot !== 'function') throw new Error('اللقطات غير متاحة في هذا الوضع');
    const client_ref = entryId();
    const requested_at = new Date().toISOString();
    const payload = { scopeType, scopeId: String(scopeId), name, note: note || null, requested_at, client_ref };
    return this._write({ op: 'snap_capture', table: 'snaps', key: client_ref, payload, summary: `لقطة: ${String(name).slice(0, 60)}` },
      () => this.remote.captureSnapshot(scopeType, scopeId, name, note),
      () => ({ queued: true, id: null, requested_at, scope_type: scopeType, scope_id: String(scopeId) }));
  }

  /* ─── الإعادة ─── */
  schedule(ms) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => { this.replay().catch(e => console.warn('outbox replay:', e?.message || e)); }, Math.max(0, ms));
    this._timer?.unref?.();   /* node (الاختبارات): لا يُبقي العملية حية */
  }

  async replay({ force = false } = {}) {
    if (this._running) { this._again = true; return this._running; }
    if (!this.outbox.count()) return { applied: 0, conflicts: [] };
    if (nav().onLine === false) return { applied: 0, conflicts: [], network: true };
    const synced = [];
    this._again = false;
    this._running = (async () => {
      /* القراءة داخل القفل: ما أرسله تبويب آخر للتو لا يُعاد */
      const res = await withReplayLock(async () => { await this.outbox.refresh(); return runReplay({
        outbox: this.outbox, remote: this.remote, userId: this.userId,
        refreshAuth: this.refreshAuth, online: () => nav().onLine !== false, force,
        onApplied: (e, row) => { if (e.op === 'decision') synced.push({ entry: e, row }); }
      }); });
      /* تبويب آخر يعيد الآن: نحاول بعد قليل كي لا يبقى ما أضفناه أثناء تمريرته معلّقاً */
      if (!res) { this.schedule(2000); return { applied: 0, conflicts: [], locked: true }; }
      /* القرار المتخذ دون اتصال يُسجَّل على الخادم بوقت الإرسال: نُعلم بالوقتين */
      for (const d of synced) this.dispatchEvent(new CustomEvent('decision-synced', { detail: { at: d.entry.ts, serverAt: d.row?.decided_at || null, outcome: d.entry.payload?.row?.outcome || '' } }));
      this.setNetDown(res.network);
      if (res.applied) this.outbox.broadcast('applied', { n: res.applied });
      for (const c of res.conflicts) this.dispatchEvent(new CustomEvent('conflict', { detail: c }));
      if (res.auth) this.dispatchEvent(new CustomEvent('auth', { detail: res }));
      if (res.applied || res.conflicts.length || res.failed) this.dispatchEvent(new CustomEvent('replayed', { detail: res }));
      if (res.nextAt) this.schedule(res.nextAt - Date.now());
      return res;
    })();
    let res = null;
    try { return (res = await this._running); }
    finally {
      this._running = null;
      const again = this._again;
      this._again = false;
      /* ما أُضيف بعد بدء التمريرة لم تره؛ والمقفل والمؤجَّل لهما مؤقّتهما، وانتهاء الجلسة ينتظر الدخول */
      if (again && !(res && (res.locked || res.auth || res.nextAt)) && this.outbox.count()) this.schedule(res ? 0 : 2000);
    }
  }

  async retry(id) {
    const e = this.outbox.get(id);
    if (!e) return;
    await this.outbox.put({ ...e, status: 'pending', attempts: 0, nextAt: 0, lastError: null, conflict: null, uncertain: false });
    return this.replay({ force: true });
  }
  async discard(id) { await this.outbox.delete(id); }

  /* التعارض: «احتفظ بنسختي» يعيد بناء الأساس على نسخة الخادم ثم يرسل */
  async keepMine(id) {
    const e = this.outbox.get(id);
    if (!e) return;
    const server = e.conflict?.server || {};
    const fields = Object.fromEntries(Object.keys(e.payload || {}).map(k => [k, server[k] ?? null]));
    await this.outbox.put({ ...e, status: 'pending', attempts: 0, nextAt: 0, conflict: null, lastError: null,
      base: { updated_at: server.updated_at ?? null, fields } });
    return this.replay({ force: true });
  }
  /* «خذ نسختهم»: يُسقط المدخل ويعيد الصف كما على الخادم */
  async takeTheirs(id) {
    const e = this.outbox.get(id);
    if (!e) return null;
    await this.outbox.delete(id);
    return e.conflict?.server || null;
  }
}

const TABLE_AR = {
  concepts: 'خط', products: 'منتج', initiatives: 'مبادرة', projects: 'مشروع', portfolios: 'محفظة', councils: 'مجلس',
  formations: 'تشكيل', individuals: 'فرد', entities: 'جهة', brands: 'براند', tasks: 'مهمة', project_phases: 'مرحلة',
  decisions: 'قرار', risks: 'خطر', finance: 'المالية', formation_members: 'عضوية', formation_entities: 'ربط جهة',
  orgs: 'كيان', council_kinds: 'نوع مجلس', portfolio_kinds: 'نوع محفظة'   /* v6.71 */
};
export const tableAr = (t) => TABLE_AR[t] || t;

/* أسماء الحقول بالعربية لحوار التعارض؛ غير المعروف يظهر بين قوسين */
export const FIELD_AR = {
  name: 'الاسم', name_ar: 'الاسم', name_en: 'الاسم (English)', title: 'العنوان', description: 'الوصف', notes: 'الملاحظات',
  org_id: 'الكيان', kind: 'النوع', has_finance: 'له مالية',
  status: 'الحالة', stage: 'المرحلة', progress: 'نسبة الإنجاز', priority: 'الأولوية', sort_order: 'الترتيب',
  start_date: 'تاريخ البدء', end_date: 'تاريخ الانتهاء', due_date: 'تاريخ الاستحقاق', due: 'الاستحقاق',
  owner: 'المسؤول', owner_name: 'المسؤول', is_active: 'نشط', deleted_at: 'الحذف', updated_at: 'آخر تحديث',
  council_id: 'المجلس', portfolio_id: 'المحفظة', portfolio_override_id: 'المحفظة', parent_id: 'الأصل', brand_id: 'البراند',
  entity_type: 'النوع', sector: 'القطاع', budget: 'الميزانية', color: 'اللون',
  orbit_stage: 'محطة المدار', orbit_decision: 'سؤال القرار', outcome: 'القرار', action: 'الإجراء',
  action_owner: 'مسؤول الإجراء', action_due: 'موعد الإجراء', action_done_at: 'إنجاز الإجراء',
  email: 'البريد', phone: 'الهاتف', role: 'الدور',
  spent: 'الصرف الفعلي', value_kind: 'نوع القيمة', value_amount: 'القيمة (SAR)', value_level: 'مستوى القيمة',
  kpi_name: 'مؤشر الأثر', kpi_target: 'المستهدف', kpi_actual: 'الفعلي', likelihood: 'الاحتمال', impact: 'الأثر',
  mitigation: 'المعالجة', review_date: 'موعد المراجعة'
};
export const fieldAr = (f) => FIELD_AR[f] || `(${f})`;
function summaryOf(op, table, row, patch = null) {
  const raw = row?.name_ar || row?.name || row?.title || row?.outcome || '';
  const name = table === 'councils' ? fixCouncilName(raw) : raw;
  const what = tableAr(table);
  if (op === 'create') return `إضافة ${what}${name ? ` «${name}»` : ''}`;
  if (op === 'remove') return `حذف ${what}${name ? ` «${name}»` : ''}`;
  if (patch && 'deleted_at' in patch) return `${patch.deleted_at ? 'حذف' : 'استعادة'} ${what}${name ? ` «${name}»` : ''}`;
  return `تعديل ${what}${name ? ` «${name}»` : ''}`;
}
