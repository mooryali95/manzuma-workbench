/**
 * auth.js  (v4.4, v6.9 استعادة كلمة المرور)
 * Auth manager over the Supabase client.
 *
 * Roles (wb_user_roles, enforced server-side by RLS):
 *   owner   — full access + user management
 *   editor  — read/write
 *   viewer  — read-only
 *   pending — signed up, awaiting activation by an owner
 *
 * First-ever signup is auto-promoted to owner by a DB trigger.
 */

import { effectiveRole, canFinance as canFinanceRule } from './access-model.js';

export class AuthManager {
  constructor(client) {
    this.client = client;     /* supabase-js client (persistSession: true) */
    this.user = null;         /* { id, email } */
    this.role = null;         /* owner | editor | viewer | pending | null */
    this.councilRows = [];    /* v6.18: [{council_id, role|null}] */
  }

  /* Returns the current session user (or null) and hydrates role. */
  async restore() {
    const { data } = await this.client.auth.getSession();
    const session = data?.session;
    if (!session?.user) { this.user = null; this.role = null; return null; }
    this.user = { id: session.user.id, email: session.user.email };
    await this.fetchRole();
    return this.user;
  }

  async fetchRole() {
    if (!this.user) { this.role = null; this.allowedViews = null; return null; }
    /* القراءات الأربع تبدأ معاً (held يرسل الطلب الآن)، ولا يُنشر من نتائجها شيء قبل قبول الدور */
    const uid = this.user.id, go = (table, cols) => this.client.from(table).select(cols).eq('user_id', uid);
    const held = (q) => q.then((r) => ({ r }), (e) => ({ e }));   /* رفض لم يُنتظر بعد لا يصير خطأ في الصفحة */
    const roleP = held(go('wb_user_roles', 'role, allowed_views').maybeSingle()), finP = held(go('wb_user_roles', 'can_finance').maybeSingle()),
      accP = held(go('wb_council_access', 'council_id, role')), orgP = held(go('wb_org_access', 'org_id, role'));
    const take = async (p) => { const x = await p; if ('e' in x) throw x.e; return x.r; };
    const { data, error } = await take(roleP);
    if (error) { console.warn('role fetch failed:', error.message); this.roleError = error.message; this.role = null; return null; }
    this.roleError = '';
    this.role = data?.role || 'pending';
    this.allowedViews = data?.allowed_views || null;   /* null = الكل */
    /* v6.70: صلاحية «المالية» — عمود اختياري حتى يُطبَّق ترحيله (لا يكسر قراءة الدور قبله) */
    const fin = (await finP).r;
    this.finance = !!fin && !fin.error && !!fin.data?.can_finance;
    /* v6.18: أدوار المجالس (صفوفه فقط؛ RLS يسمح له بقراءتها) */
    const acc = await take(accP);
    let rows = acc.data || [];
    if (acc.error) {
      /* قبل ترحيل v6.18 لا يوجد عمود role: نكتفي بالمجالس */
      const old = await go('wb_council_access', 'council_id');
      rows = (old.data || []).map(r => ({ council_id: r.council_id, role: null }));
    }
    /* v6.71: منح الكيانات (اختيارية حتى يُطبَّق ترحيلها) */
    const oa = (await orgP).r;
    this.councilRows = [...rows, ...(oa && !oa.error ? oa.data || [] : [])];
    return this.role;
  }

  /* v4.8: هل يحق له رؤية صفحة (مفاتيح: tree | portfolios | workbench) */
  canSee(viewKey) {
    if (this.isOwner) return true;            /* المالك يرى كل شيء دائماً */
    if (!this.allowedViews) return true;       /* null = الكل */
    return this.allowedViews.includes(viewKey);
  }
  firstAllowedView() {
    const order = ['tree', 'portfolios', 'workbench'];
    /* v6.59: «اليوم» لا تحتاج صلاحية؛ كانت 'tree' تُدخل من لا يرى شيئاً في حلقة تحويل */
    return order.find(v => this.canSee(v)) || 'today';
  }

  async signIn(email, password) {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(translateAuthError(error.message));
    this.user = { id: data.user.id, email: data.user.email };
    await this.fetchRole();
    return this.user;
  }

  async signUp(email, password) {
    const { data, error } = await this.client.auth.signUp({
      email, password, options: { emailRedirectTo: location.origin + location.pathname }
    });
    if (error) throw new Error(translateAuthError(error.message));
    /* If email confirmation is OFF, a session is returned immediately. */
    if (data.session?.user) {
      this.user = { id: data.session.user.id, email: data.session.user.email };
      await this.fetchRole();
      return { user: this.user, needsConfirmation: false };
    }
    return { user: null, needsConfirmation: true };
  }

  /* v6.9: استعادة كلمة المرور. الرابط يعيد المستخدم لنفس الصفحة بجلسة استعادة */
  async requestPasswordReset(email) {
    const redirectTo = location.origin + location.pathname;
    const { error } = await this.client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw new Error(translateAuthError(error.message));
  }

  async updatePassword(password) {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw new Error(translateAuthError(error.message));
  }

