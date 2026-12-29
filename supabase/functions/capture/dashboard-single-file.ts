// ═══════════════════════════════════════════════════════════════
// نسخة ملف واحد من دالة capture — للصق في محرر Supabase مباشرة
// (Edge Functions ← Deploy a new function ← Via Editor، الاسم: capture)
// مولَّدة من supabase/functions/capture/index.ts + js/tasks-match.js
// لا تعدّلها يدوياً؛ أعد توليدها عند تغيّر المصدر.
// ═══════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════════
// capture (v6.10) · الالتقاط من اختصار سيري: نص أو صورة محضر
//
// POST /functions/v1/capture
//   { "token": "mi_…", "text": "مهمة لمجلس مهر: جدولة الاجتماع" }
//   { "token": "mi_…", "image": "<base64>", "media_type": "image/jpeg" }
// الرد: { ok, speech, tasks:[…] } — «speech» جملة يقرؤها سيري.
//
// المفتاح شخصي: يُطابَق تجزيؤه في wb_capture_tokens ويُكتب باسم صاحبه فقط.
// النص يُطابَق بأسماء الهيكل (tasks-match.js المشترك مع التطبيق).
// الصورة تُقرأ بـ Claude وتُستخرج مهامها، وتصل كلها «جديدة» لتراجعها
// في موجز «منذ آخر زيارة» قبل اعتمادها.
//
// النشر:  supabase functions deploy capture --no-verify-jwt
// الأسرار: ANTHROPIC_API_KEY (للصورة فقط). SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY
//          متاحان تلقائياً داخل دوال Supabase.
// ═══════════════════════════════════════════════════════════════

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import Anthropic from "npm:@anthropic-ai/sdk";

// ─── المطابقة (من js/tasks-match.js) ───
/**
 * tasks-match.js  (v6.10)
 * مطابقة نص الالتقاط بأسماء الهيكل — دالة نقية بلا اعتماديات.
 * نسخة مطابقة حرفياً في supabase/functions/_shared/tasks-match.js
 * (يتحقق الاختبار من تطابق الملفين). أي تعديل هنا يُنسخ هناك.
 *
 * nodes: [{ id, level, name, aliases?:[], depth }]
 *   depth: عمق العقدة في السلسلة (الأعمق أدق)
 * القاعدة: أطول اسم مطابق يفوز؛ عند التساوي بين أكثر من عقدة
 * تُختار الأعمق ويُعلَّم الربط «غير مؤكد» مع البدائل.
 */

