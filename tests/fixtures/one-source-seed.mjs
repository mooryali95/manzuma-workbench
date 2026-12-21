/* R1 «مصدر واحد للأرقام»: بذرة مشتركة بين اختبار الوحدات (one-source.test.mjs) والفحص الطرفي (one-source.e2e.mjs).
   أربعة كيانات (منظومة وCMO وكيانان وليدان)، لكل كيان ثلاثة مجالس بالأنواع، ولكل مجلس محفظة ومفهوم وثلاثة أعمال:
   مستقر (المرحلة بعد 60 يوماً)، ومهدد (معلم خلال يومين، health: 'at_risk')، ومتأخر (المرحلة انتهت قبل 15 يوماً).
   كل ثالث عمل منتج والبقية مشاريع؛ ومهمة لكل عمل ومهمة لكل مجلس. */
export function oneSourceSeed(TODAY) {
  const day = n => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  const ORGS = [['m', 'منظومة', null], ['c', 'CMO', null], ['a', 'الأهلية للأيتام', 'm'], ['q', 'ملكة', 'c']];
  const KINDS = [['founding', 'تأسيسي', 'التأسيس'], ['exec', 'تنفيذي', 'النمو'], ['trustees', 'أمناء', 'الرؤية']];
  const PFK = { founding: 'founding', exec: 'growth', trustees: 'vision' };
  const F = { orgs: [], councils: [], portfolios: [], concepts: [], products: [], initiatives: [], projects: [], project_phases: [], tasks: [], brands: [], entities: [], decisions: [], item_links: [], users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }] };
  let so = 0, n = 0;
  for (const [o, name, parent] of ORGS) {
    F.orgs.push({ id: 'org_' + o, name_ar: name, kind: 'company', sort_order: ++so, is_active: true, ...(parent ? { created_by_org_id: 'org_' + parent, born_relation: 'born_from', born_at: day(-200) } : {}) });
    for (const [k, kl, pl] of KINDS) {
      const c = `c_${o}_${k}`; F.councils.push({ id: c, name_ar: `المجلس ال${kl} — ${name}`, icon: '🏛', sort_order: ++so, is_active: true, status: 'active', org_id: 'org_' + o, kind: k, seat_count: 6 });
      const pf = `pf_${o}_${k}`; F.portfolios.push({ id: pf, key: `${o}${k}`, name_ar: `محفظة ${pl} — ${name}`, sort_order: so, council_id: c, kind: PFK[k] });
      const kc = `k_${o}_${k}`; F.concepts.push({ id: kc, name: `مفهوم ${pl} — ${name}`, entity_type: 'مفهوم', portfolio_id: pf, council_id: c, is_active: true });
      for (const [st, off] of [['ok', 60], ['risk', 5], ['late', -15]]) {
        const id = `w_${o}_${k}_${st}`; n++;
        const tbl = n % 3 === 0 ? 'products' : 'projects';
        F[tbl].push({ id, name: `${tbl === 'products' ? 'منتج' : 'مشروع'} ${pl} ${st === 'ok' ? 'المستقر' : st === 'risk' ? 'المهدد' : 'المتأخر'} (${name})`, entity_type: tbl === 'products' ? 'منتج' : 'مشروع', parent_id: kc, is_active: true, status: 'active', plan_lane: PFK[k], plan_state: 'approved', ...(st === 'risk' ? { health: 'at_risk' } : {}) });
        F.project_phases.push({ id: 'ph_' + id, item_id: id, name_ar: 'البناء', start_date: day(-60), end_date: day(off), status: 'in_progress', sort_order: 1 });
        F.project_phases.push({ id: 'ms_' + id, item_id: id, name_ar: 'معلم الإطلاق', start_date: day(off - 3), end_date: day(off - 3), status: 'not_started', is_milestone: true, sort_order: 2 });
        F.tasks.push({ id: 't_' + id, title: `مهمة متابعة ${pl} ${st === 'ok' ? 'المستقر' : st === 'risk' ? 'المهدد' : 'المتأخر'} (${name})`, link_level: 'item', link_id: id, due_date: day(st === 'late' ? -4 : st === 'risk' ? 0 : 12), done: false, created_at: day(-10) });
      }
      F.tasks.push({ id: 't_' + c, title: `تحضير اجتماع ${kl} ${name}`, link_level: 'council', link_id: c, due_date: day(3), done: false, created_at: day(-3) });
    }
  }
  /* عمل موقوف في منظومة بمرحلة فائتة: يُعدّ عملاً في كل الصفحات ولا يُعدّ متأخراً */
  F.projects.push({ id: 'w_m_exec_paused', name: 'مشروع النمو الموقوف (منظومة)', entity_type: 'مشروع', parent_id: 'k_m_exec', is_active: true, status: 'paused', plan_lane: 'growth', plan_state: 'approved' });
  F.project_phases.push({ id: 'ph_w_m_exec_paused', item_id: 'w_m_exec_paused', name_ar: 'البناء', start_date: day(-60), end_date: day(-15), status: 'in_progress', sort_order: 1 });
  F.orgs.find(x => x.id === 'org_a').born_from_item_id = 'w_m_exec_ok';
  F.orgs.find(x => x.id === 'org_q').born_from_item_id = 'w_c_exec_ok';
  F.brands.push({ id: 'br_ahl', name: 'كفالة', org_id: 'org_a', is_active: true });
  F.item_links.push({ id: 'lk1', item_id: 'w_a_exec_ok', target_kind: 'portfolio', target_id: 'pf_m_exec', target_council_id: 'c_m_exec', role: 'serves' });
  F.item_links.push({ id: 'lk2', item_id: 'w_q_exec_risk', target_kind: 'portfolio', target_id: 'pf_c_exec', target_council_id: 'c_c_exec', role: 'serves' });
  F.item_links.push({ id: 'lk3', item_id: 'w_c_founding_ok', target_kind: 'portfolio', target_id: 'pf_m_founding', target_council_id: 'c_m_founding', role: 'serves' });
  return F;
}
