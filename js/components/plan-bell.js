/**
 * components/plan-bell.js (v6.43)
 * جرس إشعارات الخطط: ما تغيّر في خطط المشاريع من المخطِّط أو من اللوحة، بمن غيّره ومتى.
 * علامة «رأيتُ» محلية لهذا القارئ على هذا الجهاز، ولا يُبلَّغ المرء بما صنعه بنفسه.
 */
import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { escapeText } from '../utils.js';
import { eventLine, unseen } from '../plan-events.js';
import { agoAr } from './planner-view.js';
import { toastInfo } from './toast.js';
import { prefs } from '../prefs.js';

const SEEN = 'manzuma.planBellSeen';
const POLL_MS = 120000;
let events = [], timer = null, loading = false;

const seenAt = () => prefs.get(SEEN) || new Date(Date.now() - 3 * 86400000).toISOString();
const markSeen = () => { prefs.set(SEEN, new Date().toISOString()); };

function itemsByPlan(store) {
  const m = new Map();
  for (const tb of ['projects', 'initiatives', 'products', 'brands']) {
    for (const r of store.full?.[tb] || []) if (r.planner_project_id && r.is_active !== false) m.set(String(r.planner_project_id), r);
  }
  return m;
}

export function mountPlanBell(store, slot) {
  if (!slot || !store?.adapter?.listPlanEvents) return;
  slot.innerHTML = `<div class="bell-wrap">
    <button class="btn bell-btn" id="btn-plan-bell" aria-haspopup="true" aria-expanded="false" aria-label="تغييرات الخطط" title="تغييرات الخطط">🔔<span class="bell-count" hidden></span></button>
    <div class="bell-pop" id="plan-bell-pop" hidden role="dialog" aria-label="تغييرات الخطط"></div>
  </div>`;
  const btn = slot.querySelector('.bell-btn'), pop = slot.querySelector('.bell-pop');
  const me = store.auth?.user?.email || '';
  const paint = () => {
    const n = unseen(events, seenAt(), me).length;
    const c = slot.querySelector('.bell-count');
    c.textContent = n > 99 ? '99+' : String(n); c.hidden = !n;
    btn.classList.toggle('has-new', n > 0);
  };
  const renderPop = () => {
    const byPlan = itemsByPlan(store);
    const seen = Date.parse(seenAt() || 0) || 0;
    const mine = me.toLowerCase();
    const list = events.filter(e => byPlan.has(String(e.plan_id)) && String(e.by || '').toLowerCase() !== mine).slice(0, 40);
    pop.innerHTML = `<div class="bell-head"><b>تغييرات الخطط</b><span>من المخطِّط ومن اللوحة</span></div>
      ${list.length ? `<div class="bell-list">${list.map(e => {
        const it = byPlan.get(String(e.plan_id));
        return `<a class="bell-item ${Date.parse(e.at) > seen ? 'new' : ''}" href="#item?id=${encodeURIComponent(it.id)}&tab=plan">
          <span class="bell-proj">${escapeText(nm(it.name || ''))}<span class="bell-via">${e.via === 'dash' ? 'من اللوحة' : 'من المخطِّط'}</span></span>
          <span class="bell-txt">${escapeText(eventLine(e))}</span>
          <span class="bell-ago">${agoAr(e.at)}</span></a>`;
      }).join('')}</div>` : '<p class="bell-empty">لا تغييرات من غيرك في خطط المشاريع خلال الأيام الأخيرة.</p>'}`;
  };
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!pop.hidden) return close();
    renderPop(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
    /* موضع ثابت تحت الزر، محصور داخل الشاشة أينما وقع الزر في الترويسة */
    const r = btn.getBoundingClientRect(), w = Math.min(380, window.innerWidth - 24);
    pop.style.width = w + 'px';
    pop.style.top = (r.bottom + 8) + 'px';
    pop.style.left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + 'px';
    markSeen(); paint();
  });
  pop.addEventListener('click', (e) => { if (e.target.closest('a')) close(); e.stopPropagation(); });
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  paint();
  refreshPlanBell(store, paint);
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) refreshPlanBell(store, paint); }, POLL_MS);
  window.__planBellPaint = paint;
  listenLive(store, me);
}

/* التحديث الفوري: حدث جديد يحدّث الجرس ويُعلَن، وتغيّر خطة يعيد رسم صفحتها المفتوحة */
let live = false, burst = [], burstTimer = null;
function listenLive(store, me) {
  if (live || !store.adapter.subscribePlans) return;
  live = true;
  const announce = () => {
    const mine = String(me || '').toLowerCase();
    const theirs = burst.filter(e => String(e.by || '').toLowerCase() !== mine);
    burst = [];
    refreshPlanBell(store);
    if (!theirs.length) return;
    const it = itemsByPlan(store).get(String(theirs[0].plan_id));
    if (!it) return;
    toastInfo(theirs.length === 1 ? `«${it.name}»: ${eventLine(theirs[0])}` : `«${it.name}»: ${theirs.length} تغييرات جديدة في الخطة`);
  };
  store.adapter.subscribePlans(
    (e) => { if (!e) return; burst.push(e); clearTimeout(burstTimer); burstTimer = setTimeout(announce, 1200); },
    (planId) => { if (planId) window.dispatchEvent(new CustomEvent('plan:changed', { detail: { planId } })); }
  );
}

export async function refreshPlanBell(store, paint = window.__planBellPaint) {
  if (loading || !store?.adapter?.listPlanEvents) return;
  loading = true;
  try { events = await store.adapter.listPlanEvents(new Date(Date.now() - 14 * 86400000).toISOString(), 200); }
  catch { /* الجرس لا يُسقط الصفحة */ }
  finally { loading = false; }
  paint?.();
}
