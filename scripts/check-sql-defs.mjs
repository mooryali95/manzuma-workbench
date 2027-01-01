/* DI-1: حارس التعريفات المكررة في الترحيلات — بوابة إلزامية في CI.
   يقرأ CREATE [OR REPLACE] FUNCTION/TABLE/VIEW/TRIGGER (وكذلك DROP) على المستوى الأعلى من supabase/migrations
   بترتيب applied.lock.json ثم اسم الملف، ويُفشل عند تعريف كائن قائم مرة ثانية دون DROP بينهما
   ما لم يكن مسجّلاً في ALLOWLIST بسبب من سطر واحد.
   يتجاهل: التعليقات، والنصوص، وما داخل كتل $…$ (أجسام الدوال وDO والـ EXECUTE الديناميكي المشروط مثل v6_62b)،
   ومخطط pg_temp (دوال مساعدة مؤقتة للجلسة)، وكلمات OR REPLACE / IF NOT EXISTS عند استخراج الاسم.
   الاستعمال: node scripts/check-sql-defs.mjs [--list] */
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const MIG = root + 'supabase/migrations';

/* إعادة تعريف مقصودة: «نوع:اسم» (والدالة بأنواع وسائطها) → السبب. يُفشل الفحص إن صار مدخل هنا بائداً. */
export const ALLOWLIST = {
  'function:public.wb_item_council(text)': 'v6_107 يشتق مجلس العمل من موطنه الفعلي بما فيه محفظة التجاوز',
  'function:public.wb_decision_council(text)': 'v6_107 تستخدم القرارات قارئ الموطن نفسه مع رفض المجلس المجهول',
  'function:public.wb_snap_on_phase_gate()': 'v6_92 (S0) يصلح قراءة NEW.name إلى name_ar، وv6_95 (S6) يفرّق «بوابة معلم» عن «بوابة مرحلة»',
  'function:public.wb_snap_capture(text,text,text,text)': 'v6_89 (م5) غلاف للنواة wb_snap_capture_core كي يلتقط الطابور والمجدول والمشغّلات بلا مستخدم',
  'function:public.wb_snap_capture_core(text,text,text,text,text,jsonb,uuid,timestamp with time zone)': 'v6_118 البوابة التي أُبلغ بإغلاقها في موعدها لا تُعدّ متأخرة في تجميع اللقطة، كما في latePhase',
  'function:public.wb_card_write(text,text,text,jsonb,uuid)': 'v6_119 حقول بطاقة المالك (الجهة والوقت والاختيار واليوم المقترح)، ونسخة v6_118 باقية باسم wb_card_write_118 للتراجع، ثم v6_120 غلاف يكتب «طلب التعديل» ويستدعي wb_card_write_119',
  'function:public.wb_card_view(text)': 'v6_119 رأس البطاقة واليوم المقترح وما أكّده المكتب، ونسخة v6_118 باقية باسم wb_card_view_118، ثم v6_120 غلاف يضيف طلباته ويستدعي wb_card_view_119',
  'function:public.wb_card_dates(text,jsonb,text,text)': 'v6_119 موعد البوابة من كل الأيام المؤكدة لا من آخرها، ونسخة v6_118 باقية باسم wb_card_dates_118',
  'function:public.wb_card_members(text,jsonb)': 'v6_119 غلاف يقارن الجهة والجواب ثم يستدعي wb_card_members_118',
  'function:public.wb_card_undo(jsonb)': 'v6_119 تراجع التأكيد والرأس، والبوابة من ذاكرتها، وما عداها يمرّ إلى wb_card_undo_118، ثم v6_120 تراجع الإضافة والإزالة وتغيير الموعد وما عداها إلى wb_card_undo_119',
  'function:public.wb_can_see_council(text)': 'v6_62c أغلق الوصول افتراضياً، v6_71 أضاف الكيانات، v6_83 جعلها غلافاً لمركز الصلاحيات',
  'function:public.wb_council_role(text)': 'v6_62c الوصول المغلق ثم v6_71 وراثة دور الكيان',
  'function:public.wb_apply_grants(uuid,jsonb)': 'v6_62c الوصول المغلق ثم v6_71 منح الكيانات',
  'function:public.wb_set_user_council_roles(uuid,jsonb)': 'v6_62c يكتب الأدوار في الوصول المغلق',
  'function:public.wb_set_user_councils(uuid,text[])': 'v6_62c الوصول المغلق ثم v6_71 الكيانات',
  'function:public.wb_apply_invite_on_signup()': 'v6_62c الوصول المغلق ثم v6_70 صلاحية «المالية» في الدعوة',
  'function:public.wb_purge_trash()': 'v6_64 الأرشفة الموحّدة ثم v6_71 جداول الكيانات',
  'function:public.wb_can_see_council_for(uuid,text)': 'v6_71 الكيانات ثم v6_83 غلاف مركز الصلاحيات',
  'function:public.wb_council_role_for(uuid,text)': 'v6_71 وراثة دور الكيان لمرسل الإشعارات (v6_68)',
  'function:public.wb_audit_prune(int)': 'v6_73c (GW-09) الاحتفاظ لا يحذف أثر القرارات، ثم v6_114 حدّه سنة والدائم مستثنى ولا يُستدعى من التطبيق',
  'function:public.wb_audit_list(text,uuid,timestamp with time zone,timestamp with time zone,int,int)': 'v6_114 التوقيع نفسه، ومهام الغير بلا صور والقيم الطويلة مقصوصة',
  'function:public.wb_audit_for_row(text,text,timestamp with time zone,int,bigint)': 'v6_114 التوقيع نفسه، ومهام الغير لا تُقرأ والقيم الطويلة مقصوصة',
  'function:public.wb_decisions_stamp()': 'v6_62 (RC-04) ثبات سجل القرار يعيد ختم v6_7، ثم v6_120 استثناء نقل العمل أثناء التوحيد وحده',
  'function:public.wb_clickup_list_stats()': 'v6_9 الأمان ثم v6_58 يوم الرياض',
  'view:public.wb_gov_change_decisions_due': 'v6_76 (RD-2) يضيف مصدر مخاطر «رؤية» لشاشة القرار',
  'function:public.wb_audit_row()': 'v6_77 حجب الأعمدة السرية قبل كتابة التدقيق، ثم v6_114 معرّف كل جدول، والفقد يُعدّ ولا يوقف الكتابة',
  'function:public.wb_assignable_users()': 'v6_78 يضيف مديري المشاريع على مستوى العمل',
  'function:public.wb_items_pm_guard()': 'v6_81 السماح بـ parent_id → NULL عند محو المفهوم',
  'function:public.wb_grants_log_trg()': 'v6_80 شرح المنح في وضع الظل',
  'function:public.wb_council_can_write(text)': 'v6_83 غلاف مركز الصلاحيات بالتوقيع نفسه',
  'function:public.wb_has_finance()': 'v6_83 غلاف مركز الصلاحيات بالتوقيع نفسه',
  'function:public.wb_has_finance_for(uuid)': 'v6_83 غلاف مركز الصلاحيات بالتوقيع نفسه',
  'function:public.wb_merge_councils(text,text)': 'v6_115 ينقل المجلس المتابع مع الدمج',
  'function:public.wb_tasks_org_guard()': 'v6_115 يفحص كاتب المهمة، لا من أنجز المتكررة',
  'function:public.wb_audit_shared_tasks()': 'خطّاف v6_114 الذي يعرّفه v6_115: المهام المشاركة الآن',
  'function:public.wb_audit_people()': 'خطّاف v6_114 الذي يعرّفه v6_115: الاسم من ربط الحساب',
  'function:public.wb_audit_card(wb_audit,boolean,int,jsonb)': 'v6_115 يغلّف نص v6_114 (المنقول إلى wb_audit_card_114) بحجب النسخ الخاصة',
  'function:public.wb_audit_rows(jsonb)': 'v6_115 يغلّف نص v6_114 (المنقول إلى wb_audit_rows_114) كي لا يطابق البحث نسخة خاصة',
  'function:public.wb_audit_fill()': 'v6_115 يضيف بعد اشتقاق v6_114 نص النسخة المشاركة وأعمدة المشاركة',
};

