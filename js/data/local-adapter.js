/**
 * local-adapter.js
 * Implementation of DataAdapter backed by localStorage.
 * Used as a fallback when Supabase is unavailable or for offline mode.
 */

import { resolveHome } from '../hierarchy-model.js';
import { visibleLinks } from '../links-model.js';
import { reflectSeatCompletion } from '../seats-model.js';
import { startLocalTerm } from '../governance-model.js';
import { DEFAULT_REQ_TEMPLATES } from '../reqs-model.js';   /* U4 */
import { restorable, RESTORE_AFTER, RESTORE_HEAD, INSERT_ONLY } from './realtime-tables.js';   /* G */

/* G: خطّاف محلي لمحاكاة رفض الإضافة (مثل سياسة RLS على wb_affiliation_log) — لا أثر له ما لم يُضبط المفتاح */
function rejectIfAsked(table) {
  let v = '';
  try { v = globalThis.localStorage?.getItem('mw-reject-insert') || ''; } catch {}
  if (v && v.split(',').map(x => x.trim()).includes(table)) throw new Error(`new row violates row-level security policy for table "wb_${table}"`);
}
import { DEFAULT_RELATION_KINDS } from '../brand-journey-model.js';   /* U5 */
import { gateSnapName, gateSnapRef } from '../gates-model.js';
import { DataAdapter } from './adapter.js';
import { maskFinanceAll, riskScore, redSinceFor } from '../finance-model.js';
import { effectiveRole, canSeeOrg } from '../access-model.js';
import { canTaskOrg } from '../task-pf-model.js';   /* N1 */
import { nameText } from '../person-names-model.js';   /* v6_116 */
import { guardDelete, guardUnified, localUnifyOn, runUnify } from '../work-merge-local.js';   /* v6_120 */
import { localAnswersOn, localCardsOn, phaseDoneOn, reqLock, runCard, visibleCards } from '../cards-local.js';   /* v6_118 */
import * as LS from './local-sharing.js';   /* v6_115: مرآة المشاركة والانتماء */
import { sourcesOf } from '../tasks-model.js';
import { councilOf } from '../trash-model.js';
import { explainRows, previewChanges, applyChanges, validateChange, worldFrom, switchDiff, switchOn } from '../caps-model.js';   /* v6.80 · v6.83 */
import { buildMembers, rollup, rowHash, rootHash, extracted, validateCapture, diffMembers, validateProposal, validateReject, canTransition, nextSeq, sha256Hex,
  legacyCouncils, legacyState, finFromHistory } from '../baseline-model.js';
const HEALTH_VERDICTS = ['late', 'at_risk', 'on_track', 'noplan', 'paused'];   /* v6.105 (م7) */
const r0 = (cid, see) => cid == null || see.has(String(cid));   /* v6.85: اللقطات (م1) */
import { riyadhToday, riyadhDay } from '../dates.js';
import { TOL_LEVELS, DEFAULT_TOL, validateTol } from '../variance-model.js';   /* v6.88: م4 */
import { suggestLinks, snapshotRow, snapshotChanged, unavailableRow, linkConflict, changeOrderRow, riskImportRow, DECISION_OK, DECISION_TERMINAL } from '../ruya-model.js';   /* المرحلة 2 */

/* المرحلة 2: «رؤية» مزيّفة للوضع المحلي والفحص الطرفي (لا شبكة).
   localStorage['mw-local-ruya'] = { companies:[…], projects:[…], summaries:{ <project_id>: {…عقد v1…} }, as_of?,
     change_orders?:[…op change_orders…], risks?:[…op risks…] }  (v6.76) */
const RUYA_KEY = 'mw-local-ruya';
/* v6.76: مرآة خطوات ruya-sync الإضافية — إرسال القرارات المعتمدة، وذاكرة أوامر التغيير، واستيراد المخاطر (الجديد فقط) */
function localRuyaExtras(s, feed, linked, as_of, now) {
  const byProject = new Map(linked.map(l => [String(l.ruya_project_id), l]));
  const out = { n_dec_ok: 0, n_dec_refused: 0, n_co: 0, n_risk_new: 0, n_risk_skipped: 0 };
  const cos = feed.change_orders || [];
  const superseded = new Set((s.decisions || []).map(d => d.supersedes_id).filter(Boolean));
  for (const d of s.decisions || []) {
    if (d.change_verdict !== 'approved' || superseded.has(d.id) || !linked.some(l => l.item_id === d.item_id)) continue;
    const prior = (s.ruya_decision_push || []).find(p => p.decision_id === d.id);
    if (prior && [...DECISION_OK, ...DECISION_TERMINAL].includes(prior.result)) continue;
    const co = cos.find(c => String(c.id) === String(d.ruya_change_order_id));
    const result = !co ? 'not_found' : co.gov_decision_id === d.id ? 'unchanged' : co.gov_decision_id ? 'already_decided' : 'recorded';
    if (result === 'recorded') { co.gov_decision_id = d.id; co.status = 'approved'; }
    if (DECISION_OK.includes(result)) out.n_dec_ok++; else out.n_dec_refused++;
    s.ruya_decision_push = [...(s.ruya_decision_push || []).filter(p => p.decision_id !== d.id), { decision_id: d.id, change_order_id: d.ruya_change_order_id, result, pushed_at: now }];
  }
  if (out.n_dec_ok) { try { localStorage.setItem(RUYA_KEY, JSON.stringify(feed)); } catch { /* تخزين ممتلئ */ } }
  s.ruya_change_orders = cos.map(c => { const l = byProject.get(String(c.project_id)); return l ? changeOrderRow(c, l.item_id, as_of, now) : null; }).filter(Boolean);
  out.n_co = s.ruya_change_orders.length;
  const have = new Set((s.risks || []).map(r => r.ruya_risk_id).filter(Boolean));
  for (const k of feed.risks || []) {
    const l = k.project_id ? byProject.get(String(k.project_id)) : null;
    const row = riskImportRow(k, l && (!k.gov_item_id || k.gov_item_id === l.item_id) ? l.item_id : null, now);
    if (!row) { out.n_risk_skipped++; continue; }
    if (have.has(row.ruya_risk_id)) continue;
    (s.risks ||= []).push(riskRow({ id: 'rk_' + row.ruya_risk_id.slice(0, 8), ...row, created_at: now, updated_at: now }));
    have.add(row.ruya_risk_id);
    out.n_risk_new++;
  }
  return out;
}
export function localRuyaFeed() { try { return JSON.parse(localStorage.getItem(RUYA_KEY) || 'null'); } catch { return null; } }

/* v6.71: مرآة بذرة الأنواع في v6_71_orgs.sql */
export const DEFAULT_COUNCIL_KINDS = [
  { id: 'exec', label_ar: 'تنفيذي', label_en: 'Executive', color: 'accent', sort_order: 1 },
  { id: 'founding', label_ar: 'تأسيس', label_en: 'Founding', color: 'warn', sort_order: 2 },
  { id: 'trustees', label_ar: 'أمناء', label_en: 'Trustees', color: 'info', sort_order: 3 }
];
export const DEFAULT_PORTFOLIO_KINDS = [
  { id: 'growth', label_ar: 'نمو', label_en: 'Growth', color: 'good', sort_order: 1, paired_council_kind: 'exec' },
  { id: 'founding', label_ar: 'تأسيس', label_en: 'Founding', color: 'warn', sort_order: 2, paired_council_kind: 'founding' },
  { id: 'vision', label_ar: 'رؤية', label_en: 'Vision', color: 'info', sort_order: 3, paired_council_kind: 'trustees' }
];

/* v6.71: «المستخدم» المحلي — مرآة RLS للمجالس (wb_can_see_council مع منحة الكيان) للفحص الطرفي.
   localStorage['mw-local-access'] = { role, rows:[{council_id|org_id, role}], all_councils }؛ غيابه = مالك */
const ACC_KEY = 'mw-local-access';
/* N1 (v6_110): مرآة الخادم — link_level المسموح، pf_kind القياسي، والكتابة على مهمة الكيان
   للمالك أو لمحرر فأعلى في مجلس من مجالسه (wb_can_task_org) */
const TASK_LEVELS = ['cmo', 'council', 'portfolio', 'concept', 'item', 'brand', 'org'];
const TASK_PF = ['founding', 'growth', 'vision'];
export function guardTaskRow(s, row, acc = localAccess(), prev = null, wide = false) {
  if (row.link_level != null && !TASK_LEVELS.includes(row.link_level)) throw new Error('مستوى ربط المهمة غير معروف');
  if (row.pf_kind != null && !TASK_PF.includes(row.pf_kind)) throw new Error('نوع المحفظة غير معروف');
  /* قيد v6_10 على المصدر: يُفحص حين يُكتب، والصفوف المحلية الأقدم تبقى */
  if (row.source != null && row.source !== prev?.source && !sourcesOf(wide).includes(row.source)) throw new Error('مصدر المهمة غير مقبول في القاعدة: ' + row.source);
  /* كالزناد trg_wb_tasks_org_guard: الفحص عند الربط بكيان لأول مرة أو بكيان آخر فقط */
  const relink = !prev || prev.link_level !== 'org' || String(prev.link_id) !== String(row.link_id);
  if (row.link_level === 'org' && relink && !canTaskOrg({ councils: s.councils, acc }, row.link_id)) throw new Error('لا صلاحية لإضافة مهمة على هذا الكيان');
}
export function localAccess() { try { return JSON.parse(localStorage.getItem(ACC_KEY) || 'null'); } catch { return null; } }
export function applyLocalAccess(s, acc = localAccess()) {
  if (!acc || acc.role === 'owner') return s;
  const rows = acc.rows || [];
  const orgOf = (cid) => (s.councils || []).find(c => String(c.id) === String(cid))?.org_id ?? null;
  const see = (cid) => effectiveRole(acc.role, rows, cid, !!acc.all_councils, orgOf) != null;
  const out = { ...s };
  out.councils = (s.councils || []).filter(c => see(c.id));
  const ok = new Set(out.councils.map(c => String(c.id)));
  out.orgs = (s.orgs || []).filter(o => canSeeOrg(acc.role, rows, o.id, !!acc.all_councils,
    (oid) => (s.councils || []).filter(c => String(c.org_id) === String(oid)).map(c => c.id)));
  const keep = (tb) => (r) => {
    if (['products','initiatives','projects'].includes(tb)) {
      const cid = resolveHome(r, s).councilId;
      return cid != null && ok.has(String(cid));
    }
    const c = councilOf(s, { ...r, _tb: tb }, 'council_manzuma'); return c == null || ok.has(String(c)); };
  for (const tb of ['portfolios', 'concepts', 'products', 'initiatives', 'projects', 'formations']) out[tb] = (s[tb] || []).filter(keep(tb));
  const orgs = new Set(out.orgs.map(o => String(o.id)));
  const work = new Set(['products','initiatives','projects'].flatMap(t => out[t].map(i => String(i.id))));
  const pf = new Set(out.portfolios.map(p => p.id));
  out.annual_plans = (s.annual_plans || []).filter(p => p.org_id ? orgs.has(p.org_id)
    : p.council_id ? ok.has(p.council_id) : p.portfolio_id && pf.has(p.portfolio_id));
  const plans = new Set(out.annual_plans.map(p => p.id));
  out.annual_targets = (s.annual_targets || []).filter(t => plans.has(t.plan_id) && (!t.item_id || work.has(t.item_id)));
  const targets = new Set(out.annual_targets.map(t => t.id));
  out.annual_links = (s.annual_links || []).filter(l => plans.has(l.plan_id) && targets.has(l.target_id));
  for (const table of ['council_seats','council_reqs','council_terms','council_orgs']) {
    out[table] = (s[table] || []).filter(r => ok.has(String(r.council_id)) && (table !== 'council_orgs' || orgs.has(String(r.org_id))));
  }
  out.resource_orgs = (s.resource_orgs || []).filter(r => orgs.has(String(r.org_id)));
  out.item_links = [...visibleLinks(out).entries({ includeLocal: true })].map(({ link }) => link);
  for (const table of ['finance','fin_snapshot','fin_links','risks','project_phases','ruya_change_orders']) {
    out[table] = (s[table] || []).filter(r => work.has(String(r.item_id)));
  }
  Object.assign(out, visibleCards(s, LS.localCtx(s, acc)));   /* v6_118 */
  out.decisions = (s.decisions || []).filter(d => ok.has(String(d.council_id || 'council_manzuma')));
  return out;
}