function normalizeAr(s) {
  return String(s || '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[–—-]/g, ' ').replace(/\s+/g, ' ')
    .trim().toLowerCase();
}

function matchText(text, nodes) {
  /* «للمكتب» = لـ + المكتب: يُفك لتطابق الأسماء المعرّفة */
  const t = ' ' + normalizeAr(text).replace(/(^| )لل/g, '$1ل ال') + ' ';
  let best = 0;
  let hits = [];
  for (const n of nodes) {
    for (const raw of [n.name, ...(n.aliases || [])]) {
      const k = normalizeAr(raw);
      if (k.length < 2 || !t.includes(k)) continue;
      if (k.length > best) { best = k.length; hits = [{ n, said: raw }]; }
      else if (k.length === best && !hits.some(h => h.n.id === n.id)) hits.push({ n, said: raw });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => (b.n.depth || 0) - (a.n.depth || 0));
  const top = hits[0];
  return {
    level: top.n.level,
    id: top.n.id,
    said: top.said,
    confidence: hits.length > 1 ? 'low' : 'high',
    alts: hits.length > 1 ? hits.map(h => ({ level: h.n.level, id: h.n.id })) : null
  };
}

/* يحذف بادئة «يا سيري / مهمة» واسم الجهة المذكورة من عنوان المهمة */
function cleanTitle(text, said) {
  let s = String(text || '').trim()
    .replace(/^(يا\s*)?سيري[،,\s]*/, '')
    .replace(/^مهم[هة][\s:：،,\-–]*/, '').trim();
  if (said) {
    const esc = said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lam = /^ال/.test(said) ? '|لل' + esc.slice(2) : '';   /* «للمكتب الأم» */
    s = s.replace(new RegExp('^(?:(?:ل|لـ|الى|إلى|في)?\\s*' + esc + lam + ')\\s*'), '');
  }
  s = s.replace(/^[\s:：،,\-–]+/, '').trim();
  return s || String(text || '').trim();
}

// ─── النطاق وحدّ الطلبات (من _shared/capture-scope.js) ───
/**
 * capture-scope.js  (v6.55)
 * منطق نقي لدالة الالتقاط بلا اعتماديات، ليُختبر في node ويُستورد في Deno.
 *  - itemCouncil: مجلس العنصر في الهيكل المسطّح: محفظة العنصر المباشرة
 *    (portfolio_override_id) أولاً، وإلا محفظة مفهومه، وإلا مجلس المفهوم.
 *  - scopeItems: العناصر المسموح ربطها بحسب مجالس المستخدم.
 *    v6.64: وتُسقط العنصر المؤرشف أو المحذوف، وما كان مفهومه أو محفظته أو مجلسه مؤرشفاً أو محذوفاً.
 *  - rateFromCounts / rateCheck: حدّ الطلبات لكل مفتاح (بالدقيقة وباليوم).
 */

const RATE = { perMinute: 20, perDay: 300 };

/* v6.64: حيّ = ليس مؤرشفاً بنفسه ولا محذوفاً (السجل بلا status قبل الترحيل = نشط) */
const liveRow = (r) => !!r && (r.status ?? 'active') !== 'archived' && !r.archived_at && !r.deleted_at;

/* مجلس العنصر أو null إن تعذّر تحديده */
function itemCouncil(item, conceptsById, pfCouncil) {
  if (item.portfolio_override_id) return pfCouncil.get(item.portfolio_override_id) ?? null;
  const k = item.parent_id ? conceptsById.get(item.parent_id) : null;
  if (!k) return null;
  return (k.portfolio_id ? pfCouncil.get(k.portfolio_id) : k.council_id) ?? null;
}

/*
 * items: [{ id, parent_id, portfolio_override_id }]
 * concepts: [{ id, council_id, portfolio_id }]  · portfolios: [{ id, council_id }]
 * okCouncil(cid): صلاحية المستخدم على المجلس (null = المكتب الأم كما في الدالة)
 * العنصر بلا مفهوم ولا محفظة يبقى مسموحاً كما كان قبل التسطيح.
 */
function scopeItems(items, concepts, portfolios, okCouncil, { councils = null } = {}) {
  /* v6.64: المجلس المؤرشف أو المحذوف يُسقط محافظه ومفاهيمه؛ المحفظة المؤرشفة تُسقط مفاهيمها وعناصرها */
  const deadCouncil = new Set((councils || []).filter((c) => !liveRow(c)).map((c) => c.id));
  const livePf = portfolios.filter((p) => liveRow(p) && !deadCouncil.has(p.council_id));
  const pfCouncil = new Map(livePf.map((p) => [p.id, p.council_id]));
  const deadPf = new Set(portfolios.filter((p) => !pfCouncil.has(p.id)).map((p) => p.id));
  const liveConcepts = concepts.filter((k) => liveRow(k) && !(k.portfolio_id ? deadPf.has(k.portfolio_id) : deadCouncil.has(k.council_id)));
  const conceptsById = new Map(liveConcepts.map((k) => [k.id, k]));
  const deadConcept = new Set(concepts.filter((k) => !conceptsById.has(k.id)).map((k) => k.id));
  return items.filter((i) => {
    if (!liveRow(i)) return false;
    if (i.parent_id && deadConcept.has(i.parent_id)) return false;
    if (i.portfolio_override_id && deadPf.has(i.portfolio_override_id)) return false;
    if (!i.portfolio_override_id && !i.parent_id) return true;
    if (i.portfolio_override_id ? !pfCouncil.has(i.portfolio_override_id) : !conceptsById.has(i.parent_id)) return false;
    return okCouncil(itemCouncil(i, conceptsById, pfCouncil));
  });
}

/*
 * stamps: أوقات إنشاء مهام الالتقاط للمستخدم خلال آخر ٢٤ ساعة.
 * صورة المحضر تُدرج صفوفها دفعة واحدة بوقت واحد، فالطلب = وقت فريد.
 * الرد: null إن سُمح، أو رسالة عربية لـ 429.
 */
/* v6.55: الحكم من عدّادين (طلبات آخر دقيقة وآخر ٢٤ ساعة، بما فيها الحالي) */
function rateFromCounts(minute, day, rate = RATE) {
  if (day > rate.perDay) return `بلغت حد الالتقاط اليومي (${rate.perDay} طلب)، حاول غداً`;
  if (minute > rate.perMinute) return "طلبات كثيرة في دقيقة واحدة، انتظر قليلاً ثم أعد المحاولة";
  return null;
}

/* احتياط قبل ترحيل v6_55_capture_log: العدّ من أوقات مهام الالتقاط */
function rateCheck(stamps, now = Date.now(), rate = RATE) {
  const reqs = [...new Set(stamps.map((s) => new Date(s).getTime()))];
  const day = reqs.filter((t) => now - t < 86_400_000).length;
  const minute = reqs.filter((t) => now - t < 60_000).length;
  if (day >= rate.perDay) return `بلغت حد الالتقاط اليومي (${rate.perDay} طلب)، حاول غداً`;
  if (minute >= rate.perMinute) return "طلبات كثيرة في دقيقة واحدة، انتظر قليلاً ثم أعد المحاولة";
  return null;
}

// ─── CORS المقيّد بالأصل (من _shared/cors.js، v6.57) ───
/* ═══════════════════════════════════════════════════════════════
   cors.js (v6.57) · CORS مقيّد بالأصل لكل الدوال بدل «*»
   - الأصل المسموح يُعاد كما هو في Access-Control-Allow-Origin، وغيره بلا ACAO.
   - الطلب بلا Origin (اختصارات iOS، المجدول، خادم لخادم) يُخدَم عادياً بلا ترويسة ACAO.
   نقيّ بلا شبكة: يُختبر في node (tests/cors.test.mjs).
   ═══════════════════════════════════════════════════════════════ */

const ALLOWED_ORIGINS = [
  'https://dash.manzoma.sa',
  'https://manzuma-workbench.pages.dev',
];
/* معاينات Cloudflare لكل فرع */
const PREVIEW_RE = /^https:\/\/[a-z0-9-]+\.manzuma-workbench\.pages\.dev$/;
/* التطوير المحلي على أي منفذ */
const LOCAL_RE = /^http:\/\/localhost(:\d{1,5})?$/;

function corsOriginAllowed(origin, extra = []) {
  const o = String(origin || '');
  if (!o) return false;
  return ALLOWED_ORIGINS.includes(o) || extra.includes(o) || PREVIEW_RE.test(o) || LOCAL_RE.test(o);
}

/* ترويسات CORS للطلب. allowHeaders/methods حسب الدالة، extraOrigins لأصول إضافية */
function corsFor(req, {
  allowHeaders = 'authorization, x-client-info, apikey, content-type',
  methods = 'POST, OPTIONS',
  extraOrigins = [],
} = {}) {
  const origin = req?.headers?.get?.('Origin') || '';
  const h = {
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': allowHeaders,
    'Access-Control-Allow-Methods': methods,
  };
  if (corsOriginAllowed(origin, extraOrigins)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

/* يغلّف المعالج: يضيف ترويسات CORS إلى كل ردّ دون المساس بمنطقه */
function withCors(handler, opts) {
  return async (req) => {
    const res = await handler(req);
    const extra = corsFor(req, opts);
    for (const [k, v] of Object.entries(extra)) res.headers.set(k, v);
    return res;
  };
}

/* v6.57: CORS مقيّد بالأصل (_shared/cors.js) يُضاف لكل ردّ عبر withCors؛ الطلب بلا Origin يُخدَم بلا ACAO */
const CORS_OPTS = { allowHeaders: "content-type" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

/* v6.62 (S-01): الأدوار التي يحق لها الالتقاط — مطابقة لـ CAPTURE_ROLES في _shared/roles.js
   (مكرّرة هنا لأن نسخة الملف الواحد لا تضمّ تلك الوحدة) */
const CAPTURE_ROLES = ["owner", "editor", "contributor"];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const RANK: Record<string, number> = { "منتج": 0, "مبادرة": 1, "مشروع": 2 };

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* تاريخ اليوم بتوقيت الرياض */
const todayRiyadh = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

type Node = { id: string; level: string; name: string; aliases: string[]; depth: number; label: string };

/* عقد المطابقة بكل المستويات، مع احترام صلاحيات المجالس للمستخدم */
async function loadNodes(db: ReturnType<typeof createClient>, userId: string): Promise<Node[]> {
  const [cs, acc, ps, ks, its, bs] = await Promise.all([
    /* v6.64: «*» يشمل status وdeleted_at بعد ترحيل دورة الحياة ولا يكسر الاستعلام قبله؛ التصفية بـ liveRow */
    db.from("wb_councils").select("*").eq("is_active", true),
    db.from("wb_council_access").select("council_id").eq("user_id", userId),
    db.from("wb_portfolios").select("*"),
    db.from("wb_concepts").select("*").eq("is_active", true),
    db.from("wb_items").select("*").eq("is_active", true),
    db.from("wb_brands").select("*").eq("is_active", true),
  ]);
  /* المؤرشف والمحذوف خارج المطابقة (المجلس والمحفظة والمفهوم وما تحتها) */
  const allCouncils = cs.data || [];
  const deadC = new Set(allCouncils.filter((c: { id: string }) => !liveRow(c)).map((c: { id: string }) => c.id));
  cs.data = allCouncils.filter((c: { id: string }) => !deadC.has(c.id));
  /* المجلس المحذوف (is_active=false) غائب عن القائمة أصلاً: محافظه تسقط معه */
  const liveC = new Set((cs.data || []).map((c: { id: string }) => c.id));
  ps.data = (ps.data || []).filter((p: { council_id: string | null }) => liveRow(p) && (!p.council_id || !liveC.size || liveC.has(p.council_id)));
  const livePf = new Set((ps.data || []).map((p: { id: string }) => p.id));
  ks.data = (ks.data || []).filter((k: { portfolio_id: string | null; council_id: string | null }) =>
    liveRow(k) && (k.portfolio_id ? livePf.has(k.portfolio_id) : !deadC.has(k.council_id || "council_manzuma") && (!k.council_id || !liveC.size || liveC.has(k.council_id))));
  bs.data = (bs.data || []).filter(liveRow);
  const allowed = new Set((acc.data || []).map((a: { council_id: string }) => a.council_id));
  const okCouncil = (cid: string | null) => !allowed.size || allowed.has(cid || "council_manzuma");
  const nodes: Node[] = [{ id: "cmo", level: "cmo", name: "المكتب الأم", aliases: ["المكتب الام", "المكتب", "cmo"], depth: 1, label: "Value" }];
  for (const c of cs.data || []) {
    if (!okCouncil(c.id)) continue;
    const short = String(c.name_ar).replace(/^(ال)?مجلس\s+(ال)?تنفيذي\s+(ل|لـ)?/, "").replace(/^مجلس\s+/, "").trim();
    nodes.push({ id: c.id, level: "council", name: c.name_ar, aliases: short && short !== c.name_ar ? [short, "مجلس " + short] : [], depth: 2, label: c.name_ar });
  }
  const pfCouncil = new Map<string, string>();
  for (const p of ps.data || []) {
    pfCouncil.set(p.id, p.council_id);
    if (okCouncil(p.council_id)) nodes.push({ id: p.id, level: "portfolio", name: p.name_ar, aliases: [], depth: 3, label: "محفظة " + p.name_ar });
  }
  for (const k of ks.data || []) {
    const cid = k.portfolio_id ? pfCouncil.get(k.portfolio_id) : k.council_id;
    if (!okCouncil(cid ?? null)) continue;
    nodes.push({ id: k.id, level: "concept", name: k.name, aliases: [], depth: 4, label: "مفهوم " + k.name });
  }
  /* v6.55: الهيكل المسطّح — العنصر يتبع محفظته مباشرة (portfolio_override_id) أو مفهومه */
  for (const i of scopeItems(its.data || [], ks.data || [], ps.data || [], okCouncil, { councils: allCouncils })) {
    nodes.push({ id: i.id, level: "item", name: i.name, aliases: [], depth: 5 + (RANK[i.entity_type] ?? 0), label: `${i.entity_type} ${i.name}` });
  }
  for (const b of bs.data || []) nodes.push({ id: b.id, level: "brand", name: b.name, aliases: [], depth: 1, label: "براند " + b.name });
  return nodes;
}

function link(text: string, nodes: Node[]) {
  const m = matchText(text, nodes.map((n) => ({ ...n, id: `${n.level}:${n.id}` })));
  if (!m) return null;
  const split = (k: string) => { const i = k.indexOf(":"); return { level: k.slice(0, i), id: k.slice(i + 1) }; };
  const top = split(m.id);
  const node = nodes.find((n) => n.level === top.level && n.id === top.id)!;
  return { ...top, said: m.said, confidence: m.confidence, alts: m.alts ? m.alts.map((a: { id: string }) => split(a.id)) : null, label: node.label };
}

/* ─── قراءة صورة المحضر بـ Claude ─── */
const TASKS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "assignee", "due_date", "context"],
        properties: {
          title: { type: "string", description: "نص المهمة مختصراً بالعربية، فعل وموضوع" },
          assignee: { type: ["string", "null"], description: "المسؤول كما ورد في الورقة، أو null" },
          due_date: { type: ["string", "null"], description: "YYYY-MM-DD إن ذُكر موعد صريح، وإلا null" },
          context: { type: ["string", "null"], description: "اسم المجلس أو المشروع أو الجهة المذكورة في العنوان أو بجانب المهمة، أو null" },
        },
      },
    },
  },
};

