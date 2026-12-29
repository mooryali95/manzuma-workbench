/**
 * views/network-map.js (N2 «خريطة الشبكة»)
 * «🕸 شبكة الكيانات» داخل الخريطة (#map?mt=graph؛ T5: أحد أوضاعها الثلاثة): الشبكة كاملة للمستوى في ثلاثة أعمدة
 *   الكيان | المجالس والمحافظ | الأعمال
 * بطاقة لكل عقدة: الاسم، شارة النوع (🏗/🌱/🔭)، نقطة الحكم، «📋 N مهام (M متأخرة)». الضغط يفتح صفحتها.
 * المرور أو التركيز يُضيء مسارها وروابطها (🔗 متقطعة بلون الدور). الطيّ لكل كيان ومحفظة محفوظ.
 * «🔗 خارج النطاق»: الطرف الآخر لكل رابط يعبر حدّ المستوى، بطاقة باهتة باسمها واسم كيانها ودور الرابط، خارج العدّ.
 * لوحة المفاتيح: ↑↓ بين البطاقات، ← إلى أول فرع و→ إلى الأصل (اتجاه RTL)، Home/End.
 * ≤700px: مخطط متدرج عمودي بلا خطوط (شارة 🔗 بالعدد).
 * الفلاتر في الرابط: pk (نوع المحفظة) · f_c (المجلس) · nt=0 (إخفاء المهام) · nq (البحث).
 */
import { myTasks } from '../task-core.js';
import { buildNetwork, netFilters, summaryLine, NONE_ORG } from '../network-model.js';
import { createdHtml } from '../components/created-by.js';   /* R4: أنشأ / أنشأه في الشبكة */
import { applyLevel, resolveLevel, TOP } from '../level-model.js';
import { effectiveParams } from '../scope.js';
import { verdictFn, HEALTH_LABEL } from '../health-model.js';
import { mapToggleHtml } from '../route-redirects.js';
import { hubTabsHtml } from '../components/hub-tabs.js';
import { PF_ICON, PF_LABEL, PF_KINDS } from '../task-pf-model.js';
import { kindLabel } from '../kind-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { riyadhToday } from '../dates.js';
import { prefs, isObject } from '../prefs.js';
import { currentToken } from '../lazy-view.js';
import { fixCouncilName } from '../terms.js';   /* P1a: «مجلس الأمناء» */

const FOLD = 'wb_net_fold';
const NARROW = '(max-width: 700px)';
const TYPE_AR = { org: 'كيان', council: 'مجلس', kind: 'مجموعة محافظ', portfolio: 'محفظة', concept: 'مفهوم', product: 'منتج', initiative: 'مبادرة', project: 'مشروع' };
const WORK_ICON = { concept: '💡', product: '📦', initiative: '🚀', project: '📁' };
let cleanup = null, refocus = '';

const folded = () => prefs.getJSON(FOLD, {}, isObject);
const setFold = (k, closed) => { const f = { ...folded() }; if (closed) f[k] = 1; else delete f[k]; prefs.setJSON(FOLD, f); };

function hrefWith(params, patch) {
  const p = { ...params, ...patch, mt: 'graph' };
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && !(v === '' && !k.startsWith('f_'))) q.set(k, v);
  return '#map?' + q.toString().replace(/\+/g, '%20');
}

const tasksText = (n) => `📋 ${n.tasks} ${n.tasks === 1 ? 'مهمة' : 'مهام'}${n.overdue ? ` (${n.overdue} متأخرة)` : ''}`;