/* v6.70: «المستخدم» المحلي — صلاحية المالية (للفحص الطرفي: '0' = بلا مالية) */
const FIN_KEY = 'mw-local-finance';
export function localCanFinance() { try { return localStorage.getItem(FIN_KEY) !== '0'; } catch { return true; } }
export function setLocalFinance(on) { try { localStorage.setItem(FIN_KEY, on ? '1' : '0'); } catch {} }
/* مرآة مشغّل wb_risk_touch: الدرجة و red_since يحسبهما «الخادم» */
function riskRow(row, old = null) {
  const r = { ...row };
  delete r.score;
  r.score = riskScore(r.likelihood, r.impact);
  r.red_since = redSinceFor(r, old);
  return r;
}

const STORAGE_KEY = 'manzuma_wb_v4';

const EMPTY_STATE = {
  portfolios: [],
  individuals: [],
  entities: [],
  formations: [],
  formation_members: [],
  formation_entities: [],
  concepts: [],
  products: [],
  initiatives: [],
  projects: [],
  project_phases: [],
  audit_log: [],
  baselines: [],
  councils: [],     /* v6.1 */
  decisions: []     /* v6.7 */
};

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(EMPTY_STATE);
    return { ...structuredClone(EMPTY_STATE), ...JSON.parse(raw) };
  } catch { return structuredClone(EMPTY_STATE); }
}

function writeStore(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); }
  catch (e) { console.warn('local-adapter write failed:', e); }
}

/* Mirror of the Supabase wb_portfolios seed — keeps offline mode usable
   and IDs identical for a clean re-sync later. */
const DEFAULT_PORTFOLIOS = [
  { id:'pf_foundation', key:'foundation',  name_ar:'محفظة التأسيس', description_ar:'المفاهيم الأساسية المستقرة', color:'#8B6914', bg_color:'#FBF5E4', sort_order:1 },
  { id:'pf_growth',     key:'growth',      name_ar:'محفظة النمو',   description_ar:'المفاهيم في طور التوسع',    color:'#085041', bg_color:'#E1F5EE', sort_order:2 },
  { id:'pf_zero_one',   key:'zero_to_one', name_ar:'محفظة 0/1',    description_ar:'الابتكارات والاختراقات',     color:'#3C3489', bg_color:'#EEEDFE', sort_order:3 }
];

/* v6.1: مرآة بذرة wb_councils — السجلات بلا council_id تنتمي لهذا المجلس */
const DEFAULT_COUNCILS = [
  { id:'council_manzuma', name_ar:'المجلس التنفيذي لمنظومة', icon:'🏛', color:'#8B6914', sort_order:1, is_active:true }
];

/* v6.56: ما يقابل v6_56_flat_portfolio.sql محلياً: الإعداد الافتراضي، وبراند المنتج الأب لأبنائه حيث غاب.
   لا تعبئة لـ portfolio_override_id (تبقى null للسجلات القائمة كي لا يتغير السلوك والمفتاح مطفأ؛
   المحفظة الفعلية في التسطيح = التجاوز ?? محفظة المفهوم). يعيد true إن غيّر شيئاً. */
export function migrateFlat(s) {
  let changed = false;
  s.settings ??= {};
  if (!('flat_portfolio' in s.settings)) { s.settings.flat_portfolio = false; changed = true; }
  const items = ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []);
  const byId = new Map(items.map(i => [String(i.id), i]));
  for (const i of items) {
    const p = i.parent_item_id != null ? byId.get(String(i.parent_item_id)) : null;
    if (i.brand_id == null && i.unified_into == null && p && p.entity_type === 'منتج' && p.brand_id != null) { i.brand_id = p.brand_id; changed = true; }
  }
  return changed;
}

export class LocalAdapter extends DataAdapter {

  async init() {
    /* nothing to connect for localStorage */
    return true;
  }

  async loadAll() {
    const s = readStore();
    /* Seed the 3 default portfolios on first run so the kanban
       layout matches Supabase even when offline. */
    if (!s.portfolios || s.portfolios.length === 0) {
      s.portfolios = structuredClone(DEFAULT_PORTFOLIOS);
      writeStore(s);
    }
    s.tasks ??= [];     /* v6.10 */
    s.resource_orgs ??= []; s.council_terms ??= []; s.council_orgs ??= [];
    s.annual_plans ??= []; s.annual_targets ??= []; s.annual_links ??= [];
    s.features = { planDeck: true, annual: true, governance: true, owners: true, taskPriority: true, clients: true, brandPlans: true, conceptArchive: true, taskStart: true, orgTasks: true, trash: true, flatPortfolio: true, lifecycle: true, library: true, workshops: true, workshopOrigin: true, itemLinks: true, councilSeats: true, resources: true, councilReqs: true, brandJourney: true, graduation: true, tags: true, sharing: LS.localSharingOn(), cards: localCardsOn(), cardAnswers: localAnswersOn(), unify: localUnifyOn() };
    s.card_people ??= []; s.card_reqs ??= []; s.card_updates ??= []; s.card_entries ??= []; s.card_asks ??= [];   /* v6_118 */
    s.person_accounts ??= [];
    s.workshops ??= [];
    s.item_links ??= [];   /* S-2 */
    s.council_seats ??= [];   /* U3 */
    s.council_reqs ??= [];   /* U4 */
    s.req_templates ??= structuredClone(DEFAULT_REQ_TEMPLATES);   /* U4: مرآة بذرة v6_102 */
    s.brand_orgs ??= [];   /* U5 */
    s.brand_stages ??= [];
    s.brand_relation_kinds ??= structuredClone(DEFAULT_RELATION_KINDS);   /* U5: مرآة بذرة v6_103 */
    s.affiliation_log ??= [];   /* U2 */   /* v6.22: المحلي يقبل أي عمود */
    s.settings ??= {};
    s.brands ??= [];
    if (!s.orgs || !s.council_kinds || !s.portfolio_kinds) {   /* v6.71: مرآة الترحيل (مرة واحدة) */
      s.orgs ??= [];
      s.council_kinds ??= structuredClone(DEFAULT_COUNCIL_KINDS);
      s.portfolio_kinds ??= structuredClone(DEFAULT_PORTFOLIO_KINDS);
      writeStore(s);
    }
    s.features.orgs = true;
    const canFin = localCanFinance();   /* v6.70 */
    s.features.finance = true; s.features.risks = true; s.features.canFinance = canFin;
    /* v6.56: مرآة ترحيل التسطيح (متكررة بأمان، لا تحذف شيئاً) */
    if (migrateFlat(s)) writeStore(s);
    if (!s.councils || s.councils.length === 0) {
      s.councils = structuredClone(DEFAULT_COUNCILS);
      writeStore(s);
    }
    /* v6.70: المحذوف من المخاطر خارج القراءة، والمبالغ تُحجب عمن لا يملك «المالية» (لا تُكتب المحجوبة للتخزين) */
    s.features.ruya = true;
    /* v6.85: اللقطات لا تُحمَّل عند الإقلاع (تُقرأ عند الطلب) */
    const { snaps: _sn, snap_members: _sm, snap_blobs: _sb, baselines_v2: _bl, person_contacts: _pc, card_links: _cl, _unify: _un, _cardGateMemo: _gm, person_names: _pn, ...live } = s;   /* بيانات التواصل وقرارات الأسماء وروابط البطاقات وذاكرة مواعيد البوابات لا تدخل store.full */
    if (s.features.sharing) { const c = LS.localCtx(s, localAccess()); live.tasks = s.tasks.filter(t => LS.seesTask(t, c)); } else live.person_accounts = [];
    for (const t of ['card_people', 'card_reqs', 'card_updates', 'card_entries']) live[t] = s.features.cards ? s[t].filter(r => !r.deleted_at) : [];
    live.card_asks = s.features.cards && s.features.unify ? s.card_asks : [];
    if (!s.features.unify) {   /* قاعدة بلا v6_120: العمودان غائبان */
      for (const t of ['products', 'initiatives', 'projects', 'brands']) live[t] = (live[t] || []).map(({ unified_into: _u, ...r }) => r);
    }
    if (!s.features.cardAnswers) live.card_reqs = live.card_reqs.map(({ offer_on: _o, ...r }) => r);   /* قاعدة v6_118: العمود غائب لا فارغ */
    return applyLocalAccess({ ...live, risks: (s.risks || []).filter(r => !r.deleted_at),
      finance: canFin ? (s.finance || []).map(r => ({ ...r })) : maskFinanceAll(s.finance || []),
      fin_links: (s.fin_links || []).map(r => ({ ...r })),
      fin_snapshot: canFin ? (s.fin_snapshot || []).map(r => ({ ...r })) : [],
      /* v6.76: المبلغ لا يُقرأ مباشرة (مرآة صلاحية الأعمدة) */
      ruya_change_orders: (s.ruya_change_orders || []).map(({ amount_impact, ...r }) => ({ ...r })),
      ruya_decision_push: (s.ruya_decision_push || []).map(r => ({ ...r })) });
  }

  /* مرآة supabase-adapter.loadCards: البطاقات والمقاعد ومراحل أعمالها، بالصلاحية نفسها */
  async loadCards(itemIds = []) {
    const s = await this.loadAll(), ids = new Set(itemIds.map(String));
    return { card_people: s.card_people, card_reqs: s.card_reqs, card_updates: s.card_updates, card_entries: s.card_entries, card_asks: s.card_asks,
      council_seats: s.council_seats, project_phases: (s.project_phases || []).filter(p => ids.has(String(p.item_id))) };
  }