async function extractTasks(image: string, mediaType: string) {
  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  const res = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: TASKS_SCHEMA } },
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
        {
          type: "text",
          text: `هذه صورة محضر اجتماع أو ورقة مكتوبة (قد تكون بخط اليد). استخرج كل مهمة أو إجراء مطلوب فيها.
اليوم ${todayRiyadh()}. حوّل المواعيد النسبية (الأحد، الأسبوع القادم) إلى تاريخ إن أمكن.
إن كان عنوان الورقة يذكر مجلساً أو مشروعاً فضعه في context لكل مهمة لا تذكر جهة أخرى.
لا تخترع مهاماً غير موجودة في الصورة.`,
        },
      ],
    }],
  } as never);
  const r = res as { stop_reason: string; content: Array<{ type: string; text?: string }> };
  if (r.stop_reason === "refusal") throw new Error("تعذّرت قراءة الصورة");
  const text = r.content.find((b) => b.type === "text")?.text || "{}";
  const parsed = JSON.parse(text);
  return Array.isArray(parsed.tasks) ? parsed.tasks : [];
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null);
  if (req.method !== "POST") return json({ ok: false, speech: "طلب غير صالح" }, 405);

  let body: { token?: string; text?: string; image?: string; media_type?: string };
  try { body = await req.json(); } catch { return json({ ok: false, speech: "تعذّر قراءة الطلب" }, 400); }
  const token = String(body.token || "").trim();
  if (!/^mi_[0-9a-f]{48}$/.test(token)) return json({ ok: false, speech: "المفتاح غير صالح" }, 401);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const hash = await sha256(token);
  const { data: tok } = await db.from("wb_capture_tokens").select("user_id").eq("token_hash", hash).maybeSingle();
  if (!tok) return json({ ok: false, speech: "المفتاح غير معروف أو أُلغي" }, 401);
  /* v6.62 (S-01): المفتاح لا يكفي وحده — يُرفض إن لم يعد لصاحبه دور كاتب أو مقترِح
     (بانتظار التفعيل، مشاهد، أو أُزيل). مُشغِّل v6_62d يحذف مفاتيحه أيضاً، وهذا خط الدفاع الثاني */
  const { data: who } = await db.from("wb_user_roles").select("role").eq("user_id", tok.user_id).maybeSingle();
  if (!who || !CAPTURE_ROLES.includes(String(who.role))) {
    return json({ ok: false, speech: "صلاحيتك لا تسمح بالتسجيل، راجع مالك المنصة" }, 403);
  }
  /* v6.55: حدّ الطلبات لكل مفتاح. كل طلب موثَّق يُسجَّل قبل العمل المكلف (حتى ما لا يُنتج مهمة)،
     ثم يُعدّ في الخادم. قبل ترحيل v6_55_capture_log: احتياط بالعدّ من مهام الالتقاط. */
  const now = Date.now();
  const dayAgo = new Date(now - 86_400_000).toISOString();
  let limited: string | null;
  const logged = await db.from("wb_capture_log").insert({ user_id: tok.user_id });
  if (!logged.error) {
    const count = (since: string) => db.from("wb_capture_log").select("id", { count: "exact", head: true })
      .eq("user_id", tok.user_id).gte("at", since);
    const [m, d] = await Promise.all([count(new Date(now - 60_000).toISOString()), count(dayAgo)]);
    limited = rateFromCounts(m.count ?? 0, d.count ?? 0);
    db.from("wb_capture_log").delete().eq("user_id", tok.user_id).lt("at", new Date(now - 2 * 86_400_000).toISOString()).then(() => {});
  } else {
    const { data: recent } = await db.from("wb_tasks").select("created_at")
      .eq("owner_id", tok.user_id).in("source", ["siri", "photo"]).gte("created_at", dayAgo)
      .order("created_at", { ascending: false }).limit(1000);
    limited = rateCheck((recent || []).map((r: { created_at: string }) => r.created_at), now);
  }
  if (limited) return json({ ok: false, speech: limited }, 429);
  await db.from("wb_capture_tokens").update({ last_used_at: new Date().toISOString() }).eq("token_hash", hash);

  const nodes = await loadNodes(db, tok.user_id);
  const today = todayRiyadh();

  /* ─── نص (سيري) ─── */
  if (body.text) {
    const text = String(body.text).trim().slice(0, 300);
    if (!text) return json({ ok: false, speech: "لم أسمع المهمة" }, 400);
    const m = link(text, nodes);
    const row = {
      owner_id: tok.user_id, title: cleanTitle(text, m?.said), source: "siri",
      link_level: m?.level ?? null, link_id: m ? m.id : null,
      confidence: m?.confidence ?? "confirmed", alts: m?.alts ?? null,
      due_date: m ? today : null, is_new: true,
    };
    const { data, error } = await db.from("wb_tasks").insert(row).select("id,title").single();
    if (error) return json({ ok: false, speech: "تعذّر حفظ المهمة" }, 500);
    const speech = !m ? "سُجّلت في صندوق الالتقاط، صنّفها لاحقاً"
      : m.confidence === "low" ? `سُجّلت مؤقتاً لـ ${m.label}، والاسم ملتبس فراجعها في التطبيق`
      : `سُجّلت لـ ${m.label}`;
    return json({ ok: true, speech, tasks: [data] });
  }

  /* ─── صورة محضر ─── */
  if (body.image) {
    const mediaType = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(String(body.media_type)) ? String(body.media_type) : "image/jpeg";
    const image = String(body.image).replace(/^data:[^,]+,/, "").replace(/\s/g, "");
    if (image.length * 0.75 > MAX_IMAGE_BYTES) return json({ ok: false, speech: "الصورة أكبر من ٥ ميغابايت، صغّرها وأعد المحاولة" }, 413);
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ ok: false, speech: "قراءة الصور غير مفعّلة بعد" }, 503);
    let found: Array<{ title: string; assignee: string | null; due_date: string | null; context: string | null }>;
    try { found = await extractTasks(image, mediaType); }
    catch (e) { console.error(e); return json({ ok: false, speech: "تعذّرت قراءة الصورة" }, 502); }
    if (!found.length) return json({ ok: true, speech: "لم أجد مهاماً في الصورة", tasks: [] });

    const rows = found.slice(0, 40).map((t) => {
      const m = link(`${t.context || ""} ${t.title}`, nodes);
      const due = t.due_date && /^\d{4}-\d{2}-\d{2}$/.test(t.due_date) ? t.due_date : null;
      return {
        owner_id: tok.user_id, title: String(t.title).slice(0, 300), assignee: t.assignee || null, source: "photo",
        link_level: m?.level ?? null, link_id: m ? m.id : null,
        /* الصورة تُراجع دائماً: لا شيء منها «مؤكد» تلقائياً */
        confidence: m ? (m.confidence === "high" ? "high" : "low") : "confirmed",
        alts: m?.alts ?? null, due_date: due || (m ? today : null), is_new: true,
      };
    });
    const { data, error } = await db.from("wb_tasks").insert(rows).select("id,title");
    if (error) return json({ ok: false, speech: "تعذّر حفظ المهام" }, 500);
    const linked = rows.filter((r) => r.link_level).length;
    return json({
      ok: true,
      speech: `قُرئت ${rows.length} مهام، ${linked} منها مربوطة. راجعها في موجز التطبيق`,
      tasks: data,
    });
  }

  return json({ ok: false, speech: "أرسل نص المهمة أو صورة" }, 400);
}, CORS_OPTS));