/* يحذف التعليقات والنصوص ويستبدل كل كتلة $tag$…$tag$ بعلامة؛ يُبقي المستوى الأعلى فقط */
export function topLevel(sql) {
  let out = '', i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i], d = sql[i + 1];
    if (c === '-' && d === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (c === '/' && d === '*') {
      let depth = 1; i += 2;
      while (i < n && depth) { if (sql.startsWith('/*', i)) { depth++; i += 2; } else if (sql.startsWith('*/', i)) { depth--; i += 2; } else i++; }
      out += ' '; continue;
    }
    if (c === "'") { i++; while (i < n) { if (sql[i] === "'" && sql[i + 1] === "'") i += 2; else if (sql[i] === "'") { i++; break; } else i++; } out += "''"; continue; }
    if (c === '"') { const e = sql.indexOf('"', i + 1); out += sql.slice(i, e + 1); i = e < 0 ? n : e + 1; continue; }
    if (c === '$') {
      const m = /^\$([A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 64));
      if (m) { const e = sql.indexOf(m[0], i + m[0].length); i = e < 0 ? n : e + m[0].length; out += ' $BODY$ '; continue; }
    }
    out += c; i++;
  }
  return out;
}

const unq = s => s.replace(/"/g, '').toLowerCase();
const qual = s => { const p = unq(s).split('.'); return p.length === 1 ? `public.${p[0]}` : p.join('.'); };

const ALIAS = { integer: 'int', int4: 'int', int8: 'bigint', int2: 'smallint', bool: 'boolean', 'character varying': 'varchar', timestamptz: 'timestamp with time zone' };
/* أنواع الوسائط فقط: بلا أسماء ولا اتجاه ولا قيم افتراضية */
export function argTypes(list) {
  const parts = []; let depth = 0, cur = '';
  for (const ch of list) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  if (cur.trim()) parts.push(cur);
  return parts.map(p => {
    let t = p.replace(/\s+(DEFAULT|=)\s[\s\S]*$/i, '').trim().replace(/^(IN|OUT|INOUT|VARIADIC)\s+/i, '');
    const toks = t.split(/\s+/);
    const TYPEWORD = /^(double|character|timestamp|time|bit|interval|public\.|text|int|integer|bigint|smallint|uuid|boolean|bool|jsonb?|numeric|date|real|varchar|bytea|anyelement|record|regclass)/i;
    if (toks.length > 1 && !TYPEWORD.test(toks[0])) toks.shift();
    const ty = toks.join(' ').toLowerCase().replace(/^public\./, '');
    return ALIAS[ty.replace(/\[\]$/, '')] ? ALIAS[ty.replace(/\[\]$/, '')] + (ty.endsWith('[]') ? '[]' : '') : ty;
  }).join(',');
}

const NAME = '((?:"[^"]+"|[A-Za-z_][\\w$]*)(?:\\.(?:"[^"]+"|[A-Za-z_][\\w$]*))?)';
const RE = new RegExp(
  `\\b(CREATE(?:\\s+OR\\s+REPLACE)?|DROP)\\s+(?:(?:TEMP|TEMPORARY|UNLOGGED|MATERIALIZED|CONSTRAINT)\\s+)?(FUNCTION|TABLE|VIEW|TRIGGER)\\s+(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+)?${NAME}`, 'gi');

/* ملف → قائمة أحداث {op:'create'|'drop', kind, key, name} بترتيب ظهورها */
export function parseDefs(sql) {
  const s = topLevel(sql), out = [];
  for (const m of s.matchAll(RE)) {
    const op = /^DROP/i.test(m[1]) ? 'drop' : 'create';
    const kind = m[2].toLowerCase();
    const name = qual(m[3]);
    if (name.startsWith('pg_temp.')) continue;
    let key = `${kind}:${name}`, prefix = false;
    const rest = s.slice(m.index + m[0].length);
    if (kind === 'function') {
      const a = /^\s*\(/.exec(rest);
      if (a) {
        let depth = 0, j = a[0].length - 1;
        for (; j < rest.length; j++) { if (rest[j] === '(') depth++; if (rest[j] === ')' && !--depth) break; }
        key += `(${argTypes(rest.slice(a[0].length, j))})`;
      } else prefix = true; // DROP FUNCTION name بلا وسائط يُسقط كل نسخها
    } else if (kind === 'trigger') {
      const on = /^[\s\S]*?\bON\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\.(?:"[^"]+"|[A-Za-z_][\w$]*))?)/i.exec(rest.split(';')[0]);
      if (on) key += ` ON ${qual(on[1])}`;
    }
    out.push({ op, kind, key, prefix });
  }
  return out;
}

/* files: [[اسم, نص]] مرتّبة → { dups: [{key, first, again}], seen } */
export function findDuplicates(files) {
  const live = new Map(), dups = [], seen = new Set();
  for (const [file, sql] of files) {
    for (const e of parseDefs(sql)) {
      if (e.op === 'drop') {
        for (const k of [...live.keys()]) if (k === e.key || (e.prefix && k.startsWith(e.key + '('))) live.delete(k);
        continue;
      }
      seen.add(e.key);
      if (live.has(e.key)) dups.push({ key: e.key, first: live.get(e.key), again: file });
      live.set(e.key, file);
    }
  }
  return { dups, seen };
}

export function orderFiles(names, lockOrder) {
  const inLock = lockOrder.filter(f => names.includes(f));
  const rest = names.filter(f => !lockOrder.includes(f)).sort();
  return [...inLock, ...rest];
}

export function check(files, allow = ALLOWLIST) {
  const { dups, seen } = findDuplicates(files);
  const errors = dups.filter(d => !(d.key in allow))
    .map(d => `${d.key} مُعرَّف في ${d.first} ثم أُعيد تعريفه في ${d.again} دون DROP — أعد تسميته، أو أضفه إلى ALLOWLIST بسبب إن كان مقصوداً`);
  const used = new Set(dups.map(d => d.key));
  for (const [k, why] of Object.entries(allow)) {
    if (!used.has(k)) errors.push(`ALLOWLIST["${k}"] بائد (لا إعادة تعريف له) — احذفه`);
    if (!String(why || '').trim()) errors.push(`ALLOWLIST["${k}"] بلا سبب`);
  }
  return { errors, dups, count: seen.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const names = readdirSync(MIG).filter(f => f.endsWith('.sql'));
  const lockPath = MIG + '/applied.lock.json';
  const lock = existsSync(lockPath) ? Object.keys(JSON.parse(readFileSync(lockPath, 'utf8')).applied || {}) : [];
  const files = orderFiles(names, lock).map(f => [f, readFileSync(`${MIG}/${f}`, 'utf8')]);
  const { errors, dups, count } = check(files);
  if (process.argv.includes('--list')) for (const d of dups) console.log(`${d.key}\t${d.first} → ${d.again}`);
  if (errors.length) { for (const e of errors) console.error(`::error title=تعريف SQL مكرر::${e}`); process.exit(1); }
  console.log(`sql defs: ${count} كائناً في ${files.length} ترحيلاً، ${dups.length} إعادة تعريف مقصودة مسجّلة، ولا تكرار غير مقصود`);
}
