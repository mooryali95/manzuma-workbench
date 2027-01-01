# BUILD SPEC: «وحّد» (one record per work) and the card head editor

Worktree `/home/user/mw-uni`, branch `claude/unify-head`, from main 6.179.0. Second version, rewritten after review. Written from reading the files only: no test, database or migration was run.
Part H lists what the builders must still check. SQL files named without a folder are in `supabase/migrations`. `M118` = `v6_118_plan_cards.sql`, `M119` = `v6_119_card_answers.sql`. Rejected review findings are in the appendix.

## 0. Decisions in one page

1. **One new migration, `v6_120_unify_head.sql`.** It needs v6_119 and stops with a clear message without it. It never edits v6_119.
2. **The server does the unify.** One SECURITY DEFINER function, one transaction, platform owner only. Precedent: `wb_merge_councils` (v6_115:728-787). A browser merge would miss rows hidden by row security and could not be atomic.
3. **The plan's record always survives.** The old one is archived and carries `unified_into` = the survivor's id. The old one is never a plan work, and the survivor always is. So `unified_into` is always **one hop**: no chains, no cycles.
4. **Journal.** Every changed cell is stored with its value before and after. Undo restores a cell only if it still holds our value. What changed later stays and is reported.
5. **Unify waits only for its first lock**, when it holds nothing. Every later lock is taken or refused at once. This removes the deadlocks with card sends, decisions, task inserts and head edits.
6. **Late writes are never lost on a hidden record.** The server either sends them to the unified record or refuses them clearly.
7. **Nothing is automatic.** The platform only asks «هل هما عمل واحد؟».
8. **Head editor:** changing values uses the existing `wb_card_edit` (works with v6_119 alone). Adding, removing, reopening a confirmed day and the link holder's request need v6_120.
9. **Link request:** its own small table `wb_asks` (item, person, send key, text, reply), one row per request with its own reply (changed after review: on `wb_card_updates` a reply to a blocker closed the request, and the reply reached the card's other people). The edge function passes the request body through unchanged (supabase/functions/card/index.ts:43-50), so it is not redeployed.

### Names
Do not use `merged_into` (the log treats any row holding that key as a move, v6_114:185), nor a new table named `wb_card_*` (M119's closing check counts policies and published tables LIKE `wb_card_%`), nor an overload of `wb_card_members/return/dates/undo/decide/edit` (the same check counts exactly 6). Do not reuse `plan-unify` (js/plan-unify-model.js already means "one plan page"). New JS files are `work-merge-*`.

---

# PART A. «وحّد»

Short names: S = old work, P = survivor, Bs and Bp = their brands.

## A1. Data

```sql
ALTER TABLE wb_items  ADD COLUMN IF NOT EXISTS unified_into text;   -- no FK; the delete guard (A6) protects it
ALTER TABLE wb_brands ADD COLUMN IF NOT EXISTS unified_into text;
-- plus one partial index on each: WHERE unified_into IS NOT NULL
```
Readable with the row, so every client can redirect, and realtime already carries both tables.

**Table `wb_unify`**

| Column | Meaning |
|---|---|
| `id uuid` PK, `seq bigserial` | the run, and its order |
| `a`, `b text` | for `done`/`undone`: old id, survivor id. For `not`: the pair, smaller id first |
| `state text` | `done`, `undone`, `not` |
| `brand_a`, `brand_b text` | set when the brand tick was used |
| `cells jsonb` | ordered journal (A4) |
| `note jsonb` | counts for display; `{"restored":true}` for a run rebuilt from a backup (A10) |
| `by_user uuid`, `at`, `undone_by`, `undone_at` | |

Partial unique indexes: one `done` per `a`; one `not` per `(a, b)`. CHECK `a <> b`.
RLS on, **no policies, no grants** to anon, authenticated or service_role. It is read only through `wb_unify_state()`. So it is in no load, realtime, backup or table list. Add it to `EXCLUDED` in tests/audit-coverage.test.mjs:13 with a reason («سجل التوحيد نفسه، وأثره مسجّل على صفوف الأعمال»). The journal may hold a finance row, which is why nobody can select it.

**The old record afterwards:** `status='archived'`, `archived_at/by`, `archived_prev_status`, `archived_batch='unify-'||run`, `unified_into`, `brand_id` NULL, and `ref_code`, `ref_code_batch`, `planner_project_id` NULL if they moved.
- Clearing `brand_id` is needed twice: `uq_wb_items_brand_entity` tests `is_active`, not archive (v6_10:42-44), and `brandOrigin` takes the oldest product with the brand even if archived (js/store.js:1286-1290).
- If S was archived before the unify, its `archived_batch` is replaced (journalled). Otherwise «استعادة» of its old batch (js/store.js:1222-1224) would try to bring it back with the others.

## A2. Functions

All: `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL … FROM public, anon, service_role`. The first six are granted to `authenticated` and begin with `wb_current_role() IS DISTINCT FROM 'owner'` → 42501 «التوحيد للمالك وحده».

| Function | Returns |
|---|---|
| `wb_unify_state()` | `{not:[[a,b],…], done:[{from,into,at,run,brand_from,brand_into}]}` |
| `wb_unify_preview(p_from text, p_into text, p_opts jsonb)` | the plan (A7) with `seal` |
| `wb_unify_do(p_from text, p_into text, p_opts jsonb, p_pick jsonb, p_seal text)` | `{ok, run, into, moved:{…}}` |
| `wb_unify_undo(p_from text, p_run uuid)` | `{ok, kept:[{what, n}]}` |
| `wb_unify_not(p_a text, p_b text, p_on boolean)` | `{ok}`; idempotent both ways |
| `wb_unify_mark(p_pairs jsonb)` | restore only (A10): `{ok, marked, skipped:[id]}` |
| `wb_unify_plan(…)`, `wb_unify_lock(…)`, `wb_unify_put(…)` internal | one plan for preview and do; one lock order for do and undo; writes and journals |

`p_opts` = `{"brand": bool, "phases": bool}`. `p_pick` = `{ "<field key>": "old" | "plan" }`.

**Compare-and-swap.** `seal = md5(plan::text)`. The plan holds every compared value and the **sorted ids** of every row that would move, not only counts. `do` takes the locks, rebuilds the plan and refuses a different seal: «تغيّر شيء بعد المعاينة. راجعها من جديد» (hint `stale`). It also refuses if a listed question has no answer, or the answers hold an unknown key.

**No retry key.** A second call after a lost reply finds `unified_into` set. If the existing run has the same `a`, `b` it returns `{ok:true, again:true, run}`.

### Refusals (shown in the preview before any button)
| Case | Text |
|---|---|
| same id, missing, in trash, inactive | «أحد العملين لم يعد موجوداً. حدّث الصفحة» |
| either already unified | «وُحّد «…» من قبل» |
| survivor archived | ««…» مؤرشف. استرجعه أولاً» |
| survivor is not a plan work | ««…» ليس من أعمال الخطة» |
| old is a plan work | ««…» من أعمال الخطة، فلا يُوحَّد في غيره» |
| old (or Bs, with the tick) already holds another unified record | «وُحّد فيه «…» من قبل. تراجع عن ذلك أولاً» |
| old has `graduated_to_org_id`, or an entity was born from it | «تخرّج «…» إلى كيان، فلا يُوحَّد» |
| both have finance data (A7) | «للعملين بيانات مالية. أبقها في واحد منهما، ثم وحّدهما» with a link to each |
| pending proposal on either | «على «…» مقترح تعديل ينتظر اعتمادك. احسمه أولاً» |
| unsent approved change order on either | «على «…» قرار ينتظر وصوله إلى «رؤية». أعد بعد وصوله» |

"Plan work" on the server mirrors `inPlan` (js/council-board-model.js:16-29): `plan_lane` in the four lanes, or `card_type`, or `import_batch` starting with `p27-cards`. A unit test compares the lane list in the migration with `LANES`.
An archived old work may be unified; undo returns it to archived.
`wb_proposals` exists only in the live database (tests/audit-coverage.test.mjs:28; written at js/store.js:231-235): guard with `to_regclass` and EXECUTE. Change orders: rows of the view `wb_gov_change_decisions_due` (v6_75, v6_76).
Because the old work is never a card, `wb_card_send` cannot write to a card that was archived meanwhile (M118:470-479).

## A3. Locks

Rule: **unify and undo wait for one lock only, the first, while holding nothing.** Everything after it is `NOWAIT`. `SET LOCAL lock_timeout = '5s'`.

1. S: `FOR UPDATE`, may wait. It conflicts with the KEY SHARE of every foreign-key check, so an insert that already named S finishes first, and a new one waits for us.
2. Bs, if the tick is on: `FOR UPDATE NOWAIT`.
3. P, Bp, and every other work that will change, by id: `FOR NO KEY UPDATE NOWAIT`. Not `FOR UPDATE`: card sends in flight hold KEY SHARE on the card (M119:373-374 gives the same reason).
4. Home locks for those ids and their descendants: `pg_try_advisory_xact_lock(hashtextextended(id,107))`, the key of `wb_record_home` (v6_107:67-83), since `wb_home_changed` takes them later (v6_107:86-98).
5. Every other row that will move or change, `FOR UPDATE NOWAIT`, in the table order of A7 and by id.
6. Build the plan **from the locked rows**, compare the seal, write.

Any refused lock, 55P03, or 40P01 becomes «المنصة مشغولة الآن. أعد بعد لحظة» (hint `busy`), and nothing was written. A busy answer is normal, so the screen offers «أعد المحاولة».

No table is locked and no trigger is disabled. A table lock on `wb_decisions` cannot be made safe here: taken last it deadlocks with a change decision (v6_75:68-96, which inserts without locking the work), and taken first it deadlocks with `wb_record_decision` (v6_62:185-215, which locks the work and then inserts).

**Decisions.** `wb_decisions_stamp` puts `item_id` back on every UPDATE (v6_62:120-154). v6_120 re-creates it with one exception: when `current_setting('wb.unify_ctx', true) = '1'` **and** `current_user NOT IN ('authenticated','anon')`, `item_id` may change and every other rule stays. The function is not SECURITY DEFINER, so `current_user` is the real caller. The flag is set with `set_config(…, true)` only around the decision update, as the same function already does for `wb.void_ctx` (v6_62:140).

## A4. Order of writes and the journal

Journal entry: `{"t": table, "k": {key after the write}, "was": {col: value}, "now": {col: value}}`. Columns that belong together are one entry and go back together: the three responsible columns; client status, type and its stamps; a task's work and phase. A row we had to remove is `{"t", "gone": {whole row}}` (only the empty finance rows of A7). `wb_unify_put` accepts only tables and columns from a constant list; names go through `format('%I')`.

1. Children move. Done before archiving, so no child resolves to "no home" (v6_107 ignores an archived parent).
2. S is archived. Its snapshot before archiving (`wb_snap_on_archive`, v6_89:347-369) still holds the work and its phases.
3. S gives up `brand_id`, `ref_code`, `ref_code_batch`, `planner_project_id`, as applicable (they are unique).
4. P gets the filled and picked values.
5. Finance, phases, tasks, risks, links, members, grants, targets, meetings.
6. Brand part.
7. Decisions.
8. `unified_into` on S and Bs, then the `wb_unify` row.

**Server-stamped dates.** `contracted_at/by` are written by a trigger when the status becomes «متعاقد» (v6_29:36-61), and `orbit_stage_at`, `orbit_decision_at` when the stage or text changes (v6_3:20-36). When the owner picks the old value, a second UPDATE that touches only these columns carries the original dates over. Undo does the same.

## A5. Undo

Reads the run `FOR UPDATE`, requires `state='done'` and `id = p_run` (else «تراجعت عنه من قبل. حدّث الصفحة»), takes the locks of A3, and walks the journal **backwards**. So `unified_into` is cleared first and the A6 triggers let the rows return.

- An entry goes back only if all its columns still equal `now`. Otherwise it stays and is counted in `kept`.
- A moved row that was later deleted or moved elsewhere stays there and is counted. Edits to its other columns are never touched. Anything added to P afterwards stays on P.
- A phase that a card requirement or a gate report now uses stays on P and is counted. A task that returns without its phase, or stays while its phase returns, gets an empty `phase_id` and is counted (`task_phases`).
- A `was` value that points to a client, person, council, workshop, brand, concept or work that was deleted, merged or unified since is not written back (`wb_unify_dead`). The cell stays and is counted. S gives up its brand, its code and its planner link in three separate cells, so a dead brand does not hold the other two.
- S returns to the place it has now. What is dead in that place is cleared; if no portfolio is left it takes P's place, counted as `place`.
- Decisions: if a later decision on P supersedes a moved one, all moved decisions of that chain stay and are counted.
- S gets back its previous status and batch, including "already archived".

**Newest first.** Undo is refused when a later `done` run has the same survivor, the same survivor brand, an old work whose row this run changed, or an old brand or parent that this run must point back to: «وُحّد «…» بعد ذلك. تراجع عن الأحدث أولاً». Comparing single cells is not enough here: two runs can write the same cell, and the second undo would then leave a wrong value.

Other refusals: a value would break uniqueness «استُعمل «…» في عمل آخر بعد التوحيد. غيّره ثم أعد»; the survivor is gone «لم يعد السجل الموحد موجوداً» (the guard of A6 makes this unreachable, so it is one line and nothing more).
No time limit and no same-user limit. Sets `state='undone'`; the row and journal stay.

## A6. Guards

### Records: `wb_unify_guard`
"Is a survivor" means: a row with `unified_into` = this id exists. No need to read `wb_unify`.

| When | On | For | Rule |
|---|---|---|---|
| INSERT | works, brands | clients | `unified_into := NULL` |
| UPDATE of a unified row | works, brands | clients | refused, except on works when only `entity_id`, `parent_id`, `parent_item_id` or `portfolio_override_id` change: merging two clients, moving a product or concept and deleting a portfolio with its move write them on archived works too and would stop halfway. The place columns are not in the journal, so undo leaves S in its current place |
| `deleted_at` set on a survivor | works, brands | clients | refused |
| `deleted_at` set on a concept that holds a unified work or a survivor | `wb_concepts` | clients | refused. A concept's hard delete removes its works by cascade (supabase/schema.sql:60) |
| DELETE of a unified row or a survivor | works, brands | **everyone**, also cascades | refused, with SQLSTATE 23503 |

Clients = `current_user IN ('authenticated','anon')`, the test of v6_115:446. Definer functions and foreign-key updates pass.
Text: «وُحّد «…» في «…». تراجع عن التوحيد أولاً», and for a survivor «وُحّد فيه «…». تراجع عن التوحيد قبل الحذف» (hint `unified`). The other record's name is left out when the caller cannot see it (`wb_home_allowed`).
23503 matters: the nightly `wb_purge_trash` catches only `foreign_key_violation` and skips that table (v6_71:346-355). Any other error would stop the whole nightly purge. Because survivors and their concepts cannot enter the trash, the purge does not normally meet them.

A refused queued edit stays in the writer's queue as a conflict, so his text is not lost.

### References: `aa_wb_unify_ref`, one trigger function with arguments
BEFORE INSERT OR UPDATE OF the reference column, SECURITY DEFINER, for every caller. Named to sort before `trg_wb_decisions_stamp`, which derives the council from the work.

- Nothing to do when the reference is empty or unchanged, or when the row already exists with the same reference (phases kept on S; backup upserts).
- Otherwise read the named record `FOR KEY SHARE`. That waits for a running unify or undo, then sees the final `unified_into`. If it is set, forward or refuse. One hop.

| Action | Tables (reference) |
|---|---|
| **Forward** to the survivor (6) | `wb_tasks` (`link_id`, for `link_level` item or brand), `wb_project_phases`, `wb_risks`, `wb_decisions`, `wb_item_links` (`item_id`, and `target_id` of kind item), `wb_mi_meetings` (`item_id`) |
| **Refuse**, hint `unified`, «وُحّد «…» في «…». افتح السجل الموحد» (9) | `wb_items` (`parent_item_id`, `parent_id`, `brand_id`), `wb_councils.brand_id`, `wb_brand_orgs`, `wb_brand_stages`, `wb_item_finance`, `wb_finance_links`, `wb_item_members`, `wb_grants` (scope `project`), `wb_annual_targets` |

Text a person wrote is forwarded; structure, money and access are refused, because silently moving those changes meaning.
Row security is checked on the new place, since it runs after BEFORE triggers. A writer without rights there gets a refusal and keeps his text. A link that would point to itself is refused by the existing CHECK (v6_99:21).
`wb_record_decision` runs as the caller and also clears `orbit_decision` on the work it was given (v6_62:185-215). Started during a unify, it is refused whole by the guard, with its text kept in the form. That is correct.

## A7. Rule for every reference

### Columns on the work
"Fills" = only S has a value, so P takes it and the preview lists it. Blank text is no value.

| Column | Rule |
|---|---|
| `name`, `description` | owner picks if different |
| `responsible_id`, `orbit_owner`, `owner` | **one question, «المسؤول»**, comparing `responsibleOf()` (js/responsible.js:10-16); the three are written together, as `responsiblePatch` does (js/responsible.js:21-25) |
| `team_ids` | union, minus the final responsible (CHECK, v6_115:344-349) |
| `entity_id` | owner picks; fills. If `(brand, entity)` collides with a third work: refusal naming it |
| `client_status`, `entity_type`, `contracted_at`, `contracted_by` | one question, «حالة العميل والنوع», when S has a status, neither is a product, and the statuses differ (P without a status counts as different). The type follows the status: the trigger turns «متعاقد» into «مشروع» and «محتمل» into «مبادرة» (v6_29:36-61), and the choice says so. If P is a product it cannot hold a status (js/hierarchy-model.js:47-50): both values are shown in the "stays" line |
| `orbit_stage`, `orbit_stage_at` | one question; fills |
| `orbit_decision`, `orbit_decision_at` | one question, text only; fills |
| `orbit_importance` | P's |
| `linked_bot_entity_id` | fills, else owner picks. It is the ClickUp link the owner sets by hand (js/views/portfolio.js:450-465) |
| `planner_project_id` | fills (cleared on S), else owner picks; the unpicked one stays on S. The column is not in the repository's migrations: guard by catalog lookup |
| `follow_council_id` | owner picks; fills. `follow_prev_id` belongs to its trigger |
| `tags` | union |
| `ref_code`, `ref_code_batch` | P's; only S has a code: both move together |
| `workshop_id` | fills, else P's |
| `parent_id`, `parent_item_id`, `portfolio_override_id`, `formation_id`, `sort_order`, `plan_state`, `plan_lane`, `plan_lane_batch`, `import_batch`, `imported_from`, `closed_at`, `closed_by`, `close_note`, `close_sync`, `card_type`, `card_partner`, `card_return_on`, `graduated_to_org_id`, `is_active`, `status`, `archived_*`, `deleted_*`, `created_at`, `updated_at`, `id` | P's. Never asked. Where the visible value differs, the "stays" line says so |

**Test that nothing is missing:** S3b compares `information_schema.columns` of `wb_items` and `wb_brands` with the rule list inside the migration, so a new column without a rule fails.

### Children
New parent = P if P is a product; otherwise P's own product; otherwise none, keeping the child's own concept. Reason: projects and initiatives hang under products only (js/hierarchy-model.js `orderHierarchy`, `validateWork`). If P is a child of S, P takes S's parent. Legacy `parent_id = S` follows the same rule (v6_107:27-29). A child that would lose its only home is a refusal: «أعمال تحت «…» ستبقى بلا محفظة. انقلها أولاً».

### Tables (this order is also the lock order)
| Reference | Rule |
|---|---|
| `wb_finance_links`, `wb_item_finance`, `wb_fin_snapshot` | see "Finance" |
| `wb_project_phases` | **move only with the tick**, whatever P has; otherwise they stay stored on S. `wb_card_gate_memo` is keyed by phase and follows |
| `wb_tasks`, `link_level='item'` | move, all writers' tasks. If the phase stays on S, `phase_id` is cleared. **Readers do not change:** see "Followed council" |
| `wb_risks` | move |
| `wb_item_links.item_id`, and `target_id` of kind item | move. S–P links, and duplicates of a live (work, kind, target, role), get `deleted_at` (journalled) |
| `wb_item_members` | missing on P: move. On both: P takes the higher role, S's row stays |
| `wb_grants`, scope `project` | missing on P: move. Same: S's row stays and is harmless. An existing `deny` on either side is kept on P. Shown in the preview because access changes |
| `wb_annual_targets.item_id` | move |
| `wb_mi_meetings.item_id` | move the column; JSON stays |
| brand tables | see "Brand" |
| `wb_decisions` | move (A3), `council_id` unchanged |
| `wb_ruya_change_orders` | follow the «رؤية» project; no change here |
| `wb_fin_history`, `wb_work_homes`, `wb_baseline`, `wb_snap*`, `wb_audit*`, `wb_plans*` | stay, history |
| `wb_workshops.cards`, `wb_tasks.alts` and `history`, other JSON or text ids | stay; they open through the redirect |
| `wb_card_people`, `_reqs`, `_entries`, `_updates`, `_links` | stay. S is never a card |

**Followed council.** A task is readable by the members of `follow_council_id` (v6_115:425-435). The existing rule for a moved task is «النقل لا يغيّر من يراها»: keep its council and stop following the work (`wb_tasks_share_guard`, v6_115:446-511). That guard skips definer functions, so unify applies it itself: `follow_council_id` stays, and `follow_work` becomes false unless P's final followed council is the same one. If P's own `follow_council_id` changes, its trigger updates P's waiting tasks (v6_115:517-533); lock those rows too and journal what it changed, after P's entry. The preview says «يتابعه «…»، فتظهر مهامه التي تتبع العمل لأعضائه» when that happens.

**Phases and the private link.** The link shows every phase of a card: name, dates, status (M119:241-243), and lets its holder report one closed (M119:94). So when P is a card, the tick lists the phase names under «تظهر هذه المراحل لصاحب البطاقة في رابطه».

**Finance.** "Has finance" = a linked «رؤية» project, or any amount.
- Only S: its rows move to P by changing the key: link, then amounts, then snapshot. The amount guard blocks changed amounts, not a changed key (v6_74:7-28). Empty rows already on P (no amounts, `no_finance`, or a mere suggestion) are removed first and stored whole in the journal, so undo puts them back.
- Only P, or neither: nothing moves.
- Both: refused (A2). The owner keeps one from the work pages first. No swapping of amounts.

When a linked project moves, the preview warns: «تبقى أرقام «رؤية» غير ظاهرة حتى يُحدَّث الربط فيها أيضاً», because «رؤية» keeps its own work id and sync marks a conflict (supabase/functions/_shared/ruya-sync-core.js:279-285).

### Brand, only with the tick
Offered when Bs and Bp are both live and different. Without it P keeps Bp, and Bs stays a separate record, which step 3 says. If P has no brand, P takes Bs (a fill, no tick).

| Reference | Rule |
|---|---|
| `wb_items.brand_id` | all works of Bs move to Bp, in any state |
| `wb_councils.brand_id` | move |
| `wb_brand_orgs` | missing on Bp: move. On both: S's row gets `deleted_at`; different `relation_kind`: owner picks |
| `wb_brand_stages` | move; both journeys appear in date order |
| `wb_tasks`, `link_level='brand'` | move, same reader rule |
| `name`, `owner_individual_id`, `vision`, `audience`, `promise`, `planner_project_id` | fill, else owner picks |
| `description`, `color`, `org_id`, `portfolio_id`, `sort_order`, state columns | Bp's |

Tick unavailable, with the reason beside it: a second work of Bs is a brand card (`wb_items_one_brand_card`, M118:29-30) «للبراند «…» بطاقة أخرى في الخطة»; or a work of Bs shares a client with a work of Bp «في البراندين عملان للجهة نفسها: «…» و«…». وحّدهما أولاً».

### Preview payload
```
{ from:{id,name,type,place}, into:{…, card:bool}, seal,
  stop:[text],                                   // refusals; when not empty nothing else is needed
  ask:[{key,label,old,plan,note?}],              // text ready for display; ids already turned into names
  fill:[{key,label,value}],
  stay:[{label,plan,old}],                       // only values that really differ
  move:[{key,n,own?}],                           // children|tasks|decisions|risks|links|members|grants|targets|meetings|finance|phases
  phases:{n, names:[…], ask:bool},               // ask = S has phases
  brand:null|{old,plan,ok:bool,why,works:n,ask:[…],fill:[…]},
  warn:[text] }
```
Tasks of other writers are counted, never named: «5 مهام، منها 2 كتبها غيرك». No amounts.

## A8. Suggestions

Pure function in `js/work-merge-model.js`, run in the browser over `store.full`, for the owner.

**Candidates.** Old side: live works with `inPlan` false, not graduated, not «مواعيد العام» (`YEAR_ID`, js/views/plan-deck.js:100). Plan side: live works with `inPlan` true.

**Names compared.** The part before « · » and, for a brand card, the brand's name.

**Match when either:**
1. names are equal after `norm` and `tokens` of js/plan-pick.js:8-13 (so «مَلَكة باحث» = «ملكة الباحث»); or
2. `similarity ≥ 0.99` **and** at least two shared tokens; or
3. same live brand, and the old work is that brand's origin while the plan side is its brand card; or the old work is the origin of a brand whose name matches by 1 or 2.

Two shared tokens are required because `similarity` measures the share of the shorter name (js/plan-pick.js:16-23): «تدريب» against «تدريب القادة» scores 1. Rule 3 covers only the origin, so a brand with six old works does not produce six questions. Two works with different clients are not suggested (still reachable by hand). One old work shows one suggestion: best score, then same portfolio, then name order. If two plan works tie, show «يشبه عملين في الخطة» and let the owner choose. Do not change `similarity`: planner linking uses it.

**«ليسا واحداً»**: saved on the server for good, for every device; can be taken back.
**«لاحقاً»**: saved on this device only, `prefs` key `mw-merge-later` as `{pair: date}`, hides it for 7 days.

## A9. Screens

### Where it shows
1. **Row inside «أعمال قائمة خارج الخطة»** (`pfBody`, js/views/plan-deck.js:91-97), «التشغيل»: under the name, «يشبه «ملكة الباحث» في الخطة» and «هل هما واحد؟». The fold's title gains « · 2 تشبه أعمال الخطة», since folds are usually closed.
2. **Line under «المحفظة كاملة»**: «3 أعمال قائمة تشبه أعمال الخطة · راجعها». It opens a list (`openInfoSheet`, js/components/object-sheet.js:131) with each pair and its places. It counts the whole platform and says so when a filter is on: «في كل المحافظ».
   **In «القيادة»**, the default mode of a fresh device (js/nav-model.js:211), the owner sees the same line read-only: «3 أعمال قائمة تشبه أعمال الخطة · راجعها في «التشغيل»». The last words are the existing switch button (`editInOpsHtml`, js/components/hub-tabs.js:30), which the plan page does not have today.
3. **Work page**, «التشغيل»: the same line under «عن هذا العمل» (js/views/item.js:207) on either record, and in ⚙ «وحّد مع عمل في الخطة…» on an old work, or «وحّد معه عملاً قديماً…» on a plan work, with a name search built like js/components/link-search.js:15. A pair marked «ليسا واحداً» says «قلت من قبل إنهما ليسا واحداً» and continues if he wants.

It is **not** added to «يحتاج قرارك»: that number must be equal on every page (tests/e2e/one-number.e2e.mjs).

### Flow: one dialog, three steps
Pattern of js/components/graduation-wizard.js:46-68 (focus trap, `guardEdit`). The step title is the dialog's heading and takes focus.

**Step 1, «هل هما عمل واحد؟»** Two blocks, «في الخطة» and «قائم من قبل», each with name, type, client, place (كيان · مجلس · محفظة), responsible and counts. Desktop side by side; phone plan first. Buttons: «نعم، وحّدهما» (primary), «ليسا واحداً», «لاحقاً». When `stop` is not empty, its texts replace the primary button.

**Step 2, «أيهما الصحيح؟»** Skipped **only** when there is no question, no brand tick and no phases tick.
One group per difference, real radio buttons in a `fieldset` (the form kit has no radio type, js/components/modal.js:233):
> **المسؤول** ( ) *الاسم الأول* · من الخطة ( ) *الاسم الثاني* · من القديم

Nothing is chosen in advance. «التالي» with an unanswered group moves focus to it: «اختر قيمة «المسؤول»». Long descriptions show four lines and «اعرض النص كاملاً».
Then the ticks, both off:
- «وحّد براند «…» مع براند الخطة «…» أيضاً», with «ينتقل معه 4 أعمال».
- «انقل مراحل العمل القديم أيضاً (5)», with «تبقى محفوظة في القديم إن لم تنقلها», and for a card the names under «تظهر هذه المراحل لصاحب البطاقة في رابطه».
Changing a tick fetches the preview again; answers already given are kept.

**Step 3, «معاينة التوحيد»**
- «يبقى: ملكة الباحث»
- «ينتقل إليه: 12 مهمة، 3 قرارات، مشروعان، خطران»
- «يكمل الناقص: الجهة، الوصف»
- «يُؤرشف: «…». لا يُحذف، ورابطه يفتح السجل الموحد»
- «يبقى كما في الخطة: …», built from `stay`, each with both values: «المكان: … (كان في القديم: …)». Absent when nothing differs.
- The old brand, always when there is one: «براند «…» يُوحَّد في «…»» or «براند «…» يبقى منفصلاً».
- The old phases, when there are any: «تنتقل 5 مراحل» or «تبقى 5 مراحل محفوظة في القديم».
- access: «من له صلاحية على القديم (اثنان) تصير له على الموحد»
- warnings
Buttons: «وحّدهما» (primary), «رجوع», «إلغاء». Counts use the existing Arabic counting helpers.

**After.** The dialog closes, the store reloads, and the survivor's row takes focus and is highlighted as a moved one is (`lastMoved`, js/views/plan-deck.js:94). Message with «تراجع»: «صار «ملكة الباحث» سجلاً واحداً». It leaves after 8 seconds (js/components/toast.js:158), so the lasting undo is:
- on the unified work page, under «عن هذا العمل»: «وُحّد فيه «…» في 1 يناير 2027 · تراجع عن التوحيد», one line per old record, only the newest with the button;
- on the archived record's row: «وُحّد في «…»» and the same button instead of «↺ استعادة» and «حذف…».

Undo from those places asks first: «يعود «…» كما كان، وما غيّرته بعد التوحيد يبقى». When something stayed: «رجع العملان كما كانا، إلا 3 أشياء غُيّرت بعد التوحيد فبقيت: مهمتان والمسؤول».

### Restore and delete elsewhere
A unified record can be restored or deleted from several screens: the shared actions (js/admin-model.js:95-131), bulk restore (js/components/impact-dialog.js:99-117), the works table (js/works-table-model.js:32-33, js/components/works-table.js:262-285), the gone page (js/views/item.js:80-81) and the archive (js/views/archive.js:100-118). One rule serves all: `unifiedBlock(full, kind, id)` in js/work-merge-model.js returns the reason or null.
- In js/admin-model.js, `restore` and `delete` are not allowed when it returns a reason: unified record, survivor (delete only), or a concept holding either (delete only).
- Bulk actions and batches drop such rows **before the first write** and say «تُرك 2 لأنهما موحّدان». So a loop never stops halfway and «تراجع» is always offered.

### States
| State | Behaviour |
|---|---|
| suggestions loading, or none | nothing shown |
| state read failed | no suggestions; ⚙ still works. For the owner: «تعذّر قراءة ما قررته من قبل · أعد المحاولة» |
| preview loading | «نقرأ العملين…», buttons disabled, `aria-busy` |
| preview failed | reason and «أعد المحاولة»; answers kept |
| saving | «جارٍ التوحيد…», closing blocked |
| `busy` | its text and «أعد المحاولة»; answers kept |
| reply lost | reload first; if `unified_into` is set, success; else «لم نعرف هل تم. أعد المحاولة»; retry is safe (A2) |
| `stale` | back to step 2 with a fresh preview, answers kept where values are unchanged, notice on top |
| offline | lines stay readable from the last load; starting says «التوحيد يحتاج اتصالاً» |
| queued writes | «لديك تعديلات بانتظار الإرسال. أرسلها أو احسمها قبل التوحيد» (same rule as js/store.js:1253) |
| «القيادة» | the one read-only line for the owner. Redirects work. `setNavMode` with the dialog open follows js/components/edit-guard.js:39 |
| not the owner | nothing shown; redirect works |
| before v6_120 | nothing shown anywhere, no request sent |

### Old links
`resolveUnified(full, 'work'|'brand', id)` returns the survivor's id or null.
- **Router** (js/app.js, `render`): after the legacy redirects and before `dropStaleCouncil` and the level code, because `findItem` (js/level-model.js:98) matches archived rows and would set the old place. Views `item`, `project`, `brands`. `history.replaceState`, keep `tab`, `f_*`, `from`, `dr`, and show once: «وُحّد «…» في هذا السجل».
- Survivor not visible to this user, or archived: no redirect. The gone page (js/components/work-verdict.js:52-87) says «وُحّد هذا العمل في عمل آخر لا تصل إليه» and never names it.
- `dr=w:ID` (js/components/drill-drawer.js:39), `#map?key=item:ID` (js/views/map.js:77-80), `#tasks?node=item:ID` (js/views/tasks.js:202, 415) and recent items in search (js/components/command-palette.js:25-35) use the same helper.
- Seeing the stored record: archive row → «اعرض القديم» opens `#item?id=S&old=1`, read only, which skips the redirect.

### Phone (390) and desktop
Text ≥ 13px, inputs 16px, touch targets ≥ 44px, rules in `css/phone.css`, colours from `css/tokens.css`. In step 2 each radio is a full-width row: the value, then «من الخطة» or «من القديم». Footer buttons stay above the bottom bar; on phone the primary is full width. No horizontal scroll.

## A10. Backup and restore

The restore is a series of separate requests and stops at the first error (js/data/supabase-adapter.js:1361-1416). So it must be decided **before the first write**. Translating old references into the survivor was considered and dropped: it needs its own rules for duplicates, self-links and lost values, and still cannot rebuild what unify filled.

**Check first**, in `js/store.js` `importSnapshot` (js/store.js:1574-1584), by `unifyClash(live, backup)`, for works and brands:
- every live unified pair of which either record is in the backup must be in the backup too, the same pair;
- every unified pair in the backup whose old record exists live must be the same pair live.

Any difference refuses the whole restore, names the records, writes nothing:
- backup older than the unify: «هذه النسخة أقدم من توحيد «…» في «…». تراجع عن التوحيد، ثم استعد النسخة»
- backup taken while unified, and undone since: «أُخذت هذه النسخة و«…» موحّد في «…». وحّدهما من جديد أو استعمل نسخة أخرى»
- `unifyUnread`: refused, as `cardsUnread` is today.

**When the pairs agree**, `restoreShape` (js/data/realtime-tables.js:64) leaves out the unified old rows that exist live and the phases stored on them, and always drops `unified_into` from what it sends. Everything else restores as today. Report: «سجل واحد موحّد بقي كما هو».

**Into an empty or other database** the old rows are not live, so they go in as archived rows with their phases. The last step calls `wb_unify_mark` with the pairs from the backup. It accepts a pair only when the old row is archived and the survivor is live; it sets `unified_into` and records a `done` run with an empty journal and `{"restored":true}`. A brand pair is attached to a work pair whose survivor carries that brand. So old links redirect and nothing can revive an emptied record. Undo of such a run only removes the label: «جاء التوحيد من نسخة احتياطية، فلا نعرف ما نُقل. يبقى «…» مؤرشفاً وتستطيع استعادته». Pairs not accepted are named in the report.

**Without v6_120**: `unified_into` and `wb_asks` are removed from what is sent, as `before119` does for v6_119 values (js/data/realtime-tables.js:55-79), and the report counts both. Otherwise `card_updates` would fail on an unknown column and `card_entries`, which comes after it, would not be restored.

Journals and «ليسا واحداً» are not in the backup. docs/UNIFY.md says so.

## A11. Log
Call everything through `inOneOp` (js/one-op.js:15) so the header groups it as one operation (v6_114:319-335). Add a summary with `store.logAudit`: «وحّد «…» في «…»», «تراجع عن توحيد «…»», «قال إن «…» و«…» ليسا واحداً». Label `unified_into` «وُحّد في» for both tables in js/activity-log-model.js.

---

# PART B. Card head

## B1. What exists and is used as it is
- `wb_card_edit(p_item, p_patch, p_seen)` changes `partner`, `return_on`, `offers{req}`, `seats{req}`, with seen values for exactly the same keys, and returns an undo (M119:364-433). Undo refuses if a value changed later.
- `editHead(store, card, patch, seen, after)` (js/cards-actions.js:85) has no screen yet.
- Changing an offer after the holder accepted it already asks him again: `movedDay` (js/card-rules.js:79-84), «تغيّر اليوم المقترح. اختر من جديد». A day he wrote without any offer is his own proposal and is not reopened.
- Once the office has confirmed a day, `wb_card_edit` refuses the offer (M119:402), and only `wb_card_undo` by the same person within an hour reopens it (M119:500).

**Gap to close: a withdrawn offer.** `wb_card_edit` accepts an empty offer, but `movedDay` returns false when there is no offer now, so he is not asked again. Change in js/card-rules.js: also moved when there is no offer, his waiting answer has `offer` equal to its own day, and that day is not past. A past offer is hidden by the server on purpose (M119:247) and must not count. Text: «سُحب اليوم المقترح. اقترح يوماً». `movedDay` then needs `today`; its callers are js/card-rules.js:117 and 333, js/card-draw.js:75, js/card-print.js:19. No server change.

## B2. New in v6_120
All call `wb_card_gate` first (M118:535-539), are SECURITY DEFINER, granted to `authenticated` only.

**`wb_card_req_add(p_item text, p_rows jsonb)`** → `{kind:'req_add', item, ids}`
- 1 to 4 rows `{id, kind, title, gate, council, needed, offer}`. `id` is a uuid made by the browser, so a repeated call with the same ids returns the same answer instead of a second row.
- Kinds: `dates`, `members`, `place`, `docs`. Others are refused here.
- Card live (test of M119:374-375). Title through `wb_card_text`, 2 to 80. `gate` empty or of this card. `council` only for `members`, empty or live, and passing `wb_can_see_council`; otherwise `wb_card_count` would reveal its seats (M118:388-394). No second live list for the same council «لهذا المجلس قائمة في البطاقة», no second live item with the same title «في البطاقة «…» من قبل».
- `offer` and `needed` follow the limits of `wb_card_edit`.
- Locks: item `FOR NO KEY UPDATE`, then gates `FOR KEY SHARE` by id. Order number after the last one.

**`wb_card_req_remove(p_req text, p_seen jsonb)`** → `{kind:'req_remove', req}`
- `p_seen` = `{title, offer_on, needed, council_id, phase_id, entries: [ids not withdrawn]}`; any difference → `stale`.
- Refuses a date with a confirmed day: «اختير يوم لهذا الموعد. غيّر الموعد أولاً، ثم أزله». Otherwise the gate would keep a day nobody recalculates (the calculation skips removed items, M119:276-285).
- Sets `deleted_at`. What was written stays. Confirmed seats stay in the council. A card may be left with no requirement.

**`wb_card_removed(p_item text)`** STABLE → `[{id, kind, title, council, offer_on, n, at}]`. Needed because the load skips removed rows (js/data/supabase-adapter.js:166-172).

**`wb_card_reopen(p_req text, p_entry text, p_offer date)`** → `{gate:'moved'|'kept'|null, gate_on, undo}`
- Changes a day the office confirmed. Locks gate → requirement → entry, the order of M119:295-296.
- `p_entry` must be the confirmed entry, else `stale`. `p_offer` is today or later, or NULL.
- The entry becomes `returned` with the reason «تغيّر الموعد. اختر من جديد», so the holder is asked through the flow he knows, even if the day was his own proposal.
- Gate: recalculated with `wb_card_gate_calc` (M119:276-285) without this entry, and written with the memo's `set_*`, only if the gate is open and its dates still equal the memo. Otherwise nothing is touched: `gate:'kept'`. **The memo row is never deleted here**; undo needs it.
- `undo` = `{kind:'reopen', req, entry, decided_at, offer, offer_was}`.
- Other days marked `unchosen` stay so.

**`wb_card_undo`**: rename to `wb_card_undo_119`; the new body handles three kinds and passes the rest on.
- `req_add`: `deleted_at = now()` for rows still live and without entries; if something was written: «كُتب فيه بعد إضافته، فلم نُزله».
- `req_remove`: clears `deleted_at` if still set. Also used by «أعده», with no time limit. Refuses if a live list for the same council now exists.
- `reopen`: only if the entry is still `returned`, by this user, within the hour, with no newer entry. It does **not** call `wb_card_dates`, which refuses a past day and takes hand-edited plan dates as a new original (M119:311-318). Instead: entry back to `confirmed` with its earlier `decided_at` (never later than now) and no reason; the offer back if it still equals ours; then the same recalculation and the same condition as above, or `kept`. So it works for a day that was yesterday and never overwrites a plan date edited by hand.

**`wb_card_write`, `wb_card_view`**: rename to `_119`, thin wrappers (B4). Pattern M119:65-73. Rename only when the `_119` copy does not exist, so the file can run twice. Repeat the revoke and grant lists (M119:527-532). Keep the words `'head'`, `'offer'`, `'key'` in a comment inside the new `wb_card_view`: v6_119's check searches the function text for them.

## B3. Screen «رأس البطاقة»
Button «عدّل رأس البطاقة» in `plc-acts` of the card (js/views/plan-cards.js `cardHtml`), shown when `c.write` and `ctx.v119`. A dialog, not inline, so a background redraw cannot drop typed text.

Fields, top to bottom:
1. «الشريك أو الجهة», with «اتركه فارغاً إن لم يُعرف بعد». When empty and the card has two or more lists, show what the head displays instead (js/card-rules.js `headOf`).
2. «تُعاد في».
3. One block per date, titled by the item: «اليوم المقترح». Notes: «وافق عليه صاحب البطاقة. إن غيّرته أو أفرغته يُسأل من جديد»; «مضى هذا اليوم» for a past offer.
   Confirmed day: «الموعد المؤكد: الثلاثاء 12 يناير» and «غيّر الموعد…» → small dialog with the new day and «يعود الاختيار إلى صاحب البطاقة», followed by **one** sentence computed from the card:
   - no other confirmed day on the phase: «ويعود موعد الخطة إلى ما كان قبله»
   - another council's day on the same phase: «ويصير موعد الخطة 20 يناير (موعد *المجلس الآخر*)»
   - phase closed, no phase, or its dates are not this day: «ولا يتغيّر موعد الخطة»
   The message with «تراجع» states what the server really did, from `gate` and `gate_on`.
4. One number per list: «عدد المقاعد». Above the council's count: «للمجلس 6 مقاعد. غيّر عددها من صفحة المجلس» with its link. Council hidden from this user: read only.
5. «أزله…» at each block: «يُزال «…» من البطاقة. ما كُتب فيه (3 أسماء) يبقى محفوظاً، وتستطيع إعادته».
6. «أضف»: see below.
7. «أُزيل من البطاقة» (folded, with count): each with «أعده».

«حفظ» sends one `editHead` with **only changed keys**; `seen` comes from the raw row (`row.offer_on`, `row.needed`, `item.card_partner`, `item.card_return_on`), not from `req.offer`, which hides a past day. Add, remove, restore and «غيّر الموعد» save at once, each with its own «تراجع»; unsaved fields above stay as typed.

### The «أضف» forms
Each opens inside the dialog with «أضف» and «إلغاء».

| Kind | Fields | Title stored |
|---|---|---|
| «موعد مقترح» | «موعد ماذا؟» (text, filled from a council on the card that has no date item, editable, required) · «اليوم المقترح» (optional) · «المرحلة» (the phase of that council's list, else the next open one; «بلا مرحلة» is a choice) | what he typed; the filled form is «موعد *المجلس*» |
| «قائمة أعضاء مجلس» | «المجلس» (`councilChoices`, js/cards-model.js:101-105, plus «لم يُنشأ المجلس بعد») · «عدد المقاعد» · «المرحلة» · tick «أضف موعد انعقاده أيضاً» (on) with its day | «أعضاء *المجلس*», and for the date «موعد *المجلس*» |
| «الوقت والمكان» | «المرحلة» · title, filled with «الوقت والمكان» | the title |
| «الوثائق» | «المرحلة» · title, filled with «الوثائق» | the title |

- `headOf` names each day by finding the list's council name inside the date's title, or by the only list on the same phase (js/card-rules.js `nameFor`, `councilName`). The generated titles satisfy this, so «موعدان» are told apart in the head. A list and its date are sent in one call with the same phase.
- A title already used on the card: shown under the field before sending.
- **«لم يُنشأ المجلس بعد»**: a name field replaces the picker, and the list is added with no council. The card's existing picker and, for the platform owner, «أنشئ المجلس أولاً» take over (js/views/plan-cards.js:89, 319). A writer who is not the owner sees «ينشئ المجلس مالك المنصة، ثم تختاره من البطاقة». The same when the list of choices is empty.

### States
Saving «جارٍ الحفظ…»; `stale` → re-read, keep what was typed, mark the changed field «صار الآن: …»; error under its field; offline «تعديل البطاقة يحتاج اتصالاً»; «القيادة» no button, and the existing «عدّل في التشغيل» (js/views/plan-cards.js:250); a writer of another council sees no button (`canWriteCard`, js/cards-actions.js:25-29).

The office still sees «وافق عليه قبل تغيير المقترح» on an outdated answer (js/cards-model.js:144-148). «اختر هذا اليوم» on it asks first: «وافق على هذا اليوم قبل أن يتغيّر المقترح، وقد سُئل من جديد. تختاره؟». Interface only; see Part G.

## B4. «اطلب تعديلاً» from the link
**Storage:** table `wb_asks` (`id`, `item_id`, `person_id`, `channel`, `send_key`, `at`, `text` ≤ 300, `reply` ≤ 300, `reply_by`, `reply_at`; unique `(send_key, item_id)`). Read: `wb_card_can(item_id, true)`. Written by functions only, except the owner's insert for a restore. Live. Not named `wb_card_…`: the frozen verify of v6_118 and v6_119 counts that prefix.

**`wb_card_write` wrapper:** read `ask` only when the channel is `link`; clean it with `wb_card_text(…, 300, 'الطلب')`, which refuses phones and emails. Call `_119` with the card minus `ask`, unless the card holds only the request: then no update row is written at all. Insert the request unless the key was used or the same person has the same text waiting. **`wb_card_ask_reply(p_ask, p_text)`** is the office's reply; `wb_card_undo` handles `ask_reply`.

**`wb_card_view` wrapper:** for each card, `asks` = this person's own requests, newest 5, `{at, key, text, reply, reply_at}`. Nobody else's, and never in `updates`. No amounts, no contacts.

**Link page** (js/card.js, js/card-draw.js, js/card-store.js, js/card-rules.js). Shown only when the card has an `asks` key; without this check a request sent to v6_119 would be saved as "nothing" and hidden.
- Under the head: «في رأس البطاقة خطأ؟ اطلب تعديله» → «ما الذي يحتاج تعديلاً؟», hint «مثل: غيّر الموعد، أو أضف مجلساً. المكتب هو من يغيّره», button «أرسل الطلب». A device-saved note like the others; it also goes with «أرسل» and «أرسل كل ما لم يُرسل», and appears in «لم يصل إلى المكتب» if refused.
- **Body:** `cardBody` adds `ask` **after** js/card-rules.js:243. That line copies the plan's text into `next` when the card has any content, so adding `ask` earlier would send a weekly update he never wrote. Plan text plus a request alone gives `{id, ask}`.
- **Receipt:** the lines are built only from `updates` today (js/card.js:172-178), and an empty list prints «سُجّل «لا جديد».» (js/card-draw.js:245). Add a line for each `asks` row whose key was just sent: «وصل طلبك إلى المكتب: «…». المكتب هو من يغيّره».
- **Lost reply:** `arrived()` looks for the key only in `updates` (js/card-store.js:231-240). It must also accept it in `asks`; otherwise a request that arrived is reported as lost and, if he then adds anything, sent again with a new key (`begin()`, js/card-store.js:197).
- Afterwards: «طلبك · بانتظار المكتب», then «ردّ المكتب: …» on the next opening, as replies work now.

**Office** (js/cards-model.js, js/views/plan-cards.js): on the card «طلب تعديل من *الاسم*: …» with «عدّل رأس البطاقة» and «رد». A request without a reply counts in «بانتظار تأكيدك» (js/cards-model.js:267). Rows that are only a request are left out of `fresh`, `last` and `mine_at`.
- While an unanswered request exists, the head dialog shows it at the top, with a tick beside «حفظ»: «أبلغ صاحب الطلب: عدّلناه». It is on when the dialog was opened from the request, otherwise off. After a successful save it sends that reply; if the reply fails, the save stays and «رد» remains. After an immediate action (add, remove, reopen) the message offers «رد على الطلب» instead.
- Reply and its undo are the existing `wb_card_review` and `wb_card_undo` (M118:554-564, 734-741).

---

# PART C. Before the migrations

| Screen | Before v6_119 | v6_119 only | v6_120 |
|---|---|---|---|
| «وحّد», suggestions, redirect, restore check | hidden | hidden | on |
| «عدّل رأس البطاقة»: change values | hidden (no `wb_card_edit`) | on | on |
| add, remove, restore, «غيّر الموعد» | hidden | hidden; one line «الإضافة والإزالة بعد تشغيل ملف v6_120» for the owner | on |
| link request | hidden | hidden (`asks` missing) | on |

Detection: probe `wb_items.unified_into` beside the `card_return_on` probe (js/data/supabase-adapter.js:224, 313-316). `features.unify` = column exists. `features.unifyUnread` = the probe failed for another reason than 42703 or PGRST204; then hide the feature and refuse a restore, as `cardAnswersUnread` does. The whole file commits at once, so this flag also means the card functions of v6_120 exist: `headOn(full)` = `cardAnswers && unify`.
A page opened before the migration keeps working: old rows, old shape.

---

# PART D. Migration files

`supabase/migrations/v6_120_unify_head.sql`, one transaction:
1. Stop if v6_119 is missing: `to_regprocedure('public.wb_card_edit(text,jsonb,jsonb)')`, «شغّل v6_119 أولاً».
2. Columns, table, indexes, RLS, revokes. 3. Unify functions. 4. `wb_decisions_stamp` re-created (A3). 5. Guard: 3 triggers (works, brands, concepts). References: 15 triggers (6 forward, 9 refuse). 6. Card functions and wrappers. 7. Grants. 8. `NOTIFY pgrst, 'reload schema'`. 9. The check at the end, one row, every cell true.
Safe to run twice. If v6_119 is ever run again after it, v6_120 must be run again too, because v6_119 would put its own bodies back over the wrappers. Say this in the header.

`docs/sql/v6_120_verify.sql`, read only: columns; `wb_unify` has RLS, no policy, no grant to anon, authenticated or service_role, no publication, no log trigger; grants of each function; internal functions closed to all; 3 guard and 15 reference triggers enabled; `wb_decisions_stamp` holds the exception and its trigger is enabled; wrappers and `_119` copies exist; every `unified_into` has a `done` run, an archived row, and a survivor that is not itself unified. It must leave v6_119's own check true as well.

`docs/sql/v6_120_rollback.sql`: refuses while any run is `done` («تراجع عن التوحيد من المنصة أولاً، ثم أعد»). Then drops triggers and functions, restores the v6_62 body of `wb_decisions_stamp`, renames `_119` back, drops `wb_unify` and `unified_into`. It **keeps** the table `wb_asks` if any request exists, and says so. Requirements added meanwhile are ordinary rows and stay. Roll back v6_120 before v6_119.

Repo checks: extend the reasons of the existing `ALLOWLIST` entries in scripts/check-sql-defs.mjs for `wb_card_write`, `wb_card_view`, `wb_card_undo` (20-24) and `wb_decisions_stamp` (37); regenerate docs/SQL_CURRENT_DEFS.md; no entry in `applied.lock.json` until the owner has applied it.

---

# PART E. Two builders

## Contract (fixed first; neither side changes it alone)
```
store.adapter.unifyCall(fn, args)   fn: state | preview | do | undo | not | mark   → server JSON, throws Error with .hint stale|busy|unified
store.adapter.cardCall('req_add'|'req_remove'|'removed'|'reopen'|'undo', args)     args use the SQL parameter names

js/work-merge-model.js   (pure)
  unifyOn(full) → bool
  resolveUnified(full, 'work'|'brand', id) → id | null
  unifiedBlock(full, kind, id, action) → reason | null          // restore, delete
  unifyClash(live, backup) → [{kind, name, into, why:'older'|'undone'}]
  suggestions(full, {not, later, today}) → [{pair, old, plan, plans, same}]
  pairKey(a, b) → string
  previewLines(preview, opts) → {stay, move, fill, archive, keep, brand, phases, access, warn}   // Arabic, counted
  needsAnswers(preview) → bool                                  // step 2 is shown
  answersReady(preview, pick) → first unanswered key | null
  keptText(kept) → string
  unifiedInto(full, id, done) → [{from, name, at, run, newest}]

js/work-merge-actions.js
  canUnify(store) → bool                 // owner, not «القيادة», feature on. Owner test of js/cards-actions.js:23
  loadState(store, {force}) → {not, done} | {error}             // also in «القيادة», for the read-only line
  preview(store, from, into, opts)
  unify(store, from, into, opts, pick, seal, after) → {ok} | {stale} | {busy} | {error}
  undoUnify(store, from, run, after) → {ok, kept} | {busy} | {error}
  notSame(store, a, b, on, after)
  later(pair)

js/cards-actions.js adds
  addReqs(store, card, rows, after); removeReq(store, card, req, after); restoreReq(store, card, row, after)
  removedReqs(store, card); reopenDay(store, card, req, entry, offer, after) → {gate, gate_on}
js/cards-model.js: cardView(...).asks = [{id, at, by, text, reply}], headOn(full), reopenEffect(card, req) → 'back' | {on, name} | 'same'
js/card-store.js: note field 'ask'; js/card-rules.js: cardBody adds ask, movedDay(req, e, today)
```
**Reads and writes.** `state`, `preview` and `removed` are reads: they do not call `markLocalWrite()` and stay allowed in «القيادة». Every other call does `store.markLocalWrite()` (js/write-gate.js) and then `assertOnline('unify')` or `('cards')`. Two files must know this: js/cards-live.js:40-41 (`isWrite` treats every unknown adapter name as a write, and a write makes a full load in progress start again) and js/data/outbox-adapter.js:24 (today only `links_state`; add `ties` and `removed`, and `unifyCall` `state`/`preview`).
No new method on `Store`: its list is frozen (tests/store-split.test.mjs).

## Builder 1: database, model, mirrors, CI
- `v6_120` and its two docs/sql files; docs/SQL_CURRENT_DEFS.md; scripts/check-sql-defs.mjs; docs/UNIFY.md.
- js/work-merge-model.js, js/work-merge-actions.js, js/work-merge-local.js (mirror; switch `mw-local-unify`, '0' = as before v6_120).
- js/cards-local.js, js/cards-model.js, js/cards-actions.js, js/cards-live.js, js/card-rules.js, js/card-store.js.
- js/data/*.js; js/outbox-model.js (`unifyCall: 'unify'`, «التوحيد يحتاج اتصالاً»); js/store.js (`importSnapshot` only); js/activity-log-model.js; js/admin-model.js and js/works-table-model.js (the shared rule).
- tests/sql/*, unit tests, tests/audit-coverage.test.mjs, tests/cards-live.test.mjs, fixtures.
- **.github/workflows/tests.yml, whole file**: (1) the SQL files leave the `test` job, which has `timeout-minutes: 5` and chains them all in one step, for a job `sql` with `timeout-minutes: 15`; (2) two browser steps, since each e2e file is its own step: `work-merge.e2e.mjs` under `planning`, `card-head.e2e.mjs` under `consistency`. Broken-line runs stay a local command, as `CARD_BREAK` is today (tests/sql/fixtures/card-db.mjs:21-23).

## Builder 2: screens
- New: js/components/work-merge-dialog.js, js/components/card-head-dialog.js.
- js/views/plan-deck.js, plan-cards.js, item.js, archive.js, brands.js, map.js, tasks.js; js/components/work-verdict.js, drill-drawer.js, command-palette.js, object-sheet.js, impact-dialog.js, works-table.js; js/app.js.
- js/card.js, js/card-draw.js, js/card-print.js; css; tests/e2e/*.
- Until Builder 1 delivers, a stub adapter returns the payload of A7. Builder 1's first commit: contract stubs plus the local mirror of `preview` and `do`.

**Integrator only:** config.js, CHANGELOG.md, service worker (`gen-sw`). CLAUDE.md is not edited.

---

# PART F. Acceptance tests

## Units (`node --test`)
- U1 Names: «ملكة الباحث» matches «ملكة الباحث · جهة» and «مَلَكة باحث»; not «برنامج الباحث»; «تدريب» does not match «تدريب القادة».
- U2 Left out: plan against plan, «مواعيد العام», archived, graduated, different clients, pair in `not`, pair in `later` under 7 days (shown on day 8).
- U3 A brand with six old works gives one suggestion; two equal plan works give «يشبه عملين».
- U4 `resolveUnified`: work, brand, hidden or missing survivor. `unifiedBlock`: unified work, survivor, concept holding each, unrelated row.
- U5 `previewLines`, `needsAnswers`, `answersReady`, `keptText`: 1, 2, 3, 11 in correct Arabic; no "stays" line when nothing differs; brand line with the tick on and off; step 2 shown for a tick alone.
- U6 Restore: `unifyClash` for older, undone, same, survivor in the backup without the old row, neither; `restoreShape` drops the column, skips unified rows and their phases; without v6_120 drops `unified_into` and `ask` and counts them; refused with `unifyUnread`.
- U7 Head: patch holds changed keys only; seen comes from raw rows, including a past offer and a hidden council. Generated titles give two named dates in `headOf`. `reopenEffect`: three cases.
- U8 Request: plan text and a request alone give `{id, ask}` with no `next`; not counted as the weekly update; waiting until replied; kept when refused. `arrived()`: reply lost then page reopened; reply lost then another field added; request together with an update. Receipt: request alone, and both.
- U9 `movedDay`: changed, withdrawn, past and hidden, own proposal without an offer.
- U10 Flags: hidden before each migration, and when the probe fails. `isWrite` and the outbox face: `state`, `preview`, `removed` are reads, the rest writes.
- U11 Store API snapshot, lint (literal-color stays ≤ 109), SQL definitions, audit coverage; lane list equal to `LANES`.

## SQL (PGlite, real chain to v6_119 then v6_120): `tests/sql/unify.mjs`, `tests/sql/card-head.mjs`
- S1 Runs on v6_119, runs twice, refuses without v6_119; both closing checks are all true.
- S2 Each function refuses editor, viewer, anon; internal functions closed; `wb_unify` unreadable by all.
- S3 Every row of A7 on a seeded pair, including another writer's private task and a hidden council's row: compare the whole database before and after with a list of expected changes, so an unexpected change fails.
- S3b Every column of `wb_items` and `wb_brands` has a rule.
- S4 Each refusal of A2, by its text.
- S5 Seal: change a value, and swap one task for another keeping the count equal, between preview and do; both refused, nothing written.
- S6 Missing or unknown answer refused. Responsible: three columns agree after each choice, also for a work with only a written name. Client status picked from the old: type follows, `contracted_at/by` are the original ones.
- S7 Finance: only old (linked; amounts only; P with empty rows), undo puts the removed rows back; both → refused.
- S8 Brand: tick off, on, card clash, client clash, relation pick, stages in order.
- S9 Undo with no later change: every table equals the start, except stamps, log, homes, snapshots and the run itself. `contracted_at` and orbit dates equal the start. Also for a work archived earlier in a batch.
- S10 Undo after later edits: picked field changed, moved task moved and another deleted, new task added, superseding decision, moved phase used by a requirement. Later work stays, counts are right.
- S11 Order: two old works into one survivor, both writing the same field and tags: older first refused; newest first returns the start exactly. The same for two into one survivor brand. Taken unique key; second undo.
- S12 Guard: owner cannot restore, edit, delete or set `unified_into`; changing only the client passes; survivor and its concept cannot be trashed or deleted; `wb_purge_trash` still completes and purges the other tables; council merge and foreign-key updates pass.
- S13 References: **one late insert and one late update for each of the 15 triggers**; unchanged reference passes; phase kept on S can be upserted; a writer without rights is refused.
- S14 Locks, on **local PostgreSQL 16 with two connections** (`/usr/lib/postgresql/16`), required before release because PGlite has one connection: unify, and undo, against a card send, task insert, head edit, change decision (`wb_record_change_decision`), recorded decision (`wb_record_decision`), budget edit, task move, and a second unify of the same pair. Each ends as success or `busy`. No 40P01 reaches the user, no value is lost, no row is left on the hidden record. Script `tests/sql/unify-race.mjs`, run by hand, result written in the pull request.
- S15 `wb_decisions_stamp`: `item_id` still frozen for clients, also with the flag set by a client; moved by unify and back by undo; frozen again after an error.
- S16 Readers: for every account, tasks readable after the unify ⊆ tasks readable before, with both councils followed, one, or none. Exception shown in the preview: P's own waiting tasks when its followed council changes.
- S17 Phases: default leaves them on S and clears `phase_id`; moved with the tick; `wb_card_view` of the card before and after both.
- S18 Log: one operation with the header; no "move" from every later edit.
- S19 `wb_unify_mark`: into an empty database; live survivor missing; not archived; undo removes only the label.
- S20 `req_add`: both rows or neither, repeated ids, foreign gate, hidden council, no council, duplicate council, past day, contact in the title. Remove and restore: stale seen, confirmed day refused, entries kept, a send naming a removed item is refused whole with `stale`.
- S21 Reopen: entry returned; gate recalculated alone and with two councils on one gate; closed gate and hand-edited gate kept; **undo** in each case, for a confirmed day that is now past, after a plan edit by hand before and after the reopen, and refused after a new answer.
- S22 Request: alone, with an update (one row), repeated key, contact refused, office channel ignored, `mine_at` unchanged, only his own requests in the view, reply and its undo.
- S23 Rollback refuses with a live run; after undo it returns v6_119's check to true. `card-contract.mjs` also runs with v6_120, and a contract compares the unify mirror with the database for S3, S5, S10, S11.
- S24 Broken-line check, local command only: removing the seal test, the guard, the "still equals" test, the order test or a reference trigger must each fail a test.

## E2E: `work-merge.e2e.mjs`, `card-head.e2e.mjs`, and additions to `card-link.e2e.mjs`; 1280 and 390 by touch
- E1 Closed fold shows the count; the row and the line under «المحفظة كاملة» open the question. **No saved mode, 390:** the owner sees the read-only line and its button leads to the same place in «التشغيل»; an editor sees nothing.
- E2 «ليسا واحداً» hides it after reload and on a second browser; taken back with «تراجع». «لاحقاً» hides it on this browser only.
- E3 Full unify with two differences: cannot pass unanswered; numbers in the preview equal what moved; one record in the plan, boards, search and totals.
- E4 «تراجع» from the message, from the work page after reload, and from the archive; a later change stays and is said. With two old records only the newest has the button.
- E5 Brand tick off and on; old brand link opens the new one. **No differing value and two brands:** step 2 appears with the tick alone, and step 3 says what happens to the old brand.
- E6 Old `#item`, `#project`, `dr=`, map, tasks and recent item open the survivor, keep the tab, Back works, level is the survivor's. A user without access sees the gone page with no name.
- E7 Archive offers «تراجع عن التوحيد», not «استعادة» or «حذف»; the object sheet, works table and gone page do the same. Mixed bulk restore: the others are restored, the unified one is skipped and counted, «تراجع» works. Deleting a concept that holds one is refused before any write.
- E8 Another tab changes a value during the preview: fresh preview, answers kept. `busy`: retry with answers kept.
- E9 Offline, queued writes, «القيادة», editor, viewer, before v6_120.
- E10 Backup older than the unify: refused with the names, nothing changed; after «تراجع» it restores. Backup taken after the unify: restores and stays one record.
- E11 Head: change the four values, «تراجع»; conflict with another tab keeps typed text.
- E12 Change, then empty, a day the holder accepted: his page asks again both times. «غيّر الموعد» on a confirmed day: same; the confirmation and the message name the real effect on the plan, with one council and with two.
- E13 Add a list and its date for a second council: link page and print show two named dates. List for a council not created yet, as owner and as editor. «بلا مرحلة». Remove, restore, text still there.
- E14 With v6_119 only: values can be changed; add, remove and request are absent. With v6_118: no editor.
- E15 Request from the link: alone and with an update, each with its receipt; lost reply then reopened; refused and kept; seen by the office in the count; answered by the tick after a head edit; head unchanged until the office changes it.
- E16 Accessibility: axe on all new dialogs, keyboard only, focus return, radio groups named, targets ≥ 44px, no horizontal scroll, last button above the bottom bar.
- E17 Unchanged and green: plan-deck, deck-move, cards, card-drafts, trust, one-number, lifecycle, merge-duplicates, links, a11y, smoke. **The workflow run lists the two new steps and the `sql` job.**

---

# PART G. Deliberately left out
1. Unifying two plan works, or two works outside the plan.
2. Unifying a brand alone, without a pair of works. The approval was a tick inside the work's unify.
3. Two works that both have finance: the owner keeps one first. No swapping of amounts.
4. Restoring a backup older than a unify without undoing it first.
5. Interleaving two phase plans. Phases move whole or stay stored.
6. Moving finance history, snapshots, baselines and log rows. They are evidence.
7. Rewriting ids inside JSON. They open through the redirect.
8. Server refusal when the office confirms an answer given to an older offer. The interface warns, and the day can be changed again.
9. Editing a requirement's title, type or gate; a general editor for all types.
10. Notifying the holder by message when a date changes. He sees it on opening the link, as today.
11. Counting look-alikes in «يحتاج قرارك».
12. Narrowing the existing direct write rights on `wb_card_reqs` (M118:158, 170-172).

# PART H. Check before building
1. Live-only objects: `wb_proposals`, `wb_items.planner_project_id`, and any trigger on the 15 tables that exists only in the live database and sorts before `aa_`. The owner runs the read-only verify file.
2. NOT NULL and CHECK on every column in the journal list, and `wb_annual_targets`, `wb_grants` and `wb_item_members` uniqueness when a row moves.
3. Nothing reads the gate memo as "a day is confirmed" when it is kept after a reopen. In v6_119 it is used only together with `wb_card_gate_calc` or compared with the gate.
4. The plan import and seed (js/plan-seed-model.js) ignore unified rows when matching by name or code.
5. Other client code that writes to archived works in bulk. Found so far: the client merge only.
6. Changing the type of a plan card by the client-status choice: no rule in v6_118 or v6_119 reads `entity_type`, but the plan board's grouping should be looked at.

---

# APPENDIX. Review findings rejected, in whole or in part

Numbers follow the order of the review list. All other findings were confirmed in the code and are built into the text above.

| # | Proposed | Decision and reason |
|---|---|---|
| 5 | Translate old references on restore and remove duplicates | The defect is real; the cure is replaced. Translation needs rules for self-links, two unique keys, live rows and values unify filled, in a restore that is not one transaction. Checking the pairs before the first write covers all of it (A10). |
| 6 | Map every exported reference; keep or merge the survivor's cells | Same reason and same replacement. |
| 9 | Also make each update conditional on the recorded value | Redundant. All rows are locked before the plan is built from them, so the value cannot change before the write. The locking itself is accepted. |
| 10 | Let undo release the old record when the survivor is gone | Unreachable: the delete guard covers everyone, including cascades and the nightly purge. One refusal line remains. The guard is accepted. |
| 24 | Take a table lock on `wb_decisions` first | It creates another deadlock: `wb_record_decision` locks the work and then inserts (v6_62:185-215), while unify would hold the table and wait for the work. The deadlock it reports is real and is fixed by removing the table lock. The two-connection run on PostgreSQL 16 is accepted as a release check. |
| 31 | Remove the second write of `contracted_at/by` | It was unnecessary only while the client status was never picked. Finding 18 lets the owner pick it, and the trigger then stamps the time of the unify. The second write keeps the true dates. |
| 8 | Forward late finance, grants and members | Partly: they are refused, not forwarded, as the finding itself allows. Brand relations, child works and targets are refused too, because moving structure silently changes meaning. |
| 18 | Ask about every difference in type | Partly: a product cannot hold a client status (v6_29:36-61), so there the two values are shown and not asked. |