  /* v6.70: المالية — مرآة RLS: بلا صلاحية لا قراءة ولا كتابة */
  async saveFinance(itemId, patch) {
    if (!localCanFinance()) throw Object.assign(new Error('new row violates row-level security policy for table "wb_item_finance"'), { code: '42501' });
    const s = readStore();
    if (localUnifyOn()) guardUnified(s, 'finance', { item_id: String(itemId) });
    const arr = (s.finance ??= []);
    const now = new Date().toISOString();
    const clean = { ...patch };
    for (const k of ['_masked', 'spend_pct', 'budget_w', 'has_budget', 'value_hidden']) delete clean[k];
    let i = arr.findIndex(r => String(r.item_id) === String(itemId));
    const old = i > -1 ? arr[i] : null;
    const row = { currency: 'SAR', ...(old || {}), ...clean, item_id: String(itemId), updated_at: now, updated_by: 'local' };
    if ('spent' in clean && (!old || old.spent !== clean.spent)) { row.spent_updated_at = now; row.spent_updated_by = 'local'; }
    if (i > -1) arr[i] = row; else arr.push(row);
    writeStore(s);
    return row;
  }
  async fetchFinance(itemId) {
    if (!localCanFinance()) return null;
    return (readStore().finance || []).find(r => String(r.item_id) === String(itemId)) || null;
  }
  async setUserFinance(_userId, on) { setLocalFinance(on); return true; }

