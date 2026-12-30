/**
 * components/toast.js
 * Lightweight toast notifications.
 */

let containerEl = null;

function ensureContainer() {
  if (containerEl) return containerEl;
  containerEl = document.querySelector('.toast-container');
  if (!containerEl) {
    containerEl = document.createElement('div');
    containerEl.className = 'toast-container';
    document.body.appendChild(containerEl);
  }
  /* v6.7: قارئ الشاشة يعلن الرسائل دون مقاطعة */
  containerEl.setAttribute('role', 'status');
  containerEl.setAttribute('aria-live', 'polite');
  keepClear(containerEl);
  return containerEl;
}

/* S4: الرسالة على الهاتف أسفل الشاشة، والأوراق السفلية والقوائم وأشرطة التحديد أسفلها أيضاً: لمسة على «أرشفة» كانت تقع على «تراجع».
   قاعدة واحدة بلا أسماء مكوّنات: إن كان تحت مكانها شيء عائم (fixed، أو ملتصق بأسفل الشاشة، أو قائمة منسدلة) غير الشريط السفلي، تعلو (is-top).
   يُقاس عند ظهور الرسالة، وما بقيت ظاهرة: عند كل تغيّر في الصفحة أو تمرير، ولا تتحرك وإصبع على الشاشة:
   ورقة المستوى تُغلق عند اللمس لا عند النقر، فكانت الرسالة تنزل قبل أن يصل النقر إلى «تراجع» فيقع على زر في الصفحة */
const PHONE = '(max-width:760px)';
/* المنسدلة absolute: قائمة أو حوار بدوره (role)، أو محتوى details مفتوح، أو ما فتحه زر aria-haspopup قبله */
const POPUP = '[role=menu], [role=listbox], [role=dialog], details[open] > :not(summary), [aria-haspopup][aria-expanded=true] ~ *';
const floats = (e) => { const s = getComputedStyle(e);
  return s.position === 'fixed' || (s.position === 'sticky' && s.bottom !== 'auto') || (s.position === 'absolute' && e.matches(POPUP)); };
function overFloating(c) {
  const { width, height } = c.getBoundingClientRect();
  const nav = document.querySelector('.main-nav')?.getBoundingClientRect();
  const bottom = (nav?.height && nav.top > innerHeight / 2 ? nav.top : innerHeight) - 12, mid = innerWidth / 2;
  for (const y of [bottom - 1, bottom - height / 2, bottom - height + 1]) for (const x of [mid - width / 2 + 1, mid, mid + width / 2 - 1])
    for (let e = document.elementsFromPoint(x, y).find(el => !el.closest('.toast-container')); e && e !== document.body; e = e.parentElement)
      if (!e.matches('.main-nav') && floats(e)) return true;
  return false;
}
function keepClear(c) {
  if (typeof MutationObserver !== 'function') return;
  let on = false, t = 0, held = false, h = 0;
  const place = () => { if (held) return; c.classList.toggle('is-top', !!c.children.length && matchMedia(PHONE).matches && overFloating(c)); };
  const again = () => { place(); clearTimeout(t); t = setTimeout(place, 320); };   /* ومرة بعد حركة الفتح */
  /* held: من لمس الشاشة إلى النقر. يُفك بالنقر، أو برفع الإصبع بلا نقر، أو بإلغاء اللمس (تمرير)، أو بمغادرة النافذة، وباللمسة التالية يبدأ من جديد */
  const free = () => { clearTimeout(h); if (held) { held = false; if (on) again(); } };
  const HOLD = { pointerdown: () => { clearTimeout(h); held = true; }, pointerup: () => { clearTimeout(h); h = setTimeout(free, 350); }, click: free, pointercancel: free,
    blur: (e) => { if (e.target === window) free(); } };   /* blur العناصر يمر بالالتقاط أيضاً */
  const page = new MutationObserver(ms => { if (ms.some(m => !c.contains(m.target))) again(); });
  new MutationObserver(() => {
    const want = c.children.length > 0;
    if (want && !on) {
      page.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-open', 'open', 'class'] });
      addEventListener('scroll', place, { passive: true, capture: true });
      for (const [k, f] of Object.entries(HOLD)) addEventListener(k, f, { passive: true, capture: true });
    } else if (!want && on) {
      page.disconnect(); clearTimeout(t); clearTimeout(h); held = false;
      removeEventListener('scroll', place, { capture: true });
      for (const [k, f] of Object.entries(HOLD)) removeEventListener(k, f, { capture: true });
    }
    on = want; place();
  }).observe(c, { childList: true });
}

