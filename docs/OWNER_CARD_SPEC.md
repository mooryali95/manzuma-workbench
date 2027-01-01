# Owner's card: build spec (v6_119)
Three builders: **DB**, **LINK** (phone page), **OFFICE** (office side + local mirror). Part 1 is frozen; a change to it goes through the coordinator. "118" = the applied v6_118 file, never edited. "119" = the new file. "Stored row" = an entry the page just read shows on the server. BRIEF.md hard rules apply to everyone and are not repeated.

---
## 1. Contract

### 1.1 Columns
| Column | Used by | Why it cannot be avoided |
|---|---|---|
| `wb_card_entries.org text` ≤80 | members | «الجهة» on his paper; no field holds it |
| `wb_card_entries.time_text text` ≤60 | place | «الوقت»; «المكان» uses `value_text` |
| `wb_card_entries.choice text` accepted·declined·waiting | decision | a decision is a choice, not a sentence |
| `wb_card_entries.offer_seen date` | dates | which proposed day he answered |
| `wb_card_entries.ok_at timestamptz` | single kinds, list | «أكّده المكتب». `decided_at` cannot serve: 118 leaves it set on a returned row that was sent again |
| `wb_card_updates.blocker_from text` ≤80 | blocker | «ممن» is free text; `blocker_with` keeps its three values |
| `wb_card_reqs.offer_on date` (kind dates only) | dates | the proposed day |
| `wb_items.card_partner text` ≤80 | head | «الشريك أو الجهة» |
| `wb_items.card_return_on date` | head | «تُعاد في» |

