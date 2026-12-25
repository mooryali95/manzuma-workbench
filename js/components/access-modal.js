/**
 * components/access-modal.js  (v6.18)
 * «الصلاحيات»: نافذة المالك لإدارة كل شخص ودعوة.
 *  - لكل مستخدم أو دعوة ثلاثة مستويات: الدور العام · الدور في كل مجلس · الصفحات
 *  - الدعوة بالبريد: تُحفظ صلاحياتها قبل أن يملك صاحبها حساباً، وتُطبَّق
 *    تلقائياً حين يدخل أول مرة (برابط الدعوة أو بأي طريقة أخرى)
 *  - ملخص بشري بسطر لكل شخص، ومعاينة حيّة أثناء التعديل
 */

import { nameText as nm } from '../terms.js';   /* T3: أسماء السجلات للعرض */
import { icon } from '../icons.js';
import {
  ROLE_INFO, GRANTABLE, PAGES, RANK,
  grantsFromChoice, choiceFromGrants, orgChoiceFromGrants, accessSummary, validEmail, FINANCE } from '../access-model.js';
import { toastSuccess, toastError, toastWarn } from './toast.js';
import { escapeText as esc, escapeAttr as attr, timeAgo } from '../utils.js';

const ID = 'acc';

export async function openAccessModal({ store, auth }) {
  const adapter = store.adapter;
  const councils = store.councilsEnabled ? store.councils : [];
  const councilIds = councils.map(c => c.id);
  /* v6.71: منح على مستوى الكيان (كل مجالسه) إلى جانب المجلس */
  const orgs = store.orgsEnabled ? store.orgs : [];
  const orgIds = orgs.map(o => o.id);
  const councilsOfOrg = (oid) => councils.filter(c => String(c.org_id ?? '') === String(oid)).map(c => c.id);
  const grantOpts = (d) => ({ allCouncils: d.allCouncils, orgChoice: d.orgChoice, councilsOfOrg });
  const st = { users: [], access: [], invites: [], invitesOn: true, editing: null, draft: null, q: '', busy: false };

  async function load() {
    const [users, access, invites] = await Promise.all([
      adapter.listUsers(),
      adapter.listCouncilAccess ? adapter.listCouncilAccess().catch(() => []).then(async (rows) =>
        [...(rows || []), ...(adapter.listOrgAccess ? await adapter.listOrgAccess().catch(() => []) : [])]) : [],
      adapter.listInvites ? adapter.listInvites().catch(() => null) : null
    ]);
    st.users = users || [];
    st.access = access || [];
    st.invitesOn = Array.isArray(invites) && adapter.permissionsV2 !== false;
    st.invites = (invites || []).filter(i => !i.accepted_at);
  }

  try { await load(); }
  catch (e) { toastError('تعذّر جلب المستخدمين: ' + e.message); return; }

  const m = mount();
  const body = m.querySelector('.acc-body');

  /* ─── النماذج ─── */
  const rowsOf = (uid) => st.access.filter(a => a.user_id === uid).map(a => a.org_id != null ? { org_id: a.org_id, role: a.role } : { council_id: a.council_id, role: a.role });
  const keyOfRow = (r) => r.org_id != null ? 'o:' + r.org_id : 'c:' + r.council_id;
  const people = () => [
    ...st.invites.map(i => ({ kind: 'invite', key: 'i:' + i.email, email: i.email, role: i.role,
      views: i.views ?? null, rows: i.grants || [], invite: i, finance: !!i.finance })),
    ...st.users.map(u => ({ kind: 'user', key: 'u:' + u.user_id, email: u.email, role: u.role,
      views: u.allowed_views ?? null, rows: rowsOf(u.user_id), user: u, finance: !!u.can_finance }))
  ];
  /* v6.62: «كل المجالس» منحة صريحة. إن أعاد الخادم all_councils أُخذ به، وإلا فغياب الصفوف
     يعني «كل المجالس» (ترحيل v6_62c يضبط العلم لكل من لا صفوف له، فيتطابق الاستنتاج). */
  const allOf = (p) => typeof p?.user?.all_councils === 'boolean' ? p.user.all_councils : !(p?.rows || []).length;

  const draftOf = (p) => ({
    email: p?.email || '', role: p?.role && p.role !== 'pending' ? p.role : (p ? 'pending' : 'viewer'),
    choice: choiceFromGrants((p?.rows || []).filter(r => r.org_id == null).length || !(p?.rows || []).length ? (p?.rows || []).filter(r => r.org_id == null) : [{ council_id: '__none__' }], councilIds),
    orgChoice: orgChoiceFromGrants(p?.rows || [], orgIds),
    allCouncils: p && p.role !== 'pending' ? allOf(p) : false,   /* v6.62: المفعَّل حديثاً يُحصر صراحة */
    views: p?.views ?? null, send: true,
    finance: !!p?.finance   /* v6.70 */
  });

  /* ─── الرسم ─── */
  function statusChip(p) {
    if (p.kind === 'invite') {
      const left = Math.ceil((Date.parse(p.invite.expires_at) - Date.now()) / 86400000);
      return `<span class="acc-chip acc-chip-invite">دعوة معلّقة${left > 0 ? ` · تنتهي بعد ${left} يوم` : ' · منتهية'}</span>`;
    }
    if (p.role === 'pending') return '<span class="acc-chip acc-chip-pending">بانتظار التفعيل</span>';
    if (!p.user.last_sign_in_at) return '<span class="acc-chip">لم يدخل بعد</span>';
    return `<span class="acc-chip acc-chip-ok">آخر دخول ${esc(timeAgo(p.user.last_sign_in_at))}</span>`;
  }

  function personRow(p) {
    const open = st.editing === p.key;
    return `<li class="acc-person${open ? ' is-open' : ''}" data-key="${attr(p.key)}">
      <button class="acc-p-head" data-edit="${attr(p.key)}" aria-expanded="${open}">
        <span class="acc-avatar" aria-hidden="true">${esc((p.email || '?').slice(0, 1).toUpperCase())}</span>
        <span class="acc-p-main">
          <span class="acc-email" dir="ltr">${esc(p.email)}</span>
          <span class="acc-summary">${esc(accessSummary({ role: p.role, rows: p.rows, views: p.views, allCouncils: allOf(p), finance: p.finance }, councils, orgs))}</span>
        </span>
        ${statusChip(p)}
      </button>
      ${open ? editorHtml(p) : ''}
    </li>`;
  }

  /* v6.74: مدير المشروع (PM) على أعمال بعينها — يُحفظ فوراً (إضافة وسحب)، والفرض في القاعدة */
  const allWorks = () => ['products', 'initiatives', 'projects'].flatMap(tb => (store.full?.[tb] || [])
    .filter(r => store.life.isLive(tb, r)).map(r => ({ id: String(r.id), name: r.name || String(r.id) })))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  function pmHtml(uid) {
    const mine = store.itemMembers.filter(r => r.user_id === String(uid) && r.role === 'pm').map(r => r.item_id);
    const works = allWorks();
    const nameOf = (id) => works.find(w => w.id === id)?.name || id;
    return `<fieldset class="acc-fs acc-pm" data-pm-user="${attr(uid)}">
      <legend>مدير المشروع (PM) <span class="acc-legend-hint">يعدّل هذه الأعمال وحدها ولو كان دوره «مساهم»</span></legend>
      ${mine.length ? `<ul>${mine.map(id => `<li><span class="acc-chip">${esc(nameOf(id))}
        <button type="button" class="btn-icon sm" data-pm-del="${attr(id)}" aria-label="سحب إدارة ${attr(nameOf(id))}">✕</button></span></li>`).join('')}</ul>`
        : '<p class="acc-legend-hint">لا يدير عملاً بعد.</p>'}
      <div class="acc-pm-add">
        <select data-pm-pick aria-label="اختر عملاً"><option value="">اختر عملاً…</option>
          ${works.filter(w => !mine.includes(w.id)).map(w => `<option value="${attr(w.id)}">${esc(nm(w.name))}</option>`).join('')}</select>
        <button type="button" class="btn sm" data-pm-add>＋ منح إدارة العمل</button>
      </div>
    </fieldset>`;
  }
  async function pmAct(uid, itemId, role, email) {
    try {
      await store.setItemMember(itemId, uid, role);
      const nm = allWorks().find(w => w.id === String(itemId))?.name || itemId;
      await store.logAudit({ action: 'access_change', entity_type: 'user', entity_id: uid,
        summary_ar: role ? `منح ${email} إدارة «${nm}» (PM)` : `سحب إدارة «${nm}» من ${email}` });
      toastSuccess(role ? 'مُنح إدارة العمل' : 'سُحبت إدارة العمل');
    } catch (e) { toastError('تعذّر الحفظ: ' + e.message); }
    draw();
  }

  function editorHtml(p) {
    const d = st.draft;
    const isInvite = !p || p.kind === 'invite';
    const isNew = !p;
    const isOwnerRow = p?.role === 'owner';
    const self = p?.user?.user_id === auth.user?.id;
    const roles = isInvite ? GRANTABLE : ['owner', ...GRANTABLE, 'pending'];
    const roleLocked = self;   /* لا يغيّر المالك دوره بنفسه كي لا يفقد الإدارة */

    const councilRows = councils.length > 1 && d.role !== 'owner' && d.role !== 'pending' ? `
      <fieldset class="acc-fs">
        <legend>المجالس <span class="acc-legend-hint">الدور داخل المجلس لا يتجاوز الدور العام</span></legend>
        <label class="acc-check"><input type="checkbox" data-allcouncils ${d.allCouncils ? 'checked' : ''}> كل المجالس</label>
        ${d.allCouncils ? `<p class="acc-legend-hint acc-warn" role="note">تنبيه: «كل المجالس» يمنحه كل المجالس الحالية
          وأي مجلس يُضاف لاحقاً بدوره العام. ألغِ التحديد لتحصره بمجالس بعينها.</p>` : ''}
        ${d.allCouncils || !orgs.length ? '' : `<div class="acc-councils acc-orgs" aria-label="الكيانات">
          ${orgs.map(o => {
            const v = d.orgChoice[o.id] || 'none';
            return `<label class="acc-council acc-org">
              <span class="acc-c-name">${icon('org')} الكيان ${esc(nm(o.name_ar))} <small>(كل مجالسه)</small></span>
              <select data-org="${attr(o.id)}" aria-label="الدور في الكيان ${attr(o.name_ar)}">
                <option value="none"${v === 'none' ? ' selected' : ''}>لا منحة على مستوى الكيان</option>
                <option value="inherit"${v === 'inherit' ? ' selected' : ''}>بالدور العام (${esc(ROLE_INFO[d.role]?.label || '')})</option>
                ${GRANTABLE.filter(r => RANK[r] < RANK[d.role]).map(r =>
                  `<option value="${r}"${v === r ? ' selected' : ''}>${esc(ROLE_INFO[r].label)} فقط</option>`).join('')}
              </select>
            </label>`;
          }).join('')}
        </div>`}
        ${d.allCouncils ? '' : `<div class="acc-councils">
          ${councils.map(c => {
            const v = d.choice[c.id] || 'inherit';
            const viaOrg = c.org_id != null && (d.orgChoice[c.org_id] || 'none') !== 'none';
            if (viaOrg) return `<label class="acc-council is-via-org"><span class="acc-c-name">${esc(c.icon || '🏛')} ${esc(nm(c.name_ar))}</span>
              <select disabled aria-label="الدور في ${attr(nm(c.name_ar))}"><option>عبر منحة الكيان</option></select></label>`;
            return `<label class="acc-council">
              <span class="acc-c-name">${esc(c.icon || '🏛')} ${esc(nm(c.name_ar))}</span>
              <select data-council="${attr(c.id)}" aria-label="الدور في ${attr(nm(c.name_ar))}">
                <option value="inherit"${v === 'inherit' ? ' selected' : ''}>بالدور العام (${esc(ROLE_INFO[d.role]?.label || '')})</option>
                ${GRANTABLE.filter(r => RANK[r] < RANK[d.role]).map(r =>
                  `<option value="${r}"${v === r ? ' selected' : ''}>${esc(ROLE_INFO[r].label)} فقط</option>`).join('')}
                <option value="none"${v === 'none' ? ' selected' : ''}>بلا وصول</option>
              </select>
            </label>`;
          }).join('')}
        </div>`}
      </fieldset>` : '';

    const allPages = d.views === null;
    const pages = d.role !== 'owner' && d.role !== 'pending' ? `
      <fieldset class="acc-fs">
        <legend>الصفحات</legend>
        <label class="acc-check"><input type="checkbox" data-allpages ${allPages ? 'checked' : ''}> كل الصفحات</label>
        ${allPages ? '' : `<div class="acc-pages">${PAGES.map(pg => `
          <label class="acc-check"><input type="checkbox" data-page="${pg.key}" ${d.views.includes(pg.key) ? 'checked' : ''}> ${esc(pg.label)}</label>`).join('')}
          <span class="acc-legend-hint">«اليوم» والمدار ومهامي والمجالس متاحة لكل حساب نشط</span></div>`}
      </fieldset>
      <fieldset class="acc-fs">
        <legend>${esc(FINANCE.label)}</legend>
        <label class="acc-check"><input type="checkbox" data-finance ${d.finance ? 'checked' : ''}> ${esc(FINANCE.label)} (Finance)</label>
        <span class="acc-legend-hint">${esc(FINANCE.hint)}؛ وغيره يرى النسب فقط</span>
      </fieldset>
      ${p?.kind === 'user' && p.role !== 'pending' && typeof store.setItemMember === 'function' ? pmHtml(p.user.user_id) : ''}` : '';

    const preview = accessSummary({ role: d.role, rows: grantsFromChoice(d.choice, councilIds, d.role, grantOpts(d)),
      views: d.views, allCouncils: d.allCouncils, finance: d.finance && d.role !== 'owner' }, councils, orgs);

    return `<div class="acc-editor">
      ${isNew ? `<div class="field"><label for="acc-email">البريد الإلكتروني</label>
        <input type="email" id="acc-email" dir="ltr" placeholder="name@example.com" value="${attr(d.email)}" autocomplete="off"></div>` : ''}
      <fieldset class="acc-fs">
        <legend>الدور العام</legend>
        ${isOwnerRow && !self ? '<p class="acc-legend-hint">تغيير دور مالك آخر يتم من هنا بحذر: سيفقد إدارة الصلاحيات.</p>' : ''}
        <div class="acc-roles" role="radiogroup">
          ${roles.map(r => `<label class="acc-role${d.role === r ? ' on' : ''}${roleLocked && r !== d.role ? ' off' : ''}">
            <input type="radio" name="acc-role" value="${r}" ${d.role === r ? 'checked' : ''} ${roleLocked && r !== d.role ? 'disabled' : ''}>
            <b>${esc(ROLE_INFO[r].label)}</b><span>${esc(ROLE_INFO[r].hint)}</span></label>`).join('')}
        </div>
        ${roleLocked ? '<p class="acc-legend-hint">لا يمكنك تغيير دورك بنفسك.</p>' : ''}
      </fieldset>
      ${councilRows}
      ${pages}
      <p class="acc-preview" role="status"><span>الخلاصة:</span> ${esc(preview)}</p>
      ${isInvite ? `<label class="acc-check acc-send"><input type="checkbox" data-send ${d.send ? 'checked' : ''}>
        ${isNew ? 'أرسل له رابط الدخول الآن' : 'أعد إرسال رابط الدخول'}</label>` : ''}
      <div class="acc-actions">
        ${p?.kind === 'invite' ? '<button class="btn ghost acc-danger" data-revoke data-needs-online="access">إلغاء الدعوة</button>' : ''}
        <span class="acc-spacer"></span>
        <button class="btn" data-cancel>إلغاء</button>
        <button class="btn primary" data-save data-needs-online="access" ${st.busy ? 'disabled' : ''}>${isNew ? 'حفظ وإرسال الدعوة' : 'حفظ'}</button>
      </div>
    </div>`;
  }

  function draw() {
    const list = people().filter(p => !st.q || p.email.toLowerCase().includes(st.q));
    const counts = { users: st.users.filter(u => u.role !== 'pending').length, pending: st.users.filter(u => u.role === 'pending').length, invites: st.invites.length };
    body.innerHTML = `
      ${st.invitesOn ? '' : `<div class="acc-setup">لتفعيل أدوار المجالس والدعوات طبّق
        <code>supabase/migrations/v6_18_permissions.sql</code> مرة واحدة. الإدارة الحالية تعمل كما هي حتى ذلك.</div>`}
      <div class="acc-top">
        <input type="search" class="acc-search" placeholder="ابحث بالبريد" value="${attr(st.q)}" aria-label="بحث">
        ${st.invitesOn ? `<button class="btn primary" data-new data-needs-online="access" ${st.editing === 'new' ? 'disabled' : ''}>＋ دعوة بالبريد</button>` : ''}
      </div>
      <p class="acc-stats">${counts.users} نشط · ${counts.pending} بانتظار التفعيل · ${counts.invites} دعوة معلّقة</p>
      ${st.editing === 'new' ? `<div class="acc-person is-open acc-new"><div class="acc-new-h">دعوة جديدة</div>${editorHtml(null)}</div>` : ''}
      <ul class="acc-list">${list.map(personRow).join('') || '<li class="acc-none">لا نتائج</li>'}</ul>`;
    wire();
  }

  function wire() {
    body.querySelector('.acc-search')?.addEventListener('input', (e) => {
      st.q = e.target.value.trim().toLowerCase();
      const pos = e.target.selectionStart;
      draw();
      const s = body.querySelector('.acc-search'); s.focus(); s.setSelectionRange(pos, pos);
    });
    body.querySelector('[data-new]')?.addEventListener('click', () => {
      st.editing = 'new'; st.draft = draftOf(null); draw();
      body.querySelector('#acc-email')?.focus();
    });
    body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.edit;
      if (st.editing === key) { st.editing = null; draw(); return; }
      const p = people().find(x => x.key === key);
      st.editing = key; st.draft = draftOf(p); draw();
    }));
    const ed = body.querySelector('.acc-editor');
    if (!ed) return;
    ed.querySelector('#acc-email')?.addEventListener('input', (e) => { st.draft.email = e.target.value; });
    ed.querySelectorAll('input[name="acc-role"]').forEach(r => r.addEventListener('change', () => {
      st.draft.role = r.value;
      /* الأدوار الأعلى من الجديد تعود «بالدور العام» */
      for (const id of councilIds) {
        const v = st.draft.choice[id];
        if (GRANTABLE.includes(v) && RANK[v] >= RANK[r.value]) st.draft.choice[id] = 'inherit';
      }
      for (const id of orgIds) {
        const v = st.draft.orgChoice[id];
        if (GRANTABLE.includes(v) && RANK[v] >= RANK[r.value]) st.draft.orgChoice[id] = 'inherit';
      }
      draw();
    }));
    ed.querySelectorAll('[data-council]').forEach(s => s.addEventListener('change', () => {
      st.draft.choice[s.dataset.council] = s.value; draw();
    }));
    ed.querySelectorAll('[data-org]').forEach(s => s.addEventListener('change', () => {
      st.draft.orgChoice[s.dataset.org] = s.value; draw();
    }));
    ed.querySelector('[data-allcouncils]')?.addEventListener('change', (e) => {
      st.draft.allCouncils = e.target.checked; draw();
    });
    ed.querySelector('[data-allpages]')?.addEventListener('change', (e) => {
      st.draft.views = e.target.checked ? null : PAGES.map(p => p.key); draw();
    });
    ed.querySelectorAll('[data-page]').forEach(c => c.addEventListener('change', () => {
      st.draft.views = [...ed.querySelectorAll('[data-page]:checked')].map(x => x.dataset.page); draw();
    }));
    const pmBox = ed.querySelector('[data-pm-user]');
    if (pmBox) {
      const uid = pmBox.dataset.pmUser;
      const email = st.users.find(u => String(u.user_id) === uid)?.email || '';
      pmBox.querySelector('[data-pm-add]')?.addEventListener('click', () => {
        const v = pmBox.querySelector('[data-pm-pick]').value;
        if (v) pmAct(uid, v, 'pm', email);
      });
      pmBox.querySelectorAll('[data-pm-del]').forEach(b => b.addEventListener('click', () => pmAct(uid, b.dataset.pmDel, null, email)));
    }
    ed.querySelector('[data-finance]')?.addEventListener('change', (e) => { st.draft.finance = e.target.checked; draw(); });
    ed.querySelector('[data-send]')?.addEventListener('change', (e) => { st.draft.send = e.target.checked; });
    ed.querySelector('[data-cancel]').addEventListener('click', () => { st.editing = null; draw(); });
    ed.querySelector('[data-revoke]')?.addEventListener('click', revoke);
    ed.querySelector('[data-save]').addEventListener('click', save);
  }

  /* ─── الحفظ ─── */
  async function save() {
    const d = st.draft;
    const p = st.editing === 'new' ? null : people().find(x => x.key === st.editing);
    /* v6.62: مصفوفة فارغة = «كل المجالس» صراحة (الخادم يضبط all_councils)، وإلا صفوف صريحة */
    const grants = (d.role === 'owner' || d.role === 'pending') ? []
      : grantsFromChoice(d.choice, councilIds, d.role, { ...grantOpts(d), allCouncils: councils.length <= 1 || d.allCouncils });
    const views = d.role === 'owner' ? null : d.views;
    if (councils.length > 1 && grants.length === 0 && !d.allCouncils
        && d.role !== 'owner' && d.role !== 'pending') {
      toastWarn('اختر مجلساً واحداً على الأقل، أو اجعل الدور «بانتظار التفعيل»'); return;
    }
    st.busy = true; draw();
    try {
      if (!p || p.kind === 'invite') {
        const email = (p ? p.email : d.email).trim().toLowerCase();
        if (!validEmail(email)) { toastWarn('أدخل بريداً صحيحاً'); return; }
        if (!GRANTABLE.includes(d.role)) { toastWarn('الدعوة تمنح دور محرر أو مقترِح أو مشاهد'); return; }
        if (!p && st.users.some(u => (u.email || '').toLowerCase() === email && u.role === 'owner')) {
          toastWarn('هذا البريد لمالك قائم'); return;
        }
        const res = await adapter.saveInvite({ email, role: d.role, views, grants });
        /* v6.70: «المالية» بنداء ثانٍ (wb_invite_save كما هو) */
        if (adapter.setInviteFinance && (d.finance || p?.finance)) await adapter.setInviteFinance(email, !!d.finance);
        if (res === 'applied' && adapter.setUserFinance) {
          const ex = st.users.find(x => (x.email || '').toLowerCase() === email);
          if (ex && !!ex.can_finance !== !!d.finance) await adapter.setUserFinance(ex.user_id, !!d.finance);
        }
        await store.logAudit({ action: 'invite', entity_type: 'user', entity_id: email,
          summary_ar: `دعوة ${email}: ${accessSummary({ role: d.role, rows: grants, views, finance: d.finance }, councils, orgs)}` });
        if (res === 'applied') {
          toastSuccess('للبريد حساب قائم: طُبّقت الصلاحيات عليه مباشرة');
        } else if (d.send) {
          try {
            /* v6.62: الدور المختار يصل إلى دالة الخادم invite */
            const r = await auth.inviteMember(email, d.role);
            if (r?.existing) {
              toastSuccess(r.emailed === false
                ? 'للبريد حساب قائم؛ حُفظت الصلاحيات ولم يُرسل بريد. يدخل برابط الدخول العادي'
                : `للبريد حساب قائم؛ أُرسل إليه رابط دخول عادي (${email})`);
            } else {
              toastSuccess(`أُرسلت الدعوة إلى ${email}`);
            }
          } catch (e) {
            toastWarn(`حُفظت الدعوة، ولم يُرسل البريد: ${e.message}. ستُطبَّق حين ينشئ حسابه بهذا البريد.`);
          }
        } else {
          toastSuccess('حُفظت الدعوة. تُطبَّق حين ينشئ حسابه بهذا البريد');
        }
      } else {
        const u = p.user;
        const changes = [];
        if (d.role !== u.role) {
          await adapter.setUserRole(u.user_id, d.role);
          changes.push(`الدور ${ROLE_INFO[u.role]?.label} ← ${ROLE_INFO[d.role]?.label}`);
        }
        const sameViews = JSON.stringify(views ?? null) === JSON.stringify(u.allowed_views ?? null);
        if (!sameViews && d.role !== 'owner') {
          await adapter.setUserViews(u.user_id, views);
          changes.push('الصفحات');
        }
        const norm = (rs) => JSON.stringify(rs.map(r => [keyOfRow(r), r.role ?? null]).sort((a, b) => a[0].localeCompare(b[0])));
        const before = norm(rowsOf(u.user_id));
        const after = norm(grants);
        /* v6.62: التفعيل من «بانتظار التفعيل» يكتب نطاق المجالس صراحة دائماً (الخادم مغلق افتراضياً) */
        const activated = u.role === 'pending' && d.role !== 'pending' && d.role !== 'owner';
        if (((before !== after || d.allCouncils !== allOf(p)) && councils.length > 1) || activated) {
          if (adapter.permissionsV2 !== false && adapter.setUserCouncilRoles) await adapter.setUserCouncilRoles(u.user_id, grants);
          else await adapter.setUserCouncils(u.user_id, grants.filter(g => g.council_id != null).map(g => g.council_id));
          changes.push('المجالس');
        }
        if (d.role !== 'owner' && d.role !== 'pending' && !!d.finance !== !!u.can_finance && adapter.setUserFinance) {
          await adapter.setUserFinance(u.user_id, !!d.finance);   /* v6.70 */
          changes.push(d.finance ? 'منح المالية' : 'سحب المالية');
        }
        if (!changes.length) { toastSuccess('لا تغييرات'); st.editing = null; return; }
        await store.logAudit({ action: 'access_change', entity_type: 'user', entity_id: u.user_id,
          summary_ar: `صلاحيات ${u.email}: ${changes.join('، ')} · ${accessSummary({ role: d.role, rows: grants, views, finance: d.finance }, councils, orgs)}` });
        toastSuccess('حُفظت الصلاحيات. تسري عند تحديث صفحته');
      }
      st.editing = null;
      await load();
    } catch (e) {
      toastError('تعذّر الحفظ: ' + e.message);
    } finally {
      st.busy = false; draw();
    }
  }

  async function revoke() {
    const p = people().find(x => x.key === st.editing);
    if (!p || p.kind !== 'invite') return;
    try {
      await adapter.revokeInvite(p.email);
      await store.logAudit({ action: 'invite_revoke', entity_type: 'user', entity_id: p.email, summary_ar: `إلغاء دعوة ${p.email}` });
      toastSuccess('أُلغيت الدعوة');
      st.editing = null; await load(); draw();
    } catch (e) { toastError('تعذّر الإلغاء: ' + e.message); }
  }

  draw();
  open(m);
}