export function renderNetworkMap(root, store, router, params = {}, access = {}) {
  cleanup?.(); cleanup = null;
  const full = store.full || store.state || {};
  const level = store.orgsEnabled ? resolveLevel('map', effectiveParams(params), full) : TOP;
  const ga = access?.ga || null;
  const acc = ga ? { canSee: (k) => ga.canSee(k) } : null;
  const flt = netFilters(params);
  const N = buildNetwork(full, level, acc, { verdictOf: verdictFn(store), today: riyadhToday(), filters: flt, tasks: myTasks(store) });
  const fold = folded();
  const lvCouncils = applyLevel(full, level).councils.filter(c => !c._virtual);
  const opt = (v, label, cur) => `<option value="${attr(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const T = flt.tasks;

  const card = (n, extra = '') => {
    const v = n.verdict;
    const badge = n.type === 'portfolio' || n.type === 'kind' ? PF_ICON[n.kind] : n.type === 'org' ? '🏛' : n.type === 'council' ? '⚖' : WORK_ICON[n.kind] || '•';
    const sub = n.type === 'council' ? (kindLabel('council', n.kind, full.council_kinds || []) || 'مجلس') + (n.governs.length ? ` · يحكم ${n.governs.length}` : '')
      : n.type === 'portfolio' ? PF_LABEL[n.kind] : TYPE_AR[n.kind] || TYPE_AR[n.type];
    const dot = v ? `<span class="nm-dot" data-v="${attr(v)}" title="${attr(HEALTH_LABEL[v] || '')}"></span>` : '<span class="nm-dot" data-v="none"></span>';
    const label = `${TYPE_AR[n.type === 'item' ? n.kind : n.type] || ''} ${n.label}${v ? '، ' + (HEALTH_LABEL[v] || '') : ''}${T ? `، ${n.tasks} مهام مفتوحة، ${n.overdue} متأخرة` : ''}${n.links ? `، ${n.links} روابط` : ''}`;
    const body = `${dot}<span class="nm-badge" aria-hidden="true">${badge}</span>
      <span class="nm-txt"><b class="nm-name">${esc(n.label)}</b><small class="nm-sub">${esc(sub || '')}</small></span>
      <span class="nm-meta">${T && n.tasks ? `<span class="nm-tasks${n.overdue ? ' is-late' : ''}" data-nm-tasks="${n.tasks}" data-nm-late="${n.overdue}">${tasksText(n)}</span>` : ''}${n.links ? `<span class="nm-ln" title="روابط">🔗 ${n.links}</span>` : ''}</span>`;
    const common = `class="nm-card" data-nm="${attr(n.id)}" data-type="${attr(n.type)}" data-parent="${attr(n.parent || '')}" aria-label="${attr(label.trim())}"${extra}`;
    return n.href ? `<a ${common} href="${attr(n.href)}">${body}</a>` : `<div ${common} tabindex="-1" role="group">${body}</div>`;
  };
  const foldBtn = (id, closed, name) => `<button type="button" class="nm-fold" data-fold="${attr(id)}" aria-expanded="${!closed}" aria-label="${closed ? 'افتح' : 'اطوِ'} ${attr(name)}">${closed ? '◂' : '▾'}</button>`;
  const node = (id) => N.nodes.get(id);

  const pfRow = (pid) => {
    const p = node(pid), closed = !!fold[pid];
    const works = p.children.map(node);
    return `<div class="nm-pf" data-nm-pf="${attr(pid)}">
      <div class="nm-c1 nm-pfc">${works.length ? foldBtn(pid, closed, p.label) : ''}${card(p)}</div>
      <div class="nm-c2"${closed ? ' hidden' : ''}>${works.length ? works.map(w => card(w)).join('') : '<span class="nm-empty">لا أعمال</span>'}</div>
    </div>`;
  };
  const orgBlock = (oid) => {
    const o = node(oid), closed = !!fold[oid];
    const councils = o.children.map(node).filter(n => n.type === 'council');
    const kinds = o.children.map(node).filter(n => n.type === 'kind');
    return `<section class="nm-org" data-nm-org="${attr(o.rid)}" aria-label="${attr(o.label)}">
      <div class="nm-c0">${foldBtn(oid, closed, o.label)}${card(o)}${o.rid !== NONE_ORG ? createdHtml(full, o.rid, { compact: true }) : ''}</div>
      <div class="nm-c12"${closed ? ' hidden' : ''}>
        ${councils.length ? `<div class="nm-councils" role="group" aria-label="المجالس">${councils.map(c => card(c)).join('')}</div>` : ''}
        ${kinds.map(k => `<div class="nm-kind" data-kind="${attr(k.kind)}">
          <div class="nm-kh">${card(k)}</div>
          ${k.children.map(pfRow).join('')}
        </div>`).join('')}
        ${!councils.length && !kinds.length ? '<p class="nm-empty">لا مجالس ولا محافظ في النطاق</p>' : ''}
      </div>
    </section>`;
  };

  /* الأطراف خارج المستوى: الوارد (عمل من كيان آخر يخدم مكاناً هنا) والصادر (مكان خارجه يخدمه عمل من هنا) */
  const outCard = (id) => {
    const n = node(id), ties = N.edges.filter(e => e.type === 'link' && (e.from === id || e.to === id))
      .map(e => e.from === id ? `${e.icon} ${e.role_ar}: ${node(e.to).label}` : `${e.icon} ${e.role_ar} · من هنا: ${node(e.from).label}`);
    const sub = `${n.at} · ${TYPE_AR[n.kind] || ''}`;
    return `<a class="nm-card" data-nm="${attr(id)}" data-type="outside" data-parent="" href="${attr(n.href)}" aria-label="${attr(`خارج النطاق، ${sub}: ${n.label}، ${ties.join('، ')}`)}">
      <span class="nm-badge" aria-hidden="true">${{ council: '⚖', portfolio: '📁' }[n.kind] || WORK_ICON[n.kind] || '•'}</span>
      <span class="nm-txt"><b class="nm-name">${esc(n.label)}</b><small class="nm-sub">${esc(sub)}</small></span>
      <span class="nm-meta">${ties.map(t => `<span class="nm-ln">${esc(t)}</span>`).join('')}</span></a>`;
  };
  const outBlock = !N.outside.length ? '' : `<section class="nm-out" data-nm-out aria-labelledby="nm-out-h">
      <h3 id="nm-out-h">🔗 مرتبط من خارج النطاق</h3>
      <p>تُعرض هنا للعلاقة ولا تُعدّ في الأعمال. «أعمال مشتركة»: أعمال كيان آخر المربوطة بمكان هنا.</p>
      <div class="nm-outs">${N.outside.map(outCard).join('')}</div>
    </section>`;

  root.innerHTML = `${hubTabsHtml(store)}
    <section class="mp-hero nm-hero">
      <div>
        <h2 class="mp-h">الخريطة · شبكة الكيانات</h2>
        <p class="mp-sub">الكيانات ومجالسها ومحافظها وأعمالها ومهامها في نظرة واحدة. اضغط أي بطاقة لتفتح صفحتها، ومرّ عليها لترى مسارها وروابطها.</p>
      </div>
      ${mapToggleHtml(params, access)}
    </section>
    <div class="nm-bar" role="group" aria-label="فلاتر الشبكة">
      <label class="nm-f"><span>المسار</span><select data-nf="pk">${opt('', 'كل المسارات', flt.pk)}${PF_KINDS.map(k => opt(k, `${PF_ICON[k]} ${PF_LABEL[k]}`, flt.pk)).join('')}</select></label>
      <label class="nm-f"><span>المجلس</span><select data-nf="f_c">${opt('', 'كل المجالس', flt.council)}${lvCouncils.map(c => opt(String(c.id), fixCouncilName(c.name_ar || ''), flt.council)).join('')}</select></label>
      <label class="nm-f nm-chk"><input type="checkbox" data-nf="nt"${T ? ' checked' : ''}> <span>عدد المهام</span></label>
      <label class="nm-f nm-q"><span class="sr-only">ابحث في الشبكة</span><input id="nm-q" type="search" data-nf="nq" value="${attr(flt.q)}" placeholder="ابحث عن كيان أو مجلس أو محفظة أو عمل…" autocomplete="off"></label>
      ${flt.pk || flt.council || flt.q || !T ? '<button type="button" class="btn ghost sm" data-nclear>مسح</button>' : ''}
    </div>
    <p class="nm-sum" data-nm-sum role="status">${esc(summaryLine(N.summary, { tasks: T }))}</p>
    <div class="nm-legend" aria-hidden="true"><span class="nm-lg" data-e="contain"><i></i>احتواء</span><span class="nm-lg" data-e="govern"><i></i>يحكم</span>
      <span class="nm-lg" data-e="link"><i></i>🔗 رابط</span>
      ${['late', 'at_risk', 'on_track', 'noplan'].map(v => `<span class="nm-lg"><span class="nm-dot" data-v="${v}"></span>${esc(HEALTH_LABEL[v])}</span>`).join('')}</div>
    <div class="nm-wrap">
      <div class="nm-head" aria-hidden="true"><span>الكيان</span><span>المجالس والمحافظ</span><span>الأعمال</span></div>
      <div class="nm" data-nm-root role="group" aria-label="شبكة الكيانات" aria-describedby="nm-kbd">
        ${N.roots.length ? N.roots.map(orgBlock).join('') : '<p class="nm-empty">لا شيء في هذا النطاق.</p>'}
        ${outBlock}
        <svg class="nm-svg" aria-hidden="true" focusable="false"></svg>
      </div>
      <p id="nm-kbd" class="nm-kbd">لوحة المفاتيح: ↑ ↓ بين البطاقات، ← أول فرع، → الأصل، Enter للفتح.</p>
    </div>`;

  const net = root.querySelector('[data-nm-root]');
  const svg = net.querySelector('.nm-svg');
  const tok = currentToken();
  const alive = () => currentToken() === tok && net.isConnected;
  /* لا ينقل بعد مغادرة الصفحة؛ وإن لم يتغير الرابط يسقط طلب إعادة التركيز */
  const go = (patch) => {
    if (!alive()) { refocus = ''; return; }
    const h = hrefWith(params, patch);
    if (h !== location.hash) location.hash = h; else refocus = '';
  };

  /* الفلاتر */
  root.querySelectorAll('select[data-nf]').forEach(s => s.addEventListener('change', () => go({ [s.dataset.nf]: s.value })));
  root.querySelector('input[data-nf="nt"]').addEventListener('change', (e) => go({ nt: e.target.checked ? '' : '0' }));
  const qIn = root.querySelector('#nm-q');
  let qt = null;
  qIn.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { refocus = 'nm-q'; go({ nq: qIn.value.trim() }); }, 350); });
  if (refocus === 'nm-q') { qIn.focus({ preventScroll: true }); const n = qIn.value.length; try { qIn.setSelectionRange(n, n); } catch {} }
  refocus = '';
  root.querySelector('[data-nclear]')?.addEventListener('click', () => go({ pk: '', f_c: '', nt: '', nq: '' }));

  /* الطيّ */
  net.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fold]');
    if (!b) return;
    const id = b.dataset.fold, open = b.getAttribute('aria-expanded') === 'true';
    setFold(id, open);
    b.setAttribute('aria-expanded', String(!open));
    b.textContent = open ? '◂' : '▾';
    b.setAttribute('aria-label', `${open ? 'افتح' : 'اطوِ'} ${node(id)?.label || ''}`);
    const box = b.closest('.nm-org, .nm-pf').querySelector(':scope > .nm-c12, :scope > .nm-c2');
    if (box) box.hidden = open;
    draw();
  });

  /* الإضاءة: الأصول والفروع والمحكوم/الحاكم وشركاء الروابط */
  const related = (id) => {
    const set = new Set([id]);
    for (let p = node(id)?.parent; p; p = node(p)?.parent) set.add(p);
    const down = (x) => { for (const c of node(x)?.children || []) { set.add(c); down(c); } };
    down(id);
    for (const e of N.edges) {
      if (e.type === 'contain') continue;
      if (e.from === id) set.add(e.to);
      if (e.to === id) set.add(e.from);
    }
    return set;
  };
  const light = (id) => {
    if (!id) { net.classList.remove('is-dim'); net.querySelectorAll('.is-on').forEach(x => x.classList.remove('is-on')); return; }
    const set = related(id);
    net.classList.add('is-dim');
    net.querySelectorAll('[data-nm]').forEach(el => el.classList.toggle('is-on', set.has(el.dataset.nm)));
    svg.querySelectorAll('[data-from]').forEach(p => p.classList.toggle('is-on', p.dataset.from === id || p.dataset.to === id));
  };
  net.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-nm]'); if (c) light(c.dataset.nm); });
  net.addEventListener('mouseleave', () => light(null));
  net.addEventListener('focusin', (e) => { const c = e.target.closest('[data-nm]'); light(c ? c.dataset.nm : null); });
  net.addEventListener('focusout', (e) => { if (!net.contains(e.relatedTarget)) light(null); });

  /* لوحة المفاتيح */
  const visibleCards = () => [...net.querySelectorAll('[data-nm]')].filter(el => el.offsetParent !== null);
  net.addEventListener('keydown', (e) => {
    const cur = e.target.closest?.('[data-nm]');
    if (!cur) return;
    const list = visibleCards(), i = list.indexOf(cur);
    let next = null;
    if (e.key === 'ArrowDown') next = list[i + 1];
    else if (e.key === 'ArrowUp') next = list[i - 1];
    else if (e.key === 'Home') next = list[0];
    else if (e.key === 'End') next = list[list.length - 1];
    else if (e.key === 'ArrowRight') next = list.find(el => el.dataset.nm === cur.dataset.parent);
    else if (e.key === 'ArrowLeft') next = list.find(el => el.dataset.parent === cur.dataset.nm);
    else if (e.key === 'Escape') { light(null); return; }
    else return;
    e.preventDefault();
    if (next) next.focus();
  });

  /* الخطوط: يحكم والروابط (الاحتواء بحدود CSS). على الجوال لا خطوط */
  const mq = typeof matchMedia === 'function' ? matchMedia(NARROW) : null;
  function draw() {
    svg.replaceChildren();
    if (mq?.matches) return;
    const box = net.getBoundingClientRect();
    svg.setAttribute('width', String(net.scrollWidth)); svg.setAttribute('height', String(net.scrollHeight));
    svg.setAttribute('viewBox', `0 0 ${net.scrollWidth} ${net.scrollHeight}`);
    const at = (id) => { const el = net.querySelector(`[data-nm="${CSS.escape(id)}"]`); if (!el || el.offsetParent === null) return null; const r = el.getBoundingClientRect(); return { l: r.left - box.left, r: r.right - box.left, y: r.top - box.top + r.height / 2 }; };
    const NS = 'http://www.w3.org/2000/svg';
    for (const e of N.edges) {
      if (e.type === 'contain') continue;
      const a = at(e.from), b = at(e.to);
      if (!a || !b) continue;
      /* RTL: الأصل يميناً. من الحافة اليسرى للمصدر إلى اليمنى للهدف إن كان أيسر، وإلا قوس جانبي */
      let d;
      if (b.r < a.l) { const mx = (a.l + b.r) / 2; d = `M${a.l},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.r},${b.y}`; }
      else { const x = Math.min(a.l, b.l) - 18; d = `M${a.l},${a.y} C${x},${a.y} ${x},${b.y} ${b.l},${b.y}`; }
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', `nm-edge nm-e-${e.type}${e.cross ? ' is-cross' : ''}`);
      if (e.role) p.dataset.role = e.role;
      p.dataset.from = e.from; p.dataset.to = e.to;
      svg.appendChild(p);
    }
  }
  draw();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => draw()) : null;
  ro?.observe(net);
  const onMq = () => draw();
  mq?.addEventListener?.('change', onMq);
  const onHash = () => cleanup?.();
  cleanup = () => { ro?.disconnect(); mq?.removeEventListener?.('change', onMq); clearTimeout(qt); window.removeEventListener('hashchange', onHash); cleanup = null; };
  window.addEventListener('hashchange', onHash);
}

