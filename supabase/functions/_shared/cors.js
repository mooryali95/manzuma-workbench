/* ═══════════════════════════════════════════════════════════════
   cors.js (v6.57) · CORS مقيّد بالأصل لكل الدوال بدل «*»
   - الأصل المسموح يُعاد كما هو في Access-Control-Allow-Origin، وغيره بلا ACAO.
   - الطلب بلا Origin (اختصارات iOS، المجدول، خادم لخادم) يُخدَم عادياً بلا ترويسة ACAO.
   نقيّ بلا شبكة: يُختبر في node (tests/cors.test.mjs).
   ═══════════════════════════════════════════════════════════════ */

export const ALLOWED_ORIGINS = [
  'https://dash.manzoma.sa',
  'https://manzuma-workbench.pages.dev',
];
/* معاينات Cloudflare لكل فرع */
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+\.manzuma-workbench\.pages\.dev$/;
/* التطوير المحلي على أي منفذ */
const LOCAL_RE = /^http:\/\/localhost(:\d{1,5})?$/;

export function corsOriginAllowed(origin, extra = []) {
  const o = String(origin || '');
  if (!o) return false;
  return ALLOWED_ORIGINS.includes(o) || extra.includes(o) || PREVIEW_RE.test(o) || LOCAL_RE.test(o);
}

/* ترويسات CORS للطلب. allowHeaders/methods حسب الدالة، extraOrigins لأصول إضافية */
export function corsFor(req, {
  allowHeaders = 'authorization, x-client-info, apikey, content-type',
  methods = 'POST, OPTIONS',
  extraOrigins = [],
} = {}) {
  const origin = req?.headers?.get?.('Origin') || '';
  const h = {
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': allowHeaders,
    'Access-Control-Allow-Methods': methods,
  };
  if (corsOriginAllowed(origin, extraOrigins)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

/* يغلّف المعالج: يضيف ترويسات CORS إلى كل ردّ دون المساس بمنطقه */
export function withCors(handler, opts) {
  return async (req) => {
    const res = await handler(req);
    const extra = corsFor(req, opts);
    for (const [k, v] of Object.entries(extra)) res.headers.set(k, v);
    return res;
  };
}
