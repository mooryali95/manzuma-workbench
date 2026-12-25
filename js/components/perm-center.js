/**
 * components/perm-center.js (v6.80)
 * تبويب «الصلاحيات» في #admin (للمالك) — المرحلة 4 من مركز الصلاحيات في وضع الظل:
 *   • المصفوفة: المستخدم × النطاق (المنصة، ثم الكيان ← المجالس ← المحافظ). الخلية: صريحة ✔ · موروثة ↓ · ممنوعة ✘ · مؤقتة ⏱.
 *     على ≤640px تصير قائمة: المستخدم ثم بطاقات النطاقات قابلة للطي.
 *   • الشارح «لماذا يرى هذا؟»: سلسلة wb_explain_cap في ورقة (سفلية على الجوال) والتواريخ من dates.js.
 *   • محرر المنحة: النطاق والدور أو القدرة والأثر والانتهاء والسبب (مطلوب) ← معاينة wb_grants_preview (confirmDiff)
 *     ← wb_grant_set ← «تراجع» (offerUndo). منح الصلاحيات وإدارة البيانات للمالك وحده ولا تُعرضان.
 *   • «سجل الصلاحيات» من wb_grant_log.
 * v6.83 (المرحلة 2): شريط الحالة ومفتاح المالك «تفعيل مركز الصلاحيات» (wb_caps_set_enforce):
 *   شرط التكافؤ (scripts/check-caps-parity.sql فارغة) ← معاينة فروق wb_caps_switch_preview ← سبب مطلوب
 *   ← confirmDiff ← التطبيق ← «تراجع». المفتاح مطفأ: الأدوار الحالية هي الحَكَم والمنح ظل؛ مشغّل: المنح هي الحَكَم.
 *   المالك مسموح دائماً في الحالتين.
 * لا مبالغ هنا: المالية تظهر اسمَ قدرة فقط.
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { CAPS, ROLE_CAPS, CAP_LABEL, ROLE_LABEL, SCOPE_LABEL, OP_LABEL, DECISION_LABEL, GRANTABLE_ROLES, SINGLE_CAPS,
  cellState, explainRows, validateChange, groupPreview, inverseChange, matrixColumns, worldFrom, logRows,
  switchOn, switchBanner, switchSummary } from '../caps-model.js';
import { escapeText as esc, escapeAttr as attr } from '../utils.js';
import { dualDate, isoDate } from '../dates.js';
import { openInfoSheet, closeObjectSheet } from './object-sheet.js';
import { confirmDiff } from './impact-dialog.js';
import { offerUndo } from './undo.js';
import { openForm } from './modal.js';
import { toastError, toastSuccess } from './toast.js';
import { adminHref } from '../admin-tabs-model.js';
import { capsReadiness, gapGrant, confirmOk, CONFIRM_WORD } from '../readiness-model.js';

export const SHADOW_NOTE = 'وضع الظل: هذه المنح لا تتحكم في الوصول بعد؛ الصلاحيات الفعلية ما زالت من الأدوار الحالية';
export const LIVE_NOTE = 'المركز مفعّل: هذه المنح تتحكم في الوصول فعلاً';
export const PARITY_REQ = 'الشرط: نتيجة scripts/check-caps-parity.sql فارغة في الإنتاج (تكافؤ تام بين المنح والأدوار الحالية)، ومعاينة الفروق أدناه مفهومة.';
const KIND = {
  owner:     { sym: '★', label: 'مالك' },
  explicit:  { sym: '✔', label: 'صريحة' },
  inherited: { sym: '↓', label: 'موروثة' },
  denied:    { sym: '✘', label: 'ممنوعة' },
  none:      { sym: '—', label: 'لا وصول' }
};
const sid = (x) => String(x ?? '');
const key = (t, id) => `${t}|${id ?? ''}`;
const whatOf = (g) => g.role ? (ROLE_LABEL[g.role] || g.role) : (CAP_LABEL[g.cap] || g.cap || '—');

export async function renderPermCenter(body, store, { params = {} } = {}) {
  const auth = store.auth || null;
  if (auth && !auth.isOwner) { body.innerHTML = '<p class="muted">هذا التبويب للمالك وحده.</p>'; return; }
  const ad = store.adapter || {};
  const sub = ['log', 'ready'].includes(params.sub) ? params.sub : 'matrix';
  const full = store.full || store.state || {};
  const councilId = sid(params.c || params.council || '');
  const st = { users: [], grants: [], log: [], q: '', logUser: '', enforce: null, diff: null, diffErr: null };
  try { st.enforce = typeof ad.getCapsEnforce === 'function' ? await ad.getCapsEnforce() : null; } catch { st.enforce = null; }
  const NOTE = () => switchOn(st.enforce) ? LIVE_NOTE : SHADOW_NOTE;

  body.innerHTML = `
    <div class="pc-state" role="status" data-pc="state"></div>
    <nav class="adm-seg pc-sub" aria-label="أقسام الصلاحيات">
      <a class="adm-seg-b${sub === 'matrix' ? ' on' : ''}" href="${attr(adminHref('access', params, { sub: 'matrix' }))}" data-sub="matrix"${sub === 'matrix' ? ' aria-current="page"' : ''}>المصفوفة</a>
      <a class="adm-seg-b${sub === 'ready' ? ' on' : ''}" href="${attr(adminHref('access', params, { sub: 'ready' }))}" data-sub="ready"${sub === 'ready' ? ' aria-current="page"' : ''}>الجاهزية</a>
      <a class="adm-seg-b${sub === 'log' ? ' on' : ''}" href="${attr(adminHref('access', params, { sub: 'log' }))}" data-sub="log"${sub === 'log' ? ' aria-current="page"' : ''}>سجل الصلاحيات</a>
    </nav>
    <div class="pc-host"><p class="muted">جارٍ التحميل…</p></div>`;
  const stateEl = body.querySelector('[data-pc="state"]');
  function drawState() {
    const b = switchBanner(st.enforce);
    const known = st.enforce !== null;
    stateEl.className = `pc-state pc-${b.state}`;
    stateEl.dataset.state = b.state;
    stateEl.innerHTML = `<b aria-hidden="true">${b.state === 'on' ? '●' : '⚠'}</b> <span>${esc(known ? b.text : SHADOW_NOTE)}</span>
      ${known ? `<button type="button" class="btn sm ${b.state === 'on' ? 'ghost danger' : 'primary'}" data-pc="switch" aria-pressed="${b.state === 'on'}">${b.state === 'on' ? 'إيقاف مركز الصلاحيات…' : 'تفعيل مركز الصلاحيات…'}</button>`
        : '<i class="muted">المفتاح يتطلب ترحيل v6_83.</i>'}
      ${auth ? '<button type="button" class="btn sm ghost" data-pc="legacy">إدارة الأدوار الحالية…</button>' : ''}`;
    stateEl.querySelector('[data-pc="legacy"]')?.addEventListener('click', async () => {
      const m = await import('./access-modal.js');
      m.openAccessModal({ store, auth });
    });
    stateEl.querySelector('[data-pc="switch"]')?.addEventListener('click', () => toggleSwitch(!switchOn(st.enforce)));
  }
  drawState();

  /* ─── المفتاح: الشرط والمعاينة والسبب ← confirmDiff ← التطبيق ← «تراجع» ─── */
  async function toggleSwitch(on) {
    let rows;
    try { rows = await ad.previewCapsSwitch(); }
    catch (e) { toastError('تعذّرت معاينة الأثر: ' + (e?.message || e)); return; }
    const sm = switchSummary(rows);
    const who = (r) => label(userOf(r.user_id) || { email: r.email, user_id: r.user_id });
    /* الفروق باتجاه التغيير: التشغيل ينقل من legacy إلى caps، والإيقاف بالعكس */
    const items = rows.map(r => {
      const from = on ? r.legacy : r.caps, to = on ? r.caps : r.legacy;
      const c = CAP_LABEL[r.cap] || r.cap;
      return { head: `${who(r)} · ${scopeName(r.scope_type, r.scope_id)}`, plus: !from && to ? [c] : [], minus: from && !to ? [c] : [] };
    });
    const lose = on ? sm.lose : sm.gain, gain = on ? sm.gain : sm.lose;
    const summary = sm.parity ? 'تكافؤ تام: لا يتغيّر وصول أي مستخدم.'
      : `${sm.total} فرقاً لدى ${sm.users} مستخدماً: يفقد ${lose} ويكتسب ${gain}.`;
    const intro = `<div class="pc-switch-intro" data-pc="switch-intro">
      ${on ? `<p class="pc-req"><b>${esc(PARITY_REQ)}</b></p>` : '<p>الإيقاف يعيد الأدوار الحالية حَكَماً فوراً (التراجع الآمن).</p>'}
      <p class="${sm.parity ? 'pc-ok' : 'pc-warn'}" data-pc="switch-sum">${esc(summary)}</p>
      <p class="muted">المالك مسموح دائماً في الحالتين؛ لا يُقفل خارج المنصة.</p></div>`;
    const title = on ? 'تفعيل مركز الصلاحيات' : 'إيقاف مركز الصلاحيات';
    /* S5: التفعيل وهو «غير جاهز» مسموح للمالك، بتحذير وكتابة الكلمة حرفياً */
    const rd = capsReadiness(rows);
    const gate = on && !rd.ready;
    const warn = gate ? `<p class="pc-warn pc-gate" data-pc="gate"><b>${esc(rd.verdict)}</b> راجع تبويب «الجاهزية» لسدّ الفجوات، أو اكتب «${esc(CONFIRM_WORD)}» للمتابعة على علم.</p>` : '';
    const fields = [{ name: 'reason', label: 'السبب', type: 'textarea', required: true, placeholder: 'لماذا الآن؟ (يُحفظ في سجل الصلاحيات)' }];
    if (gate) fields.push({ name: 'word', label: `اكتب «${CONFIRM_WORD}» للتأكيد`, type: 'text', required: true });
    openForm({ title, intro: intro + warn, confirmLabel: 'معاينة الأثر…', danger: on && !sm.parity, fields,
      confirm: (d) => {
        if (gate && !confirmOk(d.word)) { toastError(`اكتب «${CONFIRM_WORD}» حرفياً للتأكيد`); return false; }
        setTimeout(() => applySwitch(on, gate ? `${d.reason} (على علم: ${rd.verdict})` : d.reason, { summary, items, title }), 60); return true;
      } });
  }
  async function applySwitch(on, reason, { summary, items, title }) {
    const ok = await confirmDiff({ title: `أثر ${title}`, summary, items, note: on ? LIVE_NOTE : SHADOW_NOTE,
      confirmLabel: on ? 'فعّل' : 'أوقف', danger: !on || items.length > 0 });
    if (!ok) return;
    try { await ad.setCapsEnforce(on, reason); }
    catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return; }
    st.enforce = on;
    try { await store.logAudit?.({ action: on ? 'caps_enforce_on' : 'caps_enforce_off', entity_type: 'wb_settings', entity_id: 'caps_enforce', summary_ar: `${title} (السبب: ${reason})` }); } catch { /* اختياري */ }
    drawState();
    await reload();
    offerUndo(on ? 'فُعّل مركز الصلاحيات' : 'أُوقف مركز الصلاحيات', async () => {
      await ad.setCapsEnforce(!on, `تراجع: ${reason}`);
      st.enforce = !on;
      toastSuccess('تم التراجع');
    }, async () => { drawState(); await reload(); });
  }
  const host = body.querySelector('.pc-host');

  async function load() {
    const req = (fn, ...a) => typeof ad[fn] === 'function' ? ad[fn](...a) : Promise.reject(new Error('غير متاح'));
    const [users, grants, log] = await Promise.all([req('listUsers'), req('listGrants'), sub === 'log' ? req('listGrantLog') : []]);
    st.users = (users || []).filter(u => u.role !== 'pending' || grants?.some(g => sid(g.user_id) === sid(u.user_id)));
    st.grants = grants || [];
    st.log = log || [];
    if (sub === 'ready') {
      try { st.diff = await req('previewCapsSwitch'); st.diffErr = null; }
      catch (e) { st.diff = null; st.diffErr = e?.message || String(e); }
    }
  }
  try { await load(); }
  catch (e) {
    host.innerHTML = `<p class="pc-err">تعذّر تحميل المنح: ${esc(e?.message || e)}. يتطلب ترحيلَي v6_79 وv6_80.</p>`;
    return;
  }

  /* ─── النطاقات والأسماء ─── */
  let cols = matrixColumns(full);
  if (councilId) {
    const c = cols.find(x => x.type === 'council' && x.id === councilId);
    cols = cols.filter(x => (x.type === 'council' && x.id === councilId) || (x.type === 'portfolio' && x.parent === councilId)
      || (c && x.type === 'org' && x.id === c.parent));
  }
  cols = [{ type: 'platform', id: null, name: 'المنصة', depth: 0, parent: null }, ...cols];
  const nameOf = new Map(cols.map(c => [key(c.type, c.id), nm(c.name)]));
  for (const c of matrixColumns(full)) nameOf.set(key(c.type, c.id), nm(c.name));
  const scopeName = (t, id) => nameOf.get(key(t, id)) || (t === 'platform' ? 'المنصة' : `${SCOPE_LABEL[t] || t} ${id ?? ''}`);
  const world = worldFrom(full);
  const userOf = (uid) => st.users.find(u => sid(u.user_id) === sid(uid)) || null;
  const label = (u) => u?.email || u?.name || sid(u?.user_id).slice(0, 8) || '—';
  const mine = (uid) => st.grants.filter(g => sid(g.user_id) === sid(uid));

  const reload = async () => { await load(); draw(); };

  function cellHtml(u, c, tag = 'td') {
    const s = cellState(u, mine(u.user_id), c.type, c.id, world);
    const k = KIND[s.kind];
    const title = `${label(u)} · ${scopeName(c.type, c.id)}: ${k.label}${s.temp ? ' · مؤقتة' : ''}${s.limited ? ' · منع جزئي' : ''}`;
    const btn = `<button type="button" class="pc-c pc-${s.kind}${s.temp ? ' pc-temp' : ''}" data-cell="${attr(sid(u.user_id))}|${attr(c.type)}|${attr(c.id ?? '')}"
      aria-label="${attr(title)} — لماذا؟" title="${attr(title)}"><span class="pc-sym" aria-hidden="true">${k.sym}</span>${s.short ? `<span class="pc-sh">${esc(s.short)}</span>` : ''}${s.temp ? '<span class="pc-t" aria-hidden="true">⏱</span>' : ''}</button>`;
    return tag ? `<${tag} class="pc-td d${c.depth}">${btn}</${tag}>` : btn;
  }

  function matrixHtml() {
    const q = st.q.trim().toLowerCase();
    const users = st.users.filter(u => !q || label(u).toLowerCase().includes(q));
    if (!users.length) return '<p class="muted pc-empty">لا مستخدمين يطابقون البحث.</p>';
    const legend = `<p class="pc-legend" aria-label="مفتاح الرموز">${['explicit', 'inherited', 'denied'].map(k => `<span class="pc-c pc-${k}"><span class="pc-sym">${KIND[k].sym}</span></span> ${KIND[k].label}`).join(' · ')}
      · <span class="pc-c pc-explicit pc-temp"><span class="pc-t">⏱</span></span> مؤقتة · <b>$</b> الاطلاع المالي</p>`;
    const table = `<div class="pc-scroll"><table class="pc-matrix"><thead><tr><th scope="col" class="pc-uh">المستخدم</th>
      ${cols.map(c => `<th scope="col" class="pc-th d${c.depth} t-${c.type}" title="${attr(SCOPE_LABEL[c.type])}"><span>${esc(nm(c.name))}</span><i>${esc(SCOPE_LABEL[c.type])}</i></th>`).join('')}</tr></thead>
      <tbody>${users.map(u => `<tr data-user="${attr(sid(u.user_id))}"><th scope="row" class="pc-uh"><span class="pc-un">${esc(label(u))}</span>
        <i class="pc-ur">${esc(ROLE_LABEL[u.role] || u.role || '')}</i>
        ${u.role !== 'owner' ? `<button type="button" class="btn sm ghost pc-add" data-grant="${attr(sid(u.user_id))}" aria-label="منحة جديدة لـ ${attr(label(u))}">＋ منحة</button>` : ''}</th>
        ${cols.map(c => cellHtml(u, c)).join('')}</tr>`).join('')}</tbody></table></div>`;
    const list = `<div class="pc-list">${users.map(u => `<section class="pc-card" data-user="${attr(sid(u.user_id))}">
        <header><b>${esc(label(u))}</b> <i class="pc-ur">${esc(ROLE_LABEL[u.role] || u.role || '')}</i>
        ${u.role !== 'owner' ? `<button type="button" class="btn sm ghost pc-add" data-grant="${attr(sid(u.user_id))}">＋ منحة</button>` : ''}</header>
        ${groupsFor().map(g => `<details class="pc-grp"${g.open || touches(u, g) ? ' open' : ''}><summary>${esc(nm(g.head.name))} <i>${esc(SCOPE_LABEL[g.head.type])}</i> ${cellHtml(u, g.head, '')}</summary>
          <ul>${g.kids.map(c => `<li class="d${c.depth}"><span class="pc-ln">${esc(nm(c.name))} <i>${esc(SCOPE_LABEL[c.type])}</i></span>${cellHtml(u, c, '')}</li>`).join('') || '<li class="muted">لا نطاقات تحته</li>'}</ul></details>`).join('')}
      </section>`).join('')}</div>`;
    return legend + table + list;
  }
  /* المجموعة تُفتح إن كان للمستخدم فيها أي وصول أو منع (لا يُخفى ما يعنيه) */
  const touches = (u, g) => u.role !== 'owner' && [g.head, ...g.kids].some(c => cellState(u, mine(u.user_id), c.type, c.id, world).kind !== 'none');
  /* للجوال: كل عقدة جذرية (المنصة، كيان، مجلس بلا كيان) مجموعة قابلة للطي */
  function groupsFor() {
    const out = [];
    for (const c of cols) {
      if (c.type === 'platform' || c.depth === 0) out.push({ head: c, kids: [], open: c.type === 'platform' });
      else out.at(-1)?.kids.push(c);
    }
    return out;
  }

  function logHtml() {
    const rows = logRows(st.log).filter(r => !st.logUser || sid(r.user_id) === st.logUser);
    const opts = [...new Set(st.log.map(l => sid(l.user_id)))];
    return `<div class="adm-tools"><label class="pc-lf">المستخدم
        <select data-pc="log-user"><option value="">الكل</option>${opts.map(u => `<option value="${attr(u)}"${u === st.logUser ? ' selected' : ''}>${esc(label(userOf(u) || { user_id: u }))}</option>`).join('')}</select></label></div>
      ${rows.length ? `<ol class="pc-log">${rows.map(r => `<li class="pc-lr op-${attr(r.op)}">
        <div class="pc-lh"><b class="pc-op">${esc(r.op_label)}</b> ${esc(r.effect === 'deny' ? 'منع ' : '')}${esc(r.what)} · ${esc(label(userOf(r.user_id) || { user_id: r.user_id }))}
          على «${esc(scopeName(r.scope_type, r.scope_id))}»</div>
        <div class="pc-lm muted"><time datetime="${attr(r.at || '')}">${esc(dualDate(r.at))}</time>${r.actor ? ` · بواسطة ${esc(label(userOf(r.actor) || { user_id: r.actor }))}` : ''}${r.expires_at ? ` · تنتهي ${esc(dualDate(r.expires_at))}` : ''}</div>
        ${r.reason ? `<div class="pc-lw">السبب: ${esc(r.reason)}</div>` : ''}</li>`).join('')}</ol>` : '<p class="muted pc-empty">لا تغييرات مسجّلة بعد.</p>'}`;
  }

  function readyHtml() {
    if (!st.diff) return `<p class="pc-err">تعذّرت معاينة الأثر: ${esc(st.diffErr || 'غير متاح')}. يتطلب ترحيل v6_83.</p>`;
    const rd = capsReadiness(st.diff);
    const capOf = (r) => CAP_LABEL[r.cap] || r.cap;
    const gapIdx = new Map(st.diff.map((r, i) => [r, i]));
    const item = (r, lose) => `<li class="${lose ? 'pc-lose' : 'pc-gain'}"><span>${lose ? '－' : '＋'} ${esc(capOf(r))} · ${esc(scopeName(r.scope_type, r.scope_id))}</span>
      ${lose ? `<button type="button" class="btn sm ghost" data-gap="${gapIdx.get(r)}" aria-label="امنح ${attr(capOf(r))} على ${attr(scopeName(r.scope_type, r.scope_id))}">امنح…</button>` : ''}</li>`;
    const users = rd.byUser.length ? `<div class="pc-rscroll"><table class="pc-rt" data-pc="ready-users"><thead><tr><th scope="col">المستخدم</th><th scope="col">سيفقد عند التفعيل</th><th scope="col">سيكتسب</th></tr></thead>
      <tbody>${rd.byUser.map(u => `<tr data-user="${attr(u.user_id)}"><th scope="row"><span class="pc-un">${esc(label(userOf(u.user_id) || { email: u.email, user_id: u.user_id }))}</span>
        <i class="pc-ur">${esc(ROLE_LABEL[u.role] || u.role || '')}</i></th>
        <td>${u.lose.length ? `<ul class="pc-rl">${u.lose.map(r => item(r, true)).join('')}</ul>` : '<span class="muted">—</span>'}</td>
        <td>${u.gain.length ? `<ul class="pc-rl">${u.gain.map(r => item(r, false)).join('')}</ul>` : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>` : '';
    const councils = rd.byCouncil.length ? `<h4 class="pc-h4">حسب المجلس</h4><div class="pc-rscroll"><table class="pc-rt" data-pc="ready-councils"><thead><tr><th scope="col">المجلس</th><th scope="col">مستخدمون سيفقدون</th><th scope="col">صلاحيات تُفقد</th><th scope="col">صلاحيات تُكتسب</th></tr></thead>
      <tbody>${rd.byCouncil.map(c => `<tr><th scope="row">${esc(scopeName('council', c.id))}</th><td class="tnum">${c.losers}</td><td class="tnum">${c.lose}</td><td class="tnum">${c.gain}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `<section class="pc-ready ${rd.ready ? 'ok' : 'no'}" data-pc="verdict" data-ready="${rd.ready}">
        <b aria-hidden="true">${rd.ready ? '✔' : '⚠'}</b> <span>${esc(rd.verdict)}</span></section>
      <p class="muted pc-rnote">المقارنة بين الأدوار الحالية والمنح لكل مستخدم ومجلس (من معاينة المفتاح). «امنح…» يسدّ الفجوة بمنحة بالقدرة نفسها، بمعاينة ثم «تراجع». ${switchOn(st.enforce) ? 'المركز مفعّل الآن.' : ''}</p>
      ${users}${councils}`;
  }

  function draw() {
    if (sub === 'ready') { host.innerHTML = readyHtml(); return; }
    if (sub === 'log') {
      host.innerHTML = logHtml();
      host.querySelector('[data-pc="log-user"]')?.addEventListener('change', (e) => { st.logUser = e.target.value; draw(); });
      return;
    }
    const q = st.q;
    host.innerHTML = `<div class="adm-tools"><input type="search" class="adm-q pc-q" value="${attr(q)}" placeholder="ابحث عن مستخدم" aria-label="بحث عن مستخدم">
      <button type="button" class="btn primary sm" data-grant="">＋ منحة</button></div>${matrixHtml()}`;
    let t = null;
    host.querySelector('.pc-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { st.q = e.target.value; draw(); const i = host.querySelector('.pc-q'); i?.focus(); i?.setSelectionRange?.(i.value.length, i.value.length); }, 150);
    });
  }

  host.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-cell]');
    if (cell) { e.preventDefault(); const [u, t, id] = cell.dataset.cell.split('|'); explain(u, t, id || null, 'read', cell); return; }
    const gap = e.target.closest('[data-gap]');
    if (gap) { const ch = gapGrant(st.diff?.[Number(gap.dataset.gap)]); if (ch) run(ch); return; }
    const add = e.target.closest('[data-grant]');
    if (add) grantForm({ user_id: add.dataset.grant || '' });
  });

  /* ─── الشارح ─── */
  async function explain(uid, type, id, cap, anchor) {
    const u = userOf(uid);
    let rows;
    try { rows = typeof ad.explainCap === 'function' ? await ad.explainCap(uid, type, id, cap) : null; }
    catch (e) { toastError('تعذّر الشرح: ' + (e?.message || e)); return; }
    if (!rows) rows = explainRows(u, mine(uid), type, id, cap, world);
    const dec = rows.find(r => r.depth === -1) || { scope_id: 'no-grant', active: false };
    const chain = rows.filter(r => r.depth >= 0);
    const here = mine(uid).filter(g => g.scope_type === type && (type === 'platform' || sid(g.scope_id) === sid(id)));
    const line = (r) => {
      const ic = !r.active ? '⏱' : r.effect === 'deny' ? '✘' : '✔';
      const cls = !r.active ? 'pc-x-exp' : r.effect === 'deny' ? 'pc-x-deny' : 'pc-x-allow';
      const covers = r.covers === 'read' && cap !== 'read' ? ` (${CAP_LABEL.read})` : '';
      return `<li class="${cls}"><span class="pc-xi" aria-hidden="true">${ic}</span><div>
        <b>${esc(r.effect === 'deny' ? 'منع ' : '')}${esc(whatOf(r))}${esc(covers)}</b>
        ${r.depth === 0 ? 'مباشرة على' : 'موروثة من'} «${esc(scopeName(r.scope_type, r.scope_id))}»
        ${r.created_at ? `<div class="muted">منحها ${esc(label(userOf(r.granted_by) || { email: 'المالك' }))} في ${esc(dualDate(r.created_at))}</div>` : ''}
        ${r.expires_at ? `<div class="${r.active ? 'pc-warn' : 'muted'}">${r.active ? 'تنتهي' : 'انتهت'} ${esc(dualDate(r.expires_at))}</div>` : ''}
        ${r.reason ? `<div class="muted">السبب: ${esc(r.reason)}</div>` : ''}</div></li>`;
    };
    const html = `
      <p class="pc-shadow-mini muted">${esc(NOTE())}</p>
      <label class="pc-capsel">القدرة <select data-pc="cap">${CAPS.map(c => `<option value="${attr(c)}"${c === cap ? ' selected' : ''}>${esc(CAP_LABEL[c])}</option>`).join('')}</select></label>
      <p class="pc-dec ${dec.active ? 'ok' : 'no'}" data-pc="decision"><b>${dec.active ? '✔' : '✘'} ${esc(CAP_LABEL[cap])}:</b> ${esc(DECISION_LABEL[dec.scope_id] || dec.scope_id)}</p>
      ${chain.length ? `<ol class="pc-chain">${chain.map(line).join('')}</ol>` : (u?.role === 'owner' ? '' : '<p class="muted">لا منحة على هذه السلسلة.</p>')}
      ${here.length ? `<h4 class="pc-h4">المنح على هذا النطاق</h4><ul class="pc-here">${here.map(g => `<li><span>${esc(g.effect === 'deny' ? 'منع ' : '')}${esc(whatOf(g))}${g.expires_at ? ' ⏱' : ''}</span>
        <button type="button" class="btn sm ghost" data-edit="${attr(sid(g.id))}">تعديل</button>
        <button type="button" class="btn sm ghost danger" data-revoke="${attr(sid(g.id))}">سحب</button></li>`).join('')}</ul>` : ''}
      ${u && u.role !== 'owner' ? '<p><button type="button" class="btn sm primary" data-pc="add-here">＋ منحة على هذا النطاق</button></p>' : ''}`;
    const el = openInfoSheet({ title: `لماذا يرى «${label(u)}» هذا؟`, kicker: `${SCOPE_LABEL[type]} «${scopeName(type, id)}»`, html, anchor, cls: 'pc-explain' });
    el.querySelector('[data-pc="cap"]')?.addEventListener('change', (ev) => explain(uid, type, id, ev.target.value, anchor));
    el.querySelector('[data-pc="add-here"]')?.addEventListener('click', () => { closeObjectSheet(); grantForm({ user_id: uid, scope_type: type, scope_id: id }); });
    el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => {
      const g = st.grants.find(x => sid(x.id) === b.dataset.edit); closeObjectSheet(); if (g) grantForm(g, true);
    }));
    el.querySelectorAll('[data-revoke]').forEach(b => b.addEventListener('click', () => {
      const g = st.grants.find(x => sid(x.id) === b.dataset.revoke); if (!g) return;
      closeObjectSheet();
      reasonThen(`سحب «${whatOf(g)}» من ${label(u)}`, (reason) => run({ op: 'revoke', id: g.id, reason }));
    }));
  }

  /* ─── المحرر ─── */
  const scopeOpts = () => cols.map(c => ({ value: `${c.type}|${c.id ?? ''}`, label: `${'· '.repeat(c.depth)}${nm(c.name)} (${SCOPE_LABEL[c.type]})` }));
  const whatOpts = [...GRANTABLE_ROLES.map(r => ({ value: 'role:' + r, label: `دور: ${ROLE_LABEL[r]} — ${ROLE_CAPS[r].map(c => CAP_LABEL[c]).join('، ')}` })),
    ...SINGLE_CAPS.map(c => ({ value: 'cap:' + c, label: `قدرة: ${CAP_LABEL[c]}` }))];

  function grantForm(g = {}, edit = false) {
    const fields = [];
    if (!edit) fields.push({ name: 'user', label: 'المستخدم', type: 'select', value: sid(g.user_id),
      options: st.users.filter(u => u.role !== 'owner').map(u => ({ value: sid(u.user_id), label: `${label(u)} (${ROLE_LABEL[u.role] || u.role})` })) });
    if (!edit) fields.push({ name: 'scope', label: 'النطاق', type: 'select', value: `${g.scope_type || 'platform'}|${g.scope_id ?? ''}`, options: scopeOpts() });
    fields.push({ name: 'what', label: 'الدور أو القدرة', type: 'select', value: g.role ? 'role:' + g.role : g.cap ? 'cap:' + g.cap : 'role:viewer', options: whatOpts,
      help: 'منح الصلاحيات وإدارة البيانات للمالك وحده. الاطلاع المالي لا يدخل أي دور عدا «مطّلع مالي».' });
    fields.push({ name: 'effect', label: 'الأثر', type: 'select', value: g.effect || 'allow', options: [{ value: 'allow', label: 'سماح' }, { value: 'deny', label: 'منع (يغلب ويسري نزولاً)' }] });
    fields.push({ name: 'expires', label: 'تنتهي في (اختياري: منحة مؤقتة)', type: 'date', value: g.expires_at ? isoDate(g.expires_at) : '' });
    fields.push({ name: 'reason', label: 'السبب', type: 'textarea', required: true, placeholder: 'لماذا هذه المنحة؟ (يُحفظ في سجل الصلاحيات)' });
    const u0 = userOf(g.user_id);
    openForm({ title: edit ? `تعديل منحة «${label(u0)}» على «${scopeName(g.scope_type, g.scope_id)}»` : 'منحة جديدة',
      intro: `<p class="pc-shadow-mini">${esc(NOTE())}</p>`, confirmLabel: 'معاينة الأثر…', fields,
      confirm: (d) => {
        const [kind, val] = String(d.what || '').split(':');
        const exp = d.expires ? new Date(`${d.expires}T23:59:59+03:00`).toISOString() : null;
        let ch;
        if (edit) ch = { op: 'change', id: g.id, ...(kind === 'role' ? { role: val } : { cap: val }), effect: d.effect, expires_at: exp, reason: d.reason };
        else {
          const [t, id] = String(d.scope || 'platform|').split('|');
          ch = { op: 'grant', user_id: d.user, scope_type: t, scope_id: t === 'platform' ? null : id, ...(kind === 'role' ? { role: val } : { cap: val }),
            effect: d.effect, expires_at: exp, reason: d.reason };
        }
        const err = validateChange(ch, { users: st.users, grants: st.grants });
        if (err) { toastError(err); return false; }
        setTimeout(() => run(ch), 60);
        return true;
      } });
  }
  function reasonThen(title, go) {
    openForm({ title, confirmLabel: 'معاينة الأثر…', intro: `<p class="pc-shadow-mini">${esc(NOTE())}</p>`,
      fields: [{ name: 'reason', label: 'السبب', type: 'textarea', required: true }],
      confirm: (d) => { setTimeout(() => go(d.reason), 60); return true; } });
  }

  /* ─── المعاينة ثم التطبيق ثم التراجع ─── */
  async function run(ch) {
    const before = ch.op === 'grant' ? null : st.grants.find(g => sid(g.id) === sid(ch.id));
    let rows;
    try { rows = await ad.previewGrants([ch]); }
    catch (e) { toastError('تعذّرت المعاينة: ' + (e?.message || e)); return; }
    const { groups, summary: s } = groupPreview(rows);
    const parts = [];
    if (s.gainRead) parts.push(`سيرى ${s.gainRead} نطاقاً جديداً${s.gainFinance ? `، منها ${s.gainFinance} بالاطلاع المالي` : ''}`);
    else if (s.gainFinance) parts.push(`سيكتسب الاطلاع المالي في ${s.gainFinance} نطاقاً`);
    if (s.loseRead) parts.push(`سيفقد الرؤية في ${s.loseRead} نطاقاً`);
    if (s.loseWrite) parts.push(`سيفقد الكتابة في ${s.loseWrite} نطاقاً`);
    const items = groups.map(g => ({ head: `${label(userOf(g.user_id) || { user_id: g.user_id })} · ${scopeName(g.scope_type, g.scope_id)}`,
      plus: g.gained.map(c => CAP_LABEL[c] || c), minus: g.lost.map(c => CAP_LABEL[c] || c) }));
    const ok = await confirmDiff({ title: `أثر ${OP_LABEL[ch.op]} المنحة`, summary: parts.join('؛ ') || (s.empty ? 'لا يتغيّر شيء في القدرات الفعلية.' : ''),
      items, note: NOTE(), confirmLabel: OP_LABEL[ch.op] === 'سحب' ? 'اسحب' : 'طبّق', danger: ch.op === 'revoke' });
    if (!ok) return;
    let id;
    try { id = await ad.grantSet(ch); }
    catch (e) { toastError('تعذّر الحفظ: ' + (e?.message || e)); return; }
    const ref = before || ch;
    const msg = `${OP_LABEL[ch.op]} «${whatOf(ch.op === 'revoke' ? before : { ...before, ...ch })}» · ${label(userOf(ref.user_id))} على «${scopeName(ref.scope_type, ref.scope_id)}»`;
    try { await store.logAudit?.({ action: 'grant_' + ch.op, entity_type: 'wb_grants', entity_id: sid(id), summary_ar: msg + ` (السبب: ${ch.reason})` }); } catch { /* اختياري */ }
    await reload();
    offerUndo(msg, async () => {
      const back = inverseChange(ch, before, id);
      await ad.grantSet(back);
      toastSuccess('تم التراجع');
    }, reload);
  }

  draw();
}
