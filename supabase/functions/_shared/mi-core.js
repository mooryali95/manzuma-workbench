/* ═══════════════════════════════════════════════════════════════
   mi-core.js · منطق دالتي mi-proxy و mi-webhook (اجتماعات MI) — يُختبر في node (tests/mi-core.test.mjs)
   - mi-proxy: للمالك وحده (wb_current_role() = 'owner' بمفتاح المستدعي)، ويمرّر إلى MI بالمفتاح MI_SITE_KEY
     (سرّ الدالة، لا يصل إلى المتصفح). ويكتب wb_mi_meetings بمفتاح الخدمة.
       { op: 'sync' }                              سحب القائمة (منذ آخر اجتماع) وإدراج الجديد، وإعادة ack المعلّق
       { op: 'detail', id }                        تفاصيل اجتماع (للقارئ قبل الاستيراد)
       { op: 'import', id, entity_key, council_id?, portfolio_id?, item_id? }   حفظ كامل + ack imported
       { op: 'state', id, state: 'new'|'ignored' }  تجاهل أو إرجاع (وتراجع الاستيراد) + ack
       { op: 'audio', id }                          رابط صوت مؤقت (ساعة)
       { op: 'entities', list }                     PUT /api/v1/entities
       { op: 'check' }                              هل المفتاح موضوع
   - mi-webhook: POST { id, event: 'meeting.ready' } بتوقيع X-MI-Signature = HMAC-SHA256(body, MI_SITE_KEY) بالسداسي.
   العقد: docs/MI_MEETINGS.md (البند 3 من التصور، لا يُعدَّل من هنا).
   ═══════════════════════════════════════════════════════════════ */

export const DEFAULT_MI_URL = 'https://meeting-bot-api.omarabdelhaamid.workers.dev';
export const OPS = ['sync', 'detail', 'import', 'state', 'audio', 'entities', 'check'];
export const STATES = ['new', 'imported', 'ignored'];
export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const LIGHT = ['title', 'started_at', 'duration_min', 'provider', 'source', 'has_summary', 'tag', 'suggested_entity', 'summary_preview'];
/* عنصر القائمة ← صف «جديد» (الحقول المختصرة فقط) */
export function rowFromItem(it = {}) {
  const r = { id: String(it.id) };
  for (const k of LIGHT) if (it[k] !== undefined) r[k] = it[k];
  r.title = String(it.title || '');
  r.has_summary = !!it.has_summary;
  r.state = STATES.includes(it.state) ? it.state : 'new';
  return r;
}
/* التفاصيل ← حقول المستورد */
/* الاسم قد يأتي نصاً أو كائناً فيه اسم؛ والفارغ يسقط (العقد مع MI كما هو) */
const personText = (v) => { const t = String((v && typeof v === 'object' ? v.name ?? v.full_name ?? v.display_name : v) ?? '').trim(); return t === '[object Object]' ? '' : t; };
export function fullFromDetail(d = {}) {
  const arr = (v) => Array.isArray(v) ? v : [];
  return { ...rowFromItem(d), summary: String(d.summary || ''), transcript: String(d.transcript || ''),
    decisions: arr(d.decisions).map(x => ({ text: String(x?.text || '') })).filter(x => x.text),
    actions: arr(d.actions).map(x => ({ text: String(x?.text || ''), owner: personText(x?.owner) || null, due: /^\d{4}-\d{2}-\d{2}$/.test(x?.due || '') ? x.due : null })).filter(x => x.text),
    participants: arr(d.participants).map(personText).filter(Boolean) };
}

export async function hmacHex(key, body) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

class MiError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