  async signOut() {
    await this.client.auth.signOut();
    this.user = null;
    this.role = null;
    this.finance = false;
    await AuthManager.runWipe();   /* R9 (SEC-3) */
  }

  /* R9 (SEC-3): مسح بيانات الجهاز (النسخة دون اتصال + مخزن عامل الخدمة) عند كل خروج.
     يضبطه app.js (wipeDevice) كي لا تستورد auth.js وحدة offline.js (تستوردها هي). */
  static wipeDevice = null;
  static async runWipe() {
    try { await AuthManager.wipeDevice?.(); } catch (e) { console.warn('wipe on sign-out:', e?.message || e); }
  }

  /* Reacts to token refresh / sign-out from another tab. */
  onChange(callback) {
    this.client.auth.onAuthStateChange((event) => {
      /* R9 (SEC-3): الخروج من تبويب آخر أو بانتهاء الجلسة يمسح بيانات الجهاز هنا، لا المستخدم والدور فقط */
      if (event === 'SIGNED_OUT') {
        this.user = null; this.role = null; this.finance = false;
        return Promise.resolve(AuthManager.runWipe()).then(() => callback(event));
      }
      return callback(event);
    });
  }

  /* v6.18: الدور الفعلي داخل مجلس (يطابق wb_council_role في الخادم) */
  roleIn(councilId)       { return effectiveRole(this.role, this.councilRows, councilId, undefined, this.orgOf || null); }   /* v6.71: orgOf يضبطه المخزن */
  canWriteIn(councilId)   { return ['owner', 'editor'].includes(this.roleIn(councilId)); }
  canProposeIn(councilId) { return this.roleIn(councilId) === 'contributor'; }

  /* ─── v6.18: مفاتيح المرور ─── */
  static get passkeySupported() {
    return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
  }
  async signInWithPasskey({ conditional = false, signal } = {}) {
    if (!this.client.auth.signInWithPasskey) throw new Error('مفاتيح المرور غير متاحة في هذا الإصدار');
    const { data, error } = await this.client.auth.signInWithPasskey(
      { options: { ...(conditional ? { mediation: 'conditional' } : {}), ...(signal ? { signal } : {}) } });
    if (error) throw passkeyError(error);
    const u = data?.user || data?.session?.user;
    if (!u) throw new Error('تعذّر الدخول بمفتاح المرور');
    this.user = { id: u.id, email: u.email };
    await this.fetchRole();
    return this.user;
  }
  async registerPasskey() {
    const { data, error } = await this.client.auth.registerPasskey();
    if (error) throw passkeyError(error);
    return data;
  }
  async listPasskeys() {
    const { data, error } = await this.client.auth.passkey.list();
    if (error) throw passkeyError(error);
    return data || [];
  }
  async deletePasskey(passkeyId) {
    const { error } = await this.client.auth.passkey.delete({ passkeyId });
    if (error) throw passkeyError(error);
  }

  /* v6.18: رابط دخول بالبريد للحسابات القائمة فقط.
     v6.62 (S-04): المتصفح لا يُنشئ حساباً أبداً (shouldCreateUser:false دائماً) ليمكن تعطيل
     التسجيل العام؛ create=true (مسار الدعوة القديم) يُحوَّل إلى دالة الخادم invite.
     مرّر role معه، وإلا تُعتمد صلاحيات صف الدعوة المحفوظ ويُفترض «مشاهد» احتياطاً. */
  async sendLoginLink(email, { create = false, role = 'viewer' } = {}) {
    if (create) return this.inviteMember(email, role);
    const { error } = await this.client.auth.signInWithOtp({
      email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname }
    });
    if (error) throw new Error(translateAuthError(error.message));
  }

  /* v6.62 (S-04): دعوة عضو عبر دالة الخادم invite (المالك فقط، يُتحقَّق في الخادم).
     تعيد { ok, existing } — existing=true إن كان للبريد حساب قائم (طُبّقت صلاحياته بالحفظ) */
  async inviteMember(email, role) {
    const { data, error } = await this.client.functions.invoke('invite', {
      body: { email, role, redirectTo: location.origin + location.pathname }
    });
    if (error) {
      let msg = error.message;
      try { const b = await error.context?.json?.(); if (b?.error) msg = b.error; } catch { /* نص الخطأ الأصلي */ }
      throw new Error(msg || 'تعذّر إرسال الدعوة');
    }
    if (!data?.ok) throw new Error(data?.error || 'تعذّر إرسال الدعوة');
    return data;
  }

  get canRead()    { return ['owner','editor','contributor','viewer'].includes(this.role); }
  get canWrite()   { return ['owner','editor'].includes(this.role); }
  get canPropose() { return this.role === 'contributor'; }   /* يقترح فقط */
  get isOwner()    { return this.role === 'owner'; }
  get canFinance() { return canFinanceRule({ role: this.role, finance: this.finance }); }   /* v6.74: تعريف واحد (access-model) يستثني pending كما في SQL */
}

export const ROLE_LABELS = {
  owner:       'مالك',
  editor:      'محرر',
  contributor: 'مقترِح',
  viewer:      'مشاهد',
  pending:     'بانتظار التفعيل'
};

