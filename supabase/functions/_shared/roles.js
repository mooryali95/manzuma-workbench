/* v6.62: قواعد الأدوار المشتركة بين دوال الخادم (invite و brief-mailer). وحدة نقية بلا اعتماديات.
   capture يكرّر CAPTURE_ROLES داخله لأن نسخة الملف الواحد لا تضمّ هذه الوحدة. */

/* الأدوار المعروفة (مطابقة لقيد wb_user_roles في v6_62b) */
export const ROLES = ['owner', 'editor', 'contributor', 'viewer', 'pending'];
/* من يحق له مفتاح الالتقاط (ومُشغِّل v6_62d يحذف مفاتيح من سواهم) */
export const CAPTURE_ROLES = ['owner', 'editor', 'contributor'];
/* ما تمنحه الدعوة (المالك لا يُدعى) — مطابق لـ GRANTABLE في نافذة الوصول */
export const INVITE_ROLES = ['editor', 'contributor', 'viewer'];
/* المستخدم الفعّال: له دور غير «بانتظار التفعيل» */
export const ACTIVE_ROLES = ['owner', 'editor', 'contributor', 'viewer'];

export const canCapture = (role) => CAPTURE_ROLES.includes(role);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => EMAIL_RE.test(normEmail(e)) && normEmail(e).length <= 254;

/* طلب الدعوة: يعيد { email, role } أو { error } بنص عربي */
export function parseInvite(body) {
  const email = normEmail(body && body.email);
  const role = String((body && body.role) || '');
  if (!validEmail(email)) return { error: 'أدخل بريداً صحيحاً' };
  if (!INVITE_ROLES.includes(role)) return { error: 'الدعوة تمنح دور محرر أو مقترِح أو مشاهد' };
  return { email, role };
}

/* قصر المستلمين على المستخدمين الفعّالين: recipients نصوص بريد، users صفوف {email, role}.
   يعيد { to, dropped } بالترتيب الأصلي ودون تكرار */
export function activeRecipients(recipients, users) {
  const ok = new Set((users || []).filter(u => ACTIVE_ROLES.includes(u.role)).map(u => normEmail(u.email)).filter(Boolean));
  const to = [], dropped = [], seen = new Set();
  for (const r of recipients || []) {
    const e = normEmail(r);
    if (!e || seen.has(e)) continue;
    seen.add(e);
    (ok.has(e) ? to : dropped).push(e);
  }
  return { to, dropped };
}

/* رابط العودة بعد قبول الدعوة: يُقبل فقط إن كان أصله مسموحاً (allowed دالة تفحص الأصل)، وإلا null */
export function safeRedirect(url, allowed) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return null;
    return allowed(u.origin) ? u.origin + u.pathname : null;
  } catch { return null; }
}