/* ─── الإطار ─── */
function mount() {
  let m = document.getElementById(ID + '-modal');
  if (m) return m;
  const bd = document.createElement('div');
  bd.className = 'backdrop'; bd.id = ID + '-backdrop';
  bd.addEventListener('click', () => close());
  document.body.appendChild(bd);
  m = document.createElement('div');
  m.className = 'modal acc-modal'; m.id = ID + '-modal';
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'acc-title');
  m.innerHTML = `
    <div class="modal-head"><div><h3 id="acc-title">👥 الصلاحيات</h3>
      <p class="acc-sub">لكل شخص دور عام، ودور داخل كل كيان أو مجلس، وصفحات محددة. الخادم يفرضها، لا الواجهة وحدها.</p></div>
      <button class="btn ghost" data-close aria-label="إغلاق">✕</button></div>
    <div class="modal-body acc-body"></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-close]').addEventListener('click', () => close());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.dataset.open === 'true') close(); });
  return m;
}
function open(m) {
  m.dataset.open = 'true';
  document.getElementById(ID + '-backdrop').dataset.open = 'true';
}
function close() {
  const m = document.getElementById(ID + '-modal');
  if (m) m.dataset.open = 'false';
  const bd = document.getElementById(ID + '-backdrop');
  if (bd) bd.dataset.open = 'false';
}
