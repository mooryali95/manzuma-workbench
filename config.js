/**
 * config.js
 * Manzuma Strategic Workbench — runtime config
 *
 * Backend selection: 'supabase' | 'local'
 * Switch backend at runtime by changing BACKEND constant.
 * Same data model is preserved across backends — only the adapter changes.
 */

export const BACKEND = 'supabase';   // 'supabase' | 'local'

export const SUPABASE = {
  url:  'https://urdgaplsjirwqovpncbn.supabase.co',
  anon: 'sb_publishable_oz4xHosuWK1u6lV-uupPBw_K6eZ30ji'
};

export const APP = {
  brand: 'Value',                              /* D3: اسم المنصة والقمة «Value» وحده (= TOP_NAME في js/terms.js) */
  name_ar: 'المجلس التنفيذي لمنظومة',   /* اسم المجلس الافتراضي (قبل تحميل المجالس) */
  version: '6.176.2',
  schema_version: 4,
  /* مفاتيح مستقلة للعرض فقط. لا تمنح أي حق قراءة أو كتابة. */
  pilot: { brandPaths: true, routeMotion: true, routeReturn: true },
  locale: 'ar-SA',
  default_view: 'today',       // v6.17: «اليوم» هي البداية
  allow_signup: false,         // v6.20: الدخول بدعوة فقط (الدعوة تُنشئ الحساب برابط البريد)
  /* v6.56: عتبات حكم الصحة الموحّد (js/health-model.js): فجوة الخطة بالنقاط، وعدد الحرجة المتأخرة */
  health: { lateGap: 15, riskGap: 5, lateCritical: 1 }
};

/* ClickUp integration — stub config for future use */
export const CLICKUP = {
  proxy_url: '',   /* Cloudflare Worker proxy endpoint */
  workspace_id: '' /* will populate when integration is wired */
};
