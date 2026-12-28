/**
 * person-actions.js (v6_115): ربط حساب بفرد وفصله، وبيانات التواصل: للمالك وحده، وتحتاج الاتصال، ولكل فعل «تراجع».
 * القاعدة تمنع غيره. ولا يُكتب رقم ولا بريد في السجل ولا في طابور الجهاز.
 */
import { offerUndo } from './components/undo.js';
import { toastError, friendlyError } from './components/toast.js';

const run = async (store, kind, fn) => { store.markLocalWrite(); store.assertOnline(kind); const r = await fn(store.adapter); return r; };
const fail = (what, e) => { toastError(`${what}: ${friendlyError(e?.message || String(e))}`); return false; };
const reread = (store) => store.reload().catch(() => {});   /* ما يراه المستخدم يتغير مع الربط */

const link = async (store, rec, userId) => { await run(store, 'access', (a) => a.linkAccount(String(rec.id), String(userId))); await reread(store); };
const unlink = async (store, rec) => { await run(store, 'access', (a) => a.unlinkAccount(String(rec.id))); await reread(store); };
export async function linkPerson(store, rec, user, { after } = {}) {
  try {
    await link(store, rec, user.user_id);
    offerUndo(`رُبط حساب «${rec.name_ar}»`, () => unlink(store, rec), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر ربط الحساب', e); }
}
export async function unlinkPerson(store, rec, row, { after } = {}) {
  if (!row) return false;
  const user = row.user_id;
  try {
    await unlink(store, rec);
    offerUndo(`فُصل حساب «${rec.name_ar}»`, () => link(store, rec, user), after);
    after?.();
    return true;
  } catch (e) { return fail('تعذّر فصل الحساب', e); }
}
/* after(contact): القيم المحفوظة الآن، بعد الحفظ وبعد «تراجع» */
export async function saveContact(store, rec, before, { phone, email }, { after } = {}) {
  const next = { phone: String(phone || '').trim() || null, email: String(email || '').trim() || null }, was = { phone: before?.phone ?? null, email: before?.email ?? null };
  if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) { toastError('اكتب بريداً صحيحاً'); return false; }
  const save = (c) => run(store, 'contact', (a) => a.savePersonContact(String(rec.id), c));
  let now = next;
  try {
    await save(next);
    offerUndo('حُفظت بيانات التواصل', async () => { await save(was); now = was; }, () => after?.(now));
    after?.(now);
    return true;
  } catch (e) { return fail('تعذّر الحفظ', e); }
}
