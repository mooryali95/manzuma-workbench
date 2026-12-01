/**
 * local-adapter.js
 * Implementation of DataAdapter backed by localStorage.
 * Used as a fallback when Supabase is unavailable or for offline mode.
 */

import { DataAdapter } from './adapter.js';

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

/* v6.56: ما يقابل v6_56_flat_portfolio.sql محلياً: الإعداد الافتراضي، ومحفظة المبادرات والمشاريع
   من مفهومها حيث غابت، وبراند المنتج الأب لأبنائه حيث غاب. يعيد true إن غيّر شيئاً. */
export function migrateFlat(s) {
  let changed = false;
  s.settings ??= {};
  if (!('flat_portfolio' in s.settings)) { s.settings.flat_portfolio = false; changed = true; }
  const concepts = new Map((s.concepts || []).map(c => [String(c.id), c]));
  const items = ['products', 'initiatives', 'projects'].flatMap(t => s[t] || []);
  const byId = new Map(items.map(i => [String(i.id), i]));
  for (const t of ['initiatives', 'projects']) for (const i of s[t] || []) {
    if (i.portfolio_override_id == null) {
      const pf = concepts.get(String(i.parent_id))?.portfolio_id;
      if (pf != null) { i.portfolio_override_id = pf; changed = true; }
    }
  }
  for (const i of items) {
    const p = i.parent_item_id != null ? byId.get(String(i.parent_item_id)) : null;
    if (i.brand_id == null && p && p.entity_type === 'منتج' && p.brand_id != null) { i.brand_id = p.brand_id; changed = true; }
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
    s.features = { owners: true, taskPriority: true, clients: true, brandPlans: true, conceptArchive: true, taskStart: true, trash: true, flatPortfolio: true };   /* v6.22: المحلي يقبل أي عمود */
    s.settings ??= {};
    s.brands ??= [];
    /* v6.56: مرآة ترحيل التسطيح (متكررة بأمان، لا تحذف شيئاً) */
    if (migrateFlat(s)) writeStore(s);
    if (!s.councils || s.councils.length === 0) {
      s.councils = structuredClone(DEFAULT_COUNCILS);
      writeStore(s);
    }
    return s;
  }

  async create(table, record) {
    const s = readStore();
    if (!s[table]) s[table] = [];
    s[table].push(record);
    writeStore(s);
    return record;
  }

  async update(table, id, patch) {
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
    rows[idx] = { ...rows[idx], ...patch, updated_at: new Date().toISOString() };
    writeStore(s);
    return rows[idx];
  }

  async purge(table, id) { return this.remove(table, id); }   /* v6.48 */
  async setSetting(key, value) { const s = readStore(); (s.settings ||= {})[key] = value; writeStore(s); return true; }

  async remove(table, id) {
    const s = readStore();
    if (s[table]) s[table] = s[table].filter(r => r.id !== id);
    writeStore(s);
    return true;
  }

  /* v6.7: اتخاذ القرار — يحفظه في السجل ويمسح السؤال من المبادرة */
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
    return row;
  }

  async logAudit(entry) {
    const s = readStore();
    if (!s.audit_log) s.audit_log = [];
    s.audit_log.push({ ...entry, id: Date.now(), created_at: new Date().toISOString() });
    writeStore(s);
    return entry;
  }

  async saveBaseline(name, snapshot) {
    const s = readStore();
    if (!s.baselines) s.baselines = [];
    const baseline = {
      id: 'bl_' + Date.now(),
      name,
      snapshot_data: snapshot,
      created_at: new Date().toISOString()
    };
    s.baselines.push(baseline);
    writeStore(s);
    return baseline;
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
    writeStore(s);
    return counts;
  }

  async listBaselines() {
    const s = readStore();
    return (s.baselines || []).sort((a,b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }

  async getBaseline(id) {
    const s = readStore();
    return (s.baselines || []).find(b => b.id === id) || null;
  }

  async deleteBaseline(id) {
    const s = readStore();
    if (s.baselines) s.baselines = s.baselines.filter(b => b.id !== id);
    writeStore(s);
    return true;
  }
}
