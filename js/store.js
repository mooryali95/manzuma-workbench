/**
 * store.js
 * Single source of truth for application state.
 *
 * Responsibilities:
 *  - Hold current state (loaded from adapter)
 *  - Mutate state via well-defined actions
 *  - Notify subscribers (views) of changes
 *  - Persist mutations to the adapter
 *  - Track baseline + diff
 */

import { resolveHome, inHomeCouncil, invalidateHome } from './hierarchy-model.js';
import { reflectSeatCompletion } from './seats-model.js';
import { taskIdentity } from './governance-model.js';
import { planToPhases } from './plan-phases.js';
import { riyadhToday } from './dates.js';
import { migrate } from './schema.js';
import { checkWriteGate } from './write-gate.js';   /* T2: «القيادة» للقراءة على صفحات التشغيل */
import { toastSuccess, toast, toastFail } from './components/toast.js';
import { sortRows, nextOrder } from './order-model.js';   /* v6.65 */
import { APP } from '../config.js';
import { buildHierarchy, chain } from './tasks-model.js';
import { uid } from './models.js';
import { SENSITIVE_REASON, offlineError, financeError } from './outbox-model.js';
import { riskScore, redSinceFor, financeIndexSSOT, AMOUNTS_ENABLED } from './finance-model.js';   /* v6.70، v6.71 */
import { workLinkStatus, parallelRows, needsFinanceLink, coDecisionState } from './ruya-model.js';   /* المرحلة 2 */
const WORK_TABLES_RUYA = ['products', 'initiatives', 'projects'];
import { flatWorkPlan } from './portfolio-model.js';
import { TRASH_TABLES, SOFT_TABLES, sweepTrash, batchOf, purgeOrder, isExpired, councilOf, normRetention, nameOf, retentionFor } from './trash-model.js';
import * as pm from './pm-model.js';
import { inOneOp } from './one-op.js';
import { own } from './own-action.js';
import { loadFull, countWrites } from './cards-live.js';
import { sharingOn, writtenTasks } from './task-core.js';
import { linkWas, linkBack } from './task-share.js';
import { setSharing } from './outbox-model.js';
import { lifeOf, ownStatus, statusPatch, restoredStatus } from './lifecycle-model.js';
import { prefs } from './prefs.js';
import { softFail } from './soft-fail.js';
import { ITEM_KIND_AR, ITEM_KIND_TABLE, TABLE_KIND_AR } from './labels.js';
import * as auditSum from './audit-summary.js';
import { buildMembers, diffMembers, activeBaseline, toLegacyChanges } from './baseline-model.js';   /* v6.90 (م6) */
import { clashText, unifyClash, unifyRestore } from './work-merge-model.js';   /* v6_120 */
import { NEW_DB_TABLE, NEW_TBL, newRealtimeTables, restoreShape } from './data/realtime-tables.js';   /* G */
import { isLiveOrg } from './level-model.js';   /* S4 */

/* v6.1: المجلس الافتراضي — كل سجل بلا council_id ينتمي إليه
   (يضمن عمل التطبيق قبل تطبيق ترحيل المجالس وبعده) */
export const DEFAULT_COUNCIL = 'council_manzuma';
const COUNCIL_KEY = 'manzuma.council';
const ITEM_TABLES = ['products','initiatives','projects'];
const KIND_TABLE = { 'منتج':'products', 'مبادرة':'initiatives', 'مشروع':'projects' };
const DB_TABLE = {
  wb_portfolios:'portfolios', wb_concepts:'concepts', wb_project_phases:'project_phases',
  wb_formations:'formations', wb_formation_members:'formation_members',
  wb_formation_entities:'formation_entities', wb_individuals:'individuals',
  wb_entities:'entities', wb_councils:'councils', wb_orbit_stages:'orbit_stages',
  wb_decisions:'decisions',
  wb_brands:'brands', wb_tasks:'tasks',    /* v6.10 */
  wb_orgs:'orgs', wb_council_kinds:'council_kinds', wb_portfolio_kinds:'portfolio_kinds',   /* v6.71 */
  ...NEW_DB_TABLE   /* G: جداول v6_98..v6_103 (المقاعد، سجل الانتماء، المتطلبات، البراند، الورش، الروابط) */
};
/* القراءة وحدها: تبدأ مع loadAll، ولا تُعتمد إلا إن نجح (تحميل فشل لا يمحو من يدير العمل) */
async function readItemMembers(adapter) {
  if (typeof adapter?.listItemMembers !== 'function') return [];
  try { return pm.normMembers(await adapter.listItemMembers()); }
  catch (e) { console.warn('item members skipped:', e?.message); return []; }
}
const CARD_EVENTS = new Set(newRealtimeTables({ cards: true, unify: true, councilSeats: true }));   /* جداول قناة «wb-cards» */
const NEW_SOFT = new Set(Object.values(NEW_DB_TABLE));
/* v6_115: من يرى المهام تغيّر (مجلس العمل المتابع، أو خيار المجلس، أو ربط حساب). لا يصل حدث المهمة لمن لم يكن يراها، فتلزم قراءة كاملة */
function audienceOf(full, p) {
  if (!sharingOn(full)) return '';
  const id = String(p?.new?.id ?? p?.old?.id ?? ''), at = (ts) => ts.flatMap(t => full[t] || []).find(r => String(r.id) === id);
  if (p?.table === 'wb_items') return String(at(ITEM_TABLES)?.follow_council_id ?? '');
  if (p?.table === 'wb_councils') return String(!!at(['councils'])?.members_see_tasks);
  return p?.table === 'wb_person_accounts' ? JSON.stringify((full.person_accounts || []).map(r => [r.individual_id, r.user_id])) : '';
}
const rowKey = (table, r) =>
  table === 'person_accounts'   ? String(r.individual_id) :
  table === 'formation_members'  ? `${r.formation_id}|${r.individual_id}` :
  table === 'formation_entities' ? `${r.formation_id}|${r.entity_id}` :
  table === 'orbit_stages'       ? String(r.key) : String(r.id);
/* الصف يدخل مرة واحدة: البث الحيّ قد يصل قبل رد الإنشاء، فيُحدَّث الموجود بدل تكراره */
const putOnce = (table, arr, row, front = false) => {
  const i = arr.findIndex(x => rowKey(table, x) === rowKey(table, row));
  if (i > -1) arr[i] = { ...arr[i], ...row }; else if (front) arr.unshift(row); else arr.push(row);
};

/* v6.71: القالب القياسي للكيان الجديد (قرار المالك): ثلاثة أزواج مجلس ↔ محفظة */
export const TEMPLATE = [
  { council: 'exec',     councilLabel: 'تنفيذي', councilName: 'المجلس التنفيذي', portfolio: 'growth',   portfolioLabel: 'نمو' },
  { council: 'founding', councilLabel: 'تأسيس',  councilName: 'مجلس التأسيس',    portfolio: 'founding', portfolioLabel: 'تأسيس' },
  { council: 'trustees', councilLabel: 'أمناء',  councilName: 'مجلس الأمناء',    portfolio: 'vision',   portfolioLabel: 'رؤية' }
];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => k in o).map(k => [k, o[k]]));

export class Store {

  constructor(adapter) {
    this.adapter = countWrites(this, adapter);   /* كل كتابة تُعدّ، فلا تمحوها قراءة بدأت قبلها (loadFull) */
    this.state = null;        /* v6.1: إسقاط المجلس الحالي (ما تقرؤه الواجهات) */
    this.full = null;         /* v6.1: كل البيانات عبر كل المجالس (مصدر الحقيقة) */
    this.councilId = DEFAULT_COUNCIL;
    this.healthPrev = null;   /* v6.105 (م7): Map item_id → الحكم المختوم قبل أسبوع (health-seal.js) */
    this.cmp = null;          /* v6.90 (م6): خط الأساس المعتمد للمجلس { councilId, baseline, rows } محمّل عند الطلب */
    this.subscribers = new Set();
    this.lastLocalWriteAt = 0;   /* realtime self-echo suppression */
    this._rtTimer = null;
    this.auth = null;            /* v4.4: AuthManager (null = local mode) */
    this._idx = null;            /* v6.0: فهارس بحث O(1) تُبنى كسولاً وتُبطل مع كل emit */
    this._rtPending = false;     /* v6.0: تحديث حي مؤجّل أثناء إخفاء التبويب */
    adapter?.attachStore?.(this);   /* «الكتابة دون اتصال»: المحوّل يقرأ الصف قبل التعديل (أساس التعارض) */
  }

  /* ─── «الكتابة دون اتصال» ───
     online: الشبكة وحال المحوّل معاً. الأفعال الحساسة ترفض دون اتصال بسبب مقروء. */
  get online() {
    if (this.adapter && 'online' in this.adapter && typeof this.adapter.online === 'boolean') return this.adapter.online;
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }
  offlineReason(kind) { return SENSITIVE_REASON[kind] || SENSITIVE_REASON.other; }
  assertOnline(kind = 'other') { if (!this.online) throw offlineError(kind); }
  get pendingWrites() { return this.adapter?.pendingCount ?? 0; }
  _reapply() { setSharing(sharingOn(this.full)); if (this.adapter?.reapply && this.full) this.adapter.reapply(this.full); }

  /* ─── Indexes (v6.0) ─────────────────────────────────────────
     المحددات كانت تمسح المصفوفات خطياً لكل استدعاء (O(n×m) في الشجرة).
     الفهارس تُبنى مرة واحدة لكل حالة وتُبطل عند emit/reload. */
  invalidate() { this._idx = null; this._hier = null; this._hierAll = null; this._life = null; }
  /* v6.64: سياق دورة الحياة للبيانات الكاملة (يُبنى مرة لكل حالة) */
  get life() { return this._life ??= lifeOf(this.full); }
  get idx() {
    if (this._idx) return this._idx;
    const s = this.state || {};
    const byId = (arr) => new Map((arr || []).map(r => [String(r.id), r]));
    const groupBy = (arr, key) => {
      const m = new Map();
      for (const r of (arr || [])) {
        const k = String(r[key]);
        let a = m.get(k); if (!a) m.set(k, a = []);
        a.push(r);
      }
      return m;
    };
    return this._idx = {
      concepts:    byId(s.concepts),
      portfolios:  byId(s.portfolios),
      individuals: byId(s.individuals),
      entities:    byId(s.entities),
      members:     groupBy(s.formation_members, 'formation_id'),
      formEnts:    groupBy(s.formation_entities, 'formation_id'),
      phases:      groupBy(s.project_phases, 'item_id'),
      items:       byId([...(s.products || []), ...(s.initiatives || []), ...(s.projects || [])])
    };
  }

  /* v4.4: يُستدعى مرة بعد المصادقة الناجحة */
  attachAuth(auth) { this.auth = auth; if (auth) auth.orgOf = (cid) => this.orgOf(cid)?.id ?? null; }   /* v6.71: منحة الكيان */

  /* v6.18: الصلاحية بحسب دوره في المجلس الحالي (السقف دوره العام) */
  get canWrite() {
    if (!this.auth) return true;
    return this.auth.canWriteIn ? this.auth.canWriteIn(this.councilId) : this.auth.canWrite;
  }

  /* ─── v6.74: مدير المشروع على مستوى العمل ─── */
  get myUserId() { return this.auth?.user?.id ?? (this.auth ? null : this.adapter?.localUserId?.() ?? pm.LOCAL_USER); }
  get itemMembers() { return this._itemMembers || []; }
  isPmOf(itemId) { return pm.isPmOf(this.itemMembers, this.myUserId, itemId); }
  canEditItem(itemId) { return pm.canEditItem({ canWrite: this.canWrite, isProposer: this.isProposer, rows: this.itemMembers, userId: this.myUserId }, itemId); }
  myWorks() {
    const f = this.full || {};
    const items = ['products', 'initiatives', 'projects'].flatMap(tb => (f[tb] || []).map(r => ({ ...r, _tb: tb })));
    return pm.myWorks(items, this.itemMembers, this.myUserId, { isLive: (r) => this.life.isLive(r._tb, r) });
  }
  async loadItemMembers() {
    return (this._itemMembers = await readItemMembers(this.adapter));
  }
  async setItemMember(itemId, userId, role) {
    if (!(this.auth ? this.auth.isOwner || this.canWrite : true)) throw new Error('منح مدير المشروع للمالك أو لمن يكتب في المجلس');
    if (role != null && !pm.isItemRole(role)) throw new Error('دور غير معروف');
    await this.adapter.setItemMember(String(itemId), String(userId), role || null);
    const rest = this.itemMembers.filter(r => !(r.item_id === String(itemId) && r.user_id === String(userId)));
    this._itemMembers = role ? [...rest, { item_id: String(itemId), user_id: String(userId), role }] : rest;
    this.emit();
    return true;
  }
  async assignableUsers() {
    if (typeof this.adapter?.assignableUsers !== 'function') return [];
    try { return (await this.adapter.assignableUsers()) || []; } catch { return []; }
  }