  /* المرحلة 2: مرآة wb_finance_link_set (قرار المالك نهائي) */
  async setFinanceLink(itemId, ruyaProjectId, status) {
    const acc = localAccess();
    if (acc && acc.role !== 'owner') throw Object.assign(new Error('الربط بـ«رؤية» للمالك وحده'), { code: '42501' });
    const s = readStore();
    let links = (s.fin_links ||= []);
    const id = String(itemId);
    if (localUnifyOn()) guardUnified(s, 'fin_links', { item_id: id });
    if (status === 'none') { s.fin_links = links.filter(l => l.item_id !== id); s.fin_snapshot = (s.fin_snapshot || []).filter(x => x.item_id !== id); writeStore(s); return null; }
    if (!['linked', 'no_finance'].includes(status)) throw new Error('حالة غير صالحة: ' + status);
    if (status === 'linked' && !ruyaProjectId) throw new Error('اختر مشروعاً من رؤية');
    if (status === 'linked' && links.some(l => l.ruya_project_id === ruyaProjectId && l.item_id !== id && l.status === 'linked'))
      throw Object.assign(new Error('مشروع رؤية مربوط بعمل آخر'), { code: '23505' });
    links = links.filter(l => l.item_id !== id && !(status === 'linked' && l.ruya_project_id === ruyaProjectId && l.status === 'suggested'));
    const now = new Date().toISOString();
    const row = { item_id: id, ruya_project_id: status === 'linked' ? String(ruyaProjectId) : null, status, score: null, decided_by: 'local', decided_at: now, updated_at: now };
    links.push(row);
    s.fin_links = links;
    s.fin_snapshot = (s.fin_snapshot || []).filter(x => x.item_id !== id || x.ruya_project_id === row.ruya_project_id);
    writeStore(s);
    return row;
  }
  /* مرآة ruya-sync: now (لقطات المرتبط) · catalog (الكتالوج + اقتراحات) · check */
  async ruyaSync(mode = 'now') {
    const feed = localRuyaFeed();
    const s = readStore();
    if (mode === 'check') return { ok: true, configured: !!feed, last: (s.ruya_sync_log || []).at(-1) || null };
    if (!feed) throw new Error('«رؤية» غير متاحة في الوضع المحلي (لا بيانات تجريبية)');
    const as_of = feed.as_of || new Date().toISOString();
    if (mode === 'catalog') {
      const orgOf = (it) => { const cid = councilOf(s, { ...it, _tb: 'projects' }, null); return (s.councils || []).find(c => String(c.id) === String(cid))?.org_id ?? null; };
      const works = ['products', 'initiatives', 'projects'].flatMap(t => (s[t] || []).filter(i => i.is_active !== false && !i.deleted_at))
        .map(i => ({ id: String(i.id), name: i.name_ar || i.name, org_id: orgOf(i) }));
      const company = new Map((s.orgs || []).map(o => [String(o.id), o.ruya_company_id || null]));
      const sugg = suggestLinks({ items: works, projects: feed.projects || [], links: s.fin_links || [], companyOf: (oid) => company.get(String(oid)) || null });
      const now = new Date().toISOString();
      s.fin_links = [...(s.fin_links || []), ...sugg.map(x => ({ ...x, status: 'suggested', decided_by: null, decided_at: null, updated_at: now }))];
      writeStore(s);
      return { ok: true, as_of, companies: feed.companies || [], projects: feed.projects || [], suggestions: sugg };
    }
    const linked = (s.fin_links || []).filter(l => l.status === 'linked');
    const prev = new Map((s.fin_snapshot || []).map(r => [r.item_id, r]));
    let n_ok = 0, n_missing = 0, n_conflict = 0, n_unavailable = 0;
    const now = new Date().toISOString();
    const put = (l, row, payload) => {
      if (snapshotChanged(prev.get(l.item_id), row)) (s.fin_history ||= []).push({ item_id: l.item_id, as_of, payload, ruya_project_id: l.ruya_project_id, decided_by: l.decided_by ?? null, decided_at: l.decided_at ?? null });
      prev.set(l.item_id, row);
    };
    const unavailable = (l, flag) => { n_unavailable++; const row = unavailableRow(prev.get(l.item_id), flag, now, { item_id: l.item_id, ruya_project_id: l.ruya_project_id, as_of }); if (row) put(l, row, { unavailable: flag }); };
    for (const l of linked) {
      const sum = feed.summaries?.[l.ruya_project_id];
      if (!sum) { n_missing++; unavailable(l, 'missing_in_ruya'); continue; }
      if (linkConflict(sum, l.item_id)) { n_conflict++; unavailable(l, 'link_conflict'); continue; }
      const row = snapshotRow(l.item_id, { ...sum, project_id: l.ruya_project_id }, as_of, now);
      if (!row) { unavailable(l, 'non_sar_currency'); continue; }
      put(l, row, sum);
      n_ok++;
    }
    s.fin_snapshot = [...prev.values()];
    const extra = localRuyaExtras(s, feed, linked, as_of, now);
    (s.ruya_sync_log ||= []).push({ at: now, mode, ok: true, n_ok, n_missing, n_conflict, n_unavailable, n_err: 0 });
    writeStore(s);
    return { ok: true, linked: linked.length, n_ok, n_missing, n_conflict, n_unavailable, n_err: 0, ...extra };
  }
  /* v6.76: مرآة wb_council_can_write للمستخدم المحلي (mw-local-access)؛ بلا مستخدم محلي = مالك */
  localCanWriteCouncil(cid) {
    const acc = localAccess();
    if (!acc || acc.role === 'owner') return true;
    const s = readStore();
    const orgOf = (c) => (s.councils || []).find(x => String(x.id) === String(c))?.org_id ?? null;
    return ['owner', 'editor'].includes(effectiveRole(acc.role, acc.rows || [], cid, !!acc.all_councils, orgOf));
  }
  /* v6.76: مرآة wb_record_change_decision (لعمل مربوط فقط) */
  async recordChangeDecision(itemId, changeOrderId, verdict, outcome, supersedes = null) {
    if (!['approved', 'rejected'].includes(verdict)) throw Object.assign(new Error('verdict must be approved or rejected'), { code: '22023' });
    const s = readStore();
    const id = String(itemId);
    if (!(s.fin_links || []).some(l => l.item_id === id && l.status === 'linked')) throw Object.assign(new Error('item is not linked to Ruya'), { code: '22023' });
    const item = ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []).find(r => String(r.id) === id);
    const concept = (s.concepts || []).find(c => String(c.id) === String(item?.parent_id));
    if (!this.localCanWriteCouncil(concept?.council_id)) throw Object.assign(new Error('new row violates row-level security policy for table "wb_decisions"'), { code: '42501' });
    const now = new Date().toISOString();
    const row = { id: 'dc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), item_id: id,
      council_id: concept?.council_id || 'council_manzuma', question: null, outcome: String(outcome || '').trim(),
      action: null, action_owner: null, action_due: null, action_done_at: null, supersedes_id: supersedes,
      ruya_change_order_id: String(changeOrderId), change_verdict: verdict, decided_by: null, decided_at: now, updated_at: now };
    (s.decisions ||= []).unshift(row);
    writeStore(s);
    return row;
  }
  async setInviteFinance() { return true; }

  /* v6.74: مدير المشروع — مرآة wb_item_members محلياً (الحساب المحلي 'local') */
  async listItemMembers() { return (readStore().item_members || []).map(r => ({ ...r })); }
  async setItemMember(itemId, userId, role) {
    const s = readStore();
    if (role && localUnifyOn()) guardUnified(s, 'item_members', { item_id: String(itemId) });
    const rest = (s.item_members || []).filter(r => !(String(r.item_id) === String(itemId) && String(r.user_id) === String(userId)));
    s.item_members = role ? [...rest, { item_id: String(itemId), user_id: String(userId), role }] : rest;
    writeStore(s);
    return true;
  }
  /* ─── v6.85: اللقطات (م1) — مرآة wb_snap_capture وwb_snap_rows وwb_snap_verify (supabase/migrations/v6_85_snap_core.sql).
     التخزين: s.snaps (الرؤوس) · s.snap_members (العضوية) · s.snap_blobs {بصمة: بيانات} — إلحاق فقط، لا تعديل ولا حذف.
     الصلاحية: مرآة تقريبية — المالك (أو بلا مستخدم محلي) يلتقط أي نطاق؛ غيره يلتقط ما يكتب في مجلسه، ولا يلتقط الكيان. ─── */
  _snapCouncil(s, scopeType, scopeId) {
    const id = String(scopeId);
    const items = ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []);
    if (scopeType === 'council') return id;
    if (scopeType === 'portfolio') return String((s.portfolios || []).find(p => String(p.id) === id)?.council_id ?? 'council_manzuma');
    if (scopeType === 'project') {
      const it = items.find(i => String(i.id) === id);
      const k = (s.concepts || []).find(c => String(c.id) === String(it?.parent_id));
      return String(k?.council_id ?? 'council_manzuma');
    }
    return null;
  }
  _snapCanRead(s, snap) {
    const acc = localAccess();
    if (!acc || acc.role === 'owner') return true;
    if (snap.scope_type === 'org') return false;
    return (applyLocalAccess(s, acc).councils || []).some(c => String(c.id) === String(snap.council_id));
  }
  async captureSnapshot(scopeType, scopeId, name, note = null) {
    const bad = validateCapture({ scope_type: scopeType, scope_id: scopeId, name, note });
    if (bad) throw Object.assign(new Error(bad), { code: '22023' });
    const s = readStore();
    const acc = localAccess();
    const council = this._snapCouncil(s, scopeType, scopeId);
    if (acc && acc.role !== 'owner' && (scopeType === 'org' || !this.localCanWriteCouncil(council)))
      throw Object.assign(new Error('لا صلاحية لالتقاط لقطة لهذا النطاق'), { code: '42501' });
    return this._captureCore(scopeType, scopeId, name, note);
  }
  /* v6.89 (م5): مرآة wb_snap_capture_core — بلا فحص قدرة (يستدعيها الالتقاط اليدوي بعد الفحص، والأحداث المحلية) */
  /* v6.90 (م6): src = حالة البناء (النسخة القديمة للترحيل)، taken_at = وقت الالتقاط، fin = live | history (مرآة wb_snap_commit_tmp) */
  async _captureCore(scopeType, scopeId, name, note = null, { kind = 'manual', trigger_ref = null, requested_at = null, src = null, taken_at: at = null, fin: finFrom = 'live' } = {}) {
    const s = readStore();
    const council = src ? String(scopeId) : this._snapCouncil(s, scopeType, scopeId);
    const members = buildMembers(src || s, scopeType, scopeId, { defaultCouncil: 'council_manzuma' });
    if (!members) throw Object.assign(new Error('النطاق غير موجود'), { code: '22023' });
    const blobs = (s.snap_blobs ||= {});
    let newBlobs = 0, bytes = 0;
    for (const m of members) {
      m.row_hash = await rowHash(m.data);
      bytes += new TextEncoder().encode(JSON.stringify(m.data)).length;
      if (!(m.row_hash in blobs)) { blobs[m.row_hash] = { entity: m.entity, data: m.data }; newBlobs++; }
    }
    const content_hash = await rootHash(members);
    const sid = String(scopeId);
    const taken_at = at || new Date().toISOString();
    const prev = (s.snaps || []).filter(x => x.scope_type === scopeType && x.scope_id === sid && x.taken_at <= taken_at)
      .sort((a, b) => (a.taken_at < b.taken_at ? -1 : a.taken_at > b.taken_at ? 1 : 0)).at(-1) || null;
    const id = 'snap_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const orgOf = (cid) => (s.councils || []).find(c => String(c.id) === String(cid))?.org_id ?? null;
    const head = { id, batch_id: id, parent_snap: null, scope_type: scopeType, scope_id: sid,
      org_id: scopeType === 'org' ? sid : (council ? orgOf(council) : null), council_id: council, kind, trigger_ref,
      name: String(name).trim().slice(0, 200), note: String(note ?? '').trim() || null, taken_at, taken_by: 'local', requested_at,
      schema_ver: 1, row_count: members.length, bytes, rollup: rollup(members, at ? riyadhDay(at) : riyadhToday()), fin_included: false, fin_as_of: null,
      content_hash, prev_hash: prev?.content_hash ?? null, retain_until: null, hidden_at: null };
    (s.snaps ||= []).push(head);
    const sm = (s.snap_members ||= []);
    for (const m of members) {
      const par = m.parent_key == null ? null : m.parent_key.slice(m.parent_key.indexOf(':') + 1);
      sm.push({ snap_id: id, entity: m.entity, row_id: m.row_id, row_hash: m.row_hash, parent_id: par, path: m.path,
        council_id: m.council_id, ...extracted(m.data) });
    }
    const fin = finFrom === 'history' ? await this._sealFinHist(s, id, members, taken_at, true) : await this._sealFin(s, id, members);
    writeStore(s);
    return { id, taken_at, scope_type: scopeType, scope_id: sid, content_hash, prev_hash: head.prev_hash, row_count: members.length,
      new_blobs: newBlobs, unchanged: head.prev_hash === content_hash, rollup: head.rollup,
      fin_rows: fin.n, fin_as_of_min: fin.as_of_min, fin_as_of_max: fin.as_of_max };
  }
  /* v6.88 (م4): مرآة wb_snap_capture_fin — نسخة مختومة من fin_snapshot للأعمال المرتبطة، وختم ببصمة منفصلة */
  async _sealFin(s, snapId, members) {
    const linked = new Map((s.fin_links || []).filter(l => l.status === 'linked' && l.ruya_project_id).map(l => [String(l.item_id), String(l.ruya_project_id)]));
    const rows = [];
    for (const m of members) {
      if (m.entity !== 'item') continue;
      const f = (s.fin_snapshot || []).find(x => String(x.item_id) === String(m.row_id));
      if (!f || linked.get(String(m.row_id)) !== String(f.ruya_project_id)) continue;
      const data = { item_id: String(f.item_id), ruya_project_id: f.ruya_project_id, currency: f.currency ?? 'SAR',
        contract_value: f.contract_value ?? null, effective_contract_value: f.effective_contract_value ?? null, bac: f.bac ?? null,
        counted_expenses: f.counted_expenses ?? null, pv: f.pv ?? null, ev: f.ev ?? null, cpi: f.cpi ?? null, eac: f.eac ?? null,
        data_quality_flags: [...(f.data_quality_flags || [])], as_of: f.as_of, computed_at: f.computed_at ?? f.as_of };
      rows.push({ snap_id: snapId, item_id: String(m.row_id), council_id: m.council_id ?? null, as_of: f.as_of, row_hash: await rowHash(data), data });
    }
    rows.sort((a, b) => (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0));
    (s.snap_fin ||= []).push(...rows);
    const ts = rows.map(r => r.as_of).filter(Boolean).sort();
    const seal = { snap_id: snapId, fin_hash: await sha256Hex(rows.map(r => `${r.item_id}:${r.row_hash}`).join('\n')), n: rows.length,
      as_of_min: ts[0] ?? null, as_of_max: ts.at(-1) ?? null, sealed_at: new Date().toISOString() };
    (s.snap_fin_seal ||= []).push(seal);
    return seal;
  }
  /* v6.90 (م6): مرآة wb_snap_seal_fin_hist — من سجل المالية حتى وقت اللقطة؛ بلا ختم فارغ إلا إن سُمح */
  async _sealFinHist(s, snapId, members, takenAt, allowEmpty = true) {
    if ((s.snap_fin_seal || []).some(z => z.snap_id === snapId)) return null;
    const council = new Map(members.filter(m => m.entity === 'item').map(m => [String(m.row_id), m.council_id ?? null]));
    const got = finFromHistory(s.fin_history || [], council.keys(), takenAt);
    if (!got.length && !allowEmpty) return { n: 0, skipped: true };
    const rows = [];
    for (const g of got) rows.push({ snap_id: snapId, item_id: g.item_id, council_id: council.get(g.item_id), as_of: g.as_of, row_hash: await rowHash(g.data), data: g.data });
    (s.snap_fin ||= []).push(...rows);
    const ts = rows.map(r => r.as_of).filter(Boolean).sort();
    const seal = { snap_id: snapId, fin_hash: await sha256Hex(rows.map(r => `${r.item_id}:${r.row_hash}`).join('\n')), n: rows.length,
      as_of_min: ts[0] ?? null, as_of_max: ts.at(-1) ?? null, sealed_at: new Date().toISOString() };
    (s.snap_fin_seal ||= []).push(seal);
    return seal;
  }
  /* v6.90 (م6): ترحيل wb_baselines القديم (مرآة wb_snap_import_legacy) — للمالك؛ التكرار آمن */
  async importLegacyBaselines() {
    if (!this._blApprover()) throw Object.assign(new Error('الترحيل للمالك وحده'), { code: '42501' });
    const s0 = readStore();
    const def = (s0.councils || []).some(c => c.id === 'council_manzuma') ? 'council_manzuma' : (s0.councils || [])[0]?.id ?? 'council_manzuma';
    const legacy = [...(s0.baselines || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
    const res = { legacy: legacy.length, imported: 0, skipped: 0, empty: 0, fin_rows: 0 };
    for (const b of legacy) {
      const data = b.snapshot_data;
      if (!data || typeof data !== 'object') { res.empty++; continue; }
      for (const cid of legacyCouncils(data, def)) {
        const done = (readStore().snaps || []).some(x => x.kind === 'migrated' && x.trigger_ref?.legacy_id === String(b.id) && x.scope_id === cid);
        if (done) { res.skipped++; continue; }
        const live = (readStore().councils || []).find(c => String(c.id) === cid) || null;
        const src = legacyState(data, cid, live);
        const members = buildMembers(src, 'council', cid, { defaultCouncil: def });
        if (!members || !members.some(m => m.entity !== 'council')) { res.empty++; continue; }
        const r = await this._captureCore('council', cid, `مُرحَّلة: ${String(b.name || '').trim() || b.id}`.slice(0, 200), String(b.description || '').trim().slice(0, 2000) || null,
          { kind: 'migrated', trigger_ref: { legacy_id: String(b.id), legacy_name: String(b.name || '').slice(0, 200) }, src, taken_at: b.created_at || new Date().toISOString(), fin: 'history' });
        res.imported++;
        res.fin_rows += r.fin_rows || 0;
      }
    }
    return res;
  }
  /* v6.90 (م6): استكمال المالية من السجل للقطات بلا ختم (مرآة wb_snap_backfill_fin) */
  async backfillSnapFin() {
    if (!this._blApprover()) throw Object.assign(new Error('استكمال المالية للمالك وحده'), { code: '42501' });
    const s = readStore();
    const res = { snaps: 0, fin_rows: 0 };
    for (const head of [...(s.snaps || [])].sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)))) {
      if ((s.snap_fin_seal || []).some(z => z.snap_id === head.id)) continue;
      const members = (s.snap_members || []).filter(m => m.snap_id === head.id);
      const z = await this._sealFinHist(s, head.id, members, head.taken_at, false);
      if (z && z.n > 0) { res.snaps++; res.fin_rows += z.n; }
    }
    writeStore(s);
    return res;
  }
  /* v6.90 (م6): الالتقاط المؤجّل من الطابور (مرآة wb_snap_capture_queued): بالحالة وقت التنفيذ، والمفتاح يمنع التكرار */
  async captureSnapshotQueued(scopeType, scopeId, name, note = null, requestedAt = null, clientRef = '') {
    const ref = String(clientRef || '').trim();
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(ref)) throw Object.assign(new Error('مفتاح الطلب غير صالح'), { code: '22023' });
    const t = Date.parse(requestedAt);
    if (!Number.isFinite(t) || t > Date.now() + 5 * 60000 || t < Date.now() - 30 * 86400000)
      throw Object.assign(new Error('وقت الطلب خارج المدى المقبول (30 يوماً)'), { code: '22023' });
    const old = (readStore().snaps || []).find(x => x.trigger_ref?.client_ref === ref);
    if (old) return { id: old.id, taken_at: old.taken_at, scope_type: old.scope_type, scope_id: old.scope_id, content_hash: old.content_hash,
      prev_hash: old.prev_hash, row_count: old.row_count, rollup: old.rollup, replayed: true };
    const bad = validateCapture({ scope_type: scopeType, scope_id: scopeId, name, note });
    if (bad) throw Object.assign(new Error(bad), { code: '22023' });
    const s = readStore();
    const acc = localAccess();
    const council = this._snapCouncil(s, scopeType, scopeId);
    if (acc && acc.role !== 'owner' && (scopeType === 'org' || !this.localCanWriteCouncil(council)))
      throw Object.assign(new Error('لا صلاحية لالتقاط لقطة لهذا النطاق'), { code: '42501' });
    const r = await this._captureCore(scopeType, scopeId, name, note, { trigger_ref: { client_ref: ref, queued: true }, requested_at: new Date(t).toISOString() });
    return { ...r, requested_at: new Date(t).toISOString(), replayed: false };
  }
  /* v6.105 (م7): ختم حكم الصحة (مرآة wb_snap_seal_health): مرة لكل لقطة، خلال 36 ساعة، لأعمال اللقطة وحدها */
  async sealSnapHealth(snapId, rows = [], rule = '') {
    if (!/^[a-z0-9._-]{1,40}$/.test(String(rule || ''))) throw Object.assign(new Error('إصدار القاعدة غير صالح'), { code: '22023' });
    if (!Array.isArray(rows)) throw Object.assign(new Error('الأحكام يجب أن تكون مصفوفة'), { code: '22023' });
    const s = readStore();
    const head = this._snapHeadReadable(s, snapId);
    const acc = localAccess();
    if (acc && acc.role !== 'owner' && (head.scope_type === 'org' || !this.localCanWriteCouncil(head.council_id)))
      throw Object.assign(new Error('لا صلاحية لختم أحكام هذه اللقطة'), { code: '42501' });
    if (head.kind === 'migrated' || Date.parse(head.taken_at) < Date.now() - 36 * 3600e3)
      throw Object.assign(new Error('لا يُختم الحكم إلا للقطة حديثة (36 ساعة)؛ الحكم المتأخر لا يمثّل وقت اللقطة'), { code: '22023' });
    const old = (s.snap_health_seal || []).find(z => z.snap_id === snapId);
    if (old) return { sealed: false, exists: true, n: old.n, sealed_at: old.sealed_at };
    const members = new Map((s.snap_members || []).filter(m => m.snap_id === snapId && m.entity === 'item').map(m => [String(m.row_id), m]));
    const out = new Map();
    for (const r of rows) {
      const m = members.get(String(r?.item_id ?? ''));
      if (!m || out.has(m.row_id) || !HEALTH_VERDICTS.includes(r.verdict)) continue;
      out.set(m.row_id, { snap_id: snapId, item_id: m.row_id, council_id: m.council_id ?? null, verdict: r.verdict });
    }
    const sealed_at = new Date().toISOString();
    (s.snap_health ||= []).push(...out.values());
    (s.snap_health_seal ||= []).push({ snap_id: snapId, n: out.size, rule, sealed_by: 'local', sealed_at });
    writeStore(s);
    return { sealed: true, exists: false, n: out.size, sealed_at };
  }
  /* مرآة wb_snap_health_prev: لكل مجلس مرئي أقرب ختم إلى at ضمن ±days */
  async listHealthPrev(at, days = 2) {
    const t = Date.parse(at);
    if (!Number.isFinite(t) || !(days >= 1 && days <= 7)) throw Object.assign(new Error('المدى بين يوم وسبعة أيام'), { code: '22023' });
    const s = readStore();
    const heads = new Map((s.snaps || []).map(x => [x.id, x]));
    const best = new Map();
    for (const z of s.snap_health_seal || []) {
      const h = heads.get(z.snap_id);
      if (!h || h.scope_type !== 'council' || h.hidden_at || !this._snapCanRead(s, h)) continue;
      const d = Math.abs(Date.parse(z.sealed_at) - t);
      if (d > days * 864e5) continue;
      const cur = best.get(h.scope_id);
      if (!cur || d < cur.d || (d === cur.d && z.sealed_at > cur.z.sealed_at)) best.set(h.scope_id, { d, z, h });
    }
    const acc = localAccess();
    const see = acc && acc.role !== 'owner' ? new Set((applyLocalAccess(s, acc).councils || []).map(c => String(c.id))) : null;
    const out = [];
    for (const [cid, { z, h }] of best) {
      for (const r of (s.snap_health || []).filter(x => x.snap_id === z.snap_id && (!see || r0(x.council_id, see)))) {
        out.push({ council_id: cid, snap_id: z.snap_id, taken_at: h.taken_at, sealed_at: z.sealed_at, item_id: r.item_id, verdict: r.verdict });
      }
    }
    return out.sort((a, b) => (a.council_id + ':' + a.item_id < b.council_id + ':' + b.item_id ? -1 : 1));
  }
  _snapHeadReadable(s, snapId) {
    const head = (s.snaps || []).find(x => x.id === snapId);
    if (!head || !this._snapCanRead(s, head)) throw Object.assign(new Error('اللقطة غير موجودة أو غير مسموحة'), { code: '42501' });
    return head;
  }
  /* القناع: صفر صفوف بلا «المالية» (مرآة wb_snap_fin_rows) */
  async getSnapshotFin(snapId) {
    const s = readStore();
    this._snapHeadReadable(s, snapId);
    if (!localCanFinance()) return [];
    const acc = localAccess();
    const see = new Set((applyLocalAccess(s, acc).councils || []).map(c => String(c.id)));
    return (s.snap_fin || []).filter(f => f.snap_id === snapId && (!acc || acc.role === 'owner' || f.council_id == null || see.has(String(f.council_id))))
      .map(f => ({ item_id: f.item_id, as_of: f.as_of, row_hash: f.row_hash, data: structuredClone(f.data) }));
  }
  async snapshotFinMeta(snapId) {
    const s = readStore();
    this._snapHeadReadable(s, snapId);
    const z = (s.snap_fin_seal || []).find(x => x.snap_id === snapId);
    return { sealed: !!z, n: z?.n ?? 0, as_of_min: z?.as_of_min ?? null, as_of_max: z?.as_of_max ?? null, can_finance: localCanFinance() };
  }
  async verifySnapshotFin(snapId) {
    const s = readStore();
    this._snapHeadReadable(s, snapId);
    const z = (s.snap_fin_seal || []).find(x => x.snap_id === snapId);
    if (!z) return { sealed: false, ok: null };
    const rows = (s.snap_fin || []).filter(f => f.snap_id === snapId).sort((a, b) => (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0));
    let bad = 0;
    for (const r of rows) if (await rowHash(r.data) !== r.row_hash) bad++;
    const root = await sha256Hex(rows.map(r => `${r.item_id}:${r.row_hash}`).join('\n'));
    return { sealed: true, ok: !bad && root === z.fin_hash && rows.length === z.n, rows: rows.length, bad_rows: bad, root_ok: root === z.fin_hash, count_ok: rows.length === z.n };
  }
  /* عتبات التسامح (مرآة wb_variance_tolerance)؛ التعديل للمالك وحده */
  async listVarianceTolerance() {
    const s = readStore();
    const by = new Map((s.variance_tol || []).map(r => [r.level, r]));
    return TOL_LEVELS.map(level => ({ level, ...DEFAULT_TOL, ...(by.get(level) || {}) }));
  }
  async setVarianceTolerance(level, vals = {}) {
    if (!this._blApprover()) throw Object.assign(new Error('تعديل العتبات للمالك وحده'), { code: '42501' });
    if (!TOL_LEVELS.includes(level)) throw Object.assign(new Error('مستوى غير معروف'), { code: '22023' });
    const v = { green: Number(vals.green), red: Number(vals.red), slip_pct: Number(vals.slip_pct), slip_days: Number(vals.slip_days) };
    const bad = validateTol(v);
    if (bad) throw Object.assign(new Error(bad), { code: '22023' });
    const s = readStore();
    s.variance_tol = [...(s.variance_tol || []).filter(r => r.level !== level), { level, ...v, updated_at: new Date().toISOString(), updated_by: 'local' }];
    writeStore(s);
    return { level, ...v };
  }
  async listSnapshots({ scope_type = null, scope_id = null, limit = 200 } = {}) {
    const s = readStore();
    return (s.snaps || []).filter(x => this._snapCanRead(s, x) && !x.hidden_at
        && (!scope_type || x.scope_type === scope_type) && (scope_id == null || x.scope_id === String(scope_id)))
      .sort((a, b) => String(b.taken_at).localeCompare(String(a.taken_at))).slice(0, limit).map(x => ({ ...x }));
  }
  async getSnapshotRows(snapId, entities = null) {
    const s = readStore();
    const head = (s.snaps || []).find(x => x.id === snapId);
    if (!head || !this._snapCanRead(s, head)) throw Object.assign(new Error('اللقطة غير موجودة أو غير مسموحة'), { code: '42501' });
    const acc = localAccess();
    const see = new Set((applyLocalAccess(s, acc).councils || []).map(c => String(c.id)));
    return (s.snap_members || []).filter(m => m.snap_id === snapId && (!entities || entities.includes(m.entity))
        && (!acc || acc.role === 'owner' || m.council_id == null || see.has(String(m.council_id))))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
      .map(({ snap_id, council_id, ...m }) => ({ ...m, data: structuredClone(s.snap_blobs?.[m.row_hash]?.data ?? null) }));
  }
  /* v6.86 (م2): مرآة wb_snap_diff وwb_snap_series */
  async diffSnapshots(a, b) {
    const [ra, rb] = await Promise.all([this.getSnapshotRows(a), this.getSnapshotRows(b)]);
    const s = readStore();
    const h = (id) => (s.snaps || []).find(x => x.id === id)?.content_hash;
    const { summary } = diffMembers(ra, rb);
    const { total, ...by_entity } = summary;
    return { a, b, same: h(a) === h(b), by_entity, total };
  }
  async snapshotSeries(scopeType, scopeId, from = null, to = null) {
    const s = readStore();
    return (s.snaps || []).filter(x => x.scope_type === scopeType && x.scope_id === String(scopeId) && !x.hidden_at && this._snapCanRead(s, x)
        && (!from || x.taken_at >= from) && (!to || x.taken_at <= to))
      .sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)))
      .map(x => ({ id: x.id, taken_at: x.taken_at, kind: x.kind, name: x.name, row_count: x.row_count, rollup: x.rollup, content_hash: x.content_hash }));
  }
  /* v6.87 (م3): مرآة wb_baseline_propose/_approve/_reject. الاقتراح: المالك أو من يكتب في المجلس؛
     الاعتماد والرفض: المالك وحده (baseline.approve للمالك في wb_roles). خط ساري واحد لكل نطاق. */
  async listSnapBaselines({ scope_type = null, scope_id = null } = {}) {
    const s = readStore();
    const heads = new Map((s.snaps || []).map(x => [x.id, x]));
    return (s.baselines_v2 || []).filter(b => { const h = heads.get(b.snap_id); return h && this._snapCanRead(s, h); })
      .filter(b => (!scope_type || b.scope_type === scope_type) && (scope_id == null || b.scope_id === String(scope_id)))
      .sort((a, b) => b.seq - a.seq).map(b => ({ ...b }));
  }
  _blApprover() { const acc = localAccess(); return !acc || acc.role === 'owner'; }
  async proposeBaseline(snapId, reasonCode, reason) {
    const s = readStore();
    const head = (s.snaps || []).find(x => x.id === snapId);
    if (!head || !this._snapCanRead(s, head)) throw Object.assign(new Error('اللقطة غير موجودة أو غير مسموحة'), { code: '42501' });
    const acc = localAccess();
    if (acc && acc.role !== 'owner' && (head.scope_type === 'org' || !this.localCanWriteCouncil(head.council_id)))
      throw Object.assign(new Error('لا صلاحية لاقتراح خط أساس لهذا النطاق'), { code: '42501' });
    const bad = validateProposal({ reason_code: reasonCode, reason });
    if (bad) throw Object.assign(new Error(bad), { code: '22023' });
    const v = await this.verifySnapshot(snapId);
    if (!v.ok) throw Object.assign(new Error('لم تُطابق بصمة اللقطة؛ لا اقتراح'), { code: '22023' });
    const list = (s.baselines_v2 ||= []);
    if (list.some(b => b.snap_id === snapId && (b.state === 'proposed' || b.state === 'approved')))
      throw Object.assign(new Error('هذه اللقطة مقترحة أو معتمدة خطاً بالفعل'), { code: '22023' });
    const seq = nextSeq(list, head.scope_type, head.scope_id);
    const id = 'bl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    list.push({ id, scope_type: head.scope_type, scope_id: head.scope_id, council_id: head.council_id, snap_id: snapId, seq,
      state: 'proposed', reason_code: reasonCode, reason: String(reason).trim(), decision_id: null, self_approved: null,
      proposed_by: 'local', proposed_at: new Date().toISOString(), approved_by: null, approved_at: null,
      rejected_by: null, rejected_at: null, reject_reason: null, superseded_by: null, superseded_at: null });
    writeStore(s);
    return { id, seq, state: 'proposed' };
  }
  async approveBaseline(id, decisionId = null) {
    const s = readStore();
    const b = (s.baselines_v2 || []).find(x => x.id === id);
    if (!b) throw Object.assign(new Error('الخط غير موجود أو غير مسموح'), { code: '42501' });
    if (!this._blApprover()) throw Object.assign(new Error('لا صلاحية لاعتماد خط أساس لهذا النطاق'), { code: '42501' });
    if (!canTransition(b.state, 'approved')) throw Object.assign(new Error(`الخط ليس مقترحاً (${b.state})`), { code: '22023' });
    const v = await this.verifySnapshot(b.snap_id);
    if (!v.ok) throw Object.assign(new Error('لم تُطابق بصمة اللقطة؛ لا اعتماد'), { code: '22023' });
    const now = new Date().toISOString();
    const prev = s.baselines_v2.find(x => x.scope_type === b.scope_type && x.scope_id === b.scope_id && x.state === 'approved');
    if (prev) Object.assign(prev, { state: 'superseded', superseded_by: id, superseded_at: now });
    Object.assign(b, { state: 'approved', approved_by: 'local', approved_at: now, self_approved: b.proposed_by === 'local', decision_id: decisionId || null });
    writeStore(s);
    return { id, state: 'approved', superseded: prev?.id ?? null, self_approved: b.self_approved };
  }
  async rejectBaseline(id, reason) {
    const s = readStore();
    const b = (s.baselines_v2 || []).find(x => x.id === id);
    if (!b) throw Object.assign(new Error('الخط غير موجود أو غير مسموح'), { code: '42501' });
    if (!this._blApprover()) throw Object.assign(new Error('لا صلاحية لرفض خط أساس لهذا النطاق'), { code: '42501' });
    const bad = validateReject(reason);
    if (bad) throw Object.assign(new Error(bad), { code: '22023' });
    if (!canTransition(b.state, 'rejected')) throw Object.assign(new Error(`الخط ليس مقترحاً (${b.state})`), { code: '22023' });
    Object.assign(b, { state: 'rejected', rejected_by: 'local', rejected_at: new Date().toISOString(), reject_reason: String(reason).trim() });
    writeStore(s);
    return { id, state: 'rejected' };
  }
  async verifySnapshot(snapId) {
    const s = readStore();
    const head = (s.snaps || []).find(x => x.id === snapId);
    if (!head || !this._snapCanRead(s, head)) throw Object.assign(new Error('اللقطة غير موجودة أو غير مسموحة'), { code: '42501' });
    const ms = (s.snap_members || []).filter(m => m.snap_id === snapId);
    let bad = 0;
    for (const m of ms) { const b = s.snap_blobs?.[m.row_hash]; if (!b || await rowHash(b.data) !== m.row_hash) bad++; }
    const root = await rootHash(ms);
    return { ok: !bad && root === head.content_hash && ms.length === head.row_count, rows: ms.length, bad_rows: bad,
      root_ok: root === head.content_hash, count_ok: ms.length === head.row_count, content_hash: head.content_hash };
  }

  /* v6.80: مركز الصلاحيات (الظل) محلياً — مرآة wb_grants وwb_grant_log وwb_explain_cap وwb_grants_preview وwb_grant_set.
     الحسابات: s.users إن زُرعت، وإلا الحساب المحلي وحده (مالك). */
  async listUsers() {
    const s = readStore();
    return (s.users || [{ user_id: 'local', email: 'الحساب المحلي', role: 'owner' }]).map(u => ({ ...u }));
  }
  async listGrants() { return (readStore().grants || []).map(g => ({ ...g })); }
  async listGrantLog({ limit = 200 } = {}) {
    return (readStore().grant_log || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
  }
  async explainCap(userId, scopeType, scopeId, cap) {
    const s = readStore();
    const user = (await this.listUsers()).find(u => String(u.user_id) === String(userId)) || null;
    const mine = (s.grants || []).filter(g => String(g.user_id) === String(userId));
    return explainRows(user, mine, scopeType, scopeId, cap, worldFrom(s));
  }
  async previewGrants(changes) {
    const s = readStore();
    const users = await this.listUsers();
    for (const ch of changes || []) { const e = validateChange(ch, { users, grants: s.grants || [] }); if (e) throw new Error(e); }
    return previewChanges(users, s.grants || [], changes, worldFrom(s));
  }
  async grantSet(ch) {
    const s = readStore();
    const grants = s.grants || [];
    const e = validateChange(ch, { users: await this.listUsers(), grants });
    if (e) throw new Error(e);
    const before = ch.op === 'grant' ? null : grants.find(g => String(g.id) === String(ch.id));
    const id = ch.op === 'grant' ? (s.grant_seq = (s.grant_seq || 0) + 1) : before.id;
    const now = new Date().toISOString();
    const next = applyChanges(grants, [{ ...ch, id, reason: String(ch.reason).trim(), ...(ch.op === 'change' && !('expires_at' in ch) ? { expires_at: null } : {}) }])
      .map(g => String(g.id) === String(id) && ch.op === 'grant' ? { ...g, granted_by: 'local', created_at: now } : g);
    const after = next.find(g => String(g.id) === String(id)) || null;
    s.grants = next;
    const ref = after || before;
    (s.grant_log ||= []).push({ id: s.grant_log.length + 1, at: now, actor: 'local', grant_id: id, user_id: ref.user_id,
      scope_type: ref.scope_type, scope_id: ref.scope_id ?? null, op: ch.op, before: before || null, after, reason: String(ch.reason).trim() });
    writeStore(s);
    return id;
  }
  /* v6.83: مفتاح التحويل محلياً — s.settings.caps_enforce، والمعاينة من switchDiff (s.council_access/s.org_access إن زُرعت) */
  async getCapsEnforce() { return switchOn(readStore().settings?.caps_enforce); }
  async previewCapsSwitch() {
    const s = readStore();
    const access = {};
    for (const r of s.council_access || []) ((access[String(r.user_id)] ||= { councils: [], orgs: [] }).councils).push({ council_id: String(r.council_id), role: r.role ?? null });
    for (const r of s.org_access || []) ((access[String(r.user_id)] ||= { councils: [], orgs: [] }).orgs).push({ org_id: String(r.org_id), role: r.role ?? null });
    return switchDiff(await this.listUsers(), s.grants || [], access, worldFrom(s));
  }
  async setCapsEnforce(on, reason) {
    const rsn = String(reason ?? '').trim();
    if (!rsn) throw new Error('السبب مطلوب');
    const s = readStore();
    const prev = switchOn(s.settings?.caps_enforce);
    (s.settings ||= {}).caps_enforce = !!on;
    (s.grant_log ||= []).push({ id: s.grant_log.length + 1, at: new Date().toISOString(), actor: 'local', grant_id: null, user_id: null,
      scope_type: 'platform', scope_id: null, op: 'change', before: { caps_enforce: prev }, after: { caps_enforce: !!on }, reason: rsn });
    writeStore(s);
    return { enforce: !!on, previous: prev };
  }
  /* المحلي: لا حسابات؛ قائمة الأفراد تأتي من datalist المسؤول نفسه (لا معرّفات وهمية تُحفظ) */
  async assignableUsers() { return []; }

  async homeHistory() { return null; }
  localUserId() { return LS.localUser(localAccess()); }
  /* v6_115: مرآة wb_person_contacts وwb_person_accounts وwb_add_person_in */
  _share(fn, write = true) { const s = readStore(), r = fn(s, LS.localCtx(s, localAccess())); if (write) writeStore(s); return r; }
  async personContact(id) { return this._share((s, c) => LS.readContact(s, id, c), false); }
  async savePersonContact(id, v) { return this._share((s, c) => LS.writeContact(s, id, v, c)); }
  /* v6_116: مرآة wb_person_names */
  async personNames() { return this._share((s, c) => LS.readNames(s, c), false); }
  async savePersonNames(rows) { return this._share((s, c) => LS.writeNames(s, rows, c)); }
  async removePersonNames(ids) { return this._share((s, c) => LS.dropNames(s, ids, c)); }
  async linkAccount(personId, userId) { return this._share((s, c) => LS.linkAccount(s, personId, userId, c)); }
  async unlinkAccount(personId) { return this._share((s, c) => LS.unlinkAccount(s, personId, c)); }
  /* v6_118: المرحلة تُكتب بطريقها المعتاد فتُلتقط لقطتها ويُختم بلاغها (phaseDoneOn) */
  async cardCall(fn, args = {}) {
    if (!localCardsOn()) throw Object.assign(new Error('شغّل ملف v6_118 لتفعيل البطاقات'), { code: 'PGRST202' });
    const r = this._share((s, c) => runCard(s, fn, args, c), !['links_state', 'ties', 'removed'].includes(fn));
    if (r.phase) await this.update('project_phases', r.phase.id, r.phase.patch);
    return r.result;
  }
  /* v6_120: «وحّد». لقطة «قبل الأرشفة» تُلتقط أولاً كما يلتقطها مشغّل القاعدة */
  async unifyCall(fn, args = {}) {
    if (!localUnifyOn()) throw Object.assign(new Error('شغّل ملف v6_120 لتفعيل التوحيد'), { code: 'PGRST202' });
    if (fn === 'state' || fn === 'preview') return this._share((s, c) => runUnify(s, fn, args, c), false);
    const old = fn === 'do' ? this._share((s) => ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []).find(r => String(r.id) === String(args.p_from)), false) : null;
    if (old && old.status !== 'archived') {
      this._share((s, c) => runUnify(structuredClone(s), fn, args, c), false);   /* ما يُرفض لا يترك لقطة */
      await this._autoSnap('project', old.id, 'قبل الأرشفة: ' + String(old.name ?? old.id).slice(0, 120), { event: 'archive', item_id: String(old.id) }, 'pre_action');
    }
    return this._share((s, c) => runUnify(s, fn, args, c));
  }
  async seatUndo(councilId, personId) { return this._share((s, c) => LS.seatUndo(s, councilId, personId, c)); }
  async addPersonIn(orgId, person) { return this._share((s, c) => LS.addPersonIn(s, orgId, person, c)); }
  mergeFollow(src, dst) { return LS.localSharingOn() ? this._share((s) => LS.mergeFollow(s, src, dst)) : null; }
  localIsOwner() { const access = localAccess(); return !access || access.role === 'owner'; }
  async startTerm(id) {
    if (!this.localIsOwner()) throw new Error('بدء الدورة للمالك');
    const data = readStore(), seats = LS.confirmedOf(data);
    startLocalTerm(data, id);
    if (LS.localSharingOn()) LS.syncAffiliation(data, seats, LS.localUser(localAccess()));
    writeStore(data);
  }

  async create(table, record) {
    /* G: محاكاة رفض سياسة الإضافة (للفحص الطرفي فقط): localStorage['mw-reject-insert'] = 'affiliation_log,…' */
    rejectIfAsked(table);
    const s = readStore();
    if (!s[table]) s[table] = [];
    if (table === 'risks') record = riskRow(record);
    /* مرآة الخادم: الصف المنشأ يحمل updated_at (أساس فحص التعارض دون اتصال) */
    record = { ...record, updated_at: record.updated_at || new Date().toISOString() };
    if (localUnifyOn()) record = guardUnified(s, table, record);   /* v6_120 */
    if (table === 'tasks') guardTaskRow(s, record, localAccess(), null, LS.localSharingOn());   /* N1: مرآة قيود v6_110 */
    if (table === 'tasks' && record.seat_gap_id && !record.done && s.tasks.some(t => !t.done && t.seat_gap_id === record.seat_gap_id))
      throw new Error('يوجد طلب مفتوح للمجلس');
    const sharing = LS.localSharingOn(), c = sharing ? LS.localCtx(s, localAccess()) : null, seats = sharing ? LS.confirmedOf(s) : null;
    if (sharing && table === 'tasks') {
      if (s.tasks.some(t => String(t.id) === String(record.id))) throw Object.assign(new Error('duplicate key value violates unique constraint "wb_tasks_pkey"'), { code: '23505' });
      record = LS.guardTask(s, { ...record, owner_id: record.owner_id ?? c.me, created_at: record.created_at || record.updated_at }, null, c);
    }
    if (sharing && ['products','initiatives','projects'].includes(table)) record = LS.guardFollow(record, null, c);
    if (sharing && table === 'councils') LS.guardCouncil(record, null, c);
    s[table].push(record);
    if (sharing && table === 'resource_orgs') LS.logOrg(s, record, null);
    if (sharing && ['council_seats', 'councils'].includes(table)) LS.syncAffiliation(s, seats, LS.localUser(localAccess()));
    reflectSeatCompletion(s, table, record);
    writeStore(s);
    return record;
  }

  /* «الكتابة دون اتصال»: نسخة الخادم من صف واحد لفحص التعارض قبل الإعادة */
  async fetchRow(table, id) {
    const s = readStore();
    for (const t of ['products','initiatives','projects'].includes(table) ? [table, 'products', 'initiatives', 'projects'] : [table]) {
      const r = (s[t] || []).find(x => String(x.id) === String(id));
      if (r) return t === 'tasks' && LS.localSharingOn() && !LS.seesTask(r, LS.localCtx(s, localAccess())) ? null : r;
    }
    return null;
  }

  async update(table, id, patch, _snapped = false) {
    const s = readStore();
    const rows = (s[table] ??= []);
    let idx = rows.findIndex(r => r.id === id);
    /* v6.10: العناصر الثلاثة جدول واحد في القاعدة (wb_items)؛ بعد تحويل النوع
       قد يكون السجل ما زال في سلة نوعه القديم محلياً — يُنقل للسلة المطلوبة */
    if (idx === -1 && ['products','initiatives','projects'].includes(table)) {
      for (const t of ['products','initiatives','projects']) {
        const j = (s[t] || []).findIndex(r => r.id === id);
        if (j > -1) { rows.push(s[t].splice(j, 1)[0]); idx = rows.length - 1; break; }
      }
    }
    if (idx === -1) return null;
    /* v6.89 (م5): مرآة مشغّلات الأحداث — الأرشفة لقطة «قبل فعل حساس» قبل الكتابة، والاستعادة وبوابة المرحلة بعدها */
    const before = rows[idx];
    if (localUnifyOn()) { const g = guardUnified(s, table, { ...before, ...patch }, before); patch = { ...patch, ...Object.fromEntries(Object.keys(patch).map(k => [k, g[k]])) }; }   /* v6_120 */
    if (table === 'card_reqs') reqLock(s, before, patch, LS.localCtx(s, localAccess()));   /* v6_118 */
    const isItem = ['products', 'initiatives', 'projects'].includes(table);
    const archiving = !_snapped && isItem && 'status' in patch && before.status !== 'archived' && patch.status === 'archived';
    const restoring = isItem && 'status' in patch && before.status === 'archived' && patch.status !== 'archived';
    const gate = table === 'project_phases' && 'status' in patch && (before.status ?? null) !== (patch.status ?? null);
    if (archiving) {
      await this._autoSnap('project', id, 'قبل الأرشفة: ' + String(before.name ?? id).slice(0, 120), { event: 'archive', item_id: String(id) }, 'pre_action');
      return this.update(table, id, patch, true);   /* أُعيد قراءة المخزن بعد اللقطة، مرة واحدة */
    }
    if (table === 'tasks') guardTaskRow(s, { ...rows[idx], ...patch }, localAccess(), rows[idx], LS.localSharingOn());   /* N1 */
    const sharing = LS.localSharingOn(), c = sharing ? LS.localCtx(s, localAccess()) : null, seats = sharing ? LS.confirmedOf(s) : null;
    if (sharing && table === 'tasks') patch = LS.guardTask(s, { ...before, ...patch }, before, c);
    if (sharing && isItem) patch = LS.guardFollow({ ...before, ...patch }, before, c);
    if (sharing && table === 'councils') LS.guardCouncil({ ...before, ...patch }, before, c);
    if (sharing && table === 'resource_orgs') patch = LS.handOrg({ ...before, ...patch }, before);
    rows[idx] = table === 'risks' ? { ...riskRow({ ...rows[idx], ...patch }, rows[idx]), updated_at: new Date().toISOString() }
      : { ...rows[idx], ...patch, updated_at: new Date().toISOString() };
    if (gate && localCardsOn()) rows[idx] = phaseDoneOn(s, before, rows[idx], LS.localUser(localAccess()));   /* v6_118 */
    const saved = rows[idx];
    if (sharing && table === 'tasks') LS.nextForWriter(s, saved, before, c);
    if (sharing && isItem) LS.followTasks(s, saved, before);
    if (sharing && table === 'resource_orgs') LS.logOrg(s, saved, before);
    if (sharing && ['council_seats', 'councils'].includes(table)) LS.syncAffiliation(s, seats, LS.localUser(localAccess()));
    reflectSeatCompletion(s, table, saved);
    writeStore(s);
    const out = saved;
    if (restoring) await this._autoSnap('project', id, 'بعد الاستعادة: ' + String(out.name ?? id).slice(0, 120), { event: 'restore', item_id: String(id) });
    /* S6: مرآة v6_95 — المعلم «بوابة معلم» بتاريخيه، والمرحلة «بوابة مرحلة» (الاسم من name_ar، إصلاح v6_92) */
    if (gate) await this._autoSnap('project', out.item_id, gateSnapName(out, before.status, out.status),
      gateSnapRef(out, before.status, out.status, riyadhToday()));
    return out;
  }
  /* لقطة تلقائية محلياً: فورية (لا طابور)؛ الفشل لا يمنع الفعل ويُسجَّل في snap_queue كما في الخادم */
  async _autoSnap(scopeType, scopeId, name, ref, kind = 'event') {
    try { await this._captureCore(scopeType, String(scopeId), name, null, { kind, trigger_ref: ref, requested_at: new Date().toISOString() }); }
    catch (e) {
      const s = readStore();
      (s.snap_queue ||= []).push({ scope_type: scopeType, scope_id: String(scopeId), kind, name, trigger_ref: ref, error: String(e?.message || e), done_at: new Date().toISOString() });
      writeStore(s);
    }
  }

  /* v6.65: الترتيب — صفوف { id|formation_id+individual_id|entity_id, sort_order } تُرقَّع بالمفتاح */
  async upsertOrder(table, rows = []) {
    const s = readStore();
    const arr = (s[table] ??= []);
    const keyOf = (r) => table === 'formation_members' ? `${r.formation_id}|${r.individual_id}`
      : table === 'formation_entities' ? `${r.formation_id}|${r.entity_id}` : String(r.id);
    const byKey = new Map(arr.map(r => [keyOf(r), r]));
    for (const p of rows) {
      const r = byKey.get(keyOf(p));
      if (r) r.sort_order = p.sort_order;
      else if (table === 'formation_members' || table === 'formation_entities') arr.push({ ...p });
    }
    writeStore(s);
    return rows.length;
  }
  /* v6.65: جدولا الربط يُحفظان محلياً أيضاً (كانا يضيعان بعد إعادة التحميل) */
  async addMember(formation_id, individual_id, sort_order = 0) {
    const s = readStore();
    const arr = (s.formation_members ??= []);
    if (!arr.some(m => m.formation_id === formation_id && m.individual_id === individual_id)) arr.push({ formation_id, individual_id, sort_order });
    writeStore(s); return true;
  }
  async removeMember(formation_id, individual_id) {
    const s = readStore();
    s.formation_members = (s.formation_members || []).filter(m => !(m.formation_id === formation_id && m.individual_id === individual_id));
    writeStore(s); return true;
  }
  async addFormationEntity(formation_id, entity_id, sort_order = 0) {
    const s = readStore();
    const arr = (s.formation_entities ??= []);
    if (!arr.some(m => m.formation_id === formation_id && m.entity_id === entity_id)) arr.push({ formation_id, entity_id, sort_order });
    writeStore(s); return true;
  }
  async removeFormationEntity(formation_id, entity_id) {
    const s = readStore();
    s.formation_entities = (s.formation_entities || []).filter(m => !(m.formation_id === formation_id && m.entity_id === entity_id));
    writeStore(s); return true;
  }

  async purge(table, id) { return this.remove(table, id); }   /* v6.48 */
  async setSetting(key, value) { const s = readStore(); (s.settings ||= {})[key] = value; writeStore(s); return true; }

  async remove(table, id) {
    const s = readStore(), sharing = LS.localSharingOn(), seats = sharing ? LS.confirmedOf(s) : null;
    if (sharing && table === 'tasks') { const c = LS.localCtx(s, localAccess()), t = (s.tasks || []).find(r => r.id === id); if (t && t.owner_id != null && String(t.owner_id) !== c.me) throw Object.assign(new Error('لم يُحذف: لا تملك صلاحية حذف هذا السجل'), { code: '42501' }); }
    if (localUnifyOn()) guardDelete(s, table, id);   /* v6_120 */
    if (s[table]) s[table] = s[table].filter(r => r.id !== id);
    if (sharing && table === 'councils') LS.syncAffiliation(s, seats, LS.localUser(localAccess()));
    writeStore(s);
    return true;
  }

  /* v6.7: اتخاذ القرار — يحفظه في السجل ويمسح السؤال من المبادرة */
  /* اجتماعات MI: مرآة دالة mi-proxy على تغذية مزيّفة (s.mi_feed = تفاصيل كاملة، s.mi_acks = سجل الإقرار) */
  async miRows() {
    const s = readStore();
    return (s.mi_meetings || []).filter(r => !r.deleted_at).map(r => ({ ...r }))
      .sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')));
  }
  async miPatch(id, patch) {
    const s = readStore();
    const r = (s.mi_meetings || []).find(x => String(x.id) === String(id));
    if (!r) throw new Error('الاجتماع غير موجود');
    Object.assign(r, patch, { updated_at: new Date().toISOString() });
    writeStore(s);
    return { ...r };
  }
  async miCall(op, body = {}) {
    const s = readStore();
    if (localStorage.getItem('manzuma_mi_down') === '1') throw new Error('تعذّر الوصول إلى MI');
    const feed = s.mi_feed || [];
    const rows = (s.mi_meetings ||= []);
    const now = new Date().toISOString();
    const LIGHT = ['title', 'started_at', 'duration_min', 'provider', 'source', 'has_summary', 'tag', 'suggested_entity', 'summary_preview'];
    const light = (d) => Object.fromEntries(LIGHT.filter(k => d[k] !== undefined).map(k => [k, d[k]]));
    const find = (id) => feed.find(d => String(d.id) === String(id));
    const ack = (id, state, entity) => { (s.mi_acks ||= []).push({ id: String(id), state, ...(entity ? { entity } : {}), at: now }); };
    let out;
    if (op === 'check') out = { ok: true, hasKey: true };
    else if (op === 'sync') {
      let added = 0;
      for (const d of feed) {
        const cur = rows.find(r => String(r.id) === String(d.id));
        if (!cur) { rows.push({ id: String(d.id), ...light(d), title: String(d.title || ''), has_summary: !!d.has_summary, state: 'new',
          decisions: [], actions: [], participants: [], applied: {}, created_at: now, updated_at: now }); added++; }
        else if (cur.state === 'new') Object.assign(cur, light(d));
      }
      out = { ok: true, added };
    } else {
      const d = find(body.id);
      if (!d && op !== 'entities') throw new Error('الاجتماع غير موجود في MI');
      if (op === 'entities') { s.mi_entities = body.list || []; out = { ok: true }; }
      else if (op === 'detail') out = { ok: true, detail: { ...d } };
      else if (op === 'audio') out = { ok: true, url: d.audio_url || null };
      else if (op === 'import') {
        if (!body.entity_key) throw new Error('اختر الجهة');
        let r = rows.find(x => String(x.id) === String(d.id));
        if (!r) { r = { id: String(d.id), created_at: now }; rows.push(r); }
        Object.assign(r, light(d), { title: String(d.title || ''), summary: d.summary || '', transcript: d.transcript || '',
          decisions: (d.decisions || []).map(x => ({ text: x.text })), actions: (d.actions || []).map(x => ({ text: x.text, owner: nameText(x.owner) || null, due: x.due || null })),
          participants: (d.participants || []).map(nameText).filter(Boolean), state: 'imported', entity_key: body.entity_key, council_id: body.council_id || null,
          portfolio_id: body.portfolio_id || null, item_id: body.item_id || null, imported_at: now, ignored_at: null, applied: r.applied || {}, updated_at: now });
        ack(d.id, 'imported', body.entity_key); out = { ok: true, row: { ...r }, acked: true };
      } else if (op === 'state') {
        const r = rows.find(x => String(x.id) === String(d.id));
        if (!r) throw new Error('الاجتماع غير موجود');
        if (body.state === 'ignored' && r.state !== 'new') throw new Error('يُتجاهَل الجديد فقط؛ أرجِع المستورد أولاً');
        if (body.state === 'ignored') Object.assign(r, { state: 'ignored', ignored_at: now, updated_at: now });
        else Object.assign(r, { state: 'new', ignored_at: null, imported_at: null, entity_key: null, council_id: null, portfolio_id: null, item_id: null, updated_at: now });
        ack(d.id, body.state); out = { ok: true, row: { ...r }, acked: true };
      } else throw new Error('عملية غير معروفة');
    }
    writeStore(s);
    return out;
  }

  /* W2: محلّل مزيّف حتمي بالكلمات المفتاحية (الوضع المحلي للفحص، بلا شبكة).
     الفحص يُظهر الزر بـ localStorage['manzuma_ws_ai'] = '1'؛ غيابه = المفتاح غير مضبوط */
  async workshopAnalyze(body = {}) {
    const on = (() => { try { return localStorage.getItem('manzuma_ws_ai') === '1'; } catch { return false; } })();
    if (body.probe) return { ok: true, enabled: on };
    if (!on) throw new Error('التحليل غير مفعّل: أضف ANTHROPIC_API_KEY في أسرار Supabase');
    const ws = (readStore().workshops || []).find(w => String(w.id) === String(body.workshop_id) && !w.deleted_at);
    if (!ws) throw new Error('الورشة غير موجودة');
    const text = [ws.summary, ws.body].filter(Boolean).join('\n');
    if (!text.trim()) throw new Error('لا نص في الورشة للتحليل؛ الصق المحضر أولاً');
    return { ok: true, chunks: 1, cards: fakeAnalyze(text) };
  }
  /* W1: ملفات الورش في الذاكرة (الوضع المحلي للفحص) */
  async workshopUpload(path, file) { (this._wsFiles ||= new Map()).set(path, URL.createObjectURL(file)); return path; }
  async workshopFileUrl(path) { return this._wsFiles?.get(path) || null; }
  async recordDecision(tb, itemId, d) {
    const s = readStore();
    const item = (s[tb] || []).find(r => String(r.id) === String(itemId));
    if (!item) throw new Error('item not found');
    const now = new Date().toISOString();
    const pf = (s.portfolios || []).find(p => String(p.id) === String(item.portfolio_override_id));
    const concept = (s.concepts || []).find(c => String(c.id) === String(item.parent_id));
    const row = {
      id: 'dc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      item_id: String(itemId), council_id: pf?.council_id || concept?.council_id || item.council_id || 'council_manzuma',
      question: item.orbit_decision || null, outcome: String(d.outcome).trim(),
      action: (d.action || '').trim() || null, action_owner: (d.owner || '').trim() || null,
      action_due: d.due || null, action_done_at: null,
      decided_by: null, decided_at: now, updated_at: now
    };
    (s.decisions ||= []).unshift(row);
    item.orbit_decision = null; item.orbit_decision_at = null;
    writeStore(s);
    await this._autoSnap('project', itemId, 'قرار: ' + row.outcome.slice(0, 120), { event: 'decision', decision_id: row.id });
    return row;
  }

  /* «الكتابة دون اتصال»: الخط الافتراضي القائم لمحفظة */
  async findDefaultLine(portfolioId) {
    return (readStore().concepts || []).find(c => c.is_default_line && String(c.portfolio_id) === String(portfolioId)) || null;
  }

  /* «الكتابة دون اتصال»: هل وصل القرار؟ (إعادة دون تكرار) */
  async findDecision(itemId, outcome, sinceIso) {
    const s = readStore();
    const o = String(outcome || '').trim();
    return (s.decisions || []).filter(d => String(d.item_id) === String(itemId) && d.outcome === o && d.decided_at >= sinceIso)
      .sort((a, b) => String(a.decided_at).localeCompare(String(b.decided_at)))[0] || null;
  }

  async logAudit(entry) {
    const s = readStore();
    if (!s.audit_log) s.audit_log = [];
    s.audit_log.push({ ...entry, id: Date.now(), created_at: new Date().toISOString() });
    writeStore(s);
    return entry;
  }

  async importSnapshot(snap) {
    const s = readStore();
    const counts = {};
    const merge = (key) => {
      const incoming = snap[key] || [];
      const byId = new Map((s[key] || []).map(r => [String(r.id ?? (r.formation_id + ':' + (r.individual_id || r.entity_id))), r]));
      incoming.forEach(r => byId.set(String(r.id ?? (r.formation_id + ':' + (r.individual_id || r.entity_id))), r));
      s[key] = [...byId.values()];
      counts[key] = incoming.length;
    };
    ['portfolios','individuals','entities','concepts','products','initiatives','projects',
     'formations','formation_members','formation_entities','project_phases'].forEach(merge);
    /* G: المجالس والبراندات والورش وجداول v6_98..v6_103 (إن وُجدت في النسخة) */
    [...RESTORE_HEAD, 'councils', 'brands', 'workshops', ...RESTORE_AFTER].forEach(k => {
      if (!Array.isArray(snap[k])) return;
      if (!INSERT_ONLY.has(k)) return merge(k);
      /* السجل: إدراج بلا تحديث (مرآة on conflict do nothing) */
      const keyOf = (r) => String(k === 'person_accounts' ? r.individual_id : r.id), have = new Set((s[k] || []).map(keyOf));
      s[k] = [...(s[k] || []), ...restorable(k, snap[k]).filter(r => !have.has(keyOf(r)))];
      counts[k] = restorable(k, snap[k]).length;
    });
    if (snap.card_skipped?.length) counts.skipped = [...snap.card_skipped];
    writeStore(s);
    return counts;
  }

}