/* v6.9: سياسة كلمة المرور في الواجهة (الخادم يفرض حدّه الأدنى أيضاً).
   تعيد نص الخطأ أو null إن كانت مقبولة. */
export const PASSWORD_MIN = 8;
export function passwordProblem(pass, confirm) {
  const p = String(pass ?? '');
  if (p.length < PASSWORD_MIN) return `كلمة المرور ${PASSWORD_MIN} أحرف على الأقل`;
  if (!/[A-Za-z\u0600-\u06FF]/.test(p) || !/\d/.test(p)) return 'اجمع في كلمة المرور بين حروف وأرقام';
  if (confirm !== undefined && p !== confirm) return 'كلمتا المرور غير متطابقتين';
  return null;
}

/* v6.9: قراءة نتيجة رابط البريد (استعادة أو تأكيد) من عنوان الصفحة قبل أن يمسحه العميل */
export function readAuthLink(hash = '', search = '') {
  const h = new URLSearchParams(String(hash).replace(/^#/, ''));
  const q = new URLSearchParams(String(search).replace(/^\?/, ''));
  const err = h.get('error_code') || h.get('error') || q.get('error_code') || q.get('error');
  if (err) {
    const expired = /expired|otp/i.test(err + ' ' + (h.get('error_description') || q.get('error_description') || ''));
    return { kind: 'error', message: expired
      ? 'انتهت صلاحية الرابط أو استُخدم من قبل. اطلب رابطاً جديداً'
      : 'تعذّر التحقق من الرابط. اطلب رابطاً جديداً' };
  }
  if ((h.get('type') || q.get('type')) === 'recovery') return { kind: 'recovery' };
  /* v6.18: دخول من رابط بريد (دعوة أو رابط دخول): فرصة لعرض إضافة مفتاح مرور */
  if (['magiclink', 'invite', 'signup'].includes(h.get('type') || q.get('type'))) return { kind: 'link' };
  return null;
}

/* v6.18: أخطاء مفاتيح المرور. الإلغاء من المستخدم يُعاد بعلامة cancelled كي لا يظهر كخطأ */
export function passkeyError(err) {
  const raw = `${err?.code || ''} ${err?.name || ''} ${err?.message || ''}`;
  const e = new Error('');
  if (/NotAllowed|ABORT|cancel|timed out|timeout/i.test(raw)) { e.cancelled = true; e.message = 'أُلغي طلب مفتاح المرور'; return e; }
  if (/not.?enabled|passkey.*disabled|webauthn.*disabled/i.test(raw)) { e.message = 'مفاتيح المرور غير مفعّلة بعد في إعدادات قاعدة البيانات'; return e; }
  if (/InvalidState|already registered|exclude/i.test(raw)) { e.message = 'هذا الجهاز مسجّل بمفتاح مرور لحسابك مسبقاً'; return e; }
  if (/not.?found|no.?credential|unknown credential/i.test(raw)) { e.message = 'لا يوجد مفتاح مرور لهذا الحساب على هذا الجهاز. ادخل بكلمة المرور ثم أضفه'; return e; }
  if (/does not support|SecurityError|rp.?id|origin/i.test(raw)) {
    /* v6.30: السبب الأشيع أن النطاق المفتوح لا يطابق إعداد Supabase › Passkeys؛ نذكره صراحةً */
    const host = typeof location !== 'undefined' ? location.hostname : '';
    console.warn('passkey domain error:', raw);
    e.domain = true;
    e.message = `مفاتيح المرور لا تعمل على هذا العنوان (${host}). افتح المنصة من رابطها الرسمي، أو ادخل برابط البريد`;
    return e;
  }
  e.message = translateAuthError(err?.message || 'تعذّر إكمال مفتاح المرور');
  return e;
}

/* ترجمة أشهر رسائل أخطاء Supabase Auth */
function translateAuthError(msg = '') {
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials')) return 'بيانات الدخول غير صحيحة';
  if (m.includes('email not confirmed'))       return 'البريد لم يُؤكَّد بعد — افحص صندوق الوارد';
  if (m.includes('user already registered'))   return 'هذا البريد مسجّل مسبقاً — جرّب تسجيل الدخول';
  if (m.includes('password should be at least')) return 'كلمة المرور أقصر من المسموح';
  if (m.includes('rate limit') || m.includes('too many')) return 'محاولات كثيرة — انتظر قليلاً ثم أعد المحاولة';
  if (m.includes('invalid email') || m.includes('unable to validate email')) return 'صيغة البريد غير صحيحة';
  if (m.includes('should be different')) return 'اختر كلمة مرور مختلفة عن السابقة';
  if (m.includes('weak') || m.includes('pwned') || m.includes('easy to guess')) return 'كلمة المرور ضعيفة أو مسرّبة سابقاً، اختر غيرها';
  if (m.includes('for security purposes')) return 'لأسباب أمنية انتظر دقيقة قبل طلب رابط جديد';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'إنشاء الحسابات مغلق: أرسل الدعوة من لوحة إدارة قاعدة البيانات';
  if (m.includes('auth session missing')) return 'انتهت جلسة الاستعادة، اطلب رابطاً جديداً';
  return msg;
}