export function makeMiClient({ env = () => '', fetch: doFetch = globalThis.fetch } = {}) {
  const base = () => (env('MI_BASE_URL') || DEFAULT_MI_URL).replace(/\/+$/, '');
  const key = () => env('MI_SITE_KEY');
  async function call(method, path, body) {
    if (!key()) throw new MiError('مفتاح MI غير موضوع بعد (MI_SITE_KEY في أسرار Supabase)', 503);
    let res;
    try {
      res = await doFetch(base() + path, { method, headers: { Authorization: `Bearer ${key()}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch { throw new MiError('تعذّر الوصول إلى MI'); }
    const out = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) throw new MiError('MI رفض المفتاح', 502);
    if (res.status === 404) throw new MiError((out && out.error === 'no audio') ? 'لا تسجيل صوتي' : 'الاجتماع غير موجود في MI', 404);
    if (res.status === 400) throw new MiError((out && out.error) || 'رفض MI المدخلات (تأكد من إرسال الكيانات)', 400);
    if (!res.ok) throw new MiError((out && out.error) || `خطأ من MI (${res.status})`);
    return out;
  }
  const enc = encodeURIComponent;
  return {
    list: ({ since, cursor, limit = 50 } = {}) => call('GET', `/api/v1/meetings?limit=${limit}${since ? `&since=${enc(since)}` : ''}${cursor ? `&cursor=${enc(cursor)}` : ''}`),
    detail: (id) => call('GET', `/api/v1/meetings/${enc(id)}`),
    audio: (id) => call('GET', `/api/v1/meetings/${enc(id)}/audio`),
    ack: (id, state, entity) => call('POST', `/api/v1/meetings/${enc(id)}/ack`, { state, ...(entity ? { entity } : {}) }),
    entities: (list) => call('PUT', '/api/v1/entities', list),
    hasKey: () => !!key()
  };
}

/* القائمة قد ترد مصفوفة أو { items|meetings, next_cursor|cursor } */
const listOf = (out) => Array.isArray(out) ? { items: out, next: null }
  : { items: out?.items || out?.meetings || out?.data || [], next: out?.next_cursor || out?.cursor || null };

export function makeMiProxy({ db, env = () => '', fetch: doFetch = globalThis.fetch, userAuth = async () => ({}), now = () => Date.now() } = {}) {
  const mi = makeMiClient({ env, fetch: doFetch });
  const T = () => db.from('wb_mi_meetings');
  const stamp = () => new Date(now()).toISOString();
  async function rows() {
    const { data, error } = await T().select('*').is('deleted_at', null).order('started_at', { ascending: false });
    if (error) throw new MiError(error.message, 500);
    return data || [];
  }
  async function ack(id, state, entity) {
    try { await mi.ack(id, state, entity); await T().update({ ack_pending: null }).eq('id', id); return true; }
    catch { await T().update({ ack_pending: state }).eq('id', id); return false; }
  }
  async function sync() {
    const have = await rows();
    const known = new Map(have.map(r => [String(r.id), r]));
    const since = have.length ? have.map(r => r.started_at).filter(Boolean).sort().at(-1) : null;
    let cursor = null, pages = 0, added = 0;
    do {
      const { items, next } = listOf(await mi.list({ since, cursor }));
      for (const it of items) {
        const r = rowFromItem(it);
        const cur = known.get(r.id);
        if (!cur) { const { error } = await T().insert({ ...r, state: 'new' }); if (!error) added++; known.set(r.id, r); }
        else if (cur.state === 'new') {
          const light = Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'state' && k !== 'id'));
          await T().update({ ...light, updated_at: stamp() }).eq('id', r.id);
        }
      }
      cursor = next; pages++;
    } while (cursor && pages < 5);
    for (const r of have.filter(x => x.ack_pending)) await ack(r.id, r.ack_pending, r.entity_key);
    return { ok: true, added, rows: await rows() };
  }
  async function handleOp(body, who) {
    const op = body?.op;
    if (!OPS.includes(op)) return json({ ok: false, error: 'عملية غير معروفة' }, 400);
    if (op === 'check') return json({ ok: true, hasKey: mi.hasKey() });
    if (op === 'sync') return json(await sync());
    const id = String(body.id || '');
    if (op === 'entities') { await mi.entities(Array.isArray(body.list) ? body.list : []); return json({ ok: true }); }
    if (!id) return json({ ok: false, error: 'المعرّف مطلوب' }, 400);
    if (op === 'detail') return json({ ok: true, detail: fullFromDetail(await mi.detail(id)) });
    if (op === 'audio') {
      let out = null;
      try { out = await mi.audio(id); } catch (e) { if (e?.status === 404) return json({ ok: true, url: null }); throw e; } return json({ ok: true, url: out?.url || out?.audio_url || null, expires_at: out?.expires_at || null }); }
    if (op === 'import') {
      const entity = String(body.entity_key || '');
      if (!entity) return json({ ok: false, error: 'اختر الجهة' }, 400);
      const full = fullFromDetail(await mi.detail(id));
      const row = { ...full, state: 'imported', entity_key: entity, council_id: body.council_id || null, portfolio_id: body.portfolio_id || null,
        item_id: body.item_id || null, imported_by: who?.email || null, imported_at: stamp(), ignored_at: null, deleted_at: null, updated_at: stamp() };
      const { data, error } = await T().upsert(row, { onConflict: 'id' }).select('*').maybeSingle();
      if (error) throw new MiError(error.message, 500);
      const acked = await ack(id, 'imported', entity);
      return json({ ok: true, row: data || row, acked });
    }
    if (op === 'state') {
      const st = body.state;
      if (!['new', 'ignored'].includes(st)) return json({ ok: false, error: 'حالة غير صالحة' }, 400);
      const patch = st === 'ignored' ? { state: 'ignored', ignored_at: stamp() }
        : { state: 'new', ignored_at: null, imported_at: null, imported_by: null, entity_key: null, council_id: null, portfolio_id: null, item_id: null };   /* applied يبقى: لا يُعرض المعتمد مرة ثانية */
      const { data: cur } = await T().select('id,state').eq('id', id).maybeSingle();
      if (!cur) return json({ ok: false, error: 'الاجتماع غير موجود' }, 404);
      if (st === 'ignored' && cur.state !== 'new') return json({ ok: false, error: 'يُتجاهَل الجديد فقط؛ أرجِع المستورد أولاً' }, 409);
      const { data, error } = await T().update({ ...patch, updated_at: stamp() }).eq('id', id).select('*').maybeSingle();
      if (error) throw new MiError(error.message, 500);
      const acked = await ack(id, st);
      return json({ ok: true, row: data, acked });
    }
    return json({ ok: false, error: 'عملية غير معروفة' }, 400);
  }
  async function handle(req) {
    if (req.method === 'OPTIONS') return json({ ok: true });   /* الفحص المسبق للمتصفح (CORS preflight) */
    if (req.method !== 'POST') return json({ ok: false, error: 'POST فقط' }, 405);
    const auth = req.headers.get('authorization') || '';
    const who = auth ? await userAuth(auth) : {};
    if (!who?.user || who.role !== 'owner') return json({ ok: false, error: 'اجتماعات MI للمالك وحده' }, 403);
    let body = null;
    try { body = await req.json(); } catch { return json({ ok: false, error: 'طلب غير صالح' }, 400); }
    try { return await handleOp(body, who.user); }
    catch (e) { return json({ ok: false, error: e?.message || 'خطأ' }, e?.status || 502); }
  }
  return { handle, sync, handleOp };
}

export function makeMiWebhook({ db, env = () => '', fetch: doFetch = globalThis.fetch } = {}) {
  const mi = makeMiClient({ env, fetch: doFetch });
  async function handle(req) {
    if (req.method !== 'POST') return json({ ok: false, error: 'POST فقط' }, 405);
    const key = env('MI_SITE_KEY');
    if (!key) return json({ ok: false, error: 'not configured' }, 503);
    const raw = await req.text();
    const sig = String(req.headers.get('x-mi-signature') || '').replace(/^sha256=/, '').toLowerCase();
    if (!safeEqual(sig, await hmacHex(key, raw))) return json({ ok: false, error: 'bad signature' }, 401);
    let body; try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'bad json' }, 400); }
    if (body?.event !== 'meeting.ready' || !body?.id) return json({ ok: true, ignored: true });
    const id = String(body.id);
    const { data: cur } = await db.from('wb_mi_meetings').select('id,state').eq('id', id).maybeSingle();
    if (cur && cur.state !== 'new') return json({ ok: true, exists: true });
    let item = { id };
    try { item = await mi.detail(id); } catch { if (cur) return json({ ok: true, exists: true }); /* يكفي المعرّف؛ المزامنة تكمل */ }
    if (cur) {   /* «جديد» وصل قبل اكتماله (بلا ملخص): تُحدَّث حقوله الخفيفة */
      const { id: _i, state: _s, ...light } = rowFromItem({ ...item, id });
      await db.from('wb_mi_meetings').update({ ...light, updated_at: new Date().toISOString() }).eq('id', id);
      return json({ ok: true, updated: true });
    }
    const { error } = await db.from('wb_mi_meetings').insert({ ...rowFromItem({ ...item, id }), state: 'new' });
    return error ? json({ ok: false, error: error.message }, 500) : json({ ok: true, added: true });
  }
  return { handle };
}