/* v6.7: ترجمة أخطاء الخادم والشبكة الشائعة إلى عربية مفهومة.
   الرسالة الأصلية تبقى في الكونسول للتشخيص. */
const FRIENDLY = [
  [/failed to fetch|networkerror|network request failed|load failed|err_internet/i, 'تعذّر الوصول للخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة'],
  [/jwt expired|invalid jwt|refresh token|not authenticated|session.*(missing|expired)/i, 'انتهت جلستك. أعد تحميل الصفحة وسجّل الدخول مجدداً'],
  [/row-level security|permission denied|not allowed|owner only|write access required|42501/i, 'ليست لديك صلاحية لهذه العملية'],
  [/duplicate key|already exists|23505/i, 'يوجد سجل بالقيمة نفسها مسبقاً'],
  [/violates foreign key|23503/i, 'السجل مرتبط بعناصر أخرى، انقلها أو احذفها أولاً'],
  [/violates check constraint|23514/i, 'إحدى القيم خارج النطاق المسموح'],
  [/value too long|22001/i, 'أحد النصوص أطول من المسموح'],
  [/timeout|timed out|57014/i, 'استغرق الطلب وقتاً أطول من المعتاد، أعد المحاولة'],
  [/too many requests|rate limit|429/i, 'طلبات كثيرة في وقت قصير، انتظر لحظة ثم أعد المحاولة']
];
export function friendlyError(message) {
  const m = String(message ?? '');
  if (!/[A-Za-z]{4,}/.test(m)) return m;          /* عربية أصلاً */
  /* السياق العربي قبل النقطتين («فشل الحفظ: …»)، أو لا سياق إن بدأت الرسالة بالإنجليزية */
  const sep = m.match(/^([^A-Za-z]*?)\s*[:—]\s*[A-Za-z]/);
  if (!sep && !/^\s*[A-Za-z]/.test(m)) return m;   /* عربية فيها اسم ملف أو رمز تقني */
  const prefix = (sep?.[1] || '').trim();
  const withPrefix = (ar) => (prefix.length > 2 ? `${prefix}: ${ar}` : ar);
  for (const [re, ar] of FRIENDLY) {
    if (re.test(m)) { console.warn('[error]', m); return withPrefix(ar); }
  }
  /* رسالة تقنية بلا أي عربية بعد السياق: عبارة عامة بدل نص إنجليزي خام */
  if (!/[\u0600-\u06FF]/.test(m.slice(prefix.length))) {
    console.warn('[error]', m);
    return withPrefix('حدث خطأ غير متوقع. أعد المحاولة، وإن تكرر فأبلغ مالك النظام');
  }
  return m;
}

/* v6.67: key يجعل الإشعار يحلّ محل سابقه من النوع نفسه (حالة الاتصال مثلاً) بدل أن تتكدس فوق النوافذ؛
   والنص المطابق لإشعار ظاهر لا يتكرر */
export function toast(message, kind = 'info', ms = 2800, { key } = {}) {
  const c = ensureContainer();
  const text = kind === 'danger' ? friendlyError(message) : message;
  if (key) c.querySelectorAll(`.toast[data-key="${CSS.escape(key)}"]`).forEach(x => x.remove());
  else if ([...c.children].some(x => x.textContent === text && !x.style.animation)) return null;
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  if (key) t.dataset.key = key;
  t.textContent = text;
  c.appendChild(t);
  setTimeout(() => {
    t.style.animation = 'toast-out 0.25s ease forwards';
    setTimeout(() => t.remove(), 300);
  }, ms);
  return t;
}

export const toastSuccess = (m) => toast(m, 'success');
export const toastWarn    = (m) => toast(m, 'warning');
export const toastError   = (m) => toast(m, 'danger', 4000);
export const toastInfo    = (m) => toast(m, 'info');

/* v5.3: مساعد موحّد لأخطاء العمليات — رسالة عربية متسقة + سياق اختياري */
export const toastFail = (context, err) =>
  toast(`تعذّر ${context}${err?.message ? ': ' + friendlyError(err.message) : ''}`, 'danger', 4500);

