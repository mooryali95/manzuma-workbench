/* الحساب على معرّف المؤشر. تشترك الخطط في القراءة ولا تُجمع وحدات القياس. */
export const quarters = ['q1','q2','q3','q4'];
export function measurement(t) {
  const key = quarters.findLast(k => t[k] != null && t[k] !== '');
  return key ? { quarter: key[1], actual: Number(t[key]), percent: Math.round(100 * t[key] / t.goal) } : null;
}
export function targetData(d) {
  const title = d.title.trim(), unit = d.unit.trim(), goal = Number(d.goal);
  if (!title || !unit || title.length > 250 || unit.length > 60 || !Number.isFinite(goal) || goal <= 0)
    throw new Error('أدخل مؤشراً ووحدة قياس ومستهدفاً موجباً.');
  const out = { title, unit, goal, item_id: d.item_id || null };
  for (const k of quarters) {
    out[k] = d[k] === '' || d[k] == null ? null : Number(d[k]);
    if (out[k] != null && !Number.isFinite(out[k])) throw new Error('تحقق من قراءات الأرباع.');
  }
  return out;
}

const keyOf = p => p.portfolio_id ? 'p:'+p.portfolio_id : p.council_id ? 'c:'+p.council_id : p.org_id ? 'o:'+p.org_id : 'all';
export function annualModel(store, year, f, state, owner) {
  const full = store.full;
  const scopes = new Map();
  function add(label, name, ref, visible) {
    const key = keyOf(ref);
    scopes.set(key, { key, label, name, ref, visible, targets: new Map() });
  }
  const match = (ids, id) => !ids.length || ids.includes(id);
  const narrow = f.pf.length || (f.c.length && !f._cFromO);
  if (owner) add('المجموعة','منظومة قيمة',{},!narrow && !f.o.length);
  for (const o of store.orgs) add('كيان',o.name_ar || o.name,{org_id:o.id},!narrow && match(f.o,o.id));
  const visible = new Set();
  for (const c of store.councils) {
    if (c._virtual) continue;
    const ok = match(f.o,c.org_id) && match(f.c,c.id);
    if (ok) visible.add(c.id);
    add('مجلس',c.name_ar || c.name,{council_id:c.id},ok && !f.pf.length);
  }
  for (const p of full.portfolios || []) {
    if (p.is_active === false || !store.life.isLive('portfolios',p) || !scopes.has('c:'+p.council_id)) continue;
    add('محفظة',p.name_ar || p.name,{portfolio_id:p.id},visible.has(p.council_id) && match(f.pf,p.id));
  }
  const plans = new Map();
  for (const p of full.annual_plans || []) {
    const scope = scopes.get(keyOf(p));
    if (p.year !== year || !scope) continue;
    scope.plan = p;
    plans.set(p.id,scope);
  }
  const works = new Map(['products','initiatives','projects'].flatMap(k => (state[k] || []).map(w => [w.id,w])));
  const limited = f.b.length || f.e.length || f.k.length || f.s.length || f.q;
  const targets = new Map();
  for (const t of full.annual_targets || []) {
    const home = plans.get(t.plan_id);
    if (t.year !== year || !home || (limited && !works.has(t.item_id))) continue;
    targets.set(t.id,t);
    home.targets.set(t.id,t);
  }
  for (const l of full.annual_links || []) {
    const t = targets.get(l.target_id);
    if (t && l.enabled && l.year === year) plans.get(l.plan_id)?.targets.set(t.id,t);
  }
  const scopeCards = [...scopes.values()].filter(s => s.visible);
  const cards = scopeCards.filter(s => !limited || s.targets.size);
  const unique = new Map(cards.flatMap(s => [...s.targets]));
  const measured = [...unique.values()].map(measurement).filter(Boolean);
  return { scopes, scopeCards, cards, plans, targets, works, limited, total:unique.size, measured:measured.length,
    achieved:[...unique.values()].filter(t => (measurement(t)?.actual ?? -Infinity) >= t.goal).length };
}
