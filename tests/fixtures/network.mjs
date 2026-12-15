/* بيانات مصطنعة مشتركة بين فحص القارئ وفحص المتصفح. */
export function networkFixture() {
  return {
    orgs: [{ id: 'origin', name_ar: 'كيان المحفظة' }, { id: 'host', name_ar: 'كيان الحوكمة' }],
    councils: [
      { id: 'home', name_ar: 'مجلس النمو', org_id: 'origin', seat_count: 4 },
      { id: 'founding', name_ar: 'المجلس التأسيسي', org_id: 'host', brand_id: 'alpha', seat_count: 8 },
      { id: 'other', name_ar: 'مجلس مستقل', org_id: 'host' }
    ],
    portfolios: [{ id: 'growth', name_ar: 'محفظة النمو', council_id: 'home', key: 'growth' }],
    concepts: [{ id: 'idea', name: 'فكرة', portfolio_id: 'growth', council_id: 'home' }],
    brands: [{ id: 'alpha', name: 'البراند التجريبي', org_id: 'origin', portfolio_id: 'growth' }],
    products: [], initiatives: [], projects: [{ id: 'work', name: 'المشروع التجريبي', parent_id: 'idea', brand_id: 'alpha' }],
    item_links: ['founds', 'shares'].map(role => ({ id: role, role, item_id: 'work', target_id: 'founding', target_kind: 'council', target_council_id: 'founding' })),
    individuals: [{ id: 'person', name_ar: 'عضو تجريبي', affiliation: 'external' }],
    council_seats: ['home', 'founding'].map((id, i) => ({ id: 'seat' + i, council_id: id, seat_no: 1, individual_id: 'person', status: 'confirmed' })),
    tasks: [], entities: [], decisions: [], users: [{ user_id: 'local', email: 'owner@local', role: 'owner' }]
  };
}