  assertWrite(act = '') {
    checkWriteGate(act);
    if (!this.canWrite) {
      const msg = this.isProposer
        ? 'هذه العملية (حذف/تشكيلات) تتطلب اعتماد المالك ولا تُقترَح حالياً'
        : 'صلاحيتك للقراءة فقط — اطلب ترقية الدور من مالك النظام';
      throw new Error(msg);
    }
  }

  get isProposer() {
    if (!this.auth) return false;
    return this.auth.canProposeIn ? this.auth.canProposeIn(this.councilId) : this.auth.canPropose;
  }

  /* بوابة المقترحات (v5.6): إن كان المستخدم مقترِحاً، حوّل الكتابة لمقترح
     معلّق بدل تطبيقها. يرمي PROPOSAL_SUBMITTED ليعرض UI رسالة مناسبة. */
  async _maybePropose(op, table, recordOrId, patch, summary) {
    if (!this.isProposer) return false;
    this.assertOnline('propose');
    /* الاسم المنطقي → الجدول الفعلي + entity_type للعناصر */
    const ITEM_KIND = TABLE_KIND_AR;
    const dbTable = ITEM_KIND[table] ? 'wb_items'
                  : ({ concepts:'wb_concepts', portfolios:'wb_portfolios',
                       individuals:'wb_individuals', entities:'wb_entities',
                       formations:'wb_formations', project_phases:'wb_project_phases',
                       councils:'wb_councils', brands:'wb_brands', orgs:'wb_orgs',
                       council_kinds:'wb_council_kinds', portfolio_kinds:'wb_portfolio_kinds',
                       decisions:'wb_decisions', tasks:'wb_tasks', risks:'wb_risks',
                       ...NEW_TBL }[table] || table);   /* G: الجداول الجديدة بالبادئة wb_ */
    let payload = op === 'create' ? { ...recordOrId } : { ...patch };
    if (ITEM_KIND[table] && op === 'create') payload.entity_type = ITEM_KIND[table];
    const recordId = op === 'create' ? (recordOrId.id || null) : recordOrId;
    let before = null;
    if (op !== 'create') {
      const arr = this.state[table] || [];
      before = arr.find(r => String(r.id) === String(recordId)) || null;
    }
    await this.adapter.createProposal({
      op, target_table: dbTable, record_id: recordId ? String(recordId) : null,
      payload, before_data: before, summary_ar: summary || null,
      proposer_email: this.auth?.user?.email || null
    });
    toastSuccess('أُرسل تعديلك كمقترح — بانتظار اعتماد المالك');
    const e = new Error('PROPOSAL_SUBMITTED');
    e.code = 'PROPOSAL_SUBMITTED';
    throw e;
  }

  markLocalWrite(act = '') { checkWriteGate(act); this.lastLocalWriteAt = Date.now(); own.mark(); }

  /* ─── v6.70: التكلفة والقيمة والمخاطر ───────────────────────── */
  get financeEnabled() { return Array.isArray(this.full?.finance); }
  get risksEnabled()   { return Array.isArray(this.full?.risks); }
  /* صلاحية «المالية»: المالك أو من مُنحها (بعد المصادقة)؛ والوضع المحلي من علم المحوّل */
  get canFinance() {
    if (this.auth) return !!this.auth.canFinance;
    return this.full?.features?.canFinance !== false;
  }
  /* v6.75 (FIN-2): المربوط من لقطة «رؤية»، وغير المربوط يدوي (financeIndexSSOT) */
  get financeIndex() { return financeIndexSSOT({ finance: this.full?.finance || [], links: this.full?.fin_links || [], snapshots: this.full?.fin_snapshot || [] }); }
  /* الصف اليدوي كما هو (مصدر نموذج التحرير في finance-tab) */
  getFinance(itemId) { return (this.full?.finance || []).find(r => String(r.item_id) === String(itemId)) || null; }
  /* للعرض والحساب: المبالغ من مصدرها (FIN-2) */
  financeOf(itemId) { return this.financeIndex.get(String(itemId)) || null; }
  /* مخاطر العمل الحية (غير المحذوفة) من الكل: تظهر في صفحته ولو كان مؤرشفاً (للقراءة) */
  risksOf(itemId) { return (this.full?.risks || []).filter(r => !r.deleted_at && String(r.item_id) === String(itemId)); }

  /* ─── المرحلة 2: الربط بـ«رؤية» (قراءة فقط) ───
     fin_links بلا مبالغ (لمن يرى المجلس)، و fin_snapshot لمن يملك «المالية» فقط (RLS؛ صفر صفوف لغيره). */
  get ruyaEnabled() { return Array.isArray(this.full?.fin_links); }
  finLink(itemId) { return (this.full?.fin_links || []).find(r => String(r.item_id) === String(itemId)) || null; }
  finSnapshot(itemId) {
    if (!this.canFinance) return null;
    return (this.full?.fin_snapshot || []).find(r => String(r.item_id) === String(itemId)) || null;
  }
  async setFinanceLink(itemId, ruyaProjectId, status) {
    if (this.auth && !this.auth.isOwner) throw Object.assign(new Error('الربط بـ«رؤية» للمالك وحده'), { code: '42501' });
    const row = await this.adapter.setFinanceLink(String(itemId), ruyaProjectId || null, status);
    const arr = (this.full.fin_links || []).filter(r => String(r.item_id) !== String(itemId));
    if (row && row.item_id && status !== 'none') arr.push(row);
    this.full.fin_links = arr;
    if (this.full.fin_snapshot) this.full.fin_snapshot = this.full.fin_snapshot.filter(s => String(s.item_id) !== String(itemId) || (row && String(s.ruya_project_id) === String(row.ruya_project_id)));
    this.emit();
    return row;
  }
  /* mode: now · catalog · check — عبر دالة ruya-sync (أو محاكاتها في الوضع المحلي).
     catalog يُحفظ في الذاكرة (ruyaCatalog) للمنتقي اليدوي وشارة «غير متاح في رؤية». */
  async ruyaSync(mode = 'now') {
    if (!this.adapter.ruyaSync) throw new Error('الربط بـ«رؤية» غير متاح في هذا الوضع');
    const r = await this.adapter.ruyaSync(mode);
    if (mode === 'catalog') this.ruyaCatalog = { companies: r?.companies || [], projects: r?.projects || [], as_of: r?.as_of || null };
    if (mode === 'now' || mode === 'catalog') await this.reload().catch(softFail('store:245'));
    return r;
  }
  /* ─── v6.76 (RD-2): أوامر التغيير من «رؤية» وقرار المجلس عليها ───
     الذاكرة المؤقتة wb_ruya_change_orders (بلا مبلغ) ونتائج الإرسال wb_ruya_decision_push؛ القرار عبر wb_record_change_decision. */
  get changeOrdersEnabled() { return Array.isArray(this.full?.ruya_change_orders) && !!this.adapter.recordChangeDecision; }
  changeOrdersOf(itemId) {
    return (this.full?.ruya_change_orders || []).filter(c => String(c.item_id) === String(itemId))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }
  changeOrderState(co) { return coDecisionState(co, this.full?.decisions || [], this.full?.ruya_decision_push || []); }
  /* الكتابة على مجلس العمل نفسه (لا المجلس المختار في المبدّل) */
  canWriteItem(item) {
    if (!item) return false;
    const cid = resolveHome(item, this.full).councilId;
    if (cid == null && this.auth && !this.auth.isOwner) return false;
    if (!this.auth) return this.adapter.localCanWriteCouncil ? !!this.adapter.localCanWriteCouncil(cid) : true;
    return this.auth.canWriteIn ? this.auth.canWriteIn(cid) : !!this.auth.canWrite;
  }
  async recordChangeDecision(item, changeOrderId, verdict, outcome) {
    if (!this.canWriteItem(item)) throw Object.assign(new Error('صلاحيتك على هذا المجلس للقراءة فقط'), { code: '42501' });
    if (!['approved', 'rejected'].includes(verdict)) throw new Error('حكم غير صالح');
    this.assertOnline('ruya');
    if (!this.adapter.recordChangeDecision) throw new Error('قرار أوامر التغيير غير متاح في هذا الوضع');
    this.markLocalWrite('decision');   /* P1b: قرار المجلس على أمر التغيير اعتماد قرار: باقٍ في «القيادة» */
    const row = await this.adapter.recordChangeDecision(String(item.id), changeOrderId, verdict, outcome);
    if (row) {
      const log = this._arr('decisions');
      const i = log.findIndex(d => String(d.id) === String(row.id));
      if (i > -1) log[i] = row; else log.unshift(row);
    }
    this.emit();
    return row;
  }
  /* كيان العمل: العمل ← المجلس ← الكيان */
  orgOfItem(item) {
    if (!item) return null;
    const cid = resolveHome(item, this.full).councilId;
    return cid == null ? null : this.orgOf(cid);
  }
  /* شارة ربط العمل: 🔗 مرتبط · ⏳ اقتراح · — بلا مالية · ⚠ بلا ربط (في كيان له مالية) أو غير متاح في رؤية */
  ruyaStatus(item) {
    if (!this.ruyaEnabled || !item) return null;
    const link = this.finLink(item.id);
    if (!link && !needsFinanceLink(item, this.orgOfItem(item))) return null;
    const ids = this.ruyaCatalog ? new Set(this.ruyaCatalog.projects.map(p => String(p.id))) : null;
    return workLinkStatus(link, { projectIds: ids });
  }
  /* التشغيل الموازي: اليدوي (wb_item_finance) مقابل اللقطة — للمالك ومعه «المالية» */
  ruyaParallel() {
    if ((this.auth && !this.auth.isOwner) || !this.canFinance) return [];
    const items = WORK_TABLES_RUYA.flatMap(t => this.full?.[t] || []);
    return parallelRows({ items, manual: (this.full?.finance || []).filter(r => !r._masked), snapshots: this.full?.fin_snapshot || [] });
  }
  async saveFinance(itemId, patch) {
    if (!this.canFinance) throw financeError();
    /* v6.71: المبالغ مصدرها «رؤية» — لا يُكتب مبلغ من الحوكمة */
    if (!AMOUNTS_ENABLED) { patch = { ...patch }; for (const k of ['budget', 'spent', 'value_amount']) delete patch[k]; }
    this.assertWrite();
    this.markLocalWrite();
    const arr = this._arr('finance');
    let row = arr.find(r => String(r.item_id) === String(itemId));
    const prev = row ? { ...row } : null;
    const now = new Date().toISOString();
    if (!row) { row = { item_id: String(itemId), currency: 'SAR' }; arr.push(row); }
    Object.assign(row, patch);
    if ('spent' in patch && (!prev || prev.spent !== patch.spent)) { row.spent_updated_at = now; row.spent_updated_by = this.auth?.user?.email || null; }
    this.emit();
    try {
      const res = await this.adapter.saveFinance(itemId, patch);
      if (res && typeof res === 'object') Object.assign(row, res);
      this.emit();
      return row;
    } catch (e) {
      if (prev) Object.assign(row, prev); else this.full.finance = arr.filter(r => r !== row);
      this.emit();
      throw e;
    }
  }
  async saveRisk(input) {
    this.assertWrite();
    this.markLocalWrite();
    const arr = this._arr('risks');
    const clean = { ...input };
    for (const k of ['score', 'red_since', 'created_at', 'created_by', 'updated_at', 'updated_by']) delete clean[k];
    const cur = clean.id ? arr.find(r => String(r.id) === String(clean.id)) : null;
    if (cur) {
      const { id, ...patch } = clean;
      const old = { ...cur };
      const res = await this.adapter.update('risks', id, patch);
      Object.assign(cur, patch, res && typeof res === 'object' ? res : {});
      cur.score = riskScore(cur.likelihood, cur.impact);
      cur.red_since = redSinceFor(cur, old);
      this.emit();
      return cur;
    }
    const rec = { id: clean.id || uid('risk'), status: 'open', ...clean };
    const res = await this.adapter.create('risks', rec);
    const row = { ...rec, ...(res && typeof res === 'object' ? res : {}) };
    row.score = riskScore(row.likelihood, row.impact);
    row.red_since = row.red_since ?? redSinceFor(row, null);
    arr.push(row);
    this.emit();
    return row;
  }
  async deleteRisk(id) {
    this.assertWrite();
    this.markLocalWrite();
    const patch = { deleted_at: new Date().toISOString(), deleted_by: this.auth?.user?.email || null };
    await this.adapter.update('risks', id, patch);
    this.full.risks = this._arr('risks').filter(r => String(r.id) !== String(id));
    this.emit();
    return true;
  }

