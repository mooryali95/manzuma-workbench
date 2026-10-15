/* ═══════════════════════════════════════════════════════════════
   sso-model.js (v6.49) · منطق تذكرة الدخول الموحّد إلى المخطِّط
   نقيّ بلا شبكة: تستعمله الدالة planner-sso ويُختبر في node.
   ═══════════════════════════════════════════════════════════════ */

/* عمر التذكرة: تكفي لفتح تبويب، ولا تكفي لغيره */
export const TICKET_TTL_S = 60;
/* حدّ الإصدار لكل مستخدم في الدقيقة */
export const ISSUE_PER_MIN = 10;

/* الأصول المسموح لها: اللوحة تُصدِر، والمخطِّط يستبدل */
export const ISSUE_ORIGINS = [
  'https://dash.manzoma.sa',
  'https://manzuma-workbench.pages.dev',
];
export const REDEEM_ORIGINS = [
  'https://planner.sunkvalue.com',
];
/* معاينات Cloudflare لكل فرع (اللوحة فقط) */
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+\.manzuma-workbench\.pages\.dev$/;

export function originAllowed(origin, action) {
  const o = String(origin || '');
  if (action === 'issue') return ISSUE_ORIGINS.includes(o) || PREVIEW_RE.test(o);
  if (action === 'redeem') return REDEEM_ORIGINS.includes(o);
  return false;
}

/* التذكرة: 32 بايتاً عشوائياً بترميز base64url = 43 حرفاً */
export const TICKET_RE = /^[A-Za-z0-9_-]{43}$/;
export const validTicket = (t) => typeof t === 'string' && TICKET_RE.test(t);

export function toBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newTicket(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return toBase64Url(rand(32));
}

/* لا نخزّن التذكرة نفسها، بل بصمتها: تسريب الجدول لا يمنح دخولاً */
export async function ticketId(ticket) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ticket));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* هل يحق لهذا الحساب في المخطِّط أن يُدخَل آلياً؟ */
export function plannerAccountState(profile, authUser, email) {
  if (!profile) return 'no-account';
  if (profile.status === 'pending') return 'pending';
  if (profile.status !== 'approved') return 'rejected';
  if (!authUser) return 'no-account';
  if (String(authUser.email || '').toLowerCase() !== String(email || '').toLowerCase()) return 'mismatch';
  if (authUser.banned_until && Date.parse(authUser.banned_until) > Date.now()) return 'rejected';
  return 'ok';
}
