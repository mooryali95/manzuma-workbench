/**
 * supabase-adapter.js
 * Manzuma Strategic Workbench — Supabase backend.
 *
 * DECOUPLED FROM CLICKUP:
 *   The workbench owns its data in wb_* tables and never reads or writes
 *   the ClickUp-synced tables (bot_entities, pm_snapshots, pm_lists_config…).
 *
 * Future manual linking (phase 2):
 *   wb_concepts.linked_bot_entity_id and wb_items.linked_bot_entity_id
 *   are nullable FKs to bot_entities — a picker UI will populate them
 *   to connect a workbench item to its ClickUp counterpart.
 *
 * Mapping (in-app table → database table):
 *   concepts                        → wb_concepts
 *   products | initiatives | projects → wb_items (entity_type column)
 *   formations                      → wb_formations
 *   formation_members / _entities   → wb_formation_members / _entities
 *   project_phases                  → wb_project_phases
 *   individuals / entities          → wb_individuals / wb_entities
 *   portfolios / audit_log / baselines → wb_*
 */

import { restorable, NEW_TABLES, NEW_TBL, RESTORE_AFTER, INSERT_ONLY, restorePlan, newRealtimeTables } from './realtime-tables.js';   /* G */
import { hexOf } from '../baseline-model.js';   /* v6.85 */
import { DataAdapter } from './adapter.js';
import { goneText } from '../outbox-model.js';
import { SUPABASE } from '../../config.js';
import { opClient } from '../one-op.js';   /* «سجل المنصة»: معرّف العملية */
import { AMOUNTS_ENABLED } from '../finance-model.js';   /* v6.76 */
const CO_COLS = 'id, item_id, ruya_project_id, description, change_type, duration_impact, status, gov_decision_id, created_at, as_of, synced_at';

/* v6.18: مفاتيح المرور تتطلب ≥ 2.105.
   v6.43.1: المكتبة مجمّعة محلياً (js/vendor) ومخزنة مع ملفات المنصة، فلا يتوقف الإقلاع على esm.sh؛
   esm.sh احتياط فقط إن تعذّر الملف المحلي. */
const SUPABASE_LOCAL = '../vendor/supabase-js-2.117.2.js';
const SUPABASE_ESM = 'https://esm.sh/@supabase/supabase-js@2.117.2';

/* In-app table → DB table (1:1 tables) */
const TBL = {
  ...NEW_TBL,
  workshops:          'wb_workshops',   /* W1 (v6_98) */
  item_links:         'wb_item_links',  /* S-2 (v6_99) */
  resource_orgs: 'wb_resource_orgs',
  council_terms: 'wb_council_terms',
  council_orgs: 'wb_council_orgs',
  council_seats:      'wb_council_seats',  /* U3 (v6_100) */
  council_reqs:       'wb_council_reqs',   /* U4 (v6_102) */
  req_templates:      'wb_req_templates',  /* U4 (v6_102) */
  brand_orgs:           'wb_brand_orgs',            /* U5 (v6_103) */
  brand_stages:         'wb_brand_stages',          /* U5 (v6_103) */
  brand_relation_kinds: 'wb_brand_relation_kinds',  /* U5 (v6_103) */
  affiliation_log:    'wb_affiliation_log',  /* U2 (v6_101) */
  portfolios:         'wb_portfolios',
  individuals:        'wb_individuals',
  entities:           'wb_entities',
  formations:         'wb_formations',
  formation_members:  'wb_formation_members',
  formation_entities: 'wb_formation_entities',
  project_phases:     'wb_project_phases',
  audit_log:          'wb_audit_log',
  concepts:           'wb_concepts',
  councils:           'wb_councils',   /* v6.1 */
  decisions:          'wb_decisions',   /* v6.7 */
  brands:             'wb_brands',     /* v6.10 */
  tasks:              'wb_tasks',      /* v6.10: لكاتبها، ومع v6_115 لمن شاركها معه (RLS) */
  risks:              'wb_risks',      /* v6.70: سجل المخاطر */
  orgs:               'wb_orgs',       /* v6.71: الكيانات */
  council_kinds:      'wb_council_kinds',
  portfolio_kinds:    'wb_portfolio_kinds'
};

/* Item categories share wb_items; entity_type distinguishes them */
const ITEM_KIND = { products:'منتج', initiatives:'مبادرة', projects:'مشروع' };

/* v6.70: صفوف المبالغ (لمن يملك «المالية») + النسب للبقية، صف واحد لكل عمل */
export function mergeFinance(full = [], pct = [], canFinance = false) {
  const by = new Map();
  if (canFinance) for (const r of full) by.set(String(r.item_id), { ...r, item_id: String(r.item_id) });
  for (const p of pct) {
    const k = String(p.item_id);
    if (by.has(k)) continue;
    by.set(k, { ...p, item_id: k, value_hidden: p.value_kind === 'amount', _masked: true });
  }
  return [...by.values()];
}

/* R14: جلب بصفحات (PostgREST يقطع عند max-rows=1000 بصمت). page(a, b) يبني الطلب لمدى الصفوف [a, b].
   يتوقف عند صفحة ناقصة أو عند السقف max؛ truncated = بلغ السقف وقد يبقى غيره (يُحذَّر منه في الواجهة). */
export const PAGE_ROWS = 1000;
/* v6.74 (الأداء): سقف معقول للجدول الواحد — 50 صفحة؛ ما فوقه يُعلَن «مقطوعاً» في الواجهة */
export const FETCH_MAX = 50 * PAGE_ROWS;
export async function fetchPaged(page, { size = PAGE_ROWS, max = FETCH_MAX, onProgress } = {}) {
  const data = [];
  for (let a = 0; a < max; a += size) {
    const r = await page(a, Math.min(a + size, max) - 1);
    if (r?.error) return a === 0 ? { data: null, error: r.error, truncated: false } : { data, error: null, truncated: true };
    const rows = r?.data || [];
    data.push(...rows);
    try { onProgress?.(data.length); } catch {}
    if (rows.length < Math.min(size, max - a)) return { data, error: null, truncated: false };
  }
  return { data, error: null, truncated: true };
}

/* v6.74: جلب كامل مرتّب — build() يبني الطلب (الجدول والمرشحات والترتيب الأساسي)، ويُضاف مفتاح
   ترتيب ثابت فريد (key) قبل range كي لا تتكرر الصفوف أو تسقط بين الصفحات. */
export function fetchAll(build, { key = 'id', ...opts } = {}) {
  const keys = [].concat(key);
  return fetchPaged((a, b) => { let q = build(); for (const k of keys) q = q.order(k); return q.range(a, b); }, opts);
}

/* R9/SEC-1: صفوف الجدول (لمن يملك «المالية») + «الحالة فقط» لما لم يظهر منها (بلا معرّف «رؤية» ولا نسبة) */
export function mergeLinkStatus(rows = [], statusRows = []) {
  const out = rows.map(r => ({ ...r, item_id: String(r.item_id) }));
  const seen = new Set(out.map(r => r.item_id));
  for (const s of statusRows) {
    const id = String(s.item_id);
    if (!seen.has(id)) { seen.add(id); out.push({ item_id: id, status: s.status, ruya_project_id: null, status_only: true }); }
  }
  return out;
}

export class SupabaseAdapter extends DataAdapter {
  constructor() {
    super();
    this.client = null;
    this.rtChannels = [];
  }
  /* «سجل المنصة»: المحوّل نفسه لعملية واحدة، طلباته تحمل معرّفها (one-op.js) */
  scoped(getOp) {
    let of = null, mine = null;
    return new Proxy(this, { get: (t, p, r) => {
      if (p !== 'client') return Reflect.get(t, p, r);
      if (of !== t.client) { of = t.client; mine = opClient(of, getOp); }
      return mine;
    } });
  }