Widened CHECKs: `wb_card_reqs.kind` + `place`, `docs`; `wb_card_entries.stage` + `declined`. Seats use the existing `wb_card_reqs.needed` (null = the council's `seat_count`, which defaults to 6).
One private table `wb_card_gate_memo` (part 2). No client ever reads it.

Field use by kind (stored → JSON):
| kind | fields | state after sending |
|---|---|---|
| members | name, title, org, stage | proposed → confirmed |
| dates | value_on `on`, value_text `text`, offer_seen `offer` | proposed → confirmed / unchosen |
| place | time_text `time`, value_text `text` (place); at least one | recorded (+ok_at) |
| docs | value_text `text` (who prepares), value_on `on` (ready by, optional, today..2035-12-31); at least one | recorded (+ok_at) |
| decision | choice, value_on `on` (decision day), value_text `text` (note) | recorded (+ok_at) |
| date, text, tick, list | as in 118 | recorded (+ok_at) |

Answer words: agreed «مؤكد» · approached «بانتظار الرد» · declined «معتذر» · named = no answer yet («لم يُسأل بعد»).
Decision words: accepted «اعتُمد» · declined «لم يُعتمد» · waiting «لم يُقرَّر بعد».

### 1.2 Write body (link `card` function, action send; office `p_card`)
Link: `{key, cards:[card,…]}`. Office: the same card object as `p_card` in `wb_card_office_send`. Every kind once:
```json
{"id":"k1","done":"اكتمل العرض","next":"زيارة القاعة",
 "blocker":{"text":"خطاب رسمي","from":"إدارة الجهة"},
 "gate":{"id":"g1","on":"2027-01-12","evidence":"محضر"},
 "entries":[
  {"id":"<uuid>","req":"r-dates","on":"2027-02-04","offer":"2027-02-04"},
  {"id":"<uuid>","req":"r-place","time":"7:00 مساءً","text":"القاعة الكبرى، الرياض"},
  {"id":"<uuid>","req":"r-mem","name":"عضو أول","title":"الرئيس","org":"جهة أولى","stage":"agreed"},
  {"id":"<uuid>","req":"r-mem","stage":"declined"},
  {"id":"<uuid>","req":"r-docs","text":"مكتب المشروع","on":""},
  {"id":"<uuid>","req":"r-dec","choice":"accepted","on":"2027-01-10","text":"بالإجماع"},
  {"id":"<uuid>","req":"r-date","on":"2027-01-05"},
  {"id":"<uuid>","req":"r-text","text":"https://example.org/plan"},
  {"id":"<uuid>","req":"r-tick"},
  {"id":"<uuid>","req":"r-list","name":"جهة ثانية","text":"ملاحظة"},
  {"req":"r-list","closed":true},
  {"id":"<uuid>","req":"r-text2","remove":true}]}
```
`"no_blocker":true` replaces `blocker`. `blocker.with` is still accepted. `{"id":"k1"}` alone = «لا جديد».

**What a new client sends** (`wireRow` is the only builder of an entry body, on both pages):
- New row: its filled fields; empty keys are omitted.
- Stored row: **every** field the kind owns, taken from the stored row and overlaid with what he changed; an empty one is sent as `""` and clears it. Fields that are not on his screen (a member's `title`) therefore survive.
- Only exception: a member whose stored state is `proposed` or `confirmed` and whose only change is stage/org sends `{id,req,stage,org}`. A returned member is always sent in full, because 118's stage-only path does not reopen a returned row.
- A `dates` or `date` row without a day is a client error, never sent.

Server rules (everything not listed is exactly 118):
1. An empty string in any field, `on` and `offer` included, = null; never a cast error.
2. **Absent key = unchanged** when the row exists, for `org`, `time`, `choice`, and for `on` on docs and decision (old clients do not know them). Present and empty = cleared. `offer` absent: `offer_seen` stays if `on` did not change, else null. On a new row absent = null. Values are checked after this merge.
3. `place` / `docs` need at least one field after the merge. An old client sends only `{text}`, which is valid and keeps the time or the day.
4. Decision:
   - `choice` in the body and different from the stored one: accepted/declined need `on` **in the body**, between 2026-01-01 and today; the stored day is never inherited. Same choice: `on` absent keeps the day.
   - `waiting` **always stores `value_on = null`**.
   - No `choice` in the body but the row has one: choice and day stay, only the note changes.
   - Neither the body nor the row has a choice: the old free-text answer; `text` is required.
5. Stage-only body `{id,req,stage[,org]}` is accepted also on a confirmed row, including `declined`.
6. `dates`: the "same day twice" and "3 days" limits are counted **per `person_id`** (null = the office), so a manager and a contributor can both accept the offer.
7. Every write, withdrawal and replacement clears `ok_at`. Withdrawal also clears org, time_text, choice, offer_seen.
8. `skipped` rows: `{"entry":"…","req":"…","why":"confirmed"|"chosen"|"closed"|"taken"}` or `{"gate":"…","why":"closed"}`. `chosen` = the office already picked a day; `closed` = unchosen, withdrawn or completed gate; `taken` = not his row.
9. A removed requirement or card refuses the whole send (118 behaviour, hint `stale`); nothing is saved.
10. `offer` is stored as sent, never compared. An answer to an older offer is a true record, not an error.
11. `recs` for place, docs and decision = `{req,title,kind}` only: no day, choice, time or text, because every viewer of the work reads `recs`. `date` keeps its `on`.

### 1.3 `wb_card_view(person)`: one full card (link reply `{ok,person,today,until,cards}`; send adds `{again,skipped,sent_at}`)
118 keys are unchanged. New: `head`; req `offer`; entry `org,time,choice,offer,ok`; update `from`, `key`.
```json
{"id":"k1","name":"براند أ","type":"brand","role":"main","portfolio":"محفظة","owner":"مالك البراند",
 "head":{"who":"المسؤول","partner":"جهة شريكة","return_on":"2027-01-20"},
 "gates":[{"id":"g1","name":"انعقاد المجلس","start":"2027-02-01","end":"2027-02-28","when":"فبراير","status":"not_started","done_on":null,"reported_on":null}],
 "reqs":[
  {"id":"r-dates","title":"موعد المجلس","kind":"dates","gate":"g1","needed":null,"closed":null,"filled":null,"fixed":null,"offer":"2027-02-04",
   "entries":[{"id":"e1","mine":true,"state":"proposed","on":"2027-02-04","offer":"2027-02-04"}]},
  {"id":"r-place","title":"الوقت والمكان","kind":"place","gate":"g1","needed":null,"closed":null,"filled":null,"fixed":null,"offer":null,
   "entries":[{"id":"e2","mine":true,"state":"recorded","time":"7:00 مساءً","text":"القاعة الكبرى","ok":true}]},
  {"id":"r-mem","title":"أعضاء المجلس التأسيسي","kind":"members","gate":"g1","needed":6,"closed":null,"filled":1,"fixed":0,"offer":null,
   "entries":[{"id":"e3","mine":true,"state":"returned","name":"عضو أول","title":"الرئيس","org":"جهة أولى","stage":"approached","reason":"اكتب الاسم كاملاً"}]},
  {"id":"r-docs","title":"الوثائق","kind":"docs","gate":"g1","needed":null,"closed":null,"filled":null,"fixed":null,"offer":null,"entries":[]},
  {"id":"r-dec","title":"اعتماد النموذج","kind":"decision","gate":null,"needed":null,"closed":null,"filled":null,"fixed":null,"offer":null,
   "entries":[{"id":"e4","mine":true,"state":"recorded","choice":"waiting"}]}],
 "carries":[],"mine_at":"2027-01-05T08:00:00+00:00",
 "updates":[{"at":"2027-01-05T08:00:00+00:00","mine":true,"key":"<uuid>","by":"المسؤول","channel":"link","nothing":false,"no_blocker":false,
   "blocker":"خطاب رسمي","from":"إدارة الجهة","recs":[{"req":"r-dates","title":"موعد المجلس","kind":"dates","n":1}]}]}
```
- `head` is always an object with its three keys; each may be null. `who` = the live main person (`wb_card_people` role main), else the 118 `owner` expression.
- `offer` = `offer_on` only while it is today or later (Riyadh), otherwise null: a passed day is never offered.
- `ok` = `state = 'recorded' AND ok_at IS NOT NULL`, present only when true.
- `key` = `send_key`, only on updates with `mine: true`. It is the random id his own phone made for that send; it opens nothing.
- `updates` = the six newest as in 118, **plus** the newest one that answers the blocker (`blocker` or `no_blocker`) when it is older than those six, so an old blocker never disappears.
- Nothing else is added: no memo, no amount, no contact, no `decided_by`. Entries of all people on the card are shown as in 118.

### 1.4 Office functions
| Call (rpc args) | Reply |
|---|---|
| `wb_card_decide(p_rows jsonb, p_reason text DEFAULT NULL)` `[{"entry":"e2","seen":{"time":"7:00 مساءً","text":"القاعة الكبرى"}}]`, 1..60 rows of **one** requirement, any kind except members and dates, `recorded` rows only | no reason: confirms, undo `{"kind":"decide","rows":["e2"]}`. With a reason: exactly one row, returned to him, undo `{"kind":"entry_return","entry":"e2","state":"recorded"}` |
| `wb_card_edit(p_item text, p_patch jsonb, p_seen jsonb)` patch keys, all optional: `{"partner":"…"\|null,"return_on":"2027-01-20"\|null,"offers":{"r-dates":"2027-02-04"\|null},"seats":{"r-mem":5\|null}}`; `p_seen` = the same keys with the values on screen | undo `{"kind":"head","item":"k1","set":{…},"was":{…}}` |
| `wb_card_dates(...)` arguments as 118 | 118 reply + `gate_on` (the gate's day after the rule) when `why='fixed'` |
| `wb_card_undo(p)` | 118 kinds + `decide`, `head`; `dates` uses the memo, not the dates inside `p` |
| `wb_card_return`, `wb_card_members`, `wb_card_review`, `wb_card_office_send` | not redefined |

**decide.** Checks `wb_card_gate`, locks the requirement, rereads it (deleted or moved → stale), then locks the entries: the order `wb_card_write` uses. `seen` = `{name,on,text,time,choice,org}` without nulls, compared with every locked row. Rows already ok are left untouched and are **not** listed in `rows`; `rows: []` means all were confirmed before, and the office offers no undo. New ok rows get `ok_at`, `decided_by`, `decided_at`. Undo clears `ok_at` only where the row is still recorded, ok, decided by the same user and within the hour; otherwise it refuses all of it.
**Return.** The new office returns place, docs, decision, date, text, tick and list rows through `wb_card_decide` with a reason, because `wb_card_return` compares only one value and would miss a changed time, day or choice. Members keep `wb_card_return`; days keep `wb_card_dates`. Undoing a return of a confirmed answer brings «أكّده المكتب» back, because `ok_at` stays on the row until something is written.
**edit.**
- Checks `wb_card_gate(p_item)` and that the card is live (118 text «البطاقة غير موجودة»). Locks the item, then the requirements in id order. Each id in `offers`/`seats` must have `item_id = p_item`, `deleted_at IS NULL` and kind dates/members; any miss → stale, nothing saved. This function bypasses RLS, so this check is its only guard.
- `p_seen` must hold the same keys as the patch. `set` and `was` hold values **as stored** after normalising. Seats are compared as `coalesce(value, council seat_count, 6)` on both sides, so a null and the number on screen are the same.
- `offers`: day today..2035-12-31; refused if a day is already confirmed. `return_on`: today..2035-12-31.
- `seats` 1..30. Equal to the council's `seat_count` (or 6 with no council) → stored as null, so existing seats keep counting. With a linked live council: it must be visible to the caller (118 text «المجلس الحالي لهذه القائمة خارج صلاحيتك، فلا تغيّره», 42501); more than `seat_count` is refused; less is refused while the council has an occupied seat that was not confirmed from this requirement, because 118 would then stop counting that seat.
- Undo `head` = the same function body with `patch = was`, `seen = set`, the same permission, locks, comparison and chosen-day check; it skips only the past-day checks, because it restores a value that was there.

### 1.5 Refusal texts (new ones; all 118 texts unchanged)
| When | Text | hint |
|---|---|---|
| row, requirement or head value changed since shown (decide, edit, undo head, dates after the locked reread) | تغيّر المطلوب. حدّث الصفحة | stale |
| empty place | اكتب الوقت أو المكان | invalid |
| empty docs | اكتب من يجهّز الوثائق أو متى تكون جاهزة | invalid |
| docs day past / after 2035 | اليوم الذي تكون فيه الوثائق جاهزة مضى. اختر يوماً قادماً / راجع سنة جاهزية الوثائق | invalid |
| unknown choice | اختر القرار | invalid |
| decision without a day | اختر يوم القرار | invalid |
| decision day in the future / before 2026 | يوم القرار لم يأتِ بعد / راجع سنة القرار | invalid |
| confirm a waiting decision | لم يُقرَّر بعد، فلا يؤكد | invalid |
| confirm a member with stage declined | اعتذر ‹الاسم›، فلا يؤكد. حدّث الصفحة | invalid |
| offer day past / after 2035 | اليوم المقترح مضى. اختر يوماً قادماً / راجع سنة اليوم المقترح | invalid |
| offer after a day was chosen | اختير يوم من قبل. حدّث الصفحة | stale |
| return day past / after 2035 | يوم الإعادة مضى. اختر يوماً قادماً / راجع سنة يوم الإعادة | invalid |
| seats out of range | عدد المقاعد بين 1 و30 | invalid |
| seats above the council's | للمجلس ‹ن› مقاعد. غيّر عددها من صفحة المجلس | invalid |
| seats below, with other occupied seats | في المجلس مقاعد من خارج هذه القائمة. غيّر عددها من صفحة المجلس | invalid |
| undo after the gate changed | تغيّرت البوابة بعد فعلك، فلا يمكن التراجع من هنا | (118 text) |
| undo decide after a change | تغيّر السطر بعد فعلك | (118 text) |

‹ن› is counted in correct Arabic («6 مقاعد», «12 مقعداً»). Length and contact refusals come from `wb_card_text` with labels «الجهة», «الوقت», «المكان», «من يجهّزها», «ممن», «الملاحظة», «الشريك أو الجهة»; an empty reason keeps the 118 text «اكتب سبب الإعادة».

### 1.6 Permissions
`wb_card_decide(jsonb,text)`, `wb_card_edit`, `wb_card_undo`, `wb_card_dates`: execute for `authenticated` only, each calling `wb_card_gate(item)` (42501 otherwise). `wb_card_write`, `wb_card_view`, helpers and every `*_118` copy: revoked from public, anon, authenticated, service_role. `wb_card_open/send` unchanged. Memo table: RLS on, no policy, no grant, not published, not audited.

### 1.7 Compatibility (both directions are tested)
- **Old client, new DB:** unknown kinds fall back to text and send `{text}` (rules 2, 3, 4); absent keys stay; «سُجّل» still shows because `state` stays `recorded`; the `dates` undo object keeps its 118 keys; `wb_card_return` works as before.
- **New link page, 118 DB:** detected by no `head` on the card. Hide الجهة and «معتذر»; «ممن» becomes the three `BLOCKER_WITH` choices; a decision is a text field; place and docs do not exist there; `who` falls back to `owner`; arrival uses the fallback in store invariant 4.
- **New office, 118 DB:** `features.cardAnswers = items.some(i => 'card_return_on' in i)` (items are read with `*`). When false: same hiding, no «تأكيد» on single kinds, returns through `wb_card_return`, no `decide`/`edit` calls.
- Edge function `card`: **no change, no deployment needed**. It passes JSON through.

---
## 2. Migration `supabase/migrations/v6_119_card_answers.sql` (target under 45 KB)
One `BEGIN…COMMIT`, `SET LOCAL lock_timeout='5s'`, refuses cleanly when 118 is missing, `NOTIFY pgrst`, ends with the verify SELECT.
1. `first :=` column `wb_card_entries.org` does not exist, kept with `set_config('mw.card119_first',…,true)`. One-time fills (steps 3, 8) run only when first, so a re-run never undoes the office's work.
2. `ADD COLUMN IF NOT EXISTS` for 1.1; CHECKs by drop-if-exists and add: kind, stage, choice, `offer_on IS NULL OR kind='dates'`, lengths. Find the 118 inline kind/stage CHECKs through `pg_constraint` (their names are automatic).
3. **Head of the live cards, no manual entry:**
   - المسؤول = `head.who` from the view. Nothing stored.
   - `offer_on` = the gate's `end_date` only when the gate is *not* whole months, its end ≥ today, and the requirement has **no** entry in state proposed, returned or confirmed. Whole-month gates stay null: the last day of a month is never presented as a proposal. People who already proposed days are never told that an offer "changed".
   - `card_partner`, `card_return_on` stay null; the page derives them (3.2).
   - For each live card with a live `members` requirement: insert one `place` («الوقت والمكان») and one `docs` («الوثائق»), `id='c119-place-'||item_id` / `'c119-docs-'||item_id`, `phase_id` = gate of its first `dates` requirement, else of its first `members` one, `sort_order` equal to that of the first dates / first members requirement (a later `created_at` puts them after it), `import_batch='v6_119'`. Skipped if the card already has that kind, if that gate is completed, or if that `dates` requirement has a confirmed day before today: nobody is asked about a council that was already held.
   - `ON CONFLICT (id) DO UPDATE SET kind` only (reached only on re-apply after a rollback; `deleted_at` stays as the office left it). `trg_wb_card_req_lock` refuses a kind change on an answered row, so it is disabled just before this insert and enabled just after it, in the same transaction.
   - The number of cards filled goes into a `RAISE NOTICE`.
4. `wb_card_gate_memo(phase_id text PRIMARY KEY REFERENCES wb_project_phases ON DELETE CASCADE, orig_start date, orig_end date NOT NULL, set_start date, set_end date NOT NULL, since timestamptz NOT NULL)`, `CREATE TABLE IF NOT EXISTS`. A table, not a column, so snapshots, log, library copies, backups and realtime rows cannot see it.
5. Functions. For write, view, dates, undo: `IF to_regprocedure('…_118(args)') IS NULL THEN ALTER FUNCTION … RENAME TO …_118`, then create the new one and set its grants again. `wb_card_undo` delegates every kind except dates, decide, head to `wb_card_undo_118`. New: `wb_card_decide`, `wb_card_edit`, internal `wb_card_gate_calc`.
6. Trigger `trg_wb_card_declined` BEFORE UPDATE OF state ON wb_card_entries, when proposed → confirmed and the old stage = declined: raise 1.5 with `OLD.name`. This avoids redefining `wb_card_members`; the whole batch is refused and the text says who.
7. **Gate-date rule**
   - *Counting day* = confirmed entry of a live `dates` requirement of this gate, `decided_at >= since`, and `value_on` inside the months of `orig_start..orig_end`.
   - `calc` = no counting day → (orig_start, orig_end); else d = the latest: end = d, start = d for a milestone, otherwise `least(orig_start, d)`.
   - **Confirm:** read the requirement, `wb_card_gate`, lock the gate, lock the requirement, **read it again**; item, phase, kind or deleted_at differs → stale. Then the 118 checks. If the gate has an end date: no memo, or its dates ≠ (set_start,set_end) → the plan was edited, so memo = (current, current, since = now()). `why` is judged against the memo's original months (`no_gate`, `done`, `no_dates`, `fixed`, `outside`). Confirm the entry, and set the others to `unchosen` with the same `decided_at`, as 118. `fixed` → write `calc` to the gate if different, and to set_*. `done`: never move a completed gate. Any other `why` leaves no **new** memo; an existing one stays.
   - **Undo of dates:** same locks and reread. `p.gate` given and ≠ the requirement's gate now → stale. `p.gate` given and no memo → the 118 gate refusal. Let b = calc without this entry (memo present). b = set_* → only the entries change. Otherwise: gate completed or its dates ≠ set_* → the 118 gate refusal; else write b to the gate and set_*. Then set to `proposed` this entry **and every `unchosen` row of the requirement with the same `decided_at`** (118 line 778). No counting day left → delete the memo. `p.gate` absent (`outside`, `no_gate`, `no_dates`, `done`) is normal and never stale. Since b is computed from the stored original, the dates are exactly those before the confirmation, in any undo order.
8. **One-time memo** for each gate that has a confirmed `dates` entry. Walk `wb_audit` UPDATE rows of that gate whose start_date or end_date changed, by `wb_audit.id` newest first, from v = current dates (a missing key = unchanged):
   - before each row: a memo is already there (kept by a rollback) and v = its set_* → take its orig and since; stop.
   - **ours**: a confirmed `dates` entry of this gate has `decided_at` = that row's `at` **and** `value_on` = the row's new end (118 writes both in one transaction, and both use `now()`) → v = old values; continue.
   - **confirm + undo pair**: an older row is its exact reverse (old and new swapped) and that older row's new end is the `value_on` of a `dates` entry of this gate → continue from just before the nearest such row, v unchanged.
   - anything else is a plan edit: since = that row's `at`; stop. End of rows: since = '-infinity'.
   Result: orig = v, set = current; it replaces an older memo. Kept only if there is a counting day and the current end is one of the counting days; otherwise no memo for that gate. **No gate date is moved by the migration.** A confirmed day equal to the gate's end leaves no log row; it is still counted because counting uses entries, not log rows. A hand move to the proposed day before the confirmation is a plan edit, so the undo leaves the gate there.
9. Lock file, migration map and ALLOWLIST: part 5.

**`docs/sql/v6_119_verify.sql`** (one row, every value true now and later; the same SELECT ends the migration): `columns_ok` (9) · `kinds_ok` (both CHECK definitions contain the new words) · `memo_closed` (RLS on; no policy; no SELECT for anon, authenticated, service_role; not in supabase_realtime; no wb_audit_trg) · `functions_ok` (decide, edit, dates, undo executable by authenticated, not by anon; write, view, calc and the four `_118` by nobody) · `link_ok` (open/send: service_role only) · `view_ok` (`head`, `offer` and `key` in the view's definition) · `triggers_ok` (`trg_wb_card_declined` and `trg_wb_card_req_lock` enabled) · `sections_ok` (rows with `import_batch='v6_119'`: kind is place or docs, the gate belongs to the same card, and no card has two live ones of a kind) · `memo_ok` (no memo with set_end null or a missing gate) · `old_policies_ok` (118's 10 policies and 4 live tables unchanged). None of them counts cards, so a card restored or added later never turns one false.

**`docs/sql/v6_119_rollback.sql`:** drop the declined trigger and the new functions; rename the four `_118` back and restore 118 grants; disable `trg_wb_card_req_lock`; delete the live `c119-*` rows that have no entry at all; turn every other place/docs requirement into `text` after folding `value_text = left(concat_ws(' · ', time_text, value_text, value_on::text), 500)` on its entries; enable the trigger; decision without text → its Arabic word as text; `declined` → `named`; `blocker_from` is appended to the blocker text within its 300 limit; restore CHECKs; drop the 9 columns. Confirmed days and gate dates stay. The memo table stays too, closed and unread: dropping it would lose the plan's original dates (one commented line drops it for good). Re-apply works: answered `c119-*` rows become place/docs again, and step 8 rebuilds the memo.

---
## 3. Link page

### 3.1 Screens (history state: `{v, card}`; the token is never in it)
1. **Home** (two cards or more; one card opens directly). Top panel «ابدأ من هنا»: card name, one reason line with its day, one gold button. Then all cards in guide order: name, portfolio, «المطلوب: ‹أول مفتوح›», day, progress «3 من 5», chip. If cards have unsent text: «أرسل كل ما لم يُرسل (ن)». If two cards or more are at rank 5 with nothing unsent: «لا جديد في الباقي (ن)», which lists the names and asks once before sending.
2. **Card**, from top to bottom:
   - dark strip (head);
   - **guide panel**, on every card: «‹الاسم›، المطلوب منك: ‹reason line› قبل ‹اليوم›» and its gold button;
   - step strip; sections one after another;
   - «تحديث الأسبوع»: تم، القادم، «أُغلقت ‹البوابة›» with day and evidence, a returned gate report with its reason, all as today. While no update of his arrived in this cycle and nothing is unsent: secondary button «لا جديد هذا الأسبوع»;
   - «لاحقاً» (collapsed, 3.3); sticky bar;
   - with one card only, the footer that Home has: «هذا الرابط لك وحدك», «يعمل حتى», «لست ‹الاسم›؟ أبلغ المكتب».
   At 320x568 the sentence, the day and its button are in the first viewport.
3. **Receipt** (3.6). 4. **Print** (3.7). 5. **Wrong person / closed link / offline:** as today.

**Sticky bar.** Its text and button come from `guide()` for this card, so the two never disagree:
| rank | bar |
|---|---|
| 1 | «صحّح ‹القسم›» |
| 2 | «أرسل البطاقة» |
| 3, 4 | «التالي: ‹القسم›» (scrolls and focuses the first empty field), plus secondary «أرسل ما كتبت» when something is unsent |
| 5 | «اكتب تحديث الأسبوع» |
| 6 | «لا شيء عليك الآن» |

While the guide panel is on screen, the bar shows only the save line and, when something is unsent, the secondary send: one gold action at a time. Save line: «محفوظ في جهازك» / «نرسل…» / «لم يصل بعد. ما كتبته محفوظ في جهازك» + «أعد الإرسال» / «لم يُحفظ في جهازك. لا تغلق الصفحة».

### 3.2 Head (omit an empty cell, never «—»)
- المسؤول: `head.who`; on a 118 DB `owner`. Never the reader's own name as a guess.
- Date, from the first open `dates` requirement, else the first one. Confirmed day → label «التاريخ». A real `offer` → «التاريخ المقترح». Otherwise `gateWhen(gate)` with the year: whole months → «شهر الخطة» («فبراير 2027»), a single day → «موعد الخطة». No gate date → omitted.
- الشريك أو الجهة: `head.partner`; else, with two or more members requirements, «مجلسان: ‹أ› و‹ب›» from their titles without «أعضاء/أسماء/المجلس/مجلس» (any name empty → «مجلسان» alone); else omitted.
- Day, weekday + day, one **effective day** per card used by the head, the guide line and the sorting: `head.return_on` when it is today or later → «تُعاد في»; `return_on` past while something is open → «فات موعد الإعادة: ‹اليوم›» and the card sorts first in its rank; otherwise `nextMeeting(today)` → «تُعاد في» while something is open, «التحديث القادم» when nothing is. A card never shows two deadlines.

### 3.3 Sections
Order and number (only those that exist, numbered 1..n): 1 «التاريخ» (dates) · 2 «الوقت والمكان» (place) · 3 «أعضاء المجلس» (members; one tab per requirement) · 4 «الوثائق» (docs) · others by sort_order · last «العائق». Same-kind requirements share a section with their titles as subheads.

**What is asked now.** A *council card* is a card with a `members` requirement. On it dates, place, members and docs are always shown, numbered and due, whatever their gate, because his paper is one form returned on one day. Everything else, and every kind on other cards, follows the 118 gate rule with `lead` (dates, place, docs: 1). What is not due goes to «لاحقاً»: no number, not in «ن من م», not in ranks 2 to 4 or the bar. A returned row brings its section out of «لاحقاً». This rule lives in `cardNow`, so the office's «عليه الآن» is the same list.

- **التاريخ.** With an offer: «المقترح مناسب» (with the day) or «البديل» (one day). Without: «اقترح يوماً إلى ثلاثة في ‹فبراير›، والمكتب يختار» and up to 3 days. He already has more than one live day: the list form. Chosen: «اختار المكتب ‹اليوم›».
- **الوقت والمكان.** الوقت (example «مثل 7:00 مساءً»), المكان («القاعة والمدينة»).
- **أعضاء المجلس.** Each row: المقعد، الاسم، الجهة، then مؤكد / بانتظار الرد / معتذر. A folded row shows name, org and answer.
- **الوثائق.** من يجهّزها، جاهزة في (اختياري).
- **العائق.** المطلوب، ممن; or «لا عائق». A received blocker cannot be withdrawn, only answered with «لا عائق».
- decision: three choices; day shown for the first two; old free text above them as «كتبت: …», not copied into the note.
- **Written by someone else** (one-answer kinds, `mine:false`): shown as «سجّله غيرك: …» and counted. One action «عدّله» copies **all** its fields into a new row of his own; the server replaces the other row with that full copy.

**Counting members**, one formula in `membersInfo` for both pages:
- `have` = `filled` − confirmed rows whose stage is declined + proposed rows that are not declined + his valid unsent names (a returned row he has corrected counts here). Returned rows, anyone's, never count as they are.
- Rows shown: every live row (confirmed, sent, returned, declined, draft); then «مقاعد عيّنها المكتب: ‹ن›» for `filled` minus the confirmed rows; then `max(0, needed − have − his own uncorrected returned rows)` blank rows; then «أضف اسماً» up to 60. So one apology or a colleague's returned name opens one blank row, and seats the office filled are not asked again.
- Complete = `have ≥ needed`. The office's "seats are full" = `filled` − confirmed declined ≥ `needed`.

**State words, exactly**, first match wins:
| state | words | when |
|---|---|---|
| back | أُعيد بسبب: ‹السبب› | a returned row of his with no unsent replacement |
| device | محفوظ في جهازك | any unsent row |
| empty | فارغ | nothing counted, or `moved` |
| waiting | لم يُقرَّر بعد | a decision stored as waiting; not complete, not counted in «ن من م» |
| office | عند المكتب | counted rows at the office |
| ok | أكّده المكتب | complete, and every counted row ok or confirmed |

Suffix « · 2 من 6» when members/list are incomplete.
**moved** = `req.offer` is set, his live entry **has** an `offer`, it differs from `req.offer`, and the entry's `on` is not `req.offer`. Line «تغيّر اليوم المقترح. اختر من جديد»; his earlier day stays visible. An entry without `offer` is never moved: it is «عند المكتب».
**Blocker** state comes from the last answer ever received, with its day and the office's reply under it: an open blocker or «لا عائق» is «عند المكتب» until he changes it. It is empty only if he never answered, and a new week never reopens it; the weekly need is rank 5 alone.
Progress «ن من م» = numbered sections complete on device or at the office.

### 3.4 Guide (`guide(cards)` in card-rules.js; used by home, card panel, bar and receipt)
| rank | reason | line | button |
|---|---|---|---|
| 1 | back | أُعيد إليك: ‹القسم› | صحّحه |
| 2 | send | اكتملت ولم تُرسل | راجعها وأرسلها (on the card: أرسل البطاقة) |
| 3 | moved | تغيّر اليوم المقترح | أجب عنه |
| 4 | fill | المطلوب الآن: ‹أول قسم مفتوح› | ابدأ / أكمل (if begun) |
| 5 | week | تحديث الأسبوع | اكتب التحديث |
| 6 | done | لا شيء عليك الآن | (none) |
- Ranks 1 to 5 add «قبل ‹اليوم›» with the effective day of 3.2, or «فات موعده ‹اليوم›».
- `send` = something unsent and no numbered section open. An empty «العائق» and a `waiting` decision do not block it.
- `fill` takes sections in order. «العائق» is asked here only if he never answered it, and last. A `waiting` decision is skipped while `updatedThisWeek(mine_at)`, then asked again with the line «هل صدر القرار؟ ‹العنوان›».
- `week` = no update of his in this cycle (`updatedThisWeek(mine_at)` false).
- Within a rank: passed day first, then earlier effective day, then begun before not begun, then server order.

### 3.5 `js/card-rules.js` (LINK owns; frozen exports) and `js/card-store.js`
All 118 exports stay with their signatures (the office uses `newDraft`, `cardBody`, `draftError`, `sendBody`, `reqRows`). New or extended:
```js
ANSWERS = {agreed:'مؤكد', approached:'بانتظار الرد', declined:'معتذر'}; CHOICES = {accepted:'اعتُمد', declined:'لم يُعتمد', waiting:'لم يُقرَّر بعد'}
STAGES += declined:'معتذر'; KINDS += place, docs (lead: 1 on both, like dates); KINDS.decision handles choice, or plain text when the row has no choice key; LIMITS += {org:80, time:60, from:80}
LOST_WHY = {…table below…}
wireRow(req, row, stored) -> entry body, exactly as 1.2 «What a new client sends»; waiting -> on ''; choice changed -> only a newly typed on
   dates -> offer: row.offer if the row has that key; else stored.offer when `on` is unchanged; else req.offer
sameAnswer(req, row, stored) -> bool (compares offer too when the row has that key)
membersInfo(req, rows?) += {have, out}     // out = confirmed rows with stage declined
councilCard(card) -> bool ; cardNow: on a council card dates, place, members and docs are always due
headOf(card, today) -> {who, dateLabel, date, partner, dayLabel, day, late}
sections(card, rows, upd, today) -> [{key, n, title, label, reqs, state, words, have, need, done}]
guide([{card, secs, unsent}], today) -> [{id, rank, reason, line, button, sec, day, late}]
rowError(req, row, today) ; «البديل» without a day, req has an offer: «اختر اليوم البديل، أو اختر «المقترح مناسب»»
newDraft += from:'' ; cardBody emits blocker {text, from?, with?} ; draftError checks `from` (80, label «ممن») ; openBlocker += from (from ?? blocker_from)
draftError, dates limits: only rows with mine !== false when the requirement has an `offer` key (119), all rows otherwise (118)
```
`row.offer` is written by the control that answers the day («المقترح مناسب», «البديل», a typed day) **even when the day is the same**, so insisting on the earlier day is a new answer. Editing only the time does not set it, so the old `offer` stays. The office form follows the same rule: it sets `row.offer` only when the day field is touched.
`label` (step strip): fixed names for the five; otherwise the title without a leading تسمية/انعقاد/قائمة/اختيار/تحديد, whole words only, at most two; equal labels take one more word, then «(2)».

Reasons for what did not arrive, one table for receipt, home and card:
| why | text |
|---|---|
| confirmed | أكّده المكتب قبل وصوله |
| chosen | اختار المكتب يوماً قبل وصوله |
| closed | أُغلق هذا المطلوب قبل وصوله |
| taken | سجّله غيرك |
| gone | لم يعد هذا مطلوباً |
| card | لم تعد هذه البطاقة معك |
| (none, 118 DB) | تغيّر عند المكتب قبل وصوله |

`js/card-store.js`: pure, no DOM, no fetch.
```js
createStore({read, write, now, uuid, old, others, erase}) -> s   // read():string|null, write(string):bool, old(): the previous page's JSON|null
                                                     // others(): [{key, raw}] the other mw.card2.* records, erase(key)
s.put(card, req, slot, patch) -> {id, saved}         // req = the requirement from the page; slot '' for one-answer kinds, 'closed' for «اكتملت القائمة», row id otherwise
s.clear(card, req, slot)                             // removes, or {remove:true} if the office has it or may have it
s.note(card, field, value)                           // field: done | next | block {block:'no'|'yes'|null, blocker, from, with} | gate {id,on,evidence}|null
s.rows(cardId) ; s.upd(cardId) ; s.unsent() -> [cardId]
s.begin(cardIds, {nothing}={}) -> {key, body}|null ; s.landed(key, reply) ; s.failed(key, code) ; s.trying() -> {key, ids, sure}|null
s.adopt(page)                                        // every page read, first load included
s.merge(raw)                                         // the browser's storage event
s.lost() -> [{id, card, title, text, why, at}] ; s.forget(id)
s.left() -> {cards, text}|null ; s.take()            // unsent text under his previous link (invariant 9)
```
Stored at `mw.card2.<sha prefix of the token>`: `{v:2, who, cards:[id], rows:{"card|req|slot":{id,val,at}}, upd:{"card|field":{val,at}}, cut:{key:at}, try, lost}`. `at` = max(now, last at + 1). The weekly note is kept **per field**, so typing «القادم» during a send never holds back a «تم» that arrived.

Invariants:
1. **One exit:** `drop(key, why)` is the only code that deletes a row or a note field. `sent`, `cleared`, `same`, `moved` delete; `confirmed`, `chosen`, `closed`, `taken`, `gone`, `card` first copy the text to `lost`. Lost shows on home and card: «لم يصل إلى المكتب: ‹القسم› · ‹النص›» + reason + «انسخه» + «حذف». Never removed by age.
2. `sent` only when the key's `at` equals its `at` in `try` **and** the page just read shows it: a row by its answer, a note field by the arrived update. Never trust `skipped` alone: it is empty on a repeated key. Typed since → that key stays, the others go.
3. Every write re-reads storage and merges per key, newest `at` wins, `cut` beats older rows. An identical result is not written. Opening a screen writes nothing.
4. `try` = `{key, body, ats, base:{card:mine_at}}`. Same body → same key. A changed body first needs the old attempt settled: read the page.
   - **119:** it arrived if an update with `mine` has `key` = `try.key`. Exact, also when the server skipped rows. A body that is only `{id}` arrived if `mine_at` > `base`.
   - **118 (no `key`):** it arrived if the card has an update with `mine`, `at` > `base`, the same cleaned done/next/blocker/no_blocker/gate, and `recs[].req` a **subset** of the sent requirements (not equal: skipped rows leave no rec); if the sent note was empty, at least one sent requirement must be in `recs`. No `base` (converted record) → only his newest update is compared.
   - Not found although all six newest updates are newer than `base` → unknown: resend the **old** body with its own key (the server ignores a repeat), then go on.
   - Arrived → every sent key is settled from the page (shown → `sent`; else it stays, or goes to `lost` by its server state), and the difference is sent with a new key. Not arrived → the attempt is discarded, rows stay. Page cannot be read → nothing is sent: «لم نتأكد من وصول إرسالك الأخير» + «أعد الإرسال».
5. `clear` with an unsettled `try` or a stored answer writes `{remove:true}`; `adopt` drops it as `same` if the server has no such row.
6. `adopt`: entry confirmed → a stage/org-only difference stays as a stage-only row, anything else goes to lost (`confirmed`); requirement gone → `gone`; card gone → `card`; day chosen → `chosen`; a gate report whose gate is gone or completed → `gone` / `closed`. An ok'd single answer does not block a correction.
7. The plan's «القادم» is never stored: shown as «في الخطة: …» with «استعملها», which is typing.
8. `failed`/`landed` with a key that is no longer `try.key` (another tab settled it) → caller re-reads the page; never throws.
9. Drafts belong to the link, and a renewed link finds them: the record keeps `who` (page.person) and its card ids. `left()` returns a record from `others()` with the same `who`, a card id on this page, and unsent rows or notes: «كتبت في رابطك السابق ما لم يُرسل» with «استعمله هنا» and «انسخه». `take()` settles that record's `try` first (invariant 4), then moves keys through `put`/`note` (what is already here wins), and erases the old record only after a successful write. Never shown for another person.
10. `old()` (the 118 page's record) is converted once and removed only after a successful write: `drafts[card].entries` → rows; done, next, blocker, with, gate → note fields; every `forms[req]` with a name → a member or list row (its own id, or a new one); a draft whose `cardBody` equals its `from` is dropped (it already arrived); `last`, **with or without `fail`** (the page may have closed mid-send), → `try`, whose `ats` cover the keys equal to what was sent. The old `plan` is ignored.
11. `begin` is null with nothing unsent, except `{nothing:true}`: bodies `{id}` for cards without any unsent row or note, same key rules. A card with unsent text is never sent as «لا جديد».

Send with errors: `stale` → read the page, `adopt`, show lost, keep the rest ready; `contact`/`long`/`invalid` → the field's message; `rate`/`off`/`server`/timeout 25 s → `failed`.

### 3.6 Receipt (per card: `receipts[cardId]` in memory; back to a card without one shows the card)
«وصلت بطاقة ‹الاسم›» + time; list of what arrived, from the reread page («سُجّل «لا جديد»» for a card sent with nothing); «يردّ عليك: المكتب»; what did not arrive, by name, with its own reason from the 3.5 table: «لم يُسجَّل ‹القسم/الاسم›: ‹السبب›» + «انسخه»; next card from `guide` («التالية عليك: ‹الاسم› · ‹السبب›» + its button); «عد إلى البطاقة». There is no «عدّل ما أرسلت»: sections are edited in place, and a new weekly line is a new update. Sending several: one line per card, and a card with a lost row is never listed as «وصل» without naming it.

### 3.7 Print («اطبع البطاقة», `js/card-print.js`, A4 landscape)
- As owner-card-1.png: cream page; «بطاقة تجهيز المجلس التأسيسي» small over the card's name (no members section: «بطاقة ‹النوع›»); mark `/icons/mark-gold.svg` + «منظومة · CMO» in text; dark strip with the head cells and gold day cell; white numbered boxes, 1|2, 3 full width, others, 4|5; empty answers as blank lines for handwriting; «تاريخ التعبئة»; footer «بطاقة تجهيز المجلس · خطة منظومة 2027 · تُعاد إلى CMO».
- Box 1 with an offer: «المقترح مناسب ☐ (‹اليوم›)» and «البديل»; without: three blank day lines.
- **One page** up to 12 member rows in all: two councils are two compact tables side by side in box 3, each under its council's name. Boxes 4|5, «تاريخ التعبئة» and the footer are always on page 1. Only rows beyond that go to page 2, which repeats the head.
- Shows office + device values, no reasons, no replies, no lost text.
- On the button and on `beforeprint`, `history.replaceState` removes the hash (the browser's own header would print it) and `afterprint` restores it; `document.title` is the card's name. If printing has not started 1 s after the tap (no `beforeprint`), restore the hash and say «الطباعة لا تعمل من داخل هذا التطبيق. افتح الرابط في المتصفح».

### 3.8 Look and access
Teal strip, cream ground, white boxes, dark numbered circles, one gold action; tokens only. `input:placeholder-shown, textarea:placeholder-shown {direction:rtl}` with `dir="auto"`. Grids `minmax(0,1fr)`; below 345px the three answers stack. The members tab is fixed when the card is entered (first incomplete) and changes only by his tap. Redraw keeps focus, caret and scroll. Errors sit at the field, focused, `aria-describedby`. While a text field has focus and `visualViewport.height` < 420, the sticky bar collapses to the one-line save state; fields have `scroll-margin-bottom` equal to the bar's height, so the bar never covers the field being typed in.

---
## 4. Office side («الخطة ← البطاقات», person file, council board)
- **Shows:** org and answer in the members panel. Declined rows have no confirm box, are not counted as waiting and never enter «أكّد الكل». A confirmed seat whose stage is declined: «اعتذر بعد التأكيد» and the link «فرّغ مقعده من صفحة المجلس» (`#council?id=…&sec=seats`, where emptying already has undo); once emptied the row leaves the card and a replacement can be confirmed. place: time · place; docs: who · «جاهزة ‹اليوم›»; decision: word · day · note, or the old free text; «أكّده المكتب» when ok; blocker «من ‹ممن›». Head line (`headOf`) read-only on the card; a stored offer that has passed shows «اليوم المقترح مضى».
- **cardView** adds on a 119 DB: `head` (`who` from `mainOf`, else the brand owner), `owner`, requirement `offer` (same past-day rule; the stored value stays in `row.offer_on`), entry `org,time,choice,offer,ok`, so `headOf`, `sections` and `draftError` work unchanged. On a 118 DB it adds none of them. «نقص» and «اكتملت» use the members formula in 3.3.
- **Waiting count** = proposed members (not declined) and days + recorded place, docs and decision rows with choice accepted/declined, without `ok_at` (`cardAnswers` only). A `waiting` decision has no «تأكيد» and is not counted; it can be returned with a reason. date, text, tick, list can be confirmed but are not counted as waiting, so the live cards gain no backlog; `waitingOf` is the only source.
- **Dates chip:** on = offer now → «وافق على المقترح»; e.offer = e.on and ≠ the current offer → «وافق عليه قبل تغيير المقترح»; otherwise with e.offer → «بدل ‹المقترح›»; no offer → none.
- **Actions**, beside their row at 1280: «تأكيد» (`decide`; a list: «تأكيد القائمة» sends its rows that are not ok yet), «أعده بسبب» (`decide` with a reason for single kinds and lists on 119; `return` for members and on 118), members and dates as today. After choosing a day: «… وثُبّت في الخطة», and when `gate_on` ≠ the day: «البوابة على ‹gate_on›، آخر يوم مؤكد». Every action offers «تراجع» with the server's undo object (`rows: []` → «مؤكد من قبل», no undo); refused ones show the server's text and re-read the card. «القيادة» reads only; offline refuses.
- **«حدّث نيابة عنه»:** same kinds and fields, `wireRow` builds each entry; «ممن» is the free `from`; a choice change empties the day; editing only the time of a day keeps its offer. Form drafts stay in `ui.forms`; rows in `skipped` stay in the form with «لم يُحفظ: ‹السبب›» (3.5 table).
- `wb_card_edit`: add `editHead(store, card, patch, seen, after)` in cards-actions.js and its mirror, tested, **with no screen**.
- **Local mirror** (`cards-local.js`): every rule in 1.2–1.5 and 2.7 including `gate_on` and the per-person limits, memo in `s._cardGateMemo` (not exported in backups). `mw-local-cards='0'` = before 118 as today; new value `'118'` = a 118 database (no new columns, no `head`, no decide/edit).
- **Keep new columns out of copies:** library drop list (`card_partner`, `card_return_on`), `CARD_COLS` and a second list for 119 in realtime-tables (items 2, card_reqs `offer_on`, card_updates `blocker_from`, card_entries 5; place/docs requirements and their entries are not sent to a 118 DB and are listed in the restore report), log labels: `card_partner:'الشريك أو الجهة'`, `card_return_on:'تُعاد في'`, `offer_on:'اليوم المقترح'`. `baseline-model.js` needs no change because the memo is not a column; a test asserts it.

---
## 5. Ownership (no file has two owners)
| DB | LINK | OFFICE |
|---|---|---|
| supabase/migrations/v6_119_card_answers.sql | card.html | js/views/plan-cards.js, css/plan-cards.css |
| docs/sql/v6_119_verify.sql, v6_119_rollback.sql | js/card.js | js/cards-model.js, cards-actions.js, cards-local.js, cards-live.js |
| scripts/check-sql-defs.mjs (ALLOWLIST: write, view, dates, undo) | js/card-rules.js | js/components/card-links.js, card-people.js, person-cards.js, js/council-board-model.js |
| docs/SQL_CURRENT_DEFS.md (generated) | js/card-store.js, card-draw.js, card-print.js (new) | js/data/local-adapter.js, supabase-adapter.js, outbox-adapter.js, realtime-tables.js |
| tests/sql/card-answers.mjs, card-gates.mjs (new); tests/sql/plan-cards.mjs (only the `CARDS_119` switch below) | css/card.css | js/library-model.js, js/activity-log-model.js |
| tests/audit-coverage.test.mjs (EXCLUDED memo) | tests/card-rules.test.mjs, card-store.test.mjs (new) | tests/cards-model/live/review.test.mjs, tests/e2e/cards.e2e.mjs, person.e2e.mjs |
| .github/workflows/tests.yml (its own SQL suites only) | tests/fixtures/card-open.json, tests/e2e/card-link.e2e.mjs, card-drafts.e2e.mjs (new) | tests/sql/card-contract.mjs (new), docs/PLAN_CARDS.md |

**Hand-off order** (each step pushed at once; nobody waits for the rest of a step's owner's work):
1. LINK: `card-rules.js` with its tests. OFFICE takes the file as is and never edits it; later fixes reach OFFICE only by merging LINK.
2. DB: a first working v6_119 (columns, write, view, decide, edit, undo), before its gate tests.
3. LINK: `card-store.js` with its tests.
4. OFFICE: merges 1 to 3, then writes `card-contract.mjs`. Until then it builds against `card-rules.js` and the mirror.

- tests.yml: DB adds `card-answers`, `card-gates` and a second run of `plan-cards` with `CARDS_119=1` to the SQL chain. The coordinator adds `card-contract.mjs` (same chain) and `card-drafts.e2e.mjs` (after `card-link`, group consistency) at merge, when the files exist.
- Coordinator at merge only: `node scripts/gen-sw.mjs`, version, CHANGELOG, `check-migrations --add` after the live run. No builder commits sw.js. Until merge the offline and audit-label tests may fail in a single branch; say so in the report.
- Nobody touches: 118, docs/sql/v6_118_*, supabase/functions/card, js/baseline-model.js, css/tokens.css, config.js, CLAUDE.md.

**Required tests**
- `plan-cards.mjs`: `CARDS_119=1` applies v6_119 after v6_118 and runs the whole 118 suite on the rewritten functions. Only expectations this spec changes are branched: view keys, `skipped` with req and why, per-person day limits. Without the switch the suite is unchanged.
- `card-answers.mjs`: 1.2–1.6 through the real SQL with stricter live-like constraints. Named cases: old-page bodies on the new DB (`{text}` on a docs row with a day, on a place row with a time, on a decision row with a choice); stage `declined` refused at confirm with the name; returning place/docs/decision after only the time, day or choice changed → stale; two offices confirming one list, then both undos; waiting decision not confirmable; edit: a requirement of another card → stale and nothing saved, 5 → 6 then undo, null → 4 then undo, no council, above and below the council's seats, undo of a passed offer; offer in the view before and after its day; `updates` keeps an old blocker; link-only rules (`taken`, `closed`, two people on one day); fills: a card with the previous gate open (rows made), the council gate completed or a past confirmed day (none), a requirement with waiting days (no offer); exact view keys; no memo or token in view, audit, realtime; apply twice; rollback → the 118 suite's main calls → re-apply with an answered place, an answered docs and a withdrawn entry; every verify value, also after restoring an archived card.
- `card-gates.mjs`: seeded random confirm/undo/plan edit/outside/complete/reopen over 3 requirements on one gate, checked against a 20-line JS model including the sibling states, 8 seeds × 130 steps; the fill from a 118 history: same-day, hand move to the proposed day then confirm, nested confirm + undo pairs, and rollback → 118 confirmations → re-apply.
- `card-rules.test.mjs`: council card with members on the first gate and dates/place/docs on the next → five numbered sections in order, all due; a later `text` stays in «لاحقاً»; members counts (one declined → one blank; 4 seats by the office → two blanks; confirmed then declined; a colleague's returned name); guide order, `send` with an empty العائق, a new week → `week` and still «5 من 5», waiting decision asked once a week; one effective day; labels; lost reasons.
- `card-store.test.mjs`: seeded random typing (every weekly field included), clearing, sending, lost reply, reload, two tabs, renewed link, office confirm/return/removal/offer move, 200 seeds × 80 steps. After each step: every typed text not cleared by him is in rows, in notes, at the office, or in lost; no text twice in updates; no key with two bodies. Named cases: another weekly field typed while the send is pending; lost reply + one skipped row + new typing → one update; the 118 fallback of the same; «لا جديد» retried with one key; 118 page records with an open form, with `from` unchanged, and with `last` with and without `fail`.
- `card-contract.mjs`: bodies made by the store's `begin` and by the office's `cardBody`, both built with `wireRow`, go through the real `wb_card_office_send` and through `runCard`; replies, refusals and views must match, on 119 and on `'118'`. Views are compared on the 1.3 keys only (`cardView` has more), leaving out `mine`, `role` and `key`. Cases include: clear time, clear الجهة, clear docs day (the store is clean afterwards); the earlier day insisted on after the offer moved (`offer_seen` = the new offer); a time-only edit (keeps the old one); «عدّله» on a colleague's place (both fields survive); `recs` without day or choice.
- e2e: link at 320, 360, 390 with CSP and axe, including a one-card person at 320x568 (sentence, day, button in view) and 320x300 with a member name focused (`elementFromPoint` at the field's centre and bottom edge is the field); print PDF text has no token and no `card#`, a 2x6 card is one page, no `beforeprint` → the message; office at 1280 and 390, including «اعتذر بعد التأكيد» → emptied on the council page → replacement confirmed.

---
## 6. Findings → rule → test
| # | Finding | Rule | Test |
|---|---|---|---|
| 1 | answering flips the council tab | 3.8 tab fixed on entry | card-link: sixth name + «مؤكد»; correct a returned name in the other tab |
| 2 | two tabs erase drafts | store inv. 3 | card-store random; card-drafts two pages |
| 3 | decision day filled from «لم يُقرَّر بعد» | 1.2(4), wireRow | card-answers waiting → null; card-rules |
| 4 | back shows another card's receipt | 3.6 per card | card-link back gesture, two cards |
| 5 | cannot insist on the earlier day | `row.offer` set by the control (3.5) | card-contract; card-link offer moved |
| 6 | skipped text erased, «وصل» | store inv. 1, 2; 3.6 | card-store; card-drafts send-all with a removed requirement |
| 7 | returned name counts as filled | 3.3 counting members | card-rules colleague's returned row |
| 8 | undo after a lost reply leaves the answer | store inv. 4, 5 | card-store; card-drafts tick, lose reply, untick, resend |
| 9 | stale «القادم» joins a later send | store inv. 7 | card-store open weekly, send another field |
| 10 | complete unsent card ranks last | 3.4 rank 2 | card-rules guide order |
| 11 | old decision text hidden | 3.3 «كتبت: …» | card-link fixture without choice |
| 12 | folded row hides the organisation | 3.3 folded row | card-link fold after typing الجهة |
| 13 | office empty docs day → date error | 1.2(1), wireRow | card-contract office payload; mirror equal |
| 14 | waiting → accepted keeps old day (both pages) | 1.2(4), wireRow, 4 form | card-contract; cards.e2e choice change |
| 15 | send-all says «وصل», text gone | store inv. 1, 2; 3.6 | card-drafts confirmed meanwhile, two cards |
| 16 | apology after confirmation dropped unnamed | 1.2(5) stage-only accepted; 3.6 names rows | card-answers; card-store inv. 6 |
| 17 | empty fields read from the left | 3.8 placeholder rule | card-link computed direction, every empty field |
| 18 | complete unsent card missing from «التالية عليك» | guide used by the receipt | card-rules; card-link receipt |
| 19 | wrong error after «البديل» | rowError text | card-rules; card-link |
| 20 | overflow at 320 | 3.8 grids, stacking | card-link scrollWidth of page and each section at 320 |
| 21 | step names cut or ambiguous | `label` rule | card-rules label table, uniqueness |
| 22 | typed correction vanishes on confirmation | store inv. 1, 6 | card-store; card-drafts confirm while typing |
| 23 | «عدّل ما أرسلت» wipes later typing | no such action (3.6) | card-link button absent; typing after the receipt stays |
| 24 | weekly update sent twice | no such action; store inv. 2 per field, 4 by `key`, 11 | card-store «no text twice», its named cases |
| 25 | first tab stuck on «نرسل…» | store inv. 8 | card-drafts second tab settles first |
| 26 | office edit clears offer_seen | 1.2(2), wireRow | card-contract time-only edit |
| 27 | accepted day shown as «بدل» itself | 4 dates chip | cards-model four cases |
| 28 | confirm while the requirement moves | 2.7 reread, stale | card-gates: the reread branch, the test replaces `wb_card_gate` (called between the two reads) with one that moves or removes the requirement; undo too |
| 29 | gate memory in snapshots, log, library | memo is a closed table | card-answers snapshot hash, audit and view before/after; verify `memo_closed` |
| 30 | fill skips a day equal to the gate's end | 2.8 counts entries, not log rows | card-gates both routes, then an earlier day: the gate stays |

---
## 7. Rejected
Every reported problem was checked against the code and was real. These proposed changes were not taken, or only in part:
| Proposal | Instead | Reason |
|---|---|---|
| Redefine `wb_card_return` with a JSON `p_seen` | `p_reason` on `wb_card_decide` (1.4) | one new function instead of a fifth renamed copy with its own grants, verify and rollback; the stale-`ok` half is solved by the definition of `ok` in 1.3 |
| `decide` replies `{ok:true, already:true}` without undo | `rows: []` | one reply shape for every call |
| Send `''` only for a field that had a stored value and is now empty | every owned field of a stored row (1.2) | same result when alone, and still right if a second tab or the office changed the row meanwhile |
| Head edit: the office passes the stored `needed`, compared with the stored value | effective number compared on both sides (1.4) | covers the same undo cases without asking the screen to know whether a number is stored or inherited |
| Requirements of the five kinds on a later gate get only `lead: 1`; or members take the lead of the first dates | `lead: 1` on place and docs **and** the council-card rule (3.3) | the lead alone hides a second council two gates away, which is on the same paper; on cards without members the gate rule stays, so nobody is asked months early |
| العائق never appears in rank 4; or is open until answered and blocks rank 2 | asked once in rank 4, last, only if never answered; never blocks rank 2 (3.4) | otherwise «4 من 5» would sit beside «لا شيء عليك الآن», or a full unsent card would lose its send button |
| Recognise an arrived send by comparing its content | the `key` in the view; content only on a 118 DB | exact, and short enough to test |
| Offer old `mw.card.*` records of an earlier link by person | only `mw.card2.*` records (inv. 9) | the 118 record holds no person, so on a shared phone it could show one person's text to another. The same link's 118 record is converted (inv. 10) |
| Blank member rows = needed − filled − unconfirmed | also minus his own uncorrected returned rows (3.3) | he corrects that row in place; a second blank beside it would ask for a seventh name |
| Undo of dates decides on «a = b» | on «b = the dates we set» (2.7) | a day confirmed while the gate was completed must be undoable although the gate never moved |
| Drop the memo table on rollback | it stays, closed (part 2, rollback) | after confirmations made on 118 between rollback and re-apply, the log alone can lose the plan's original date |
| DB adds the CI lines of all suites | DB its own, coordinator the rest | the other files do not exist on the DB branch, so its CI would fail |
| Refuse «below the council's seats» with the «للمجلس ن مقاعد» text | its own sentence (1.5) | the cause is different: seats filled from outside the list |

---
## 8. Contract amendment A (after the review of v6_119; overrides the parts above)
A1. `wb_card_gate_calc` and every one-time-fill subquery count only requirements with `r.item_id = g.item_id`.
A2. `offer_on` fill uses the gate's ORIGINAL dates (memo first): a whole-month gate shortened by a confirmed day never gives an offer.
A3. `wb_card_edit` seats guard («في المجلس مقاعد من خارج هذه القائمة») applies only when the list now counts the whole council (`needed` null or ≥ council seats) and never on undo; an unchanged seats value is never refused.
A4. `wb_card_members` rows and `wb_card_return` accept optional keys/values for the organisation and answer shown. Members: each row may carry `org` and `stage`; when the KEY is present (null allowed) it is compared under the lock; different → that row is `gone`, as for a changed name. Return: new optional last argument `p_seen_more jsonb DEFAULT NULL` (`p_seen text` stays the name) = `{"org":…,"stage":…}`; when given, each present key is compared; different → «تغيّر المطلوب. حدّث الصفحة» (stale). Absent = 118 behaviour. The new office always sends both (on a 119 DB only). Exactly one callable signature of each function may remain, so PostgREST is never ambiguous.
A5. place/docs: a NEW row, when a live row exists for the same requirement (whoever wrote it, the same person included): each ABSENT key (time, text, on) is taken from that row before it is withdrawn; present and empty clears. So after «عدّله» (a copied row) the client sends EVERY owned field, empty ones as "". Draft rows made by «عدّله» must therefore be marked as copies, and wireRow treats a copy like a stored row.
A6. docs day: refused as past only when it differs from the stored day; the same rule in rowError and in the mirror.