/* W2: قواعد المحلّل المزيّف — جملة ← بطاقة (أو أكثر) بثقة ثابتة */
export function fakeAnalyze(text = '') {
  const out = [];
  const add = (col, title, quote, confidence, extra = {}) => out.push({ col, title: title.trim(), note: '', quote: quote.trim(), confidence, owner: null, due: null, entity_hint: null, ...extra });
  for (const raw of String(text).split(/\n|(?<=[.؟!])\s+/)) {
    const q = raw.trim(); if (!q) continue;
    for (const m of q.matchAll(/(?:جمعية|شركة|وزارة|مؤسسة)\s+[^\s،.]+/g)) add('entities', m[0], q, 0.9);
    const w = q.match(/(?:مشروع|مبادرة)\s+([^\s،.]+(?:\s+[^\s،.]+)?)/); if (w) add('works', w[1], q, 0.8);
    const i = q.match(/(?:فكرة|إطار)\s+(.+?)[.،]?$/); if (i) add('ideas', i[1], q, 0.6);
    if (/(?:^|\s)(?:قرر|تقرر|قررت)/.test(q)) add('decisions', q.replace(/^.*?(?:قرر|تقرر|قررت)\s*(?:الحضور|المجلس)?\s*/, '').replace(/[.،]$/, ''), q, 0.85);
    const t = q.match(/يتولى\s+(\S+)\s+(.+?)(?:\s+قبل\s+(\d{4}-\d{2}-\d{2}))?[.،]?$/);
    if (t) add('tasks', t[2], q, 0.75, { owner: t[1], due: t[3] || null });
    for (const m of q.matchAll(/(?:الأستاذة?|المهندسة?|د\.)\s+([^\s،.]+\s+[^\s،.]+)/g)) add('people', m[1], q, 0.7);
  }
  return out;
}
