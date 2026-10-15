/**
 * planner-link.js (v6.49)
 * فتح المخطِّط بدخول موحّد: تذكرة لمرة واحدة عمرها 60 ثانية تصدرها الدالة
 * planner-sso، تُلصق في جزء الرابط بعد # (لا تصل خادماً ولا تُسجَّل)،
 * ويستبدلها المخطِّط بجلسته ثم يمسحها. إن تعذّر شيء يُفتح المخطِّط كالمعتاد
 * فيطلب الدخول، ولا يتوقف شيء.
 */

/* يضيف sso=… إلى جزء # مع الإبقاء على ما فيه حرفياً (project=… أو new=1&name=…) */
export function withTicket(url, ticket) {
  const [base, ...rest] = String(url).split('#');
  const hash = rest.join('#').split('&').filter(p => p && !p.startsWith('sso=')).join('&');
  const parts = [hash, ticket ? `sso=${encodeURIComponent(ticket)}` : ''].filter(Boolean);
  return parts.length ? `${base}#${parts.join('&')}` : base;
}

/**
 * يفتح التبويب فوراً (داخل نقرة المستخدم كي لا يحجبه المتصفح)، ثم يوجّهه
 * إلى المخطِّط بالتذكرة. getTicket: () => Promise<string|null>
 */
export async function openPlannerTab(url, getTicket, { timeoutMs = 4000, win = window } = {}) {
  const tab = getTicket ? win.open('', '_blank') : null;
  if (!tab) { win.open(url, '_blank', 'noopener'); return 'plain'; }
  try { tab.opener = null; } catch { /* لا يضر */ }   /* المخطِّط لا يتحكم في تبويب اللوحة */
  let ticket = null;
  try {
    ticket = await Promise.race([
      getTicket(),
      new Promise(r => setTimeout(() => r(null), timeoutMs)),
    ]);
  } catch { ticket = null; }
  tab.location.replace(withTicket(url, ticket));
  return ticket ? 'sso' : 'plain';
}