/* v6.48: إشعار بزر «تراجع» (أفضل من سؤال إضافي للفعل القابل للعكس). يبقى 8 ثوانٍ، ويتوقف عدّه عند المرور عليه */
/* G: خطأ دائم: لا يختفي بمؤقت، يُغلق بزر «إغلاق» (role=alert). لتنبيه لا يجوز أن يفوت (تغيير حُفظ بلا سطر سجله) */
export function toastSticky(message, { key, retry, retryLabel = 'أعد المحاولة', kind = 'danger' } = {}) {   /* retry: زر «أعد المحاولة» قبل الإغلاق */
  const c = ensureContainer();
  if (key) c.querySelectorAll(`.toast[data-key="${CSS.escape(key)}"]`).forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = `toast ${kind} toast-undo toast-sticky`;
  t.setAttribute('role', 'alert');
  t.dataset.sticky = '1';
  if (key) t.dataset.key = key;
  t.innerHTML = '<span class="tu-msg"></span><button type="button" class="tu-btn" aria-label="إغلاق التنبيه">✕ إغلاق</button>';
  t.querySelector('.tu-msg').textContent = message;
  t.querySelector('.tu-btn').addEventListener('click', () => t.remove());
  if (retry) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'tu-btn', textContent: retryLabel });
    b.addEventListener('click', () => { t.remove(); retry(); });
    t.querySelector('.tu-msg').after(b);
  }
  c.appendChild(t);
  return t;
}

export const dropToast = (key) => globalThis.document?.querySelectorAll?.(`.toast[data-key="${key}"]`).forEach(x => x.remove());

/* G: إن تغيّر الرابط بين عرض التنبيه والضغط، تُعاد رسم الصفحة الحالية بعد التراجع (فوق أي رسم قديم من after) */
let undoRepaint = null;
/* عدّاد التنقل الفعلي (hashchange): تغيير معاملات الصفحة نفسها بـreplaceState (الفلاتر) لا يُعدّ تنقلاً */
let navCount = 0;
try { globalThis.addEventListener?.('hashchange', () => { navCount++; }); } catch {}
export const navSeq = () => navCount;
export function setUndoRepaint(fn) { undoRepaint = typeof fn === 'function' ? fn : null; }
/* stay: يبقى حتى يُغلق (بقي شيء مطبّقاً جزئياً، و«تراجع» وحده يعيده) */
export function toastUndo(message, onUndo, { ms = 8000, label = 'تراجع', stay = false } = {}) {
  const c = ensureContainer();
  const shownAt = navCount;
  const t = document.createElement('div');
  t.className = 'toast success toast-undo';
  t.innerHTML = '<span class="tu-msg"></span><button type="button" class="tu-btn"></button>';
  t.querySelector('.tu-msg').textContent = message;
  const btn = t.querySelector('.tu-btn');
  btn.textContent = '↶ ' + label;
  c.appendChild(t);
  let timer, done = false;
  const out = () => { if (done) return; done = true; clearTimeout(timer); t.style.animation = 'toast-out 0.25s ease forwards'; setTimeout(() => t.remove(), 300); };
  const arm = () => { clearTimeout(timer); if (!stay) timer = setTimeout(out, ms); };
  if (stay) {
    const x = document.createElement('button');
    Object.assign(x, { type: 'button', className: 'tu-btn', textContent: '✕' });
    x.dataset.tuClose = ''; x.setAttribute('aria-label', 'أغلق التنبيه');
    x.addEventListener('click', out); t.append(x);
  }
  t.addEventListener('mouseenter', () => clearTimeout(timer));
  t.addEventListener('mouseleave', arm);
  btn.addEventListener('click', async () => {
    if (done) return;
    btn.disabled = true; btn.textContent = 'جارٍ التراجع…';
    try {
      await onUndo(); out(); toast('تم التراجع', 'info', 2000);
      if (navCount !== shownAt) undoRepaint?.();
    }
    catch (e) { btn.disabled = false; btn.textContent = '↶ ' + label; toast('تعذّر التراجع: ' + friendlyError(e?.message || e), 'danger', 4000); }
  });
  arm();
  return t;
}