  async init() {
    let mod;
    try { mod = await import(SUPABASE_LOCAL); }
    catch (e) { console.warn('local supabase-js failed, using esm.sh:', e.message); mod = await import(SUPABASE_ESM); }
    this.client = mod.createClient(SUPABASE.url, SUPABASE.anon, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
    /* v4.4: لا فحص للبيانات هنا — RLS يمنع القراءة قبل المصادقة.
       يكفي نجاح إنشاء العميل؛ التحقق الفعلي يتم بعد تسجيل الدخول. */
    return true;
  }

  /* v6_115: المشاركة وحسابات الأفراد. العمود أو الجدول الغائب وحده يعني أن الترحيل لم يُطبَّق؛ وفشل القراءة يُعاد مرة،
     ثم يبقى ما عُرف من قبل، وإلا فشل التحميل. وحسابات لم تُقرأ ليست «لا حساب»: تبقى السابقة، وإلا accountsUnknown */
  async _readSharing(probe, readAccounts) {
    const absent = (r) => ['42703', 'PGRST204', '42P01', 'PGRST205'].includes(String(r.error?.code));
    let r = await probe();
    if (r.error && !absent(r)) r = await probe();
    if (r.error && !absent(r) && this._sharing == null) return { on: false, error: r.error };
    this._sharing = r.error ? !absent(r) && this._sharing : true;
    if (!this._sharing) return { on: false };
    const a = await readAccounts();
    if (!a.error) this._accounts = a.data || [];
    return { on: true, accounts: this._accounts || null };
  }

  /* قراءة جداول البطاقات والمقاعد: مصدر واحد للتحميل الكامل (loadAll) وللقارئ الصغير (loadCards) */
  _cardReads(P) {
    return Promise.all(NEW_TABLES.filter(t => t.feature === 'cards').map(async t => {   /* v6_118: البطاقات */
      const q = () => this.client.from(t.db).select('*');
      return [t.table, await fetchAll(() => (['card_people', 'card_reqs'].includes(t.table) ? q().is('deleted_at', null) : q()), P?.(t.table))];
    }));
  }
  _asksRead(P) { return fetchAll(() => this.client.from('wb_asks').select('*'), P?.('card_asks')); }   /* v6_120: لمن يكتب في البطاقة وحده (RLS) */
  _seatRead(P) { return fetchAll(() => this.client.from('wb_council_seats').select('*').is('deleted_at', null), P?.('council_seats')); }   /* U3 (v6_100) */

  /* البطاقات وحدها (cards-live.js): جداولها والمقاعد ومراحل أعمالها. كلها أو لا شيء: أي خطأ أو قطع يرمي، فيبقى ما في الشاشة.
     والجلسة لصاحب هذا التبويب (userId) قبل القراءة وبعدها: الدخول من تبويب آخر يبدّلها بلا خروج، والقاعدة تعيد لغيره صفر صفوف بلا خطأ، فتبدو البطاقات كأنها حُذفت */
  async loadCards(itemIds = [], userId = null) {
    const c = this.client, parts = [];
    const mine = async () => { const id = (await c.auth.getSession()).data?.session?.user?.id; if (!id || String(id) !== String(userId)) throw new Error('الجلسة ليست لصاحب هذا التبويب'); };
    await mine();
    for (let i = 0; i < itemIds.length; i += 100) parts.push(itemIds.slice(i, i + 100));
    const [cards, seats, asks, ...phases] = await Promise.all([this._cardReads(), this.featureFlags?.councilSeats ? this._seatRead() : null, this.featureFlags?.unify ? this._asksRead() : null,
      ...parts.map(ids => fetchAll(() => c.from('wb_project_phases').select('*').in('item_id', ids).order('sort_order')))]);
    const bad = [...cards.map(([, r]) => r), seats, asks, ...phases].find(r => r?.error || r?.truncated);
    if (bad) throw bad.error || new Error('قراءة البطاقات ناقصة');
    await mine();
    return { ...Object.fromEntries(cards.map(([t, r]) => [t, r.data || []])), ...(seats ? { council_seats: seats.data || [] } : {}), ...(asks ? { card_asks: asks.data || [] } : {}), project_phases: phases.flatMap(r => r.data || []) };
  }

  async loadAll() {
    const c = this.client;
    /* طلب supabase لا يُرسل إلا حين يُنتظر (then). go يرسله الآن، فتبدأ القراءات كلها معاً ثم تُنتظر واحدة واحدة */
    const go = (q) => q.then((r) => r);
    /* v6.74: تقدّم التحميل — مجموع الصفوف المجلوبة لكل جدول يُبلَّغ لـ onLoadProgress (شريط الاتصال) */
    const progress = {};
    const P = (table, key) => ({ ...(key ? { key } : {}), onProgress: (n) => {
      progress[table] = n;
      try { this.onLoadProgress?.(Object.values(progress).reduce((x, y) => x + y, 0), table); } catch {}
    } });
    const councilsP = go(c.from('wb_councils').select('*').order('sort_order'));
    const stagesP = go(c.from('wb_orbit_stages').select('*').order('sort_order'));  /* v6.4 */
    /* v6.7؛ R14: بصفحات بدل limit(1000) الصامت — القطع كان يفسد مجاميع المحفظة */
    const decisionsP = fetchAll(() => c.from('wb_decisions').select('*').order('decided_at', { ascending:false }), P('decisions'));
    /* v6.10: البراندات والمهام — اختيارية حتى يُطبَّق ترحيلها */
    /* v6.48: كل البراندات (المُلغى اختيارها يبقى ليُعاد كما كان؛ store.brands يعرض النشط) */
    const brandsP = go(c.from('wb_brands').select('*').order('sort_order'));
    const tasksP  = fetchAll(() => c.from('wb_tasks').select('*').order('created_at', { ascending:false }), P('tasks'));
    /* v6.22: فحص أعمدة الترحيل (المسؤول، الأولوية، التكرار) دون كسر الإقلاع قبله */
    const ownersP = go(c.from('wb_items').select('orbit_owner').limit(1));
    const prioP   = go(c.from('wb_tasks').select('priority, recur').limit(1));
    const startP  = go(c.from('wb_tasks').select('start_date').limit(1));   /* v6.44 */
    const orgTasksP = go(c.from('wb_tasks').select('pf_kind').limit(1));   /* N1 (v6_110): مهام الكيان ووسم المحفظة */
    /* v6.29: الهيكلة والعملاء (حالة العميل على العناصر) */
    const clientsP = go(c.from('wb_items').select('client_status').limit(1));
    const brandPlansP = go(c.from('wb_brands').select('planner_project_id').limit(1));   /* v6.41 */
    const archiveP = go(c.from('wb_concepts').select('archived_at').limit(1));
    const trashP = go(c.from('wb_portfolios').select('deleted_at, deleted_batch').limit(1));   /* v6.48 */
    const settingsP = go(c.from('wb_settings').select('key, value'));
    const flatP = go(c.from('wb_concepts').select('is_default_line').limit(1));   /* v6.56: ترحيل التسطيح */
    const lifeP = go(c.from('wb_councils').select('status, deleted_at').limit(1));   /* v6.64: دورة الحياة */
    const deckP = go(c.from('wb_items').select('ref_code').limit(1));   /* المرحلة 1 (v6_109): الرمز الثابت وحالة المستهدف وبطاقة العلامة */
    const libP = go(c.from('wb_items').select('imported_from').limit(1));   /* H0 (v6_96): أصل المستورد من الأرشيف */
    const tagsP = go(c.from('wb_items').select('tags').limit(1));   /* C3 (v6_113): الوسوم الحرة */
    const answersP = go(c.from('wb_items').select('card_return_on').limit(1));   /* v6_119: من العمود نفسه، ولو لم يكن في القاعدة عمل واحد */
    const asksP = this._asksRead(P), unifyP = go(c.from('wb_items').select('unified_into').limit(1));   /* v6_120: «وحّد» ورأس البطاقة */
    const gradP = go(c.from('wb_orgs').select('born_from_item_id, born_relation, born_at').limit(1));   /* N3 (v6_111): تخرّج المنتج إلى كيان */
    const wsP = fetchAll(() => c.from('wb_workshops').select('*').is('deleted_at', null).order('held_on', { ascending: false }), P('workshops'));   /* W1 (v6_98) */
    const shareP = this._readSharing(() => c.from('wb_tasks').select('id,follow_council_id,follow_work,share_person_id,phase_id').limit(1),
      () => fetchAll(() => c.from('wb_person_accounts').select('*'), P('person_accounts', 'individual_id')));
    const annualP = Promise.all(NEW_TABLES.filter(t => t.feature === 'annual').map(async t =>
      [t.table, await fetchAll(() => c.from(t.db).select('*').order('id'), P(t.table))]));
    const governanceP = Promise.all(NEW_TABLES.filter(t => t.feature === 'governance').map(async t =>
      [t.table, await fetchAll(() => c.from(t.db).select('*').is('deleted_at', null), P(t.table))]));
    const cardsP = this._cardReads(P), seatsP = this._seatRead(P);
    const reqsP = fetchAll(() => c.from('wb_council_reqs').select('*').is('deleted_at', null), P('council_reqs'));   /* U4 (v6_102) */
    const reqTplP = fetchAll(() => c.from('wb_req_templates').select('*').is('deleted_at', null), P('req_templates'));
    const brOrgsP = fetchAll(() => c.from('wb_brand_orgs').select('*').is('deleted_at', null), P('brand_orgs'));   /* U5 (v6_103) */
    const brStagesP = fetchAll(() => c.from('wb_brand_stages').select('*').order('started_on'), P('brand_stages'));
    const brKindsP = go(c.from('wb_brand_relation_kinds').select('*').order('sort_order'));
    const affLogP = fetchAll(() => c.from('wb_affiliation_log').select('*').order('created_at', { ascending: false }), P('affiliation_log'));   /* U2 (v6_101) */
    const itemLinksP = fetchAll(() => c.from('wb_item_links').select('*').is('deleted_at', null), P('item_links'));   /* S-2 (v6_99) */
    const wsItemP = go(c.from('wb_items').select('workshop_id').limit(1));   /* W1: أصل العمل المولود في ورشة */
    /* v6.70: المالية والمخاطر — المبالغ بـ RLS (صفر صفوف لمن لا يملك «المالية») والنسب للجميع */
    const risksP = fetchAll(() => c.from('wb_risks').select('*').is('deleted_at', null), P('risks'));
    const finP = fetchAll(() => c.from('wb_item_finance').select('*'), P('finance', 'item_id'));
    const pctP = go(c.rpc('wb_finance_pct'));
    const hasFinP = go(c.rpc('wb_has_finance'));
    /* v6.71: الكيانات والأنواع — اختيارية حتى يُطبَّق ترحيلها */
    const orgsP = go(c.from('wb_orgs').select('*').order('sort_order'));
    const ckindsP = go(c.from('wb_council_kinds').select('*').order('sort_order'));
    const pkindsP = go(c.from('wb_portfolio_kinds').select('*').order('sort_order'));
    /* المرحلة 2: الربط بـ«رؤية» — اختياري حتى يُطبَّق v6_72؛ اللقطة بـ RLS (صفر صفوف بلا «المالية») */
    const linksP = fetchAll(() => c.from('wb_finance_links').select('*'), P('fin_links', 'item_id'));
    /* R9/SEC-1 (v6_73): الجدول لمن يملك «المالية»؛ غيره يرى «الحالة فقط» (item_id, status) */
    const linkStatusP = go(c.rpc('wb_finance_link_status'));
    const snapP = fetchAll(() => c.from('wb_fin_snapshot').select('*'), P('fin_snapshot', 'item_id'));
    /* v6.76: أوامر التغيير من «رؤية» (بلا المبلغ: صلاحية أعمدة) ونتائج إرسال القرارات — اختياريان حتى يُطبَّق الترحيل */
    const coP = go(c.from('wb_ruya_change_orders').select(CO_COLS).order('created_at'));
    const pushP = go(c.from('wb_ruya_decision_push').select('decision_id, change_order_id, result, pushed_at'));
    /* v6.48: صفوف المحذوفات تُطلب مع البقية، ولا تُستعمل إلا إن نجح فحص عمودها */
    const trashRowsP = Promise.all([
      fetchAll(() => c.from('wb_concepts').select('*').eq('is_active', false).not('deleted_at', 'is', null), P('trash_concepts')),
      fetchAll(() => c.from('wb_items').select('*').eq('is_active', false).not('deleted_at', 'is', null), P('trash_items'))
    ]);
    const [
      portfolios, individuals, entities,
      formations, formMembers, formEntities,
      concepts, items, phases, auditLog
    ] = await Promise.all([
      c.from('wb_portfolios').select('*').order('sort_order'),
      fetchAll(() => c.from('wb_individuals').select('*').order('name_ar'), P('individuals')),
      fetchAll(() => c.from('wb_entities').select('*').order('name_ar'), P('entities')),
      c.from('wb_formations').select('*').order('sort_order'),
      fetchAll(() => c.from('wb_formation_members').select('*'), P('formation_members', ['formation_id', 'individual_id'])),
      fetchAll(() => c.from('wb_formation_entities').select('*'), P('formation_entities', ['formation_id', 'entity_id'])),
      fetchAll(() => c.from('wb_concepts').select('*').eq('is_active', true).order('sort_order'), P('concepts')),
      fetchAll(() => c.from('wb_items').select('*').eq('is_active', true).order('sort_order'), P('items')),
      fetchAll(() => c.from('wb_project_phases').select('*').order('sort_order'), P('project_phases')),
      c.from('wb_audit_log').select('*').order('created_at', { ascending:false }).limit(200)
    ]);

    /* v6.42.1: السجل والخطوط الأساسية ليست شرطاً للإقلاع؛ والخطأ يذكر الجدول ليُعرف السبب */
    const core = { wb_portfolios: portfolios, wb_individuals: individuals, wb_entities: entities,
      wb_formations: formations, wb_formation_members: formMembers, wb_formation_entities: formEntities,
      wb_concepts: concepts, wb_items: items, wb_project_phases: phases };
    const failed = Object.entries(core).find(([, r]) => r.error);
    if (failed) throw new Error(`Load failed (${failed[0]}): ${failed[1].error.message}`);
    if (auditLog.error) console.warn('audit log unavailable:', auditLog.error.message);

    /* v6.1: المجالس — اختيارية حتى يُطبَّق ترحيلها؛ غيابها لا يكسر الإقلاع */
    const councils = await councilsP;
    this.hasCouncils = !councils.error;
    const stages = await stagesP;
    this.hasStages = !stages.error;
    const decisions = await decisionsP;
    this.hasDecisions = !decisions.error;
    const brands = await brandsP;
    this.hasBrands = !brands.error;
    const tasks = await tasksP;
    this.hasTasks = !tasks.error;
    const features = { owners: !(await ownersP).error, taskPriority: this.hasTasks && !(await prioP).error,
      clients: !(await clientsP).error, brandPlans: !(await brandPlansP).error,
      conceptArchive: !(await archiveP).error, taskStart: this.hasTasks && !(await startP).error, orgTasks: this.hasTasks && !(await orgTasksP).error, trash: !(await trashP).error,
      flatPortfolio: !(await flatP).error, lifecycle: !(await lifeP).error, library: !(await libP).error, planDeck: !(await deckP).error, graduation: !(await gradP).error, tags: !(await tagsP).error };
    const wsR = await wsP;
    const itemLinksR = await itemLinksP;
    const annual = await annualP;
    features.annual = annual.every(([, r]) => !r.error && !r.truncated);
    const governance = await governanceP;
    features.governance = governance.every(([, r]) => !r.error && !r.truncated);
    const seatsR = await seatsP;
    const cards = await cardsP, cardsBad = cards.filter(([, r]) => r.error);
    features.cards = !cardsBad.length;
    const answersR = await answersP;
    features.cardAnswers = features.cards && !answersR.error;
    /* العمود الغائب يعني أن v6_119 لم يُطبَّق؛ وتعذّر السؤال لا يعني شيئاً: الأعمدة الجديدة لا تُستعمل، ولا تُستعاد نسخة حتى يُعرف */
    features.cardAnswersUnread = !!answersR.error && !['42703', 'PGRST204'].includes(String(answersR.error.code));
    const unifyR = await unifyP;   /* v6_120: الملف يُطبَّق كله معاً، فالعمود يعني الدوال أيضاً. وتعذّر السؤال يُخفي الميزة ويمنع الاستعادة */
    const asksR = await asksP, unifyE = unifyR.error || asksR.error;
    features.unify = !unifyE;
    features.unifyUnread = [unifyR.error, asksR.error].some(e => e && !['42703', 'PGRST204', '42P01', 'PGRST205'].includes(String(e.code)));
    /* الجدول الغائب يعني أن الترحيل لم يُطبَّق؛ وفشل القراءة شيء آخر يُقال باسمه */
    features.cardsUnread = cardsBad.some(([, r]) => !['42P01', 'PGRST205'].includes(String(r.error.code)));
    const affLogR = await affLogP;
    features.resources = !affLogR.error;   /* U2: بلا الترحيل يظهر تنبيه التفعيل */
    const reqsR = await reqsP, reqTplR = await reqTplP;
    features.councilReqs = !reqsR.error && !reqTplR.error;   /* U4: بلا الترحيل يظهر تنبيه التفعيل */
    const brOrgsR = await brOrgsP, brStagesR = await brStagesP, brKindsR = await brKindsP;
    features.brandJourney = !brOrgsR.error && !brStagesR.error && !brKindsR.error;   /* U5: بلا الترحيل يظهر تنبيه التفعيل */
    features.councilSeats = !seatsR.error;   /* U3: بلا الترحيل يظهر تنبيه التفعيل */
    features.itemLinks = !itemLinksR.error;   /* S-2: بلا الترحيل تختفي الروابط بهدوء */
    features.workshops = !wsR.error; features.workshopOrigin = !(await wsItemP).error;   /* W1 */   /* v6.56، v6.64، v6_96 */
    const share = await shareP;
    if (this.hasTasks && share.error) throw new Error(`Load failed (sharing): ${share.error.message}`);
    features.sharing = this.hasTasks && share.on;
    features.accountsUnknown = features.sharing && !share.accounts;
    this.featureFlags = features;   /* G: الاشتراك الحي يشمل جداول الميزات المطبَّقة فقط */
    /* v6.48: المفاهيم والعناصر المحذوفة (is_active=false) تُحمَّل للمحذوفات ما دام deleted_at مختوماً */
    if (features.trash) {
      const [tc, ti] = await trashRowsP;
      if (!tc.error) concepts.data = [...(concepts.data || []), ...(tc.data || [])];
      if (!ti.error) items.data = [...(items.data || []), ...(ti.data || [])];
    }
    const st = await settingsP;
    const settings = Object.fromEntries((st.error ? [] : st.data || []).map(r => [r.key, r.value]));

    /* v6.70: قبل الترحيل (42P01 / PGRST202 / PGRST205) لا قسم مالي ولا مخاطر */
    const [risksR, finR, pctR, hasFinR] = await Promise.all([risksP, finP, pctP, hasFinP]);
    this.hasFinance = !finR.error && !pctR.error;
    this.hasRisks = !risksR.error;
    this.canFinance = this.hasFinance && hasFinR.data === true;
    const finance = this.hasFinance ? mergeFinance(finR.data || [], pctR.data || [], this.canFinance) : undefined;
    features.finance = this.hasFinance;
    features.risks = this.hasRisks;
    features.canFinance = this.canFinance;

    const [orgsR, ckR, pkR] = await Promise.all([orgsP, ckindsP, pkindsP]);
    this.hasOrgs = !orgsR.error;
    features.orgs = this.hasOrgs;
    const [linksR, snapR, statusR] = await Promise.all([linksP, snapP, linkStatusP]);
    this.hasRuya = !linksR.error;
    features.ruya = this.hasRuya;
    const [coR, pushR] = await Promise.all([coP, pushP]);
    this.hasChangeOrders = !coR.error;
    features.changeOrders = this.hasChangeOrders;
    let changeOrders = this.hasChangeOrders ? (coR.data || []).map(r => ({ ...r, item_id: String(r.item_id) })) : undefined;
    if (changeOrders && AMOUNTS_ENABLED && this.canFinance) {
      const am = await c.rpc('wb_ruya_change_order_amounts', { p_item: null });
      if (!am.error) { const m = new Map((am.data || []).map(x => [String(x.id), x.amount_impact])); changeOrders = changeOrders.map(r => ({ ...r, amount_impact: m.get(String(r.id)) ?? null })); }
    }
    const finLinks = mergeLinkStatus(linksR.data || [], statusR?.error ? [] : (statusR?.data || []));
    /* R14: جدول بلغ سقف الجلب الكلي → تحذير ظاهر (app.js) بدل مجاميع ناقصة بصمت */
    features.truncated = Object.entries({ ...Object.fromEntries(annual), ...Object.fromEntries(governance), ...Object.fromEntries(cards), card_asks: asksR, council_seats: seatsR, item_links: itemLinksR, decisions, tasks, items, concepts, risks: risksR, finance: finR, fin_links: linksR,
      individuals, entities, formation_members: formMembers, formation_entities: formEntities, project_phases: phases })
      .filter(([, r]) => r?.truncated).map(([k]) => k);
    features.loadedRows = Object.values(progress).reduce((a, b) => a + b, 0);

    const allItems = items.data || [];
    const by = (t) => allItems.filter(r => r.entity_type === t);

    return {
      portfolios:         portfolios.data || [],
      individuals:        individuals.data || [],
      entities:           entities.data || [],
      formations:         formations.data || [],
      formation_members:  formMembers.data || [],
      formation_entities: formEntities.data || [],
      concepts:           concepts.data || [],
      products:           by('منتج'),
      initiatives:        by('مبادرة'),
      projects:           by('مشروع'),
      project_phases:     phases.data || [],
      audit_log:          auditLog.data || [],
      workshops:          wsR.error ? [] : (wsR.data || []),
      item_links:         itemLinksR.error ? [] : (itemLinksR.data || []),
      ...Object.fromEntries(annual.map(([table, r]) => [table, features.annual ? r.data || [] : []])),
      ...Object.fromEntries(governance.map(([table, r]) => [table, features.governance ? r.data || [] : []])),
      ...Object.fromEntries(cards.map(([table, r]) => [table, features.cards ? r.data || [] : []])),
      card_asks:          features.cards && features.unify ? asksR.data || [] : [],
      council_seats:      seatsR.error ? [] : (seatsR.data || []),
      council_reqs:       reqsR.error ? [] : (reqsR.data || []),
      req_templates:      reqTplR.error ? [] : (reqTplR.data || []),
      brand_orgs:           brOrgsR.error ? [] : (brOrgsR.data || []),
      brand_stages:         brStagesR.error ? [] : (brStagesR.data || []),
      brand_relation_kinds: brKindsR.error ? [] : (brKindsR.data || []),
      person_accounts:    (features.sharing && share.accounts) || [],
      affiliation_log:    affLogR.error ? [] : (affLogR.data || []),
      councils:           this.hasCouncils ? (councils.data || []) : undefined,
      orbit_stages:       this.hasStages ? (stages.data || []) : undefined,
      decisions:          this.hasDecisions ? (decisions.data || []) : undefined,
      brands:             this.hasBrands ? (brands.data || []) : undefined,
      tasks:              this.hasTasks ? (tasks.data || []) : undefined,
      risks:              this.hasRisks ? (risksR.data || []) : undefined,
      orgs:               this.hasOrgs ? (orgsR.data || []) : undefined,
      council_kinds:      this.hasOrgs && !ckR.error ? (ckR.data || []).filter(k => !k.deleted_at) : undefined,
      portfolio_kinds:    this.hasOrgs && !pkR.error ? (pkR.data || []).filter(k => !k.deleted_at) : undefined,
      finance,
      fin_links:          this.hasRuya ? finLinks : undefined,
      fin_snapshot:       this.hasRuya && this.canFinance && !snapR.error ? (snapR.data || []).map(r => ({ ...r, item_id: String(r.item_id) })) : (this.hasRuya ? [] : undefined),
      ruya_change_orders: changeOrders,
      ruya_decision_push: this.hasChangeOrders && !pushR.error ? (pushR.data || []) : (this.hasChangeOrders ? [] : undefined),
      settings,
      features
    };
  }

  /* v6.76: قرار المجلس على أمر تغيير من «رؤية» (wb_record_change_decision: سياسات المجلس تسري) */
  async recordChangeDecision(itemId, changeOrderId, verdict, outcome, supersedes = null) {
    const { data, error } = await this.client.rpc('wb_record_change_decision', {
      p_item: String(itemId), p_change_order: changeOrderId, p_verdict: verdict, p_outcome: outcome, p_supersedes: supersedes });
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  }

  /* ─── v6.70: المالية ─── */
  async saveFinance(itemId, patch) {
    const row = { ...patch, item_id: String(itemId) };
    for (const k of ['_masked', 'spend_pct', 'budget_w', 'has_budget', 'value_hidden', 'updated_at', 'updated_by', 'spent_updated_at', 'spent_updated_by']) delete row[k];
    const { data, error } = await this.client.from('wb_item_finance').upsert(row, { onConflict: 'item_id' }).select().single();
    if (error) throw error;
    return data;
  }
  /* المرحلة 2: قرار المالك (اعتماد · اختيار · بلا مالية · إلغاء=none) عبر RPC وحدها */
  async setFinanceLink(itemId, ruyaProjectId, status) {
    const { data, error } = await this.client.rpc('wb_finance_link_set', { p_item_id: String(itemId), p_ruya_project_id: ruyaProjectId || null, p_status: status });
    if (error) throw error;
    return data && data.item_id ? { ...data, item_id: String(data.item_id) } : null;
  }
  /* mode: now | catalog | check — دالة ruya-sync (الأخطاء برسالة عربية) */
  async ruyaSync(mode = 'now') {
    const { data, error } = await this.client.functions.invoke('ruya-sync', { body: { mode } });
    if (error) {
      let msg = error.message;
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* نص عام */ }
      if (/Failed to send|FunctionsFetchError|404|not found/i.test(msg)) msg = 'دالة ruya-sync غير منشورة بعد (docs/RUYA_LINK_SETUP.md)';
      throw new Error(msg);
    }
    if (data && data.ok === false) throw new Error(data.error || 'تعذّرت المزامنة مع «رؤية»');
    return data;
  }
  /* اجتماعات MI: القراءة من الجدول (RLS للمالك)، وما يمسّ MI عبر mi-proxy (المفتاح في الخادم) */
  async miRows() {
    const { data, error } = await this.client.from('wb_mi_meetings').select('*').is('deleted_at', null).order('started_at', { ascending: false });
    if (error) {
      if (/does not exist|42P01|schema cache/i.test(error.message || '') || error.code === '42P01') throw new Error('جدول اجتماعات MI غير موجود بعد (ترحيل v6_97)');
      throw error;
    }
    return data || [];
  }
  async miPatch(id, patch) {
    const { data, error } = await this.client.from('wb_mi_meetings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', String(id)).select('*').maybeSingle();
    if (error) throw error;
    return data;
  }
  async miCall(op, body = {}) {
    const { data, error } = await this.client.functions.invoke('mi-proxy', { body: { op, ...body } });
    if (error) {
      let msg = error.message;
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* نص عام */ }
      if (/Failed to send|FunctionsFetchError|404|not found/i.test(msg) && !/MI/.test(msg)) msg = 'دالة mi-proxy غير منشورة بعد (docs/MI_MEETINGS.md)';
      throw new Error(msg);
    }
    if (data && data.ok === false) throw new Error(data.error || 'تعذّر الاتصال بـMI');
    return data;
  }
  /* W2: تحليل الورشة (دالة workshop-analyze). body: { probe:true } | { workshop_id } */
  async workshopAnalyze(body = {}) {
    const { data, error } = await this.client.functions.invoke('workshop-analyze', { body });
    if (error) {
      if (body.probe) return { ok: false, failed: true, enabled: false };   /* فشل الفحص لا يُحفظ: يُعاد لاحقاً */
      let msg = error.message;
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* نص عام */ }
      if (/Failed to send|FunctionsFetchError|404|not found/i.test(msg)) msg = 'دالة workshop-analyze غير منشورة بعد (docs/WORKSHOPS.md)';
      throw new Error(msg);
    }
    if (data && data.ok === false) throw new Error(data.error || 'تعذّر التحليل');
    return data;
  }
  /* W1: ملفات الورش في حاوية «workshops» الخاصة (v6_98) */
  async workshopUpload(path, file) {
    const { error } = await this.client.storage.from('workshops').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw new Error(/bucket|not found/i.test(error.message) ? 'حاوية ملفات الورش غير موجودة بعد (ترحيل v6_98)' : error.message);
    return path;
  }
  async workshopFileUrl(path) {
    const { data, error } = await this.client.storage.from('workshops').createSignedUrl(path, 3600);
    if (error) throw error;
    return data?.signedUrl || null;
  }
  async fetchFinance(itemId) {
    const { data, error } = await this.client.from('wb_item_finance').select('*').eq('item_id', String(itemId)).maybeSingle();
    if (error) throw error;
    return data || null;
  }
  async setUserFinance(userId, on) {
    const { error } = await this.client.rpc('wb_set_user_finance', { target: userId, on: !!on });
    if (error) throw error;
    return true;
  }
  async setInviteFinance(email, on) {
    const { error } = await this.client.rpc('wb_invite_set_finance', { p_email: email, on: !!on });
    if (error) throw error;
    return true;
  }

  /* ─── Generic CRUD ───────────────────────────────────────────── */
  async homeHistory() {
    const result = await fetchAll(() => this.client.from('wb_work_homes')
      .select('id,item_id,council_id,portfolio_id,source').is('valid_until', null));
    if (result.error || result.truncated) throw new Error('سجل الموطن غير مكتمل');
    return result.data;
  }

  async startTerm(id) {
    const { error } = await this.client.rpc('wb_start_term', { p_term: id });
    if (error) throw error;
  }

  async create(table, record) {
    if (ITEM_KIND[table]) {
      record = { ...record, entity_type: ITEM_KIND[table] };
      const { data, error } = await this.client.from('wb_items').insert(record).select().single();
      if (error) throw error;
      return data;
    }
    const dbTbl = TBL[table];
    if (!dbTbl) throw new Error('Unknown table: ' + table);
    if (table === 'portfolios' && record.key == null) record = { ...record, key: record.id };   /* العمود key إلزامي في القاعدة الحية، والنموذج لا يسأل عنه */
    const { data, error } = await this.client.from(dbTbl).insert(record).select().single();
    if (error) throw error;
    return data;
  }

  /* «الكتابة دون اتصال»: نسخة الخادم من صف واحد لفحص التعارض قبل إعادة التعديل */
  async fetchRow(table, id) {
    const dbTbl = ITEM_KIND[table] ? 'wb_items' : TBL[table];
    if (!dbTbl) return null;
    const { data, error } = await this.client.from(dbTbl).select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  /* «الكتابة دون اتصال»: الخط الافتراضي القائم لمحفظة (واحد بفهرس فريد) حين يُرفض إنشاء ثانٍ */
  async findDefaultLine(portfolioId) {
    const { data, error } = await this.client.from('wb_concepts').select('*').eq('portfolio_id', String(portfolioId)).eq('is_default_line', true).limit(1);
    if (error) throw error;
    return (data && data[0]) || null;
  }

  async update(table, id, patch) {
    if (ITEM_KIND[table]) {
      const { data, error } = await this.client.from('wb_items').update(patch).eq('id', id).select().single();
      if (error) throw error;
      return data;
    }
    const dbTbl = TBL[table];
    if (!dbTbl) throw new Error('Unknown table: ' + table);
    const { data, error } = await this.client.from(dbTbl).update(patch).eq('id', id).select().single();
    if (error) throw table === 'tasks' && this.featureFlags?.sharing && error.code === 'PGRST116' ? Object.assign(new Error(goneText('tasks')), { code: error.code }) : error;
    return data;
  }

  async remove(table, id) {
    const dbTbl = ITEM_KIND[table] ? 'wb_items' : TBL[table];
    if (!dbTbl) throw new Error('Unknown table: ' + table);
    /* Soft-delete for concepts & items to preserve history; hard delete for everything else (individuals, entities, formations, phases…) */
    const soft = table === 'concepts' || !!ITEM_KIND[table], q = this.client.from(dbTbl);
    const { data, error } = await (soft ? q.update({ is_active:false }) : q.delete()).eq('id', id).select('id');
    if (error) throw error;
    /* لم يُحذف شيء: ما زال قائماً ← لا صلاحية، ولا يُقال «حُذف». وما غاب من قبل فقد حُذف */
    if (Array.isArray(data) && !data.length) {
      const row = await this.fetchRow(table, id);
      if (row && !(soft && row.is_active === false)) throw Object.assign(new Error('لم يُحذف: لا تملك صلاحية حذف هذا السجل'), { code: '42501' });
    }
    return true;
  }

  /* v6.64: دمج مجلس في آخر (للمالك؛ الدالة تتحقق في القاعدة) */
  async mergeCouncils(src, dst) {
    const { data, error } = await this.client.rpc('wb_merge_councils', { src, dst });
    if (error) throw error;
    return data || 0;
  }

  /* v6.48: الحذف النهائي من المحذوفات */
  async purge(table, id) {
    const dbTbl = ITEM_KIND[table] ? 'wb_items' : TBL[table];
    if (!dbTbl) throw new Error('Unknown table: ' + table);
    const { error } = await this.client.from(dbTbl).delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  async setSetting(key, value) {
    const { error } = await this.client.from('wb_settings').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw error;
    return true;
  }

  /* ─── M:N composite ops ──────────────────────────────────────── */
  async addMember(formation_id, individual_id, sort_order = null) {
    await this._upsertLink('wb_formation_members', { formation_id, individual_id }, sort_order);
    return true;
  }
  /* v6.65: sort_order يأتي مع ترحيل v6_65؛ قبله يُعاد الإدراج بلا العمود */
  async _upsertLink(tbl, row, sort_order) {
    let { error } = await this.client.from(tbl).upsert(sort_order == null ? row : { ...row, sort_order });
    if (error && sort_order != null && /sort_order|42703|PGRST204/.test(`${error.code} ${error.message}`)) ({ error } = await this.client.from(tbl).upsert(row));
    if (error) throw error;
  }
  /* v6.65: الترتيب — تحديث فقط (لا upsert: لا يُعاد إدراج صف حذفته جلسة أخرى، ولا حاجة لسياسة INSERT).
     تحت RLS يعيد UPDATE الذي لا يطابق صفاً مرئياً نجاحاً صامتاً، فنطلب .select() ونعدّ 0 صفوف رفضاً
     ليعمل تراجع المخزن (store.actReorder) ويظهر الخطأ للمستخدم. */
  async upsertOrder(table, rows = []) {
    if (!rows.length) return 0;
    const isLink = table === 'formation_members' || table === 'formation_entities';
    const dbTbl = isLink ? 'wb_' + table : (ITEM_KIND[table] ? 'wb_items' : TBL[table]);
    if (!dbTbl) throw new Error('Unknown table: ' + table);
    const key2 = table === 'formation_members' ? 'individual_id' : 'entity_id';
    const res = await Promise.all(rows.map(r => {
      let q = this.client.from(dbTbl).update({ sort_order: r.sort_order });
      q = isLink ? q.eq('formation_id', r.formation_id).eq(key2, r[key2]) : q.eq('id', r.id);
      return q.select(isLink ? 'formation_id' : 'id');
    }));
    const bad = res.find(x => x.error);
    if (bad) throw bad.error;
    if (res.some(x => !Array.isArray(x.data) || x.data.length === 0)) {
      const e = new Error('لا صلاحية لتعديل الترتيب، أو أن العنصر لم يعد موجوداً');
      e.code = 'REORDER_DENIED';
      throw e;
    }
    return rows.length;
  }
  async removeMember(formation_id, individual_id) {
    const { error } = await this.client.from('wb_formation_members')
      .delete().eq('formation_id', formation_id).eq('individual_id', individual_id);
    if (error) throw error;
    return true;
  }
  async addFormationEntity(formation_id, entity_id, sort_order = null) {
    await this._upsertLink('wb_formation_entities', { formation_id, entity_id }, sort_order);
    return true;
  }
  async removeFormationEntity(formation_id, entity_id) {
    const { error } = await this.client.from('wb_formation_entities')
      .delete().eq('formation_id', formation_id).eq('entity_id', entity_id);
    if (error) throw error;
    return true;
  }

  /* ─── Audit ──────────────────────────────────────────────────── */
  async logAudit(entry) {
    const { data, error } = await this.client.from('wb_audit_log').insert(entry).select().single();
    if (error) { console.warn('audit write failed', error); return null; }
    return data;
  }

  /* ─── v6.85: اللقطات (م1) — الكتابة عبر wb_snap_capture وحدها؛ العضوية والكتل عبر wb_snap_rows/wb_snap_verify ─── */
  /* v6.88 (م4): الالتقاط مع ختم المالية؛ قبل تطبيق v6_88 يرجع إلى wb_snap_capture (بلا مالية) */
  async captureSnapshot(scopeType, scopeId, name, note = null) {
    const args = { p_scope_type: scopeType, p_scope_id: String(scopeId), p_name: name, p_note: note || null };
    let { data, error } = await this.client.rpc('wb_snap_capture_fin', args);
    if (error && /wb_snap_capture_fin|does not exist|schema cache|PGRST202/i.test(`${error.code} ${error.message}`))
      ({ data, error } = await this.client.rpc('wb_snap_capture', args));
    if (error) throw error;
    return data;
  }
  /* v6.90 (م6): الالتقاط المؤجّل من الطابور — يُنفَّذ في الخادم بالحالة وقت التنفيذ، والمفتاح يمنع التكرار */
  async captureSnapshotQueued(scopeType, scopeId, name, note = null, requestedAt = null, clientRef = '') {
    const { data, error } = await this.client.rpc('wb_snap_capture_queued', { p_scope_type: scopeType, p_scope_id: String(scopeId),
      p_name: name, p_note: note || null, p_requested_at: requestedAt, p_client_ref: clientRef });
    if (error) throw error;
    return data;
  }
  /* v6.90 (م6): استكمال المالية من السجل — للمالك (الترحيل القديم أُزيل في v6.105 مع wb_baselines) */
  /* v6.105 (م7): ختم حكم الصحة للقطة حديثة، والحكم السابق لكل مجلس قرب وقت معطى */
  async sealSnapHealth(snapId, rows = [], rule = '') {
    const { data, error } = await this.client.rpc('wb_snap_seal_health', { p_snap_id: snapId, p_rows: rows, p_rule: rule });
    if (error) throw error;
    return data;
  }
  async listHealthPrev(at, days = 2) {
    const { data, error } = await this.client.rpc('wb_snap_health_prev', { p_at: at, p_days: days });
    if (error) throw error;
    return data || [];
  }
  async backfillSnapFin() {
    const { data, error } = await this.client.rpc('wb_snap_backfill_fin');
    if (error) throw error;
    return data;
  }
  /* القناع في الخادم: صفر صفوف بلا «المالية» */
  async getSnapshotFin(snapId) {
    const { data, error } = await this.client.rpc('wb_snap_fin_rows', { p_snap_id: snapId });
    if (error) {
      if (/wb_snap_fin_rows|does not exist|schema cache|PGRST202/i.test(`${error.code} ${error.message}`)) return [];
      throw error;
    }
    return data || [];
  }
  async snapshotFinMeta(snapId) {
    const { data, error } = await this.client.rpc('wb_snap_fin_meta', { p_snap_id: snapId });
    if (error) {
      if (/wb_snap_fin_meta|does not exist|schema cache|PGRST202/i.test(`${error.code} ${error.message}`)) return { sealed: false, n: 0, can_finance: !!this.canFinance };
      throw error;
    }
    return data;
  }
  async verifySnapshotFin(snapId) {
    const { data, error } = await this.client.rpc('wb_snap_fin_verify', { p_snap_id: snapId });
    if (error) {
      if (/wb_snap_fin_verify|does not exist|schema cache|PGRST202/i.test(`${error.code} ${error.message}`)) return { sealed: false, ok: null };
      throw error;
    }
    return data;
  }
  async listVarianceTolerance() {
    const { data, error } = await this.client.from('wb_variance_tolerance').select('level, green, red, slip_pct, slip_days, updated_at');
    if (error) {
      if (/wb_variance_tolerance|does not exist|schema cache/i.test(error.message || '')) return [];
      throw error;
    }
    return data || [];
  }
  async setVarianceTolerance(level, vals = {}) {
    const { data, error } = await this.client.rpc('wb_variance_tolerance_set', { p_level: level, p_green: Number(vals.green),
      p_red: Number(vals.red), p_slip_pct: Number(vals.slip_pct), p_slip_days: Number(vals.slip_days) });
    if (error) throw error;
    return data;
  }
  async listSnapshots({ scope_type = null, scope_id = null, limit = 200 } = {}) {
    let q = this.client.from('wb_snap')
      .select('id, batch_id, scope_type, scope_id, org_id, council_id, kind, trigger_ref, name, note, taken_at, taken_by, requested_at, schema_ver, row_count, bytes, rollup, fin_included, content_hash, prev_hash, hidden_at')
      .is('hidden_at', null)   /* v6.89: المخفيّة بالاستبقاء لا تظهر */
      .order('taken_at', { ascending: false }).limit(limit);
    if (scope_type) q = q.eq('scope_type', scope_type);
    if (scope_id != null) q = q.eq('scope_id', String(scope_id));
    const { data, error } = await q;
    if (error) {
      if (/wb_snap|does not exist|schema cache/i.test(error.message || '')) return [];   /* قبل تطبيق v6_85 */
      throw error;
    }
    return (data || []).map(r => ({ ...r, content_hash: hexOf(r.content_hash), prev_hash: hexOf(r.prev_hash) }));
  }
  async getSnapshotRows(snapId, entities = null) {
    const { data, error } = await this.client.rpc('wb_snap_rows', { p_snap_id: snapId, p_entities: entities });
    if (error) throw error;
    return data || [];
  }
  /* v6.86 (م2): ملخّص الفروق بين لقطتين، والسلسلة الزمنية لنطاق */
  async diffSnapshots(a, b) {
    const { data, error } = await this.client.rpc('wb_snap_diff', { p_a: a, p_b: b });
    if (error) throw error;
    return data;
  }
  async snapshotSeries(scopeType, scopeId, from = null, to = null) {
    const { data, error } = await this.client.rpc('wb_snap_series', { p_scope_type: scopeType, p_scope_id: String(scopeId), p_from: from, p_to: to });
    if (error) throw error;
    return data || [];
  }
  /* v6.87 (م3): خطوط الأساس — القراءة بـ RLS، والانتقالات عبر الدوال وحدها */
  async listSnapBaselines({ scope_type = null, scope_id = null } = {}) {
    let q = this.client.from('wb_baseline').select('*').order('seq', { ascending: false });
    if (scope_type) q = q.eq('scope_type', scope_type);
    if (scope_id != null) q = q.eq('scope_id', String(scope_id));
    const { data, error } = await q;
    if (error) {
      if (/wb_baseline|does not exist|schema cache/i.test(error.message || '')) return [];   /* قبل تطبيق v6_87 */
      throw error;
    }
    return data || [];
  }
  async proposeBaseline(snapId, reasonCode, reason) {
    const { data, error } = await this.client.rpc('wb_baseline_propose', { p_snap: snapId, p_reason_code: reasonCode, p_reason: reason });
    if (error) throw error;
    return data;
  }
  async approveBaseline(id, decisionId = null) {
    const { data, error } = await this.client.rpc('wb_baseline_approve', { p_id: id, p_decision_id: decisionId || null });
    if (error) throw error;
    return data;
  }
  async rejectBaseline(id, reason) {
    const { data, error } = await this.client.rpc('wb_baseline_reject', { p_id: id, p_reason: reason });
    if (error) throw error;
    return data;
  }
  async verifySnapshot(snapId) {
    const { data, error } = await this.client.rpc('wb_snap_verify', { p_snap_id: snapId });
    if (error) throw error;
    return data;
  }

  /* ─── User management (v4.4 — owner only, enforced in DB) ────── */
  async listUsers() {
    const { data, error } = await this.client.rpc('wb_list_users');
    if (error) throw error;
    /* v6.70: علم «المالية» من wb_user_roles (المالك يقرأ الكل)؛ قبل الترحيل يبقى غائباً */
    try {
      const fin = await this.client.from('wb_user_roles').select('user_id, can_finance');
      if (!fin.error) { const m = new Map((fin.data || []).map(r => [r.user_id, !!r.can_finance])); for (const u of data || []) u.can_finance = m.get(u.user_id) || false; }
    } catch { /* اختياري */ }
    return data || [];
  }

  /* ─── v6.80: مركز الصلاحيات (الظل) — للمالك، والتحقق في القاعدة ─── */
  async listGrants() {
    const { data, error } = await this.client.from('wb_grants').select('*').order('id');
    if (error) throw error;
    return data || [];
  }
  async listGrantLog({ limit = 200 } = {}) {
    const { data, error } = await this.client.from('wb_grant_log').select('*').order('at', { ascending: false }).limit(limit);
    if (error) throw error;
    return data || [];
  }
  async explainCap(userId, scopeType, scopeId, cap) {
    const { data, error } = await this.client.rpc('wb_explain_cap', { p_user: userId, p_scope_type: scopeType, p_scope_id: scopeId ?? null, p_cap: cap });
    if (error) throw error;
    return data || [];
  }
  async previewGrants(changes) {
    const { data, error } = await this.client.rpc('wb_grants_preview', { p_changes: changes });
    if (error) throw error;
    return data || [];
  }
  async grantSet(ch) {
    const { data, error } = await this.client.rpc('wb_grant_set', {
      p_op: ch.op, p_id: ch.id ?? null, p_user: ch.user_id ?? null, p_scope_type: ch.scope_type ?? null,
      p_scope_id: ch.scope_type === 'platform' ? null : (ch.scope_id ?? null), p_role: ch.role || null, p_cap: ch.cap || null,
      p_effect: ch.effect || null, p_expires_at: ch.expires_at || null, p_reason: ch.reason || null });
    if (error) throw error;
    return data;
  }

  /* v6.83: مفتاح التحويل (المرحلة 2) — القراءة من wb_settings، والكتابة والمعاينة للمالك عبر الدالتين */
  async getCapsEnforce() {
    const { data, error } = await this.client.from('wb_settings').select('value').eq('key', 'caps_enforce').maybeSingle();
    if (error) throw error;
    return data ? data.value === true || data.value === 'true' : null;   /* null = قبل ترحيل v6_83 */
  }
  async previewCapsSwitch() {
    const { data, error } = await this.client.rpc('wb_caps_switch_preview');
    if (error) throw error;
    return data || [];
  }
  async setCapsEnforce(on, reason) {
    const { data, error } = await this.client.rpc('wb_caps_set_enforce', { p_on: !!on, p_reason: reason || null });
    if (error) throw error;
    return data;
  }

  async setUserRole(userId, role) {
    const { error } = await this.client.rpc('wb_set_user_role', { target: userId, new_role: role });
    if (error) throw error;
    return true;
  }

  async setUserViews(userId, views) {
    const { error } = await this.client.rpc('wb_set_user_views', { target: userId, views });
    if (error) throw error;
    return true;
  }

  /* ─── محطات المدار (v6.4) ─── */
  async saveOrbitStages(stages, moves) {
    const { error } = await this.client.rpc('wb_orbit_save_stages', { stages, moves });
    if (error) throw error;
    return true;
  }

  /* ─── سجل القرارات (v6.7): اتخاذ القرار ذرّياً في القاعدة ─── */
  async recordDecision(_tb, itemId, d) {
    const { data, error } = await this.client.rpc('wb_record_decision', {
      p_item: String(itemId), p_outcome: d.outcome,
      p_action: d.action || null, p_owner: d.owner || null, p_due: d.due || null
    });
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  }

  /* v6.62: المسؤول المرتبط بمستخدم والتصحيح في النداء نفسه؛ لا يُطابَر (المتجر يطلب الاتصال قبله) */
  async recordDecisionLinked(itemId, d) {
    const { data, error } = await this.client.rpc('wb_record_decision', {
      p_item: String(itemId), p_outcome: d.outcome,
      p_action: d.action || null, p_owner: d.owner || null, p_due: d.due || null,
      p_owner_id: d.owner_id || null, p_supersedes: d.supersedes || null
    });
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  }

  async voidDecision(id, reason) {
    const { data, error } = await this.client.rpc('wb_void_decision', { p_id: String(id), p_reason: reason });
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  }

  /* «الكتابة دون اتصال»: هل وصل قرار أُرسل ولم يصل ردّه؟ (إعادة القرار دون تكرار، بلا ترحيل) */
  async findDecision(itemId, outcome, sinceIso) {
    const { data, error } = await this.client.from('wb_decisions').select('*')
      .eq('item_id', String(itemId)).eq('outcome', String(outcome || '').trim()).gte('decided_at', sinceIso)
      .order('decided_at', { ascending: true }).limit(1);
    if (error) throw error;
    return (data && data[0]) || null;
  }

  /* ─── v6.74: مدير المشروع على مستوى العمل (قبل الترحيل: لا صفوف ولا خطأ) ─── */
  async listItemMembers() {
    const { data, error } = await this.client.from('wb_item_members').select('item_id, user_id, role');
    return error ? [] : (data || []);
  }
  async setItemMember(itemId, userId, role) {
    const { error } = await this.client.rpc('wb_set_item_member', { p_item: String(itemId), p_user: userId, p_role: role || null });
    if (error) throw error;
    return true;
  }
  async assignableUsers() {
    const { data, error } = await this.client.rpc('wb_assignable_users');
    if (error) throw error;
    return data || [];
  }

  /* ─── صلاحيات المجالس (v6.2) ─── */
  async listCouncilAccess() {
    /* v6.18: مع دور المجلس؛ قبل الترحيل يُرجع المجالس فقط */
    let { data, error } = await this.client.from('wb_council_access').select('user_id, council_id, role');
    if (error) {
      ({ data, error } = await this.client.from('wb_council_access').select('user_id, council_id'));
      if (error) throw error;
      this.permissionsV2 = false;
      return (data || []).map(r => ({ ...r, role: null }));
    }
    this.permissionsV2 = true;
    return data || [];
  }
  /* v6.71: منح الكيانات (قبل الترحيل: لا شيء) */
  async listOrgAccess() {
    const { data, error } = await this.client.from('wb_org_access').select('user_id, org_id, role');
    return error ? [] : (data || []);
  }
  /* v6.18: grants = [{council_id, role|null}]؛ فارغة = كل المجالس. v6.71: أو {org_id, role} */
  async setUserCouncilRoles(userId, grants) {
    const { error } = await this.client.rpc('wb_set_user_council_roles', { target: userId, grants });
    if (error) throw error;
    return true;
  }

  /* ─── الدعوات (v6.18 — المالك) ─── */
  async listInvites() {
    const { data, error } = await this.client.from('wb_invites').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  async saveInvite({ email, role, views, grants, note }) {
    const { data, error } = await this.client.rpc('wb_invite_save',
      { p_email: email, p_role: role, p_views: views, p_grants: grants, p_note: note || null });
    if (error) throw error;
    return data;   /* 'applied' | 'pending' */
  }
  async revokeInvite(email) {
    const { error } = await this.client.rpc('wb_invite_revoke', { p_email: email });
    if (error) throw error;
    return true;
  }
  async setUserCouncils(userId, councils) {
    const { error } = await this.client.rpc('wb_set_user_councils', { target: userId, councils });
    if (error) throw error;
    return true;
  }

  /* ─── Planner Integration (v5.9) ────────────────────────────── */
  async listPlans() {
    const { data, error } = await this.client.rpc('wb_list_plans');
    if (error) throw error;
    return data || [];
  }
  /* v6.30: الخطط تُقرأ من نسختها المزامَنة (wb_plans)؛ قبل الترحيل من planner_projects القديم */
  async getPlan(planId) {
    const m = await this.getPlans([planId]);
    return m.get(String(planId)) || null;
  }
  async getPlans(ids) {
    if (!ids.length) return new Map();
    const { data, error } = await this.client.from('wb_plans').select('id, data').in('id', ids.map(String));
    if (!error) return new Map((data || []).map(r => [String(r.id), r.data]));
    if (!/wb_plans|PGRST205|42P01|schema cache/i.test(error.message || '')) throw error;
    const old = await this.client.from('planner_projects').select('id, data').in('id', ids);
    if (old.error) throw old.error;
    return new Map((old.data || []).map(r => [String(r.id), r.data]));
  }
  /* v6.31: خط الأساس وسجل الإنجاز اليومي لخطة (null قبل ترحيل v6.31) */
  async getPlanExtras(planId) {
    const [b, h] = await Promise.all([
      this.client.from('wb_plans').select('baseline, baseline_at, baseline_by').eq('id', String(planId)).maybeSingle(),
      this.client.from('wb_plan_history').select('day, planned, actual').eq('plan_id', String(planId)).order('day').limit(400)
    ]);
    if (b.error || h.error) return null;
    return { baseline: b.data?.baseline || null, baseline_at: b.data?.baseline_at || null, baseline_by: b.data?.baseline_by || null, history: h.data || [] };
  }
  async setPlanBaseline(planId) {
    const { data, error } = await this.client.rpc('wb_plan_set_baseline', { p_plan: String(planId) });
    if (error) throw error;
    return data;
  }
  /* حال آخر مزامنة (null قبل الترحيل) */
  async getPlanSync() {
    const { data, error } = await this.client.from('wb_plan_sync').select('*').eq('id', 1).maybeSingle();
    if (error) return null;
    return data;
  }
  /* mode: now | check. الأخطاء تعود برسالة عربية */
  async syncPlans(mode = 'now') {
    const { data, error } = await this.client.functions.invoke('planner-sync', { body: { mode } });
    if (error) {
      let msg = error.message;
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* نص عام */ }
      if (/Failed to send|FunctionsFetchError|404|not found/i.test(msg)) msg = 'دالة المزامنة غير منشورة على Supabase بعد. انشرها من GitHub › Actions › deploy-functions (الخطوات في docs/PLANNER_SYNC.md)';
      throw new Error(msg);
    }
    if (data && data.ok === false) throw new Error(data.error || 'تعذّرت المزامنة');
    return data;
  }
  /* v6.49: تذكرة دخول موحّد للمخطِّط (لمرة واحدة، 60 ثانية). null = يُفتح كالمعتاد */
  async plannerTicket() {
    const { data, error } = await this.client.functions.invoke('planner-sso', { body: { action: 'issue' } });
    if (error || !data?.ok || !data.ticket) {
      if (data?.reason && data.reason !== 'no-account') console.info('planner-sso:', data.reason);
      return null;
    }
    return data.ticket;
  }
  /* v6.41: تعديل الخطة في المخطِّط نفسه عبر دالة plan-edit (لا يكتب المتصفح في قاعدة المخطِّط) */
  async planEdit(body) {
    const { data, error } = await this.client.functions.invoke('plan-edit', { body });
    if (error) {
      let msg = error.message || '';
      try { const j = await error.context?.json?.(); if (j?.error) return j; } catch {}
      if (/not found|404|Failed to send/i.test(msg)) msg = 'دالة تعديل الخطة غير منشورة بعد (plan-edit)';
      return { ok: false, error: msg };
    }
    return data;
  }
  loadPlanForEdit(planId) { return this.planEdit({ action: 'load', planId: String(planId) }); }
  savePlanOps(planId, base, ops) { return this.planEdit({ action: 'save', planId: String(planId), base, ops }); }
  /* v6.43: جرس الإشعارات. قبل ترحيل v6.43 يعيد قائمة فارغة بصمت */
  async listPlanEvents(sinceIso, limit = 200) {
    const { data, error } = await this.client.from('wb_plan_events')
      .select('plan_id, at, by, kind, task_name, label, from_txt, to_txt, via')
      .gte('at', sinceIso).order('at', { ascending: false }).limit(limit);
    return error ? [] : (data || []);
  }
  /* v6.77: سجل التدقيق الموثوق (wb_audit عبر wb_audit_list — المالك فقط، يُفرض في القاعدة) */
  async listServerAudit(query) {
    const { data, error } = await this.client.rpc('wb_audit_list', query);
    if (error) throw error;
    return data || [];
  }
  /* «سجل المنصة» (v6_114): المالك وحده، يُفرض في القاعدة. signal يلغي الطلب الأقدم. الخطأ يُمرَّر برمزه */
  async _auditRpc(fn, args, signal) {
    let req = this.client.rpc(fn, args);
    if (signal) req = req.abortSignal(signal);
    const { data, error } = await req;
    if (error) throw error;
    return data;
  }
  async auditSummary(filter, { signal } = {}) { return await this._auditRpc('wb_audit_summary', { p_filter: filter }, signal) || {}; }
  async auditLines(filter, cursor = null, { limit = 50, signal } = {}) {
    return await this._auditRpc('wb_audit_lines', { p_filter: filter, p_before: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: limit }, signal) || [];
  }
  /* تفصيل عملية (op) كاملةً، أو كل المرشّح للتصدير (op = null) */
  async auditEvents(filter, op = null, cursor = null, { limit = 100, signal } = {}) {
    return await this._auditRpc('wb_audit_events', { p_filter: filter, p_op: op, p_before: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: limit }, signal) || [];
  }
  async auditAppEvent(kind, what = null, format = null, rows = null) {
    return this._auditRpc('wb_audit_app_event', { p_kind: kind, p_what: what, p_format: format, p_rows: rows });
  }
  /* v6.82 (K): سجل عنصر واحد بمرشّح في الخادم (wb_audit_for_row — المالك فقط). الخطأ يُمرَّر برمزه ليرجع النموذج إلى المسح قبل الترحيل */
  async listAuditForRow(query) {
    const { data, error } = await this.client.rpc('wb_audit_for_row', query);
    if (error) throw error;
    return data || [];
  }
  async listPlanEdits(planId, limit = 8) {
    const { data, error } = await this.client.from('wb_audit_log').select('actor, summary_ar, created_at')
      .eq('entity_type', 'plan').eq('entity_id', String(planId)).order('created_at', { ascending: false }).limit(limit);
    return error ? [] : (data || []);
  }

  async linkPlan(itemId, planId) {
    const { error } = await this.client
      .from('wb_items').update({ planner_project_id: planId }).eq('id', itemId);
    if (error) throw error;
    return true;
  }

  /* ─── مفاتيح الالتقاط (v6.10) — يُخزَّن تجزيء SHA-256 فقط ─── */
  async listCaptureTokens() {
    const { data, error } = await this.client.from('wb_capture_tokens')
      .select('token_hash, label, created_at, last_used_at').order('created_at', { ascending:false });
    if (error) throw error;
    return data || [];
  }
  async createCaptureToken(token_hash, label) {
    const { error } = await this.client.from('wb_capture_tokens').insert({ token_hash, label });
    if (error) throw error;
    return true;
  }
  async deleteCaptureToken(token_hash) {
    const { error } = await this.client.from('wb_capture_tokens').delete().eq('token_hash', token_hash);
    if (error) throw error;
    return true;
  }
  get captureUrl() { return SUPABASE.url + '/functions/v1/capture'; }

  /* ─── v6_115: بيانات التواصل والحساب وإضافة فرد داخل كيان. تُقرأ عند فتح القسم وحده، ولا تدخل store.full ─── */
  async personContact(id) {
    const { data, error } = await this.client.from('wb_person_contacts').select('phone, email').eq('individual_id', id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async savePersonContact(id, { phone = null, email = null } = {}) {
    const { error } = await this.client.from('wb_person_contacts').upsert({ individual_id: id, phone: phone || null, email: email || null }, { onConflict: 'individual_id' });
    if (error) throw error;
    return true;
  }
  /* ─── v6_116: قرارات المالك في أسماء الاجتماعات والورش. للمالك وحده، وتُقرأ عند فتح الصفحات التي تعرضها، ولا تدخل store.full ─── */
  async personNames() {
    const { data, error, truncated } = await fetchAll(() => this.client.from('wb_person_names').select('id, source, source_id, name_key, heard, individual_id, task_ids, created_at'));
    if (error || truncated) throw error || new Error('قراءة ناقصة للأسماء');   /* الناقص يُظهر اسماً محسوماً كأنه ينتظر */
    return data || [];
  }
  /* الصف المعروف يُعدَّل بمعرّفه (ومفتاحه المخزّن كما هو)؛ وما لا يُعرف أو حُذف من جهاز آخر يُكتب بقيد الاسم في الحدث */
  async savePersonNames(rows) {
    const out = [], fresh = [], when = (r) => (r.created_at ? { created_at: r.created_at } : {});   /* وقت القرار حين يُعطى، وإلا وقت القاعدة */
    for (const r of rows || []) {
      if (!r.id) { fresh.push(r); continue; }
      const { data, error } = await this.client.from('wb_person_names').update({ individual_id: r.individual_id ?? null, task_ids: r.task_ids || [], ...when(r) }).eq('id', r.id).select();
      if (error) throw error;
      if (data?.length) out.push(data[0]); else fresh.push(r);
    }
    if (fresh.length) {
      const { data, error } = await this.client.from('wb_person_names')
        .upsert(fresh.map(r => ({ source: r.source, source_id: r.source_id, name_key: r.name_key, heard: r.heard, individual_id: r.individual_id ?? null, task_ids: r.task_ids || [], ...when(r) })), { onConflict: 'source,source_id,name_key', defaultToNull: false }).select();
      if (error) throw error;
      out.push(...(data || []));
    }
    return out;
  }
  async removePersonNames(ids) {
    if (!ids?.length) return true;
    const { error } = await this.client.from('wb_person_names').delete().in('id', ids);
    if (error) throw error;
    return true;
  }
  async linkAccount(personId, userId) {
    const { data, error } = await this.client.from('wb_person_accounts').insert({ individual_id: personId, user_id: userId }).select().single();
    if (error) throw error;
    return data;
  }
  async unlinkAccount(personId) {
    const { error } = await this.client.from('wb_person_accounts').delete().eq('individual_id', personId);
    if (error) throw error;
    return true;
  }
  /* «تراجع» عن مقعد: القاعدة تعيد الانتماء الذي حفظته قبله (seat-affiliation.js) */
  /* v6_118: أفعال البطاقات كلها دوال خادمية (cards-actions.js) */
  async cardCall(fn, args = {}) {
    const { data, error } = await this.client.rpc('wb_card_' + fn, args);
    if (error) throw error;
    return data;
  }
  /* v6_120: «وحّد» كله دوال خادمية (work-merge-actions.js). الخطأ يحمل hint: stale أو busy أو unified */
  async unifyCall(fn, args = {}) {
    const { data, error } = await this.client.rpc('wb_unify_' + fn, args);
    if (error) throw error;
    return data;
  }
  async seatUndo(councilId, personId) {
    const { data, error } = await this.client.rpc('wb_seat_undo', { p_council: councilId, p_person: personId });
    if (error) throw error;
    return data === true;
  }
  async addPersonIn(orgId, p) {
    const { data, error } = await this.client.rpc('wb_add_person_in', { p_org: orgId, p_id: p.id, p_name: p.name_ar, p_affiliation: p.affiliation || 'external',
      p_job_title: p.job_title || null, p_sector: p.sector || null, p_notes: p.notes || null, p_entity: p.entity_id || null });
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  }

  /* ─── الموجز بالبريد (v6.27) — المالك وحده (RLS) ─── */
  async getBriefSettings() {
    const { data, error } = await this.client.from('wb_brief_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return data;
  }
  async saveBriefSettings(patch) {
    const { data, error } = await this.client.from('wb_brief_settings').update(patch).eq('id', 1).select().single();
    if (error) throw error;
    return data;
  }
  async listBriefLog(limit = 10) {
    const { data, error } = await this.client.from('wb_brief_log').select('*').order('sent_at', { ascending:false }).limit(limit);
    if (error) throw error;
    return data || [];
  }
  /* ─── الأخطاء والملاحظات (v6.28) ─── */
  async sendReport(r) {
    const { data, error } = await this.client.rpc('wb_report', {
      p_kind: r.kind, p_message: r.message, p_detail: r.detail ?? null, p_page: r.page ?? null,
      p_fingerprint: r.fingerprint ?? null, p_version: r.version ?? null, p_agent: r.agent ?? null });
    if (error) throw error;
    return data;
  }
  async listReports(limit = 100) {
    const { data, error } = await this.client.from('wb_reports').select('*')
      .order('last_seen', { ascending:false }).limit(limit);
    if (error) throw error;
    return data || [];
  }
  async setReportStatus(id, status) {
    const { error } = await this.client.from('wb_reports').update({ status }).eq('id', id);
    if (error) throw error;
    return true;
  }
  async reportsOpenCount() {
    const { data, error } = await this.client.rpc('wb_reports_open_count');
    if (error) throw error;
    return data || 0;
  }

  /* mode: test | now | preview. أخطاء الدالة تعود برسالة عربية في error */
  async invokeBrief(mode) {
    const { data, error } = await this.client.functions.invoke('brief-mailer', { body: { mode } });
    if (error) {
      let msg = error.message;
      try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* نص عام */ }
      if (/Failed to send|FunctionsFetchError|404/i.test(msg)) msg = 'دالة الإرسال غير منشورة بعد. راجع docs/BRIEF_MAILER.md';
      throw new Error(msg);
    }
    if (data && data.ok === false) throw new Error(data.error || 'تعذّر الإرسال');
    return data;
  }

  /* ─── Assessments (v5.8) ─────────────────────────────────────── */
  async createAssessment(row) {
    const { data, error } = await this.client.from('wb_assessments').insert(row).select().single();
    if (error) throw error;
    return data;
  }
  async listAssessments(targetType, targetId) {
    const { data, error } = await this.client.from('wb_assessments')
      .select('*').eq('target_type', targetType).eq('target_id', targetId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  async latestAssessments() {
    /* أحدث تقييم لكل هدف (DISTINCT ON) — Postgres-specific */
    const { data, error } = await this.client.rpc('wb_latest_assessments');
    if (!error && data) return data;
    /* fallback: جلب الكل */
    const r = await this.client.from('wb_assessments').select('*').order('created_at',{ascending:false});
    return r.data || [];
  }

  /* ─── Proposals (v5.6) ───────────────────────────────────────── */
  async createProposal(p) {
    const { data, error } = await this.client.from('wb_proposals').insert(p).select().single();
    if (error) throw error;
    return data;
  }
  async listProposals(status = 'pending') {
    const { data, error } = await this.client.from('wb_proposals')
      .select('*').eq('status', status).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  async approveProposal(id, note) {
    const { error } = await this.client.rpc('wb_approve_proposal', { prop_id: id, note: note || null });
    if (error) throw error;
    return true;
  }
  async rejectProposal(id, note) {
    const { error } = await this.client.rpc('wb_reject_proposal', { prop_id: id, note: note || null });
    if (error) throw error;
    return true;
  }
  async pendingCount() {
    const { data, error } = await this.client.rpc('wb_pending_count');
    if (error) return 0;
    return data || 0;
  }

  /* ─── Realtime (v4.3) ────────────────────────────────────────── */
  /* قناتان: «wb-cards» لجداول البطاقات والمقاعد (كلها منشورة بترحيلات مطبَّقة)، و«wb-realtime» لما سواها. جدول واحد غير منشور
     يُسقط قائمة قناته كلها عند الخادم والعميل ما زال يقول SUBSCRIBED، فلا تقع البطاقات مع غيرها. لا يُضاف إلى الأولى جدول بلا نشر.
     callback: حدث postgres_changes كما هو. onState(name, { joined, ok }): ok من رسالة system (true ثبت البث، false رُفض، null لم يُعرف بعد). */
  async subscribe(callback, onState) {
    if (this.rtChannels?.length) await this.unsubscribe();
    const f = this.featureFlags || {}, cards = f.cards ? newRealtimeTables({ cards: true, unify: f.unify, councilSeats: f.councilSeats }) : [];
    const rest = [
      'wb_portfolios','wb_concepts','wb_items','wb_project_phases',
      'wb_formations','wb_formation_members','wb_formation_entities',
      'wb_individuals','wb_entities',
      ...(this.hasCouncils ? ['wb_councils'] : []),
      ...(this.hasStages ? ['wb_orbit_stages'] : []),
      ...(this.hasDecisions ? ['wb_decisions'] : []),
      ...(this.hasBrands ? ['wb_brands'] : []),
      ...(this.hasOrgs ? ['wb_orgs', 'wb_council_kinds', 'wb_portfolio_kinds'] : []),
      ...(this.hasTasks ? ['wb_tasks'] : []),
      ...newRealtimeTables(this.featureFlags)   /* G: المقاعد وسجل الانتماء والمتطلبات والبراند والورش والروابط (v6_104 للمنشور) */
    ].filter(t => !cards.includes(t));
    const plan = [...(cards.length ? [['cards', 'wb-cards', cards]] : []), ['rest', 'wb-realtime', rest]].map(([name, topic, tables]) => ({ name, topic, tables, st: { joined: false, ok: null } }));
    const tell = (p) => { try { onState?.(p.name, { ...p.st }); } catch (e) { console.warn('realtime state:', e?.message || e); } };
    plan.forEach(tell);   /* القناتان معروفتان قبل أول جواب: واحدة ثبتت وحدها ليست «مزامنة حية» */
    this.rtChannels = [];
    const open = (p) => {
      let ch = this.client.channel(p.topic).on('system', {}, (m) => {
        if (m?.extension !== 'postgres_changes') return;
        p.st.ok = m.status === 'ok';
        if (!p.st.ok) console.warn(`realtime ${p.topic}:`, m.message || m.status);
        tell(p);
      });
      for (const table of p.tables) ch = ch.on('postgres_changes', { event:'*', schema:'public', table }, callback);
      this.rtChannels.push(ch);
      return new Promise((resolve) => {
        ch.subscribe((status) => { p.st.joined = status === 'SUBSCRIBED'; if (!p.st.joined) p.st.ok = null; tell(p); resolve(p.st.joined); });
        setTimeout(() => resolve(false), 8000);  /* never hang boot */
      });
    };
    return (await Promise.all(plan.map(open))).every(Boolean);
  }

  /* v6.43: قناة الخطط وحدها — تغيّر خطة أو حدث جديد فيها (بعد ترحيل v6.43 وتنبيه المخطِّط) */
  subscribePlans(onEvent, onPlan) {
    if (this.planChannel) return;
    this.planChannel = this.client.channel('wb-plans-rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wb_plan_events' }, (p) => onEvent?.(p.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'wb_plans' }, (p) => onPlan?.(String(p.new?.id || '')))
      .subscribe();
  }

  async unsubscribe() {
    const all = this.rtChannels || [];
    this.rtChannels = [];
    await Promise.all(all.map(ch => this.client.removeChannel(ch)));
  }

  /* ─── Snapshot import (v4.3 — backup restore via upsert) ─────── */
  /* Restores data tables only. audit_log/baselines are history and
     are intentionally NOT imported. Items are merged back into
     wb_items with their stored entity_type. */
  async importSnapshot(snap) {
    const c = this.client;
    const counts = {};
    const up = async (dbTbl, rows, key = 'id', ignoreDuplicates = false) => {
      if (!rows || !rows.length) { counts[dbTbl] = 0; return; }
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await c.from(dbTbl).upsert(rows.slice(i, i + 200), { onConflict: key, ...(ignoreDuplicates ? { ignoreDuplicates: true } : {}) });
        if (error) throw new Error(dbTbl + ': ' + error.message);
      }
      counts[dbTbl] = rows.length;
    };
    /* Order respects FKs: parents before children */
    const f = this.featureFlags || {};
    const has = (t) => { const n = NEW_TABLES.find(x => x.table === t); return !n || !!f[n.feature]; };
    const DB = { orgs: 'wb_orgs', council_kinds: 'wb_council_kinds', portfolio_kinds: 'wb_portfolio_kinds', councils: 'wb_councils',
      portfolios: 'wb_portfolios', brands: 'wb_brands', individuals: 'wb_individuals', entities: 'wb_entities', workshops: 'wb_workshops' };
    const on = { orgs: this.hasOrgs, council_kinds: this.hasOrgs, portfolio_kinds: this.hasOrgs, councils: this.hasCouncils, brands: this.hasBrands, workshops: has('workshops') };
    /* G: ترتيب المفاتيح الأجنبية (restorePlan): الكيانات والأنواع، المجالس بلا brand_id، المحافظ، البراندات، ترقيع brand_id */
    for (const st of restorePlan(snap)) {
      if (on[st.table] === false) continue;
      let rows = snap[st.table];
      if (st.strip?.length) rows = (rows || []).map(r => { const o = { ...r }; st.strip.forEach(k => delete o[k]); return o; });
      if (st.patch) { rows = (rows || []).filter(r => r[st.patch]).map(r => ({ id: r.id, [st.patch]: r[st.patch] }));
        for (const r of rows) { const { error } = await c.from(DB[st.table]).update({ [st.patch]: r[st.patch] }).eq('id', r.id); if (error) throw new Error(DB[st.table] + ': ' + error.message); }
        continue; }
      await up(DB[st.table], rows);
    }
    await up('wb_concepts',    snap.concepts);
    const items = [
      ...(snap.products || []), ...(snap.initiatives || []), ...(snap.projects || [])
    ].map(({ _kind, ...r }) => r);
    await up('wb_items', items);
    await up('wb_formations', snap.formations);
    await up('wb_formation_members',  snap.formation_members,  'formation_id,individual_id');
    await up('wb_formation_entities', snap.formation_entities, 'formation_id,entity_id');
    await up('wb_project_phases', snap.project_phases);
    /* G: جداول v6_98..v6_103 (بعد آبائها) */
    for (const t of RESTORE_AFTER) if (has(t) && t === 'person_accounts') {   /* من رُبط من قبل يبقى على ربطه، والحساب الذي لم يعد موجوداً لا يوقف الاستعادة */
      const { data: now } = await c.from('wb_person_accounts').select('individual_id, user_id');
      const taken = new Set((now || []).flatMap(r => [String(r.individual_id), String(r.user_id)]));
      const rows = (snap.person_accounts || []).filter(r => !taken.has(String(r.individual_id)) && !taken.has(String(r.user_id))).map(({ individual_id, user_id }) => ({ individual_id, user_id }));
      await up('wb_person_accounts', rows, 'individual_id', true).catch(e => { counts.wb_person_accounts = 0; console.warn('person accounts skipped:', e.message); });
    } else if (has(t) && (t === 'card_people' || t === 'card_reqs')) {   /* سطراً سطراً: بطاقة لها مسؤول آخر الآن، أو مطلوب مقفل، يُترك ويُذكر في التقرير */
      let n = 0;
      for (const r of snap[t] || []) {
        const { error } = await c.from(NEW_TBL[t]).upsert([r], { onConflict: 'id' });
        if (!error) n++;
        else if (error.code === '23505' || error.code === 'P0001') (counts.skipped ||= []).push({ table: t, id: r.id, item_id: r.item_id, why: error.code === '23505' ? 'للبطاقة مسؤول آخر الآن' : error.message });
        else throw new Error(NEW_TBL[t] + ': ' + error.message);
      }
      counts[NEW_TBL[t]] = n;
    } else if (has(t)) await up(NEW_TBL[t], restorable(t, snap[t]), 'id', INSERT_ONLY.has(t));   /* السجل: on conflict do nothing */
    if (snap.card_skipped?.length) (counts.skipped ||= []).push(...snap.card_skipped);   /* restoreShape: ما يحتاج v6_119 */
    if (f.cards && snap.card_updates?.length) await this.cardCall('heal');   /* علامة «أُبلغ بإغلاقها» من بلاغها وحده */
    return counts;
  }

  /* ─── ClickUp bridge (phase 2 — manual linking, READ-ONLY) ───── */
  /* bot_entities and pm_snapshots are fully RLS-locked for anon.
     Access goes through two SECURITY DEFINER RPCs that expose only
     the minimal read-only surface. The workbench NEVER writes to
     the ClickUp layer. */
  async listClickUpEntities() {
    const { data, error } = await this.client.rpc('wb_list_clickup_entities');
    if (error) throw error;
    return data || [];
  }

  async getClickUpStats() {
    const { data, error } = await this.client.rpc('wb_clickup_list_stats');
    if (error) throw error;
    return data || [];
  }
}