  /* ─── Lifecycle ─────────────────────────────────────────────── */
  async boot() {
    const members = readItemMembers(this.adapter), raw = await this.adapter.loadAll();   /* v6.74: معاً */
    this.full = migrate(raw);
    this._reapply();
    this.councilId = prefs.get(COUNCIL_KEY) || DEFAULT_COUNCIL;
    if (!this.councils.some(c => c.id === this.councilId)) this.councilId = this.councils[0]?.id || DEFAULT_COUNCIL;
    this._project();
    this._itemMembers = await members;
    this.loadPlans();   /* v6.2: ملخصات خطط المخطِّط (غير حاجب) */
    this.loadCmp().catch(e => console.warn('cmp load skipped:', e?.message || e));   /* v6.90: غير حاجب */
    import('./health-seal.js').then(m => { m.loadHealthPrev(this); m.autoSeal(this); })   /* v6.105 (م7): غير حاجب */
      .catch(e => console.warn('health seal skipped:', e?.message || e));
    return this.state;
  }

  async reload() {
    await loadFull(this, { read: () => readItemMembers(this.adapter), keep: (rows) => { this._itemMembers = rows; } });   /* ما في الطابور يبقى ظاهراً بعد إعادة القراءة */
    this.emit();
    return this.state;
  }

  /* ─── المجالس (v6.1) ─────────────────────────────────────────
     كل مجلس عالم مستقل: محافظه ومفاهيمه وعناصره ومراحله وتشكيلاته.
     الأفراد والكيانات مشتركون (الشخص قد يعمل في أكثر من مجلس). */
  get councilsEnabled() { return Array.isArray(this.full?.councils); }
  /* v6.64: المجالس الحية فقط (لا المؤرشفة ولا المحذوفة ولا المدموجة) */
  get councils() {
    const list = (this.full?.councils || []).filter(c => c.is_active !== false && this.life.isLive('councils', c))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    if (!this.councilsEnabled && !list.some(c => c.id === DEFAULT_COUNCIL)) {
      list.unshift({ id: DEFAULT_COUNCIL, name_ar: APP.name_ar, icon: '🏛', color: '#8B6914', _virtual: true });
    }
    return list;
  }
  /* كل المجالس (للأرشيف وصفحة المجالس): الحية والموقوفة والمؤرشفة، بلا المحذوفة */
  get allCouncils() {
    return (this.full?.councils || []).filter(c => !c.deleted_at)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  get currentCouncil() {
    return this.councils.find(c => c.id === this.councilId) || this.councils[0];
  }

  /* ─── الكيانات (v6.71): المجموعة ← الكيان ← المجلس ← المحفظة ───
     الكيان أب المجلس والبراند. أرشفته تُخفي مجالسه عبر lifecycle-model (isLive). */
  get orgsEnabled() { return Array.isArray(this.full?.orgs); }
  get orgs() {
    return (this.full?.orgs || []).filter(o => isLiveOrg(this.full, o))   /* S4: قاعدة liveOrg نفسها */
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name_ar).localeCompare(String(b.name_ar), 'ar'));
  }
  get allOrgs() { return (this.full?.orgs || []).filter(o => !o.deleted_at).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)); }
  orgById(id) { return id == null ? null : (this.full?.orgs || []).find(o => String(o.id) === String(id)) || null; }
  orgOf(councilId) {
    const c = (this.full?.councils || []).find(x => String(x.id) === String(councilId));
    return c?.org_id != null ? this.orgById(c.org_id) : null;
  }
  councilsOfOrg(oid) { return this.councils.filter(c => String(c.org_id ?? '') === String(oid)); }
  brandsOfOrg(oid) { return this.brands.filter(b => String(b.org_id ?? '') === String(oid)); }
  get councilKinds() { return (this.full?.council_kinds || []).filter(k => !k.deleted_at).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)); }
  get portfolioKinds() { return (this.full?.portfolio_kinds || []).filter(k => !k.deleted_at).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)); }
  get orgId() { return this.orgOf(this.councilId)?.id ?? null; }

  /* دفعة كتابات بترتيب ثابت (الكيانات قبل ترقيع المجالس)، مع لقطة تراجع واحدة.
     ops: [{ op:'create'|'update', table, id?, record?, patch? }] — يعيد { batch, undo } */
  async _applyOps(ops, { audit = null } = {}) {
    if (this.auth && !this.auth.isOwner) throw new Error('الهيكل للمالك وحده');
    this.assertWrite();
    this.markLocalWrite();
    const batch = uid('struct');
    const undo = [];
    const ORDER = { orgs: 0, council_kinds: 0, portfolio_kinds: 0, councils: 1, portfolios: 2, brands: 3 };
    const sorted = ops.slice().sort((a, b) => (ORDER[a.table] ?? 9) - (ORDER[b.table] ?? 9) || (a.op === 'create' ? -1 : 1) - (b.op === 'create' ? -1 : 1));
    try {
      for (const o of sorted) {
        if (o.op === 'create') {
          const row = await this.adapter.create(o.table, { ...o.record });
          if (row) this._arr(o.table).push(row);
          undo.push({ op: 'uncreate', table: o.table, id: o.record.id });
        } else {
          const arr = this._arr(o.table);
          const i = arr.findIndex(r => String(r.id) === String(o.id));
          const prev = i > -1 ? { ...Object.fromEntries(Object.keys(o.patch).map(k => [k, arr[i][k] ?? null])), ...(o.table === 'tasks' ? linkWas(this.full, arr[i]) : {}) } : null;
          const row = await this.adapter.update(o.table, o.id, o.patch);
          if (i > -1) arr[i] = { ...arr[i], ...(row || o.patch) };
          if (prev) undo.push({ op: 'update', table: o.table, id: o.id, patch: prev });
        }
      }
    } catch (err) {
      /* S4: فشل في منتصف الدفعة ← يُعاد ما طُبّق منها (لا نصف دفعة بلا تراجع) ثم يُرمى الخطأ */
      if (undo.length) await this.undoStructure({ batch, undo: undo.slice().reverse() }).catch(softFail('store:applyOps-rollback'));
      throw err;
    } finally {
      this._life = null;
      this.emit();
    }
    if (audit) await this.logAudit({ action: audit, entity_type: 'orgs', entity_id: batch, after_data: { ops: ops.length }, summary_ar: null }).catch?.(softFail('store:462'));
    this._structUndo = { batch, undo: undo.reverse() };
    return this._structUndo;
  }
  /* التراجع: الأعمدة تعود لقيمها، والكيانات المنشأة تُختم محذوفة (لا محو) */
  async undoStructure(snap = this._structUndo) {
    if (!snap) return false;
    this.markLocalWrite();
    const now = new Date().toISOString();
    for (const u of snap.undo) {
      if (u.op === 'update') {
        const patch = u.table === 'tasks' ? linkBack(this.full, u.patch) : u.patch;
        const row = await this.adapter.update(u.table, u.id, patch);
        const arr = this._arr(u.table); const i = arr.findIndex(r => String(r.id) === String(u.id));
        if (i > -1) arr[i] = { ...arr[i], ...(row || patch) };
      } else if (u.op === 'uncreate') {
        const patch = u.table === 'orgs' || u.table === 'councils' || u.table === 'brands' || u.table === 'portfolios'
          ? { deleted_at: now, deleted_batch: snap.batch, ...(u.table !== 'orgs' ? { is_active: false } : {}) } : { deleted_at: now };
        const row = await this.adapter.update(u.table, u.id, patch);
        const arr = this._arr(u.table); const i = arr.findIndex(r => String(r.id) === String(u.id));
        if (i > -1) arr[i] = { ...arr[i], ...(row || patch) };
      }
    }
    if (this._structUndo === snap) this._structUndo = null;
    sweepTrash(this.full);
    this._life = null;
    this.emit();
    return true;
  }
  /* كيان جديد؛ بالقالب القياسي: ثلاثة مجالس (تنفيذي، تأسيس، أمناء) لكل منها محفظة (نمو، تأسيس، رؤية) */
  async createOrg({ name_ar, name_en = null, kind = 'company', has_finance = false, template = true, sort_order = null } = {}) {
    const name = String(name_ar || '').trim();
    if (!name) throw new Error('اسم الكيان مطلوب');
    const id = uid('org');
    const ops = [{ op: 'create', table: 'orgs', record: { id, name_ar: name, name_en, kind, has_finance: !!has_finance,
      ruya_company_id: null, sort_order: sort_order ?? (this.allOrgs.length + 1), status: 'active' } }];
    if (template) {
      const ck = this.councilKinds, pk = this.portfolioKinds;
      const base = (this.full?.councils || []).length;
      TEMPLATE.forEach((t, k) => {
        const cid = uid('council');
        const ckind = ck.find(x => x.id === t.council) || { id: t.council, label_ar: t.councilLabel };
        const pkind = pk.find(x => x.id === t.portfolio) || { id: t.portfolio, label_ar: t.portfolioLabel };
        ops.push({ op: 'create', table: 'councils', record: { id: cid, name_ar: `${t.councilName} — ${name}`, org_id: id, kind: ckind.id,
          icon: '🏛', color: null, sort_order: base + k + 1, is_active: true, status: 'active' } });
        ops.push({ op: 'create', table: 'portfolios', record: { id: uid('pf'), council_id: cid, kind: pkind.id, key: pkind.id,
          name_ar: `محفظة ${pkind.label_ar}`, sort_order: k + 1, is_active: true, status: 'active' } });
      });
    }
    const r = await this._applyOps(ops, { audit: 'org_create' });
    return { id, ...r };
  }
  /* معالج الهيكل: تطبيق الخطة دفعة واحدة مع تراجع (لا حذف) */
  async applyStructure(plan) {
    const ops = [
      ...(plan.orgsToCreate || []).map(o => ({ op: 'create', table: 'orgs', record: { status: 'active', ruya_company_id: null, kind: 'company', ...o } })),
      ...(plan.brandsToCreate || []).map(b => ({ op: 'create', table: 'brands', record: { is_active: true, status: 'active', ...b } })),
      ...(plan.councilPatches || []).map(p => ({ op: 'update', table: 'councils', id: p.id, patch: pick(p, ['org_id', 'kind']) })),
      ...(plan.portfolioPatches || []).map(p => ({ op: 'update', table: 'portfolios', id: p.id, patch: pick(p, ['kind']) })),
      ...(plan.brandPatches || []).map(p => ({ op: 'update', table: 'brands', id: p.id, patch: pick(p, ['org_id']) }))
    ];
    if (!ops.length) return null;
    return this._applyOps(ops, { audit: 'structure_apply' });
  }
  /* ─── S4 «ترتيب بياناتك»: دفعات للمالك مع «تراجع»، ولا حذف، ولا تعمل دون اتصال ─── */
  async applySetupOps(ops, audit) {
    this.assertOnline('setup');
    if (!ops?.length) return null;
    return this._applyOps(ops, { audit });
  }
  async setOrgCreator(orgId, creatorId) {
    const { creatorError } = await import('./data-setup-model.js');
    const err = creatorError(this.full, orgId, creatorId);
    if (err) throw new Error(err);
    return this.applySetupOps([{ op: 'update', table: 'orgs', id: String(orgId), patch: { created_by_org_id: creatorId ? String(creatorId) : null } }], 'org_creator');
  }
  async saveKind(table, row) {
    if (!['council_kinds', 'portfolio_kinds'].includes(table)) throw new Error('جدول غير معروف');
    const exists = (this.full?.[table] || []).some(k => String(k.id) === String(row.id));
    if (exists) { const { id, ...patch } = row; return this._applyOps([{ op: 'update', table, id, patch }]); }
    return this._applyOps([{ op: 'create', table, record: { sort_order: (this.full?.[table] || []).length + 1, ...row } }]);
  }
  /* v6.54: مجلس أي عنصر (منتج/مبادرة/مشروع) أو مفهوم من الهرم الكامل، مستقلاً عن المجلس الحالي */
  councilOfNode(key) {
    const H = this.hierarchy;
    if (!H?.nodes?.has(key)) return null;
    return chain(H.nodes, key).find(n => n.level === 'council')?.id ?? null;
  }
  /* هل السجل ظاهر في نطاق المجلس الحالي؟ */
  inScope(tables, id) {
    return tables.some(t => (this.state?.[t] || []).some(r => String(r.id) === String(id)));
  }
  setCouncil(id) {
    if (!this.councils.some(c => c.id === id) || id === this.councilId) return false;
    this.councilId = id;
    prefs.set(COUNCIL_KEY, id);
    this.emit();
    this.loadCmp(id).catch(e => console.warn('cmp load skipped:', e?.message || e));   /* v6.90 */
    import('./health-seal.js').then(m => m.autoSeal(this)).catch(e => console.warn('health seal skipped:', e?.message || e));   /* v6.105 */
    return true;
  }
  /* إسقاط بيانات مجلس واحد من الكل — يُستخدم للمجلس الحالي ولإحصاءات صفحة المجالس */
  scopeFor(councilId, src = this.full, { archived = false } = {}) {
    const f = src || {};
    /* v6.64: مصفاة واحدة (isLive): المؤرشف بنفسه أو تبعاً لأبيه، والمحذوف، خارج كل الصفحات.
       الأرشيف يقرأ من archived()، و«يشمل المؤرشف» يقرأ من full عبر lifecycle-model. */
    const L0 = src === this.full ? this.life : lifeOf(f);
    /* «يشمل المؤرشف» (?arch=1): المؤرشف يبقى (يُعرض خافتاً)، والمحذوف يغيب دائماً */
    const L = archived ? { isLive: (tb, r) => !!r && !r.deleted_at } : L0;
    const mine = (r) => (r.council_id || DEFAULT_COUNCIL) === councilId;
    const out = { ...f };
    out.portfolios = (f.portfolios || []).filter(p => mine(p) && L.isLive('portfolios', p));
    const pfIds = new Set(out.portfolios.map(p => String(p.id)));
    out.concepts = (f.concepts || []).filter(c => L.isLive('concepts', c) &&
      (c.portfolio_id ? pfIds.has(String(c.portfolio_id)) : mine(c)));
    const cIds = new Set(out.concepts.map(c => String(c.id)));
    /* لا يُعد العمل مرتين إن خالفت محفظة التجاوز موطن المفهوم. */
    const itemIn = tb => i => L.isLive(tb, i) && inHomeCouncil(i, f, councilId, pfIds, cIds, DEFAULT_COUNCIL);
    ITEM_TABLES.forEach(t => out[t] = (f[t] || []).filter(itemIn(t)));
    const iIds = new Set(ITEM_TABLES.flatMap(t => out[t].map(i => String(i.id))));
    out.project_phases = (f.project_phases || []).filter(p => iIds.has(String(p.item_id)));
    out.formations = (f.formations || []).filter(x => L.isLive('formations', x) && (cIds.has(String(x.concept_id)) || (!x.concept_id && mine(x))));
    const fIds = new Set(out.formations.map(x => String(x.id)));
    /* v6.48: الفرد أو الكيان المحذوف (في المحذوفات) يغيب عن التشكيلات ويعود باستعادته؛ v6.64: والمؤرشف كذلك */
    for (const tb of ['brands', 'individuals', 'entities']) if (f[tb]) out[tb] = f[tb].filter(x => L0.isLive(tb, x));
    const liveInd = new Set((out.individuals || []).map(x => String(x.id)));
    const liveEnt = new Set((out.entities || []).map(x => String(x.id)));
    out.formation_members  = (f.formation_members  || []).filter(m => fIds.has(String(m.formation_id)) && (!f.individuals || liveInd.has(String(m.individual_id))));
    out.formation_entities = (f.formation_entities || []).filter(m => fIds.has(String(m.formation_id)) && (!f.entities || liveEnt.has(String(m.entity_id))));
    out.decisions = (f.decisions || []).filter(mine);   /* v6.7 */
    /* v6.70: المالية والمخاطر تتبع العناصر الظاهرة (الحية في النطاق) */
    if (f.finance) out.finance = f.finance.filter(r => iIds.has(String(r.item_id)));
    if (f.risks) out.risks = f.risks.filter(r => !r.deleted_at && iIds.has(String(r.item_id)));
    return out;
  }
  _project() {
    if (!this.full) return;
    sweepTrash(this.full);
    this._life = null;
    /* v6.64: المجلس المختار إن أُرشف أو حُذف أو دُمج يعود إلى أول مجلس حي */
    if (this.councils.length && !this.councils.some(c => c.id === this.councilId)) this.councilId = this.councils[0].id;
    this.state = this.scopeFor(this.councilId);
  }
  /* السجلات الجذرية الجديدة تُختم بالمجلس الحالي (بعد تطبيق الترحيل فقط) */
  _stamp(table, record) {
    if (this.councilsEnabled && ['portfolios','concepts','formations'].includes(table) && record && !record.council_id) {
      return { ...record, council_id: this.councilId };
    }
    return record;
  }
  /* المصفوفة الكاملة لجدول (للكتابة) */
  _arr(table) { return (this.full[table] ??= []); }

  /* ─── مُخطِّط بصيرة (v6.2) ─────────────────────────────────────
     planner.sunkvalue.com يكتب في نفس القاعدة (planner_projects).
     نحمّل ملخص كل خطة (الاسم، عدد المهام، نسبة الإنجاز) مرة عند الإقلاع
     ونعرضها بجانب العناصر المربوطة؛ التفاصيل تُجلب عند فتح المشروع. */
  async loadPlans() {
    this.plans = new Map();
    if (!this.adapter.listPlans) return;
    try {
      for (const p of await this.adapter.listPlans()) this.plans.set(String(p.id), p);
      this.emit();
    } catch (e) { console.warn('plans unavailable:', e.message); }
  }
  /* v6.5: إشارات الخطط للمدار (آخر مَعلَم، المهام الحرجة المتأخرة).
     تُجلب دفعة واحدة للخطط المربوطة التي لم تُقرأ بعد؛ تعيد true إن جُلب جديد. */
  async loadPlanSignals(planSignalsFn) {
    if (!this.adapter.getPlans) return false;
    this.planSignals ??= new Map();
    const ids = new Set();
    for (const tb of ['products', 'initiatives', 'projects']) {
      for (const i of this.full?.[tb] || []) {
        if (i.planner_project_id && !this.planSignals.has(String(i.planner_project_id))) ids.add(String(i.planner_project_id));
      }
    }
    if (!ids.size) return false;
    try {
      const plans = await this.adapter.getPlans([...ids]);
      for (const id of ids) this.planSignals.set(id, plans.has(id) ? planSignalsFn(plans.get(id)) : null);
      this._planSignalsVer = (this._planSignalsVer || 0) + 1;   /* L1: الخريطة تُملأ في مكانها؛ العدّاد يبطل ذاكرة verdictOf */
      return true;
    } catch (e) { console.warn('plan signals unavailable:', e.message); return false; }
  }
  /* v6.13: الخطط الكاملة للعناصر المربوطة — مراحلها الأساسية تُستورد تلقائياً.
     دفعة واحدة، وتُعاد عند العودة للتبويب بحد أدنى دقيقة بين القراءتين. */
  async loadPlanData(force = false) {
    if (!this.adapter.getPlans) return false;
    if (!force && this._planDataAt && Date.now() - this._planDataAt < 60000) return false;
    const ids = new Set();
    for (const tb of ['products', 'initiatives', 'projects', 'brands']) {   /* v6.41: وخطط البراندات */
      for (const i of this.full?.[tb] || []) if (i.planner_project_id && i.is_active !== false) ids.add(String(i.planner_project_id));
    }
    this._planDataAt = Date.now();
    const first = !this.planData && !this._planDataFail;   /* P3: أول نتيجة تُعيد الرسم ولو خلت أو تعذّرت، فلا تبقى الصفحة «تُحمّل…» */
    if (!ids.size) { const had = !!this.planData?.size; this.planData = new Map(); this._planPhases = new Map(); return had; }
    try {
      const got = await this.adapter.getPlans([...ids]);
      const map = got instanceof Map ? got : new Map(Object.entries(got || {}));
      const before = JSON.stringify([...(this.planData || new Map())]);
      this.planData = new Map([...map].map(([k, v]) => [String(k), v]));
      this._planPhases = new Map();
      this._planDataFail = false;
      return first || before !== JSON.stringify([...this.planData]);
    } catch (e) { console.warn('plan data unavailable:', e.message); this._planDataFail = true; return first; }
  }
  /* بيانات الخطة الكاملة لعنصر (null إن لم تُربط أو لم تُحمّل بعد) */
  planDataOf(item) {
    return item?.planner_project_id ? (this.planData?.get(String(item.planner_project_id)) || null) : null;
  }
  /* المراحل الأساسية المستوردة من الخطة (null إن لم توجد) */
  planPhasesOf(item) {
    const data = this.planDataOf(item);
    if (!data?.tasks?.length) return null;
    const key = `${item.planner_project_id}|${item.id}`;
    this._planPhases ??= new Map();
    if (!this._planPhases.has(key)) this._planPhases.set(key, planToPhases(data, item.id, riyadhToday()));
    const phases = this._planPhases.get(key);
    return phases.length ? phases : null;
  }
  planOf(item) {
    return item?.planner_project_id ? (this.plans?.get(String(item.planner_project_id)) || null) : null;
  }

  /* ─── سجل القرارات والتكليفات (v6.7) ─────────────────────────
     القرار المنتظر على المبادرة سؤال؛ اتخاذه يحفظه في السجل بصاحبه
     وتاريخه ومعه تكليف اختياري، ويمسح السؤال من المبادرة ذرّياً. */
  get decisionsEnabled() { return Array.isArray(this.full?.decisions) && !!this.adapter.recordDecision; }
  get decisions() { return this.full?.decisions || []; }
  async recordDecision(tb, item, input) {
    this.assertWrite('decision');   /* P1b: الاعتماد باقٍ في «القيادة» على صفحات التفاصيل */
    this.markLocalWrite('decision');
    /* v6.62 (G-06): المسؤول المرتبط بمستخدم والتصحيح يُرسلان في نداء القاعدة نفسه (معاملة واحدة) */
    let row;
    /* التصحيح والمسؤول المرتبط بمستخدم: نداء القاعدة الذري، لا يُطابَر */
    if (input.supersedes) this.assertOnline('void');
    else if (input.owner_id && this.adapter.recordDecisionLinked) this.assertOnline('decision');
    if ((input.owner_id || input.supersedes) && this.adapter.recordDecisionLinked) row = await this.adapter.recordDecisionLinked(item.id, input);
    else row = await this.adapter.recordDecision(tb, item.id, input);
    const log = this._arr('decisions');
    const i = log.findIndex(d => String(d.id) === String(row.id));
    if (i > -1) log[i] = row; else log.unshift(row);
    const arr = this._arr(tb);
    const k = arr.findIndex(r => String(r.id) === String(item.id));
    /* v6.62: التصحيح لا يمسّ السؤال المنتظر الحالي */
    if (k > -1 && !input.supersedes) arr[k] = { ...arr[k], orbit_decision: null, orbit_decision_at: null };
    this.emit();
    /* v6.62 (NG-01): القرار يُسجَّل في wb_decisions و wb_audit (مُشغِّل القاعدة) فقط؛ لا تكرار عبر logAudit */
    return row;
  }
  async setActionDone(id, done = true) {
    this.assertWrite();
    this.markLocalWrite();
    const row = await this.adapter.update('decisions', id, { action_done_at: done ? new Date().toISOString() : null });
    const log = this._arr('decisions');
    const i = log.findIndex(d => String(d.id) === String(id));
    if (i > -1 && row) log[i] = { ...log[i], ...row };
    this.emit();
    return row;
  }

  /* ─── البراندات والمهام العارضة (v6.10) ─────────────────────────
     المهام لكاتبها، ومع v6_115 لمن شاركها معه (RLS)، وعابرة للمجالس، فتُقرأ من this.full مباشرة
     ولا تمر ببوابة المقترحات. الهيكل يُبنى من كل المجالس ويُبطل مع كل emit. */
  get tasksEnabled()  { return Array.isArray(this.full?.tasks); }
  get brandsEnabled() { return Array.isArray(this.full?.brands); }
  /* v6.22: يتفعّلان بعد ترحيل v6_22_owners_priority.sql */
  get ownersEnabled()       { return !!this.full?.features?.owners; }
  get taskPriorityEnabled() { return this.tasksEnabled && !!this.full?.features?.taskPriority; }
  /* v6.44: بداية المهمة (مدتها على الخط الزمني) بعد ترحيل v6_44_task_start.sql */
  get taskStartEnabled()    { return this.tasksEnabled && !!this.full?.features?.taskStart; }
  get tasks()  { return this.full?.tasks || []; }
  get brands() { return (this.full?.brands || []).filter(b => b.is_active !== false && this.life.isLive('brands', b))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name), 'ar')); }
  /* v6.64: «يشمل المؤرشف» — يضبطه العرض من ?arch=1 (الشجرة الكبرى والمصفوفة والمدار)، ويُعاد إلى false مع كل تنقل */
  get hierarchy() {
    if (this.includeArchived) return this._hierAll ??= buildHierarchy(this.full, this.allCouncils.filter(c => c.is_active !== false || ownStatus(c) === 'archived'), { flat: this.flat, includeArchived: true });
    return this._hier ??= buildHierarchy(this.full, this.councils, { flat: this.flat });
  }

  /* ─── v6.56 «التسطيح» ───────────────────────────────────────────
     مفتاح واحد لكل المجالس (wb_settings.flat_portfolio)، مُطفأ افتراضياً (الترحيل يزرعه false)
     ويُفعّله المالك صراحة،
     ولا يعمل إلا بعد ترحيل v6_56_flat_portfolio.sql (features.flatPortfolio). */
  get flatAvailable() { return !!this.full?.features?.flatPortfolio; }
  get flat() {
    const v = this.full?.settings?.flat_portfolio;
    return this.flatAvailable && (v === true || v === 'true');
  }
  async setFlat(on) {
    if (this.auth && !this.auth.isOwner) throw new Error('تفعيل التسطيح للمالك وحده');
    if (!this.flatAvailable) throw new Error('طبّق ترحيل v6_56_flat_portfolio.sql أولاً');
    this.assertOnline('settings');
    const v = !!on;
    if (this.adapter.setSetting) await this.adapter.setSetting('flat_portfolio', v);
    (this.full.settings ||= {}).flat_portfolio = v;
    this.emit();
    await this.logAudit({ action: 'flat_portfolio', entity_type: 'settings', summary_ar: auditSum.flatPortfolioSummary(v) });
    return v;
  }
  /* إنشاء مبادرة أو مشروع بمحفظة وخط اختياري وبراند اختياري (بلا مفهوم ولا منتج).
     kind: 'initiative' | 'project'. يعيد السجل أو null (اقتراح للمالك). */
  async createFlatWork(kind, { portfolioId, lineId = null, brandId = null, parentItemId = null, ...fields } = {}) {
    const table = kind === 'project' ? 'projects' : 'initiatives';
    const pf = (this.full?.portfolios || []).find(p => String(p.id) === String(portfolioId));
    const cid = this.councilId;
    const planNow = () => flatWorkPlan(this.full, { portfolioId, lineId, brandId, councilId: pf?.council_id || null }, () => uid('cn'));
    let plan = planNow();
    /* v6.56: الخط المختار من محفظة أخرى يُتجاهل ويُستعمل الخط الافتراضي، مع تنبيه */
    if (plan.lineMismatch) toast('الخط المختار من محفظة أخرى، فأُضيف العمل إلى الخط الافتراضي للمحفظة', 'info');
    if (plan.createLine) {
      /* v6.56: ربما أنشأه غيرنا (جلسة أخرى أو المالك): أعد القراءة قبل الإنشاء */
      const reread = async () => { try { await this.reload(); } catch { /* نكمل بالحالة الحالية */ } plan = planNow(); };
      const needOwner = () => new Error('لا يوجد خط افتراضي لهذه المحفظة، وإنشاؤه يحتاج المالك. اختر خطاً قائماً أو اطلب من المالك إضافة أول عمل فيها');
      if (this.isProposer) { await reread(); if (plan.createLine) throw needOwner(); }
      else {
        let c = null;
        try { c = await this.actCreate('concepts', plan.createLine, 'خط افتراضي للمحفظة'); }
        catch (e) {
          if (e?.code === 'PROPOSAL_SUBMITTED') throw needOwner();
          /* تعارض الفهرس الفريد uq_wb_concepts_default_line: أُنشئ خط افتراضي للتو، فنعيد القراءة ونستعمله */
          const unique = e?.code === '23505' || /duplicate|unique/i.test(String(e?.message || ''));
          if (!unique) throw e;
          await reread();
          if (plan.createLine) throw new Error('تعذّر إنشاء الخط الافتراضي للمحفظة: ' + (e.message || e));
        }
        if (!c && plan.createLine) {   /* لم يُعِد المحوّل سجلاً */
          await reread();
          if (plan.createLine) throw new Error('تعذّر إنشاء الخط الافتراضي للمحفظة، فلم يُضف العمل');
        }
      }
    }
    if (this.councilId !== cid) this.setCouncil(cid);   /* إعادة رسم بعد إنشاء الخط قد تغيّر المجلس، والبوابة تقرؤه */
    return this.actCreate(table, { id: uid('itm'), entity_type: kind === 'project' ? 'مشروع' : 'مبادرة',
      is_active: true, ...fields, ...plan.patch,
      /* الربط بالأب (منتج أو مبادرة) حين يُضاف العمل من صفحته؛ flatWorkPlan يصفّره افتراضياً */
      ...(parentItemId ? { parent_item_id: parentItemId } : {}) });
  }

  async taskCreate(rec) {
    rec = taskIdentity(this.full, rec);
    this.markLocalWrite();
    const now = new Date().toISOString();
    const row = await this.adapter.create('tasks', {
      id: uid('task'), confidence: 'confirmed', source: 'manual', is_new: true, done: false,
      history: [], created_at: now, updated_at: now, ...rec
    });
    if (row) { putOnce('tasks', this._arr('tasks'), row, true); this.emit(); }
    return row;
  }
  async taskUpdate(id, patch) {
    this.markLocalWrite();
    /* الموضع يُقرأ من جديد في كل مرة: القائمة تتغيّر أثناء الانتظار (إضافة أو بث حيّ أو إعادة تحميل) */
    const swap = (fn) => { const arr = this._arr('tasks'), i = arr.findIndex(t => String(t.id) === String(id)); if (i > -1) arr[i] = fn(arr[i]); return i > -1; };
    const cur = this._arr('tasks').find(t => String(t.id) === String(id));
    const prev = cur ? { ...cur } : null;
    patch = taskIdentity(this.full, patch, prev);
    try {
      const sent = this.adapter.update('tasks', id, patch);   /* قبل التفاؤل: الطابور يأخذ أساس المقارنة من الصف كما كان */
      if (swap(t => ({ ...t, ...patch }))) this.emit();   /* تفاؤلي */
      const row = await sent;
      if (row) swap(t => ({ ...t, ...row }));
      return row;
    } catch (e) {
      if (prev && swap(() => prev)) this.emit();
      throw e;
    }
  }
  async taskRemove(id) {
    this.markLocalWrite();
    await this.adapter.remove('tasks', id);
    this.full.tasks = this._arr('tasks').filter(t => String(t.id) !== String(id));
    this.emit();
  }

  /* ─── Subscriptions ─────────────────────────────────────────── */
  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }
  /* v6.57: الإسقاط وإبطال الفهارس/الهيكل يبقيان فوريين (من يقرأ store.state بعد التعديل يرى الجديد)،
     أما إشعار المشتركين فيُجمع: عدة emit في الدورة نفسها = إشعار واحد عبر microtask.
     flushEmit() يُشعر فوراً لمن يحتاج التزامن (لا مستدعي حالياً يعتمد عليه). */
  emit() {
    invalidateHome(this.full);
    this._project();
    this.invalidate();
    if (this._emitQueued) return;
    this._emitQueued = true;
    const q = typeof queueMicrotask === 'function' ? queueMicrotask : (f) => Promise.resolve().then(f);
    q(() => this.flushEmit());
  }
  flushEmit() {
    if (!this._emitQueued) return;
    this._emitQueued = false;
    this.subscribers.forEach(fn => { try { fn(this.state); } catch(e){ console.error(e); } });
  }

  /* ─── Selectors ─────────────────────────────────────────────── */
  get s() { return this.state; }

  /* alias توافقي (v4.5.2) — يحمي من أي مزيج نسخ مخبأة بين الملفات */
  conceptsOfPortfolio(pfId) { return this.conceptsInPortfolio(pfId); }

  conceptsInPortfolio(pfId) {
    return (this.state.concepts || []).filter(c => c.portfolio_id === pfId && c.is_active !== false);
  }
  conceptsUnassigned() {
    return (this.state.concepts || []).filter(c => !c.portfolio_id && c.is_active !== false);
  }
  /* v6.65: التشكيلات وأعضاؤها وكياناتها بترتيبها (sort_order ثم الاسم) */
  formationsForConcept(conceptId) {
    return sortRows((this.state.formations || [])
      .filter(f => String(f.concept_id) === String(conceptId)));
  }
  /* صفوف الربط مرتّبة (للترتيب والتراجع) */
  memberLinks(formationId) {
    const { members, individuals } = this.idx;
    return (members.get(String(formationId)) || [])
      .map(l => ({ l, r: individuals.get(String(l.individual_id)) })).filter(x => x.r)
      .sort((a, b) => (a.l.sort_order ?? 0) - (b.l.sort_order ?? 0) || String(a.r.name_ar || '').localeCompare(String(b.r.name_ar || ''), 'ar'));
  }
  entityLinks(formationId) {
    const { formEnts, entities } = this.idx;
    return (formEnts.get(String(formationId)) || [])
      .map(l => ({ l, r: entities.get(String(l.entity_id)) })).filter(x => x.r)
      .sort((a, b) => (a.l.sort_order ?? 0) - (b.l.sort_order ?? 0) || String(a.r.name_ar || '').localeCompare(String(b.r.name_ar || ''), 'ar'));
  }
  membersOfFormation(formationId) { return this.memberLinks(formationId).map(x => x.r); }
  entitiesOfFormation(formationId) { return this.entityLinks(formationId).map(x => x.r); }

  /* ─── v6.65: الترتيب ───
     patchRows: [{ key, sort_order }] (المفتاح: المعرّف أو formation_id|individual_id).
     تفاؤلي: يُعدَّل المخزن فوراً ثم استدعاء واحد upsertOrder، وعند الفشل يعود إلى before. */
  async actReorder(table, patchRows = [], { before = null, audit = true } = {}) {
    this.assertWrite();
    if (!patchRows.length) return 0;
    this.markLocalWrite();
    const arr = this._arr(table);
    const keyOf = (r) => rowKey(table, r);
    const byKey = new Map(arr.map(r => [keyOf(r), r]));
    const prev = before || patchRows.map(p => ({ key: p.key, sort_order: byKey.get(String(p.key))?.sort_order ?? 0 }));
    const apply = (rows) => { for (const p of rows) { const r = byKey.get(String(p.key)); if (r) r.sort_order = p.sort_order; } };
    apply(patchRows);
    this.emit();
    const dbRows = patchRows.map(p => {
      if (table === 'formation_members' || table === 'formation_entities') {
        const [formation_id, other] = String(p.key).split('|');
        return table === 'formation_members' ? { formation_id, individual_id: other, sort_order: p.sort_order }
          : { formation_id, entity_id: other, sort_order: p.sort_order };
      }
      return { id: byKey.get(String(p.key))?.id ?? p.key, sort_order: p.sort_order };
    });
    try {
      await this.adapter.upsertOrder(table, dbRows);
    } catch (e) {
      apply(prev);
      this.emit();
      toastFail('حفظ الترتيب', e);
      /* التحديثات لكل صف غير ذرّية: ما نجح منها يبقى في القاعدة، فنعيد القراءة لتطابق الحالة المحلية ما وصل فعلاً */
      if (patchRows.length > 1) this.reload().catch(softFail('store:907'));
      throw e;
    }
    /* تحميل كامل اعتُمد والحفظ جارٍ: الترتيب الجديد يعود فوقه */
    const now = this._arr(table);
    if (now !== arr) { for (const p of patchRows) { const r = now.find(x => keyOf(x) === String(p.key)); if (r) r.sort_order = p.sort_order; } this.emit(); }
    if (audit) await this.logAudit({ action: 'reorder', entity_type: table, entity_id: patchRows.length === 1 ? String(patchRows[0].key) : null,
      summary_ar: auditSum.reorderSummary(patchRows.length) }).catch(softFail('store:911'));
    return patchRows.length;
  }
  productsOfFormation(formationId) {
    /* Products, initiatives AND projects (v4.7) can be linked to a
       formation — all live in wb_items and carry formation_id. */
    const pick = (arr) => (arr || []).filter(p => p.formation_id === formationId && p.is_active !== false);
    return [...pick(this.state.products), ...pick(this.state.initiatives), ...pick(this.state.projects)];
  }

  /* ─── تحويل نوع العنصر (v4.7): منتج ⇄ مبادرة ⇄ مشروع ─── */
  /* patch: حقول تُكتب مع النوع في التحديث نفسه (التراجع عن تحويل) */
  async convertItemKind(item, oldKindUi, newKindUi, patch = {}) {
    const AR = ITEM_KIND_AR, TBL = ITEM_KIND_TABLE;
    if (oldKindUi === newKindUi) return false;
    this.assertWrite();
    const saved = await this.actUpdate(TBL[oldKindUi], item.id, { ...patch, entity_type: AR[newKindUi] });
    /* قاعدة الخادم تشتق النوع من حالة العميل: إن أبقته فالتحويل لم يتم، ولا يُقال غير ذلك */
    if (saved?.entity_type && saved.entity_type !== AR[newKindUi]) throw new Error(`بقي النوع «${saved.entity_type}»: حالة العميل تحدده، فغيّرها أولاً`);
    /* نقل السجل بين السلال في الذاكرة */
    const arrOld = this._arr(TBL[oldKindUi]);
    const idx = arrOld.findIndex(p => String(p.id) === String(item.id));
    if (idx > -1) {
      const moved = arrOld.splice(idx, 1)[0];
      moved.entity_type = AR[newKindUi];
      this._arr(TBL[newKindUi]).push(moved);
      this.emit();
    }
    await this.logAudit({
      action:'item_convert', entity_type:newKindUi, entity_id:String(item.id),
      summary_ar: auditSum.convertSummary(item.name, oldKindUi, newKindUi)
    });
    return true;
  }
  productsOfConcept(conceptId) {
    return (this.state.products || []).filter(p => String(p.parent_id) === String(conceptId) && p.is_active !== false);
  }
  initiativesOfConcept(conceptId) {
    return (this.state.initiatives || []).filter(i => String(i.parent_id) === String(conceptId) && i.is_active !== false);
  }
  projectsOfConcept(conceptId) {
    return (this.state.projects || []).filter(p => String(p.parent_id) === String(conceptId) && p.is_active !== false);
  }
  /* ─── المحفظة الفعلية (v4.5) ─── */
  allItems() {
    const out = [];
    const push = (arr, kind) => (arr || []).forEach(x => {
      if (x.is_active !== false) out.push({ ...x, _kind: kind });
    });
    push(this.state.products, 'product');
    push(this.state.initiatives, 'initiative');
    push(this.state.projects, 'project');
    return out;
  }
  conceptById(id) {
    return this.idx.concepts.get(String(id)) || null;
  }
  portfolioById(id) {
    return this.idx.portfolios.get(String(id)) || null;
  }
  /* portfolio_override_id إن وُجد، وإلا محفظة المفهوم الأم */
  effectivePortfolioId(item) {
    return resolveHome(item, this.full || this.state).portfolioId;
  }
  /* عناصر واردة لمحفظة عبر التجاوز (مفهومها الأم في محفظة أخرى) */
  incomingItemsOfPortfolio(pfId) {
    const target = String(pfId);
    return this.allItems().filter(i => {
      if (!i.portfolio_override_id || String(i.portfolio_override_id) !== target) return false;
      const home = this.conceptById(i.parent_id)?.portfolio_id;
      return String(home) !== target;
    });
  }

  phasesOfProject(projectId) {
    /* v6.13: الخطة المربوطة هي مصدر المراحل حين تتوفر */
    const fromPlan = this.planPhasesOf(this.idx.items.get(String(projectId)));
    if (fromPlan) return fromPlan.slice();
    return this.manualPhasesOf(projectId);
  }
  /* المراحل المسجّلة يدوياً في الورشة (wb_project_phases) */
  manualPhasesOf(projectId) {
    return (this.idx.phases.get(String(projectId)) || [])
      .slice().sort((a,b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }
  childrenOf(parentId) {
    /* All bot_entities whose parent is this id, of any kind */
    const ids = new Set();
    const out = [];
    const push = (arr, kind) => {
      arr.forEach(x => {
        if (String(x.parent_id) === String(parentId) && !ids.has(x.id)) {
          ids.add(x.id);
          out.push({ ...x, _kind: kind });
        }
      });
    };
    push(this.state.products, 'product');
    push(this.state.initiatives, 'initiative');
    push(this.state.projects, 'project');
    return out;
  }

  /* ─── Actions: create / update / remove ─────────────────────── */
  async actCreate(table, record, summary) {
    /* معرّف من العميل دائماً: الإنشاء دون اتصال يُعاد بالمعرّف نفسه (آمن التكرار) */
    if (record && record.id == null && table !== 'formation_members' && table !== 'formation_entities') record = { ...record, id: uid(table) };
    record = this._stamp(table, record);
    if (await this._maybePropose('create', table, record, null, summary)) return null;
    this.assertWrite();
    this.markLocalWrite();
    const row = await this.adapter.create(table, record);
    if (row) {
      putOnce(table, this._arr(table), row);
      reflectSeatCompletion(this.full, table, row);
      this.emit();
    }
    return row;
  }

  /* v6.12: المنتج أصل البراند (أول منتج يحمله)، وتطبيقاته لكل جهة مبادرات «البراند – الجهة».
     v6.41: لم يعد كل منتج برانداً تلقائياً؛ يُستدعى حين يُختار المنتج من قائمة البراندات. يعيد البراند أو null. */
  async ensureProductBrand(product) {
    if (!this.brandsEnabled || !product || product.brand_id) return null;
    try {
      /* يُعاد استعمال براند بالاسم نفسه فقط إن لم يكن لمنتج آخر (بلا أصل)، وإلا يأخذ المنتج براندَه */
      const existing = this.brands.find(b => String(b.name).trim() === String(product.name).trim() && !this.brandOrigin(b.id));
      const brand = existing || await this.adapter.create('brands', {
        id: uid('brand'), name: String(product.name).trim(), description: product.description || null,
        color: null, sort_order: this.brands.length + 1, is_active: true
      });
      if (!brand) return null;
      if (!existing) this._arr('brands').push(brand);
      const upd = await this.adapter.update('products', product.id, { brand_id: brand.id });
      const arr = this._arr('products');
      const i = arr.findIndex(r => String(r.id) === String(product.id));
      if (i > -1) arr[i] = { ...arr[i], ...(upd || {}), brand_id: brand.id };
      this.emit();
      return brand;
    } catch (e) { console.warn('auto brand skipped:', e.message); return null; }
  }
  /* v6.41: البراند هو المنتج. براند المنتج = براند نشط يحمله وهذا المنتج أصله */
  productBrand(product) {
    if (!this.brandsEnabled || !product?.brand_id) return null;
    const b = this.brands.find(x => String(x.id) === String(product.brand_id));
    return b && String(this.brandOrigin(b.id)?.id) === String(product.id) ? b : null;
  }
  /* اختيار المنتج برانداً أو إلغاؤه. الإلغاء يُخفي البراند (is_active=false) ولا يمسح شيئاً:
     وسومه وخطته تبقى، وإعادة اختياره تُرجعه كما كان. */
  async setProductBrand(product, on) {
    if (!this.brandsEnabled || !product) return null;
    const cur = product.brand_id ? (this.full.brands || []).find(x => String(x.id) === String(product.brand_id)) : null;
    if (on) {
      const ownsCur = cur && String(this.brandOrigin(cur.id)?.id) === String(product.id);
      if (ownsCur && cur.is_active === false) {
        await this.actUpdate('brands', cur.id, { is_active: true }, `إعادة «${product.name}» برانداً`);
        return cur;
      }
      if (ownsCur) return cur;
      if (cur) {                                    /* يحمل براند منتج آخر (نشطاً أو مخفياً): يُفصل ليأخذ براندَه */
        await this.actUpdate('products', product.id, { brand_id: null });
        product = (this.full.products || []).find(r => String(r.id) === String(product.id)) || { ...product, brand_id: null };
      }
      this.assertWrite();
      this.markLocalWrite();
      return this.ensureProductBrand(product);
    }
    const b = this.productBrand(product);
    if (!b) return null;
    await this.actUpdate('brands', b.id, { is_active: false }, `إلغاء «${product.name}» كبراند`);
    return b;
  }
  /* ما يحمله البراند غير منتجه الأصل: تطبيقاته ووسومه، وخطته */
  brandFootprint(brandId) {
    const id = String(brandId);
    const origin = this.brandOrigin(id);
    const tagged = ['products', 'initiatives', 'projects'].flatMap(tb => (this.full?.[tb] || [])
      .filter(r => r.is_active !== false && String(r.brand_id) === id && String(r.id) !== String(origin?.id)));
    const b = (this.full?.brands || []).find(x => String(x.id) === id);
    const tasks = (this.full?.tasks || []).filter(t => !t.done && t.link_level === 'brand' && String(t.link_id) === id);
    return { tagged, plan: b?.planner_project_id || null, tasks };
  }
  get conceptArchiveEnabled() { return !!this.full?.features?.conceptArchive; }
  /* v6.41: مفاهيم المجلس الحالي المؤرشفة — v6.64: غلاف على archived() */
  archivedConcepts(councilId = this.councilId) {
    return this.archived(councilId, { kinds: ['concepts'] });
  }

  /* ─── 🗄 دورة الحياة (v6.64): نشط ← موقوف ← مؤرشف ─────────────
     الحالة المخزّنة لكل سجل وحده؛ الأبناء يُخفون بالتوريث (lifecycle-model) ويعودون باستعادة الأب. */
  get lifecycleEnabled() { return !!this.full?.features?.lifecycle; }
  /* الجدول من النوع الإداري أو من اسم الجدول؛ العمل يُبحث في جداوله الثلاثة */
  _tableOf(kind, id) {
    const T = { council: 'councils', portfolio: 'portfolios', line: 'concepts', brand: 'brands', formation: 'formations' };
    if (T[kind]) return T[kind];
    if (kind === 'work') return ITEM_TABLES.find(t => (this.full?.[t] || []).some(r => String(r.id) === String(id))) || null;
    return kind;
  }
  _row(tb, id) { return (this.full?.[tb] || []).find(r => String(r.id) === String(id)) || null; }
  /* المؤرشف بنفسه (لا تبعاً لأبيه) في مجلس، من كل الأنواع، الأحدث أولاً. councilId=null = كل المجالس */
  archived(councilId = this.councilId, { kinds = ['councils', 'portfolios', 'concepts', ...ITEM_TABLES, 'brands', 'formations'] } = {}) {
    const f = this.full || {};
    const KIND = { councils: 'council', portfolios: 'portfolio', concepts: 'line', brands: 'brand', formations: 'formation' };
    const out = [];
    for (const tb of kinds) {
      for (const r of f[tb] || []) {
        if (r.deleted_at || r.is_active === false && tb !== 'councils' && tb !== 'brands' || ownStatus(r) !== 'archived') continue;
        if (councilId != null && tb !== 'brands') {
          const c = tb === 'councils' ? r.id : councilOf(f, { ...r, _tb: tb }, DEFAULT_COUNCIL);
          if (c !== councilId) continue;
        }
        out.push({ ...r, _tb: tb, _kind: KIND[tb] || 'work' });
      }
    }
    return out.sort((a, b) => String(b.archived_at || '').localeCompare(String(a.archived_at || '')));
  }
  /* { own, effective, inheritedFrom } */
  statusOf(tb, id) {
    const row = this._row(tb, id);
    return row ? this.life.info(tb, row) : { own: 'active', effective: 'active', inheritedFrom: null };
  }
  async setStatus(tb, ids, status, { batch = null, audit = true } = {}) {
    if (!['active', 'paused', 'archived'].includes(status)) throw new Error('حالة غير معروفة: ' + status);
    this.assertWrite();
    this.markLocalWrite();
    const list = [].concat(ids).filter(x => x != null);
    const arc = status === 'archived' ? (batch || uid('arc')) : null;
    const lifecycle = this.lifecycleEnabled;
    const at = new Date().toISOString(), by = this.auth?.user?.email || null;
    const names = [];
    for (const id of list) {
      const cur = this._row(tb, id);
      let patch = statusPatch(status, { at, by, batch: arc, prev: ownStatus(cur) });
      /* قبل ترحيل v6.64: المفهوم وحده يؤرشف (archived_at)، ولا إيقاف */
      if (!lifecycle) {
        if (tb !== 'concepts' || status === 'paused') throw new Error('يحتاج ترحيل دورة الحياة (v6.64)');
        patch = status === 'archived' ? { archived_at: at, archived_by: by } : { archived_at: null, archived_by: null };
      }
      const row = await this.adapter.update(tb, id, patch);
      const local = this._row(tb, id);
      if (local) { Object.assign(local, patch, row || {}); names.push(nameOf(local)); }
    }
    this.emit();
    if (audit && list.length) {
      await this.logAudit({ action: `status_${status}`, entity_type: tb, entity_id: list.length === 1 ? String(list[0]) : null,
        summary_ar: auditSum.statusSummary(status, names, list.length) }).catch(softFail('store:1156'));
    }
    return arc;
  }
  /* الأرشفة تكتب الصفوف المحددة وحدها؛ الأبناء يُخفون بالتوريث */
  archive(kind, ids) { const l = [].concat(ids); return this.setStatus(this._tableOf(kind, l[0]), l, 'archived'); }
  pause(kind, ids)   { const l = [].concat(ids); return this.setStatus(this._tableOf(kind, l[0]), l, 'paused'); }
  resume(kind, ids)  { const l = [].concat(ids); return this.setStatus(this._tableOf(kind, l[0]), l, 'active'); }
  /* الاستعادة من الأرشيف: كل ما يحمل الدفعة نفسها، أو السجل وحده (سجل قديم بلا دفعة) */
  async restoreArchived(batchOrRow, kind = null) {
    const f = this.full || {};
    const tables = ['councils', 'portfolios', 'concepts', ...ITEM_TABLES, 'brands', 'formations', 'individuals', 'entities'];
    let groups = {};
    const batch = typeof batchOrRow === 'string' ? batchOrRow : batchOrRow?.archived_batch;
    if (batch) {
      for (const tb of tables) for (const r of f[tb] || []) if (r.archived_batch === batch) (groups[tb] ||= []).push(r);
    }
    if (!Object.keys(groups).length && batchOrRow && typeof batchOrRow === 'object') {
      const tb = batchOrRow._tb || this._tableOf(kind, batchOrRow.id);
      groups = { [tb]: [this._row(tb, batchOrRow.id) || batchOrRow] };
    }
    /* كل صف يعود إلى حالته قبل الأرشفة (الموقوف يبقى موقوفاً) */
    let n = 0;
    const cid = this.councilId;
    for (const [tb, rows] of Object.entries(groups)) {
      for (const st of ['active', 'paused']) {
        const ids = rows.filter(r => restoredStatus(r) === st).map(r => r.id);
        if (ids.length && this.councilId !== cid) this.setCouncil(cid);   /* إعادة رسم بين دفعتين */
        if (ids.length) { await this.setStatus(tb, ids, st); n += ids.length; }
      }
    }
    return n;
  }

  /* دمج مجلس مكرر في آخر (للمالك): ينقل المحافظ والمفاهيم والتشكيلات والقرارات، ثم ينقل المصدر إلى المحذوفات */
  async mergeCouncils(src, dst) {
    if (this.auth && !this.auth.isOwner) throw new Error('دمج المجالس للمالك وحده');
    if (!src || !dst || String(src) === String(dst)) throw new Error('اختر مجلساً مختلفاً للدمج');
    const all = this.full?.councils || [];
    const s = all.find(c => c.id === src && !c.deleted_at), d = all.find(c => c.id === dst && !c.deleted_at);
    if (!s || !d) throw new Error('أحد المجلسين غير موجود أو محذوف');
    if (ownStatus(d) === 'archived') throw new Error('المجلس الهدف مؤرشف؛ استعده أولاً');
    this.assertOnline('merge');
    /* v6.69 (PM-2/T2): تعديلات الطابور تحمل council_id القديم، فتُعاد بعد الدمج إلى مجلس محذوف */
    if (this.pendingWrites > 0) throw Object.assign(new Error('لديك تعديلات بانتظار الإرسال؛ أرسلها أو احسمها قبل دمج المجالس'), { code: 'OUTBOX_PENDING' });
    this.markLocalWrite();
    const batch = 'merge-' + src;
    const del = { deleted_at: new Date().toISOString(), deleted_by: this.auth?.user?.email || null, deleted_batch: batch, is_active: false };
    let moved = 0;
    if (this.adapter.mergeCouncils) {
      moved = await this.adapter.mergeCouncils(src, dst);
      for (const tb of ['portfolios', 'concepts', 'formations', 'decisions'])
        for (const r of this.full[tb] || []) if (r.council_id === src) r.council_id = dst;
      Object.assign(s, del);
    } else {
      for (const tb of ['portfolios', 'concepts', 'formations', 'decisions']) {
        for (const r of this.full[tb] || []) {
          if (r.council_id !== src) continue;
          await this.adapter.update(tb, r.id, { council_id: dst });
          r.council_id = dst; moved++;
        }
      }
      await this.adapter.mergeFollow?.(src, dst);   /* v6_115: المجلس المتابع ينتقل مع الدمج */
      await this.adapter.update('councils', src, del);
      Object.assign(s, del);
    }
    if (sharingOn(this.full)) await this.reload().catch(softFail('merge:reload'));   /* المتابعة والانتماء ينقلهما الخادم */
    if (this.councilId === src) { this.councilId = dst; prefs.set(COUNCIL_KEY, dst); }
    sweepTrash(this.full);
    this.emit();
    await this.logAudit({ action: 'council_merge', entity_type: 'councils', entity_id: String(src),
      summary_ar: auditSum.mergeSummary(nameOf(s), nameOf(d), moved) }).catch(softFail('store:1223'));
    return moved;
  }
  get brandPlansEnabled() { return this.brandsEnabled && !!this.full?.features?.brandPlans; }

  /* أصل البراند: أقدم منتج يحمله */
  brandOrigin(brandId) {
    return (this.full?.products || []).filter(p => p.is_active !== false && String(p.brand_id) === String(brandId))
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))[0] || null;
  }

  async actUpdate(table, id, patch, summary) {
    /* v6.74: مدير العمل يعدّل حقول عمله مباشرة (لا مقترح)، بلا الحقول البنيوية */
    const asPm = ['products', 'initiatives', 'projects'].includes(table) && !this.canWrite && this.isPmOf(id);
    if (asPm && pm.pmPatchBlocked(patch, ['products', 'initiatives', 'projects'].flatMap(t => this.full?.[t] || []).find(r => String(r.id) === String(id))).length) throw new Error('مدير المشروع يعدّل حقول العمل فقط؛ النقل والأرشفة لمن يكتب في المجلس');
    if (!asPm && await this._maybePropose('update', table, id, patch, summary)) return null;
    if (!asPm) this.assertWrite();
    this.markLocalWrite();
    const before = table === 'products' ? (this.full.products || []).find(r => String(r.id) === String(id)) : null;
    const row = await this.adapter.update(table, id, patch);
    if (row) {
      const arr = this._arr(table);
      const idx = arr.findIndex(r => String(r.id) === String(id));
      if (idx > -1) arr[idx] = { ...arr[idx], ...row };
      reflectSeatCompletion(this.full, table, row);
      this.emit();
    }
    /* v6.12: إعادة تسمية المنتج الأصل تُعيد تسمية براندِه إن كان يحمل اسمه */
    if (row && before && patch.name && before.brand_id && this.brandsEnabled) {
      const b = (this.full.brands || []).find(x => String(x.id) === String(before.brand_id));
      if (b && b.name === before.name && this.brandOrigin(b.id)?.id === before.id) {
        try { await this.actUpdate('brands', b.id, { name: patch.name }); } catch (e) { console.warn('brand rename skipped:', e.message); }
      }
    }
    return row;
  }
  /* ─── 🗑 المحذوفات (v6.48) ─────────────────────────────────────
     الحذف يختم السجل deleted_at فينتقل إلى المحذوفات، ويُستعاد خلال مدة الاحتفاظ ثم يُحذف نهائياً.
     ما يُحذف داخل withBatch يحمل دفعة واحدة فيُستعاد معاً (مفهوم وأعماله). */
  get trashEnabled() { return !!this.full?.features?.trash; }
  get retentionDays() { return normRetention(this.full?.settings?.trash_retention_days); }
  get trashNote() {
    return this.trashNoteFor(null);
  }
  /* v6.64: مدة الاحتفاظ بحسب الجدول (90 للمحافظ والمجالس) */
  retentionOf(tb) { return retentionFor(tb, this.full?.settings?.trash_retention_days); }
  trashNoteFor(tb) {
    return this.trashEnabled ? `ينتقل إلى 🗑 المحذوفات، وتستطيع استعادته خلال ${this.retentionOf(tb)} يوماً ثم يُحذف نهائياً.` : 'لا يمكن التراجع عن الحذف.';
  }
  /* محذوفات المجلس الحالي، والعامة (الأفراد والكيانات والبراندات) */
  trash(councilId = this.councilId) {
    const f = this.full || {};
    /* v6.64: المجلس المحذوف أو المدموج يظهر في كل المجالس (لا مجلس حياً يتبعه) */
    return (f.trash || []).filter(t => { if (t._tb === 'councils') return true; const c = councilOf(f, t, DEFAULT_COUNCIL); return c == null || c === councilId; });
  }
  async withBatch(fn) {
    const outer = this._batch;
    this._batch = outer || uid('del');
    try { return await fn(this); } finally { this._batch = outer; }   /* fn(s): المتجر الذي تحمل كتاباته معرّف العملية (one-op.js) */
  }
  async restoreTrash(entry) {
    this.assertWrite();
    this.markLocalWrite();
    const rows = batchOf(this.full.trash || [], entry);
    /* v6.64: استعادة المحفظة والمجلس للمالك وحده (يطابق حارس القاعدة wb_soft_delete_owner_guard) */
    if (this.auth && !this.auth.isOwner && rows.some(t => t._tb === 'portfolios' || t._tb === 'councils'))
      throw new Error('استعادة المحفظة أو المجلس للمالك وحده');
    for (const t of rows) {
      const patch = { deleted_at: null, deleted_by: null, deleted_batch: null, ...(SOFT_TABLES.has(t._tb) ? { is_active: true } : {}) };
      await this.adapter.update(t._tb, t.id, patch);
      Object.assign(t, patch);
    }
    this.emit();
    await this.logAudit({ action: 'trash_restore', entity_type: entry._tb, entity_id: String(entry.id),
      summary_ar: auditSum.trashRestoreSummary(nameOf(entry), rows.length) });
    return rows.length;
  }
  /* الحذف النهائي (بلا رجعة): الأبناء قبل الآباء */
  async purgeTrash(entries, { audit = true } = {}) {
    this.assertWrite();
    if (this.auth && !this.auth.isOwner) throw new Error('الحذف النهائي للمالك وحده');   /* v6.64: يطابق حارس القاعدة */
    this.assertOnline('purge');
    this.markLocalWrite();
    const done = [];
    for (const t of purgeOrder(entries)) {
      try { await (this.adapter.purge ? this.adapter.purge(t._tb, t.id) : this.adapter.remove(t._tb, t.id)); done.push(t); }
      catch (e) { console.warn('purge failed:', t._tb, t.id, e.message); }
    }
    const gone = new Set(done.map(t => t._tb + ':' + t.id));
    this.full.trash = (this.full.trash || []).filter(t => !gone.has(t._tb + ':' + t.id));
    this.emit();
    if (audit && done.length) await this.logAudit({ action: 'trash_purge', entity_type: 'trash',
      summary_ar: auditSum.trashPurgeSummary(done.map(nameOf)) });
    return { done: done.length, failed: entries.length - done.length };
  }
  /* ما تجاوز مدة الاحتفاظ يُحذف نهائياً عند إقلاع المالك */
  async purgeExpired(now = Date.now()) {
    if (!this.trashEnabled || (this.auth && !this.auth.isOwner)) return 0;   /* المالك وحده، لأنها تشمل كل المجالس */
    if (!this.online) return 0;   /* الحذف النهائي يحتاج اتصالاً؛ يُعاد عند الإقلاع التالي */
    const old = (this.full.trash || []).filter(t => isExpired(t, this.retentionOf(t._tb), now));
    if (!old.length) return 0;
    const r = await this.purgeTrash(old, { audit: false });
    if (r.done) await this.logAudit({ action: 'trash_auto_purge', entity_type: 'trash',
      summary_ar: auditSum.autoPurgeSummary(r.done, this.retentionDays) });
    return r.done;
  }
  async setRetention(days) {
    this.assertWrite();
    this.assertOnline('settings');
    const v = normRetention(days);
    if (this.adapter.setSetting) await this.adapter.setSetting('trash_retention_days', v);
    (this.full.settings ||= {}).trash_retention_days = v;
    this.emit();
    await this.logAudit({ action: 'trash_retention', entity_type: 'settings', summary_ar: auditSum.retentionSummary(v) });
  }

  async actRemove(table, id) {
    this.assertWrite();
    this.markLocalWrite();
    if (this.trashEnabled && TRASH_TABLES.includes(table)) {
      const patch = { deleted_at: new Date().toISOString(), deleted_by: this.auth?.user?.email || null,
        deleted_batch: this._batch || uid('del'), ...(SOFT_TABLES.has(table) ? { is_active: false } : {}) };
      await this.adapter.update(table, id, patch);
      const row = this._arr(table).find(r => String(r.id) === String(id));
      if (row) Object.assign(row, patch);
      this.emit();
      return true;
    }
    await this.adapter.remove(table, id);
    if (['concepts','products','initiatives','projects'].includes(table)) {
      /* soft delete — mark inactive in local cache */
      const arr = this._arr(table);
      const idx = arr.findIndex(r => String(r.id) === String(id));
      if (idx > -1) arr[idx].is_active = false;
    } else {
      this.full[table] = this._arr(table).filter(r => String(r.id) !== String(id));
    }
    this.emit();
    return true;
  }

  /* ─── Composite actions (M:N) ───────────────────────────────── */
  async actAddMember(formationId, individualId) {
    this.assertWrite();
    this.markLocalWrite();
    const sort_order = nextOrder(this._arr('formation_members').filter(m => m.formation_id === formationId));   /* v6.65: في الآخر */
    if (this.adapter.addMember) {
      await this.adapter.addMember(formationId, individualId, sort_order);
    }
    if (!this._arr('formation_members').find(m => m.formation_id === formationId && m.individual_id === individualId)) {
      this.full.formation_members.push({ formation_id:formationId, individual_id:individualId, sort_order });
    }
    this.emit();
  }
  async actRemoveMember(formationId, individualId) {
    this.assertWrite();
    this.markLocalWrite();
    if (this.adapter.removeMember) {
      await this.adapter.removeMember(formationId, individualId);
    }
    this.full.formation_members = this._arr('formation_members')
      .filter(m => !(m.formation_id === formationId && m.individual_id === individualId));
    this.emit();
  }
  async actAddEntityToFormation(formationId, entityId) {
    this.assertWrite();
    this.markLocalWrite();
    const sort_order = nextOrder(this._arr('formation_entities').filter(e => e.formation_id === formationId));   /* v6.65 */
    if (this.adapter.addFormationEntity) {
      await this.adapter.addFormationEntity(formationId, entityId, sort_order);
    }
    if (!this._arr('formation_entities').find(e => e.formation_id === formationId && e.entity_id === entityId)) {
      this.full.formation_entities.push({ formation_id:formationId, entity_id:entityId, sort_order });
    }
    this.emit();
  }
  async actRemoveEntityFromFormation(formationId, entityId) {
    this.assertWrite();
    this.markLocalWrite();
    if (this.adapter.removeFormationEntity) {
      await this.adapter.removeFormationEntity(formationId, entityId);
    }
    this.full.formation_entities = this._arr('formation_entities')
      .filter(e => !(e.formation_id === formationId && e.entity_id === entityId));
    this.emit();
  }

  /* ─── Realtime (v4.3) ───────────────────────────────────────── */
  /* يبدأ قنوات البث. كل حدث يُطبَّق على صفه وحده (applyRemote) ولو كان صدى كتابة من هذا التبويب: التطبيق نفسه لا يغيّر شيئاً حينها.
     emit() هو الذي يعيد الرسم، ويؤجله auto-refresh.js ما دام المستخدم يكتب أو يفتح نافذة؛ فلا يعيد onRemoteChange رسم الصفحة.
     onState(name, { joined, ok }): حال كل قناة. onCards(): تغيّر سطر في جداول البطاقات أو المقاعد. */
  async startRealtime(onRemoteChange, { onState, onCards } = {}) {
    if (!this.adapter.subscribe) return false;
    /* v6.1: تحديث تزايدي — يُطبَّق السجل المتغيّر وحده بدل إعادة تحميل
       الجداول كلها. التطبيق idempotent فصدى كتابات هذا التبويب لا يغيّر شيئاً.
       الدفعات تُجمع وتُرسم مرة واحدة؛ التبويب المخفي يؤجل الرسم لحين العودة. */
    const flush = () => {
      if (document.hidden) { this._rtPending = true; return; }
      this._rtPending = false;
      this.emit();
      onRemoteChange?.();
    };
    if (!this._rtVisBound) {   /* قبل جواب الاشتراك ومهما كان: التأكيد قد يتأخر، والأحداث تصل بعده */
      this._rtVisBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this._rtPending) flush();
      });
    }
    return this.adapter.subscribe((payload) => {
      let changed;
      const was = audienceOf(this.full, payload);
      try { changed = this.applyRemote(payload); if (changed === true && was !== audienceOf(this.full, payload)) changed = null; }
      catch (e) { console.warn('realtime patch failed, full reload:', e.message); changed = null; }
      if (changed === false) return;              /* صدى أو لا جديد */
      if (CARD_EVENTS.has(payload?.table)) onCards?.();
      if (changed === null) this._rtFull = true;   /* حدث لاحق في المهلة نفسها لا يلغي التحميل الكامل */
      clearTimeout(this._rtTimer);
      this._rtTimer = setTimeout(async () => {
        const full = this._rtFull; this._rtFull = false;
        if (full) {                   /* حدث غير معروف: تحميل كامل احتياطي */
          try { await loadFull(this); }
          catch (e) { console.warn('realtime reload failed:', e.message); return; }
        }
        flush();
      }, 250);
    }, onState);
  }

  /* يطبّق حدث postgres_changes على this.full.
     يعيد true إن تغيّر شيء، false إن لم يتغيّر، null إن تعذّر فهمه. */
  applyRemote(payload) {
    const db = payload?.table;
    const ev = payload?.eventType;
    const nw = payload?.new && Object.keys(payload.new).length ? payload.new : null;
    const old = payload?.old && Object.keys(payload.old).length ? payload.old : null;
    if (!db || !ev) return null;

    if (db === 'wb_items') {
      const id = String((nw || old)?.id ?? '');
      if (!id) return null;
      let prev = null;
      /* v6.48: المحذوف يعود سجلاً عادياً هنا ثم يكنسه _project إلى المحذوفات */
      const ti = (this.full.trash || []).findIndex(t => ITEM_TABLES.includes(t._tb) && String(t.id) === id);
      if (ti > -1) { const { _tb, ...row } = this.full.trash[ti]; prev = row; this.full.trash.splice(ti, 1); }
      for (const t of ITEM_TABLES) {
        const arr = this._arr(t);
        const i = arr.findIndex(r => String(r.id) === id);
        if (i > -1) { prev = arr[i]; arr.splice(i, 1); }
      }
      const keep = ev !== 'DELETE' && nw && (nw.is_active !== false || nw.deleted_at) && KIND_TABLE[nw.entity_type];
      if (keep) this._arr(KIND_TABLE[nw.entity_type]).push(prev ? { ...prev, ...nw } : nw);
      return !(keep && prev && JSON.stringify(prev) === JSON.stringify({ ...prev, ...nw }));
    }

    const table = DB_TABLE[db];
    if (!table) return null;
    const arr = this._arr(table);
    const ref = nw || old;
    if (!ref) return null;
    const key = rowKey(table, ref);
    const tr = this.full.trash || [];
    const ti = tr.findIndex(t => t._tb === table && rowKey(table, t) === key);
    if (ti > -1) { const { _tb, ...row } = tr[ti]; tr.splice(ti, 1); if (ev !== 'DELETE') arr.push(row); }
    const i = arr.findIndex(r => rowKey(table, r) === key);
    /* G: الجداول الجديدة تُحمَّل بلا المحذوف ناعماً (deleted_at IS NULL)؛ الحذف الناعم يُزيل الصف */
    if (ev === 'DELETE' || (table === 'concepts' && nw?.is_active === false && !nw.deleted_at) || (NEW_SOFT.has(table) && nw?.deleted_at && table !== 'affiliation_log')) {
      if (i === -1) return ti > -1;
      arr.splice(i, 1);
      return true;
    }
    if (!nw) return null;
    if (i === -1) { arr.push(nw); return true; }
    const merged = { ...arr[i], ...nw };
    if (JSON.stringify(arr[i]) === JSON.stringify(merged)) return false;
    arr[i] = merged;
    return true;
  }

  /* ─── Export / Import (v4.3) ────────────────────────────────── */
  exportSnapshot() {
    const data = structuredClone(this.full);   /* v6.1: كل المجالس */
    delete data.baselines;   /* history stays server-side */
    delete data.audit_log;
    if (sharingOn(this.full) && data.tasks) data.tasks = structuredClone(writtenTasks(this));   /* مهام غيري ليست نسختي، ولا تُستعاد باسمي */
    return {
      meta: {
        app: 'manzuma-workbench',
        version: 4,
        exported_at: new Date().toISOString()
      },
      data
    };
  }

  async importSnapshot(parsed) {
    this.assertWrite();
    if (!parsed || parsed.meta?.app !== 'manzuma-workbench' || !parsed.data) {
      throw new Error('ملف غير صالح — ليس نسخة احتياطية من الورشة');
    }
    { const f = this.full?.features; if (f?.cardsUnread || f?.cardAnswersUnread) throw new Error('تعذّر التحقق من ملفات البطاقات في القاعدة، فلم يُستعد شيء. حدّث الصفحة ثم أعد المحاولة');
      if (f?.unifyUnread) throw new Error('تعذّر التحقق من الأعمال الموحدة في القاعدة، فلم يُستعد شيء. حدّث الصفحة ثم أعد المحاولة'); }
    const clash = unifyClash(this.full, parsed.data); if (clash.length) throw new Error(clashText(clash));   /* v6_120: قبل أول كتابة */
    const uni = unifyRestore(this.full, parsed.data), left = uni.left.map(p => ({ id: p.from, why: `«${p.name}» موحّد في النسخة، ووسم التوحيد يحتاج ملف v6_120` }));
    if (uni.old.length) left.push(...uni.old.map(id => ({ id, why: uni.old.length === 1 ? 'سجل واحد موحّد بقي كما هو' : 'سجلات موحّدة بقيت كما هي' })));
    this.markLocalWrite();
    const counts = await this.adapter.importSnapshot(restoreShape(parsed.data, { sharing: sharingOn(this.full), owner: this.auth ? !!this.auth.isOwner : true, cards: !!this.full?.features?.cards, answers: !!this.full?.features?.cardAnswers, unify: !!this.full?.features?.unify, unified: uni.old }));
    if (uni.pairs.length) {   /* آخر خطوة: قديم لم يكن هنا دخل مؤرشفاً، فيعود وسمه */
      const name = (id) => uni.pairs.find(p => p.from === String(id))?.name || id; let skipped;
      try { skipped = (await this.adapter.unifyCall('mark', { p_pairs: uni.pairs.map(({ kind, from, into }) => ({ kind, from, into })) }))?.skipped || []; } catch (e) { console.warn('unify mark:', e.message); skipped = uni.pairs.map(p => p.from); }
      left.push(...skipped.map(id => ({ id, why: `لم يعد وسم توحيد «${name(id)}»` })));
    }
    if (left.length && counts) counts.skipped = [...(counts.skipped || []), ...left];
    await this.reload();
    return counts;
  }

  /* ─── Audit ─────────────────────────────────────────────────── */
  async logAudit(entry) {
    const row = await this.adapter.logAudit({
      ...entry,
      actor: entry.actor || this.auth?.user?.email || 'workbench-user',
      created_at: new Date().toISOString()
    });
    if (row) {
      const log = this._arr('audit_log');
      log.unshift(row);
      if (log.length > 200) log.length = 200;
      this.state.audit_log = log;
    }
    return row;
  }

  /* ─── Baseline (v6.105، م7): خطوط الأساس لقطات معتمدة (wb_baseline)؛ أُزيل wb_baselines ومسار setBaseline ─── */
  /* v6.90 (م6): خط الأساس المعتمد لنطاق المجلس (wb_baseline) ولقطته — لا يُحمَّل إلا عند وجوده؛ يُبلَّغ بالتغيّر وحده */
  async loadCmp(councilId = this.councilId) {
    const ad = this.adapter;
    if (typeof ad?.listSnapBaselines !== 'function' || typeof ad?.getSnapshotRows !== 'function') return null;
    const bl = activeBaseline(await ad.listSnapBaselines({ scope_type: 'council', scope_id: councilId }), 'council', councilId);
    const prev = this.cmp;
    if (!bl) { this.cmp = null; if (prev) { this.emit(); if (typeof window !== 'undefined') window.dispatchEvent(new Event('manzuma:baseline-data')); } return null; }
    if (prev && prev.councilId === councilId && prev.baseline?.id === bl.id) return prev;
    const rows = await ad.getSnapshotRows(bl.snap_id);
    if (councilId !== this.councilId) return null;   /* تبدّل المجلس أثناء التحميل */
    this.cmp = { councilId, baseline: bl, rows };
    this.emit();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('manzuma:baseline-data'));   /* v6.105: «اليوم» يرسم البطاقة */
    return this.cmp;
  }

  /* Compare current state to baseline → list of changes { table, kind: add|remove|modify, id, baseline, current }.
     v6.105 (م7): المقارنة بلقطة الخط المعتمد للمجلس وحدها؛ بلا خط معتمد فلا تغييرات. */
  diffFromBaseline() {
    if (!this.cmp || this.cmp.councilId !== this.councilId) return [];
    const live = buildMembers(this.full || {}, 'council', this.councilId, { defaultCouncil: DEFAULT_COUNCIL }) || [];
    return toLegacyChanges(diffMembers(this.cmp.rows || [], live, { live: true }).rows);
  }
}

/* «سجل المنصة»: كل فعل من هذه يكتب صفوفاً كثيرة، فيُسجَّل عملية واحدة (one-op.js). الأسماء والأجسام كما هي */
for (const name of ['_applyOps', 'undoStructure', 'setStatus', 'restoreArchived', 'purgeTrash', 'withBatch', 'restoreTrash', 'actReorder']) {
  const body = Store.prototype[name];
  Store.prototype[name] = function (...args) { return inOneOp(this, (s) => body.apply(s, args)); };
}
