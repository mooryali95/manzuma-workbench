# خريطة تعريفات SQL الحالية (DI-3)

> مولَّد آلياً: `node scripts/gen-sql-defs.mjs` — لا تعدّله يدوياً. CI يفشل إن تقادم (`--check`).

لكل كائن: الترحيل الذي يحمل تعريفه **الفعّال** (آخر تعريف بترتيب `applied.lock.json`، ثم غير المطبّق باسم الملف) والترحيلات السابقة التي عرّفته.
يُقرأ المستوى الأعلى فقط (لا ما داخل كتل `$…$`).

## ملاحظة: `wb_can_write()`

في الإنتاج أُنشئت `public.wb_can_write()` خارج الريبو. الترحيل `v6_62b_roles_baseline.sql` ينشئها شرطياً (داخل `EXECUTE` إن لم تكن موجودة) فقد لا تظهر في الجدول أدناه بتعريفها الأول، وجسمها القديم مثبَّت في `v6_83`.

الترحيلات: 89 (غير المطبّق: 2). الكائنات: 410.

## الدوال (FUNCTION)

| الكائن | التعريف الفعّال | السابقة |
|---|---|---|
| `public.wb_add_person_in(text,text,text,text,text,text,text,text)` | `v6_115_people_sharing.sql` | — |
| `public.wb_apply_grants(uuid,jsonb)` | `v6_71_orgs.sql` | `v6_18_permissions.sql`، `v6_62c_council_access_closed.sql` |
| `public.wb_apply_invite_on_signup()` | `v6_70_finance_risk.sql` | `v6_18_permissions.sql`، `v6_62c_council_access_closed.sql` |
| `public.wb_apply_write_policies(text,text)` | `v6_84_write_policies_helper.sql` | — |
| `public.wb_assignable_users()` | `v6_78_item_members.sql` | `v6_62_decision_integrity.sql` |
| `public.wb_audit_app_event(text,text,text,int)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_card(wb_audit,boolean,int,jsonb)` | `v6_115_people_sharing.sql` | `v6_114_activity_log.sql` |
| `public.wb_audit_cut(jsonb,int)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_enrich(wb_audit,boolean)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_events(jsonb,text,timestamp with time zone,bigint,int)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_fill()` | `v6_115_people_sharing.sql` | `v6_114_activity_log.sql` |
| `public.wb_audit_for_row(text,text,timestamp with time zone,int,bigint)` | `v6_114_activity_log.sql` | `v6_82_audit_row_filter.sql` |
| `public.wb_audit_lines(jsonb,timestamp with time zone,bigint,int)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_list(text,uuid,timestamp with time zone,timestamp with time zone,int,int)` | `v6_114_activity_log.sql` | `v6_77_audit_grants.sql` |
| `public.wb_audit_name(text,text)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_norm(text)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_people_sharing(wb_audit,jsonb,jsonb)` | `v6_115_people_sharing.sql` | — |
| `public.wb_audit_people()` | `v6_115_people_sharing.sql` | `v6_114_activity_log.sql` |
| `public.wb_audit_prune(int)` | `v6_114_activity_log.sql` | `v6_56b_audit.sql`، `v6_73c_prune_keep_decisions.sql` |
| `public.wb_audit_redact(jsonb)` | `v6_77_audit_grants.sql` | — |
| `public.wb_audit_rid(text)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_row()` | `v6_114_activity_log.sql` | `v6_56b_audit.sql`، `v6_77_audit_grants.sql` |
| `public.wb_audit_rows(jsonb)` | `v6_115_people_sharing.sql` | `v6_114_activity_log.sql` |
| `public.wb_audit_shared_tasks()` | `v6_115_people_sharing.sql` | `v6_114_activity_log.sql` |
| `public.wb_audit_summary(jsonb)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_user(uuid)` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_veil(wb_audit)` | `v6_115_people_sharing.sql` | — |
| `public.wb_baseline_approve(uuid,text)` | `v6_87_baseline_approval.sql` | — |
| `public.wb_baseline_can(text,text,text)` | `v6_87_baseline_approval.sql` | — |
| `public.wb_baseline_propose(uuid,text,text)` | `v6_87_baseline_approval.sql` | — |
| `public.wb_baseline_reject(uuid,text)` | `v6_87_baseline_approval.sql` | — |
| `public.wb_baseline_transition_guard()` | `v6_87_baseline_approval.sql` | — |
| `public.wb_brief_settings_stamp()` | `v6_27_brief_mailer.sql` | — |
| `public.wb_can_see_council_for_legacy(uuid,text)` | `v6_83_caps_switch.sql` | — |
| `public.wb_can_see_council_for(uuid,text)` | `v6_83_caps_switch.sql` | `v6_68_push.sql`، `v6_71_orgs.sql` |
| `public.wb_can_see_council_legacy(text)` | `v6_83_caps_switch.sql` | — |
| `public.wb_can_see_council(text)` | `v6_83_caps_switch.sql` | `v6_2_council_access.sql`، `v6_62c_council_access_closed.sql`، `v6_71_orgs.sql` |
| `public.wb_can_see_org(text)` | `v6_71_orgs.sql` | — |
| `public.wb_can_task_org(text)` | `v6_110_org_tasks.sql` | — |
| `public.wb_can_write_legacy()` | `v6_83_caps_switch.sql` | — |
| `public.wb_can_write()` | `v6_83_caps_switch.sql` | — |
| `public.wb_caps_backfill(boolean)` | `v6_79_caps_shadow.sql` | — |
| `public.wb_caps_enforced()` | `v6_83_caps_switch.sql` | — |
| `public.wb_caps_set_enforce(boolean,text)` | `v6_83_caps_switch.sql` | — |
| `public.wb_caps_switch_preview()` | `v6_83_caps_switch.sql` | — |
| `public.wb_capture_revoke_on_role()` | `v6_62d_capture_revoke.sql` | — |
| `public.wb_card_ask_reply(text,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_can(text,boolean)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_count(wb_card_reqs)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_dates(text,jsonb,text,text)` | `v6_119_card_answers.sql` «غير مطبّق» | `v6_118_plan_cards.sql` |
| `public.wb_card_decide(jsonb,text)` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_declined()` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_edit(text,jsonb,jsonb)` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_gate_again(text,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_gate_calc(text,text)` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_gate(text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_head(text,jsonb,jsonb,boolean)` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_heal()` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_hit(text,wb_card_links,jsonb)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_link(text,text,date)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_links_state()` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_members(text,jsonb)` | `v6_119_card_answers.sql` «غير مطبّق» | `v6_118_plan_cards.sql` |
| `public.wb_card_office_send(text,text,uuid,jsonb)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_open(text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_page(wb_card_links)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_person_used(text,text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_removed(text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_reopen(text,text,date)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_req_add(text,jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_req_lock()` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_req_remove(text,jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_card_return(text,text,text,jsonb)` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_return(text,text,text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_review(text,text,text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_seats(text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_send(text,jsonb)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_text(text,int,text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_ties(text)` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_undo(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | `v6_118_plan_cards.sql`، `v6_119_card_answers.sql` «غير مطبّق» |
| `public.wb_card_view(text)` | `v6_120_unify_head.sql` «غير مطبّق» | `v6_118_plan_cards.sql`، `v6_119_card_answers.sql` «غير مطبّق» |
| `public.wb_card_write(text,text,text,jsonb,uuid)` | `v6_120_unify_head.sql` «غير مطبّق» | `v6_118_plan_cards.sql`، `v6_119_card_answers.sql` «غير مطبّق» |
| `public.wb_clickup_list_stats()` | `v6_9_security.sql` | `v6_58_riyadh_day.sql` |
| `public.wb_complete_action(text,boolean)` | `v6_62_decision_integrity.sql` | — |
| `public.wb_concept_council(text)` | `v6_18_permissions.sql` | — |
| `public.wb_council_affiliation()` | `v6_115_people_sharing.sql` | — |
| `public.wb_council_can_write_legacy(text)` | `v6_83_caps_switch.sql` | — |
| `public.wb_council_can_write(text)` | `v6_83_caps_switch.sql` | `v6_18_permissions.sql` |
| `public.wb_council_org(text)` | `v6_71_orgs.sql` | — |
| `public.wb_council_role_for(uuid,text)` | `v6_71_orgs.sql` | `v6_68_push.sql` |
| `public.wb_council_role(text)` | `v6_71_orgs.sql` | `v6_18_permissions.sql`، `v6_62c_council_access_closed.sql` |
| `public.wb_councils_share_guard()` | `v6_115_people_sharing.sql` | — |
| `public.wb_decision_council_ok(text)` | `v6_62_decision_integrity.sql` | — |
| `public.wb_decision_council(text)` | `v6_107_work_home.sql` | `v6_62_decision_integrity.sql` |
| `public.wb_decisions_change_freeze()` | `v6_75_gov_change_decisions.sql` | — |
| `public.wb_decisions_stamp()` | `v6_120_unify_head.sql` «غير مطبّق» | `v6_62_decision_integrity.sql`، `v6_7_decisions.sql` |
| `public.wb_explain_cap(uuid,text,text,text)` | `v6_80_caps_explain.sql` | — |
| `public.wb_fin_snapshot_linked()` | `v6_73_ruya_live.sql` | — |
| `public.wb_fin_touch()` | `v6_70_finance_risk.sql` | — |
| `public.wb_finance_link_set(text,uuid,text)` | `v6_72_ruya_link.sql` | — |
| `public.wb_finance_link_status()` | `v6_73b_finance_links_policy.sql` | — |
| `public.wb_finance_pct()` | `v6_70_finance_risk.sql` | — |
| `public.wb_finish_seat_gap()` | `v6_106_governance.sql` | — |
| `public.wb_formation_council(text)` | `v6_18_permissions.sql` | — |
| `public.wb_grant_apply(jsonb)` | `v6_80_caps_explain.sql` | — |
| `public.wb_grant_log_append_only()` | `v6_79_caps_shadow.sql` | — |
| `public.wb_grant_set(text,bigint,uuid,text,text,text,text,text,timestamp with time zone,text)` | `v6_80_caps_explain.sql` | — |
| `public.wb_grants_log_trg()` | `v6_80_caps_explain.sql` | `v6_79_caps_shadow.sql` |
| `public.wb_grants_preview(jsonb)` | `v6_80_caps_explain.sql` | — |
| `public.wb_grants_stamp()` | `v6_79_caps_shadow.sql` | — |
| `public.wb_has_cap_any_for(uuid,text)` | `v6_83_caps_switch.sql` | — |
| `public.wb_has_cap_for(uuid,text,text,text)` | `v6_79_caps_shadow.sql` | — |
| `public.wb_has_cap(text,text,text)` | `v6_79_caps_shadow.sql` | — |
| `public.wb_has_finance_for_legacy(uuid)` | `v6_83_caps_switch.sql` | — |
| `public.wb_has_finance_for(uuid)` | `v6_83_caps_switch.sql` | `v6_70_finance_risk.sql` |
| `public.wb_has_finance_legacy()` | `v6_83_caps_switch.sql` | — |
| `public.wb_has_finance()` | `v6_83_caps_switch.sql` | `v6_70_finance_risk.sql` |
| `public.wb_home_allowed(wb_items,boolean)` | `v6_107_work_home.sql` | — |
| `public.wb_home_changed()` | `v6_107_work_home.sql` | — |
| `public.wb_home_finance_allowed(text)` | `v6_107_work_home.sql` | — |
| `public.wb_invite_revoke(text)` | `v6_18_permissions.sql` | — |
| `public.wb_invite_save(text,text,jsonb,jsonb,text)` | `v6_18_permissions.sql` | — |
| `public.wb_invite_set_finance(text,boolean)` | `v6_70_finance_risk.sql` | — |
| `public.wb_is_item_pm(text)` | `v6_78_item_members.sql` | — |
| `public.wb_is_non_owner_session()` | `v6_64_lifecycle_archive.sql` | — |
| `public.wb_item_council(text)` | `v6_107_work_home.sql` | `v6_18_permissions.sql` |
| `public.wb_item_finance_amount_guard()` | `v6_74_ssot_linked_amounts.sql` | — |
| `public.wb_item_link_target_council(text,text)` | `v6_99b_item_links_guard.sql` | — |
| `public.wb_item_links_stamp()` | `v6_99b_item_links_guard.sql` | — |
| `public.wb_items_client_rule()` | `v6_29_structure_clients.sql` | — |
| `public.wb_items_decision_guard()` | `v6_62_decision_integrity.sql` | — |
| `public.wb_items_follow_guard()` | `v6_115_people_sharing.sql` | — |
| `public.wb_items_follow_tasks()` | `v6_115_people_sharing.sql` | — |
| `public.wb_items_pm_delete_guard()` | `v6_78_item_members.sql` | — |
| `public.wb_items_pm_guard()` | `v6_81_pm_guard_set_null.sql` | `v6_78_item_members.sql` |
| `public.wb_latest_assessments()` | `v5_8_assessments.sql` | — |
| `public.wb_link_allowed(text,text,text,boolean)` | `v6_107_work_home.sql` | — |
| `public.wb_list_clickup_entities()` | `v6_9_security.sql` | — |
| `public.wb_list_plans()` | `v6_30_planner_sync.sql` | — |
| `public.wb_merge_councils(text,text)` | `v6_115_people_sharing.sql` | `v6_64_lifecycle_archive.sql` |
| `public.wb_my_items()` | `v6_78_item_members.sql` | — |
| `public.wb_my_person()` | `v6_115_people_sharing.sql` | — |
| `public.wb_my_task_councils(boolean)` | `v6_115_people_sharing.sql` | — |
| `public.wb_orbit_save_stages(jsonb,jsonb)` | `v6_4_orbit_stages.sql` | — |
| `public.wb_orbit_stamp()` | `v6_3_orbit.sql` | — |
| `public.wb_org_link_owner_guard()` | `v6_71_orgs.sql` | — |
| `public.wb_owner_all_councils()` | `v6_62c_council_access_closed.sql` | — |
| `public.wb_person_contacts_audit()` | `v6_115_people_sharing.sql` | — |
| `public.wb_person_names_audit()` | `v6_116_person_names.sql` | — |
| `public.wb_phase_done_on()` | `v6_118_plan_cards.sql` | — |
| `public.wb_plan_set_baseline(text)` | `v6_31_plan_baseline.sql` | — |
| `public.wb_planner_sync_secret()` | `v6_30_planner_sync.sql` | — |
| `public.wb_purge_owner_guard()` | `v6_64_lifecycle_archive.sql` | — |
| `public.wb_purge_trash()` | `v6_71_orgs.sql` | `v6_48_trash.sql`، `v6_64_lifecycle_archive.sql` |
| `public.wb_push_audience()` | `v6_68_push.sql` | — |
| `public.wb_push_log_prune(int,int)` | `v6_68_push.sql` | — |
| `public.wb_push_subscribe(text,text,text,text)` | `v6_68_push.sql` | — |
| `public.wb_push_unsubscribe(text)` | `v6_68_push.sql` | — |
| `public.wb_record_change_decision(text,uuid,text,text,text)` | `v6_75_gov_change_decisions.sql` | — |
| `public.wb_record_decision(text,text,text,text,date,uuid,text)` | `v6_62_decision_integrity.sql` | — |
| `public.wb_record_decision(text,text,text,text,date)` | `v6_7_decisions.sql` | — |
| `public.wb_record_home(text)` | `v6_107_work_home.sql` | — |
| `public.wb_report(text,text,text,text,text,text,text)` | `v6_28_reports.sql` | — |
| `public.wb_reports_open_count()` | `v6_28_reports.sql` | — |
| `public.wb_resolve_home(wb_items,text[])` | `v6_107_work_home.sql` | — |
| `public.wb_resource_orgs_hand()` | `v6_115_people_sharing.sql` | — |
| `public.wb_resource_orgs_log()` | `v6_115_people_sharing.sql` | — |
| `public.wb_risk_touch()` | `v6_70_finance_risk.sql` | — |
| `public.wb_risks_source_freeze()` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_risks_source_insert_guard()` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_role_rank(text)` | `v6_18_permissions.sql` | — |
| `public.wb_ruya_change_order_amounts(text)` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_ruya_preflight()` | `v6_73_ruya_live.sql` | — |
| `public.wb_ruya_sync_secret()` | `v6_72_ruya_link.sql` | — |
| `public.wb_scope_chain(text,text)` | `v6_79_caps_shadow.sql` | — |
| `public.wb_scope_descend(text,text)` | `v6_80_caps_explain.sql` | — |
| `public.wb_seat_affiliation()` | `v6_115_people_sharing.sql` | — |
| `public.wb_seat_in(text,text)` | `v6_115_people_sharing.sql` | — |
| `public.wb_seat_out(text,text,text)` | `v6_115_people_sharing.sql` | — |
| `public.wb_seat_restore(text,text)` | `v6_115_people_sharing.sql` | — |
| `public.wb_seat_undo(text,text)` | `v6_115_people_sharing.sql` | — |
| `public.wb_set_item_member(text,uuid,text)` | `v6_78_item_members.sql` | — |
| `public.wb_set_user_council_roles(uuid,jsonb)` | `v6_62c_council_access_closed.sql` | `v6_18_permissions.sql` |
| `public.wb_set_user_councils(uuid,text[])` | `v6_71_orgs.sql` | `v6_2_council_access.sql`، `v6_62c_council_access_closed.sql` |
| `public.wb_set_user_finance(uuid,boolean)` | `v6_70_finance_risk.sql` | — |
| `public.wb_settings_caps_guard()` | `v6_83_caps_switch.sql` | — |
| `public.wb_settings_no_truncate()` | `v6_83_caps_switch.sql` | — |
| `public.wb_snap_append_only()` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_backfill_fin()` | `v6_90_snap_legacy_import.sql` | — |
| `public.wb_snap_can_read(text,text,text)` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_capture_core(text,text,text,text,text,jsonb,uuid,timestamp with time zone)` | `v6_118_plan_cards.sql` | `v6_89_snap_events_schedule.sql` |
| `public.wb_snap_capture_fin(text,text,text,text)` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_capture_queued(text,text,text,text,timestamp with time zone,text)` | `v6_90_snap_legacy_import.sql` | — |
| `public.wb_snap_capture(text,text,text,text)` | `v6_89_snap_events_schedule.sql` | `v6_85_snap_core.sql` |
| `public.wb_snap_commit_tmp(text,text,text,text,text,jsonb,text,text,uuid,timestamp with time zone,timestamp with time zone)` | محذوف في `v6_91_snap_health_seal.sql` (آخر تعريف `v6_90_snap_legacy_import.sql`) | — |
| `public.wb_snap_diff(uuid,uuid)` | `v6_86_snap_diff_series.sql` | — |
| `public.wb_snap_enqueue(text,text,text,text,jsonb)` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_fin_meta(uuid)` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_rows(uuid)` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_verify(uuid)` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_head_guard()` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_health_prev(timestamp with time zone,int)` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_import_legacy()` | محذوف في `v6_91_snap_health_seal.sql` (آخر تعريف `v6_90_snap_legacy_import.sql`) | — |
| `public.wb_snap_legacy_fill(jsonb,text,text)` | محذوف في `v6_91_snap_health_seal.sql` (آخر تعريف `v6_90_snap_legacy_import.sql`) | — |
| `public.wb_snap_legacy_row(jsonb)` | محذوف في `v6_91_snap_health_seal.sql` (آخر تعريف `v6_90_snap_legacy_import.sql`) | — |
| `public.wb_snap_num(jsonb)` | `v6_90_snap_legacy_import.sql` | — |
| `public.wb_snap_on_archive()` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_on_decision()` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_on_phase_gate()` | `v6_92_fix_phase_gate.sql` | `v6_89_snap_events_schedule.sql`، `v6_95_milestone_gate.sql` |
| `public.wb_snap_on_restore()` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_owner_or_console()` | `v6_90_snap_legacy_import.sql` | — |
| `public.wb_snap_prune()` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_queue_run(int)` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_rows(uuid,text[])` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_schedule_run(text)` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_seal_fin_hist(uuid,boolean)` | `v6_90_snap_legacy_import.sql` | — |
| `public.wb_snap_seal_fin(uuid)` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_seal_health(uuid,jsonb,text)` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_series(text,text,timestamp with time zone,timestamp with time zone)` | `v6_86_snap_diff_series.sql` | — |
| `public.wb_snap_verify(uuid)` | `v6_85_snap_core.sql` | — |
| `public.wb_soft_delete_owner_guard()` | `v6_64_lifecycle_archive.sql` | — |
| `public.wb_sso_redeem(text)` | `v6_49_planner_sso.sql` | — |
| `public.wb_start_term(text)` | `v6_106_governance.sql` | — |
| `public.wb_task_shared(jsonb)` | `v6_115_people_sharing.sql` | — |
| `public.wb_tasks_next_for_writer()` | `v6_115_people_sharing.sql` | — |
| `public.wb_tasks_org_guard()` | `v6_115_people_sharing.sql` | `v6_110_org_tasks.sql` |
| `public.wb_tasks_share_guard()` | `v6_115_people_sharing.sql` | — |
| `public.wb_touch_updated_at()` | `v6_10_brands_tasks.sql` | — |
| `public.wb_unify_dead(jsonb,jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_do(text,text,jsonb,jsonb,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_guard()` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_has(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_later(wb_unify)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_live(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_lock(text,text,boolean,boolean,wb_unify)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_mark(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_money(text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_name(text,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_not(text,text,boolean)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_own(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_owner()` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_place(wb_items)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_plan(text,text,jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_planned(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_preview(text,text,jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_put(jsonb,text,jsonb,jsonb,text,text[])` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_ref()` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_rules()` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_said(text,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_shown(wb_items)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_state()` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_third(text,text,text,text)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_undo(text,uuid)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_unify_who(jsonb)` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_variance_tolerance_set(text,numeric,numeric,numeric,int)` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_void_decision(text,text)` | `v6_62_decision_integrity.sql` | — |
| `public.wb_withdraw_pending(text,text)` | `v6_62_decision_integrity.sql` | — |

## الجداول (TABLE)

| الكائن | التعريف الفعّال | السابقة |
|---|---|---|
| `public.wb_affiliation_log` | `v6_101_resources.sql` | — |
| `public.wb_annual_links` | `v6_108_annual_plans.sql` | — |
| `public.wb_annual_plans` | `v6_108_annual_plans.sql` | — |
| `public.wb_annual_targets` | `v6_108_annual_plans.sql` | — |
| `public.wb_asks` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_audit` | `v6_56b_audit.sql` | — |
| `public.wb_baseline` | `v6_87_baseline_approval.sql` | — |
| `public.wb_brand_orgs` | `v6_103_brand_journey.sql` | — |
| `public.wb_brand_relation_kinds` | `v6_103_brand_journey.sql` | — |
| `public.wb_brand_stages` | `v6_103_brand_journey.sql` | — |
| `public.wb_brands` | `v6_10_brands_tasks.sql` | — |
| `public.wb_brief_log` | `v6_27_brief_mailer.sql` | — |
| `public.wb_brief_settings` | `v6_27_brief_mailer.sql` | — |
| `public.wb_capture_log` | `v6_55_capture_log.sql` | — |
| `public.wb_capture_tokens` | `v6_10_brands_tasks.sql` | — |
| `public.wb_card_entries` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_gate_memo` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.wb_card_links` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_people` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_reqs` | `v6_118_plan_cards.sql` | — |
| `public.wb_card_updates` | `v6_118_plan_cards.sql` | — |
| `public.wb_council_access` | `v6_2_council_access.sql` | — |
| `public.wb_council_kinds` | `v6_71_orgs.sql` | — |
| `public.wb_council_orgs` | `v6_106_governance.sql` | — |
| `public.wb_council_reqs` | `v6_102_council_reqs.sql` | — |
| `public.wb_council_seats` | `v6_100_council_seats.sql` | — |
| `public.wb_council_terms` | `v6_106_governance.sql` | — |
| `public.wb_councils` | `v6_1_councils.sql` | — |
| `public.wb_decisions` | `v6_7_decisions.sql` | — |
| `public.wb_fin_history` | `v6_72_ruya_link.sql` | — |
| `public.wb_fin_snapshot` | `v6_72_ruya_link.sql` | — |
| `public.wb_finance_links` | `v6_72_ruya_link.sql` | — |
| `public.wb_grant_log` | `v6_79_caps_shadow.sql` | — |
| `public.wb_grants` | `v6_79_caps_shadow.sql` | — |
| `public.wb_invites` | `v6_18_permissions.sql` | — |
| `public.wb_item_finance` | `v6_70_finance_risk.sql` | — |
| `public.wb_item_links` | `v6_99_item_links.sql` | — |
| `public.wb_item_members` | `v6_78_item_members.sql` | — |
| `public.wb_mi_meetings` | `v6_97_mi_meetings.sql` | — |
| `public.wb_orbit_stages` | `v6_4_orbit_stages.sql` | — |
| `public.wb_org_access` | `v6_71_orgs.sql` | — |
| `public.wb_orgs` | `v6_71_orgs.sql` | — |
| `public.wb_person_accounts` | `v6_115_people_sharing.sql` | — |
| `public.wb_person_contacts` | `v6_115_people_sharing.sql` | — |
| `public.wb_person_names` | `v6_116_person_names.sql` | — |
| `public.wb_plan_events` | `v6_43_plan_events.sql` | — |
| `public.wb_plan_history` | `v6_31_plan_baseline.sql` | — |
| `public.wb_plan_sync` | `v6_30_planner_sync.sql` | — |
| `public.wb_plans` | `v6_30_planner_sync.sql` | — |
| `public.wb_portfolio_kinds` | `v6_71_orgs.sql` | — |
| `public.wb_push_log` | `v6_68_push.sql` | — |
| `public.wb_push_prefs` | `v6_68_push.sql` | — |
| `public.wb_push_subscriptions` | `v6_68_push.sql` | — |
| `public.wb_reports` | `v6_28_reports.sql` | — |
| `public.wb_req_templates` | `v6_102_council_reqs.sql` | — |
| `public.wb_resource_orgs` | `v6_106_governance.sql` | — |
| `public.wb_resource_orgs_prev` | `v6_115_people_sharing.sql` | — |
| `public.wb_risks` | `v6_70_finance_risk.sql` | — |
| `public.wb_roles` | `v6_79_caps_shadow.sql` | — |
| `public.wb_ruya_change_orders` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_ruya_decision_push` | `v6_75_gov_change_decisions.sql` | — |
| `public.wb_ruya_sync_log` | `v6_72_ruya_link.sql` | — |
| `public.wb_settings` | `v6_48_trash.sql` | — |
| `public.wb_snap` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_blob` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_fin` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_seal` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_health` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_health_seal` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_member` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_queue` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_sso_tickets` | `v6_49_planner_sso.sql` | — |
| `public.wb_tasks` | `v6_10_brands_tasks.sql` | — |
| `public.wb_unify` | `v6_120_unify_head.sql` «غير مطبّق» | — |
| `public.wb_variance_tolerance` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_work_homes` | `v6_107_work_home.sql` | — |
| `public.wb_workshops` | `v6_98_workshops.sql` | — |

## العروض (VIEW)

| الكائن | التعريف الفعّال | السابقة |
|---|---|---|
| `public.wb_fin_parallel` | `v6_72_ruya_link.sql` | — |
| `public.wb_gov_change_decisions_due` | `v6_76_ruya_risks_import.sql` | `v6_75_gov_change_decisions.sql` |

## المشغّلات (TRIGGER)

| الكائن | التعريف الفعّال | السابقة |
|---|---|---|
| `public.trg_wb_brands_org_guard ON public.wb_brands` | `v6_71_orgs.sql` | — |
| `public.trg_wb_brands_touch ON public.wb_brands` | `v6_10_brands_tasks.sql` | — |
| `public.trg_wb_brief_settings_stamp ON public.wb_brief_settings` | `v6_27_brief_mailer.sql` | — |
| `public.trg_wb_card_declined ON public.wb_card_entries` | `v6_119_card_answers.sql` «غير مطبّق» | — |
| `public.trg_wb_card_req_lock ON public.wb_card_reqs` | `v6_118_plan_cards.sql` | — |
| `public.trg_wb_councils_org_guard ON public.wb_councils` | `v6_71_orgs.sql` | — |
| `public.trg_wb_councils_share_guard ON public.wb_councils` | `v6_115_people_sharing.sql` | — |
| `public.trg_wb_decisions_change_freeze ON public.wb_decisions` | `v6_75_gov_change_decisions.sql` | — |
| `public.trg_wb_decisions_stamp ON public.wb_decisions` | `v6_7_decisions.sql` | `v6_62_decision_integrity.sql` |
| `public.trg_wb_items_client_rule ON public.wb_items` | `v6_29_structure_clients.sql` | — |
| `public.trg_wb_items_decision_guard ON public.wb_items` | `v6_62_decision_integrity.sql` | — |
| `public.trg_wb_items_follow_guard ON public.wb_items` | `v6_115_people_sharing.sql` | — |
| `public.trg_wb_items_pm_delete_guard ON public.wb_items` | `v6_78_item_members.sql` | — |
| `public.trg_wb_items_pm_guard ON public.wb_items` | `v6_78_item_members.sql` | — |
| `public.trg_wb_orbit_stamp ON public.wb_items` | `v6_3_orbit.sql` | — |
| `public.trg_wb_phases_done_on ON public.wb_project_phases` | `v6_118_plan_cards.sql` | — |
| `public.trg_wb_resource_orgs_hand ON public.wb_resource_orgs` | `v6_115_people_sharing.sql` | — |
| `public.trg_wb_tasks_org_guard ON public.wb_tasks` | `v6_110_org_tasks.sql` | — |
| `public.trg_wb_tasks_share_guard ON public.wb_tasks` | `v6_115_people_sharing.sql` | — |
| `public.trg_wb_tasks_touch ON public.wb_tasks` | `v6_10_brands_tasks.sql` | — |
| `public.wb_apply_invite ON public.wb_user_roles` | `v6_18_permissions.sql` | — |
| `public.wb_audit_fill_trg ON public.wb_audit` | `v6_114_activity_log.sql` | — |
| `public.wb_audit_trg ON public.wb_baseline` | `v6_87_baseline_approval.sql` | — |
| `public.wb_audit_trg ON public.wb_card_people` | `v6_118_plan_cards.sql` | — |
| `public.wb_audit_trg ON public.wb_card_reqs` | `v6_118_plan_cards.sql` | — |
| `public.wb_audit_trg ON public.wb_person_accounts` | `v6_115_people_sharing.sql` | — |
| `public.wb_baseline_guard ON public.wb_baseline` | `v6_87_baseline_approval.sql` | — |
| `public.wb_baseline_no_truncate ON public.wb_baseline` | `v6_87_baseline_approval.sql` | — |
| `public.wb_council_affiliation ON public.wb_councils` | `v6_115_people_sharing.sql` | — |
| `public.wb_council_affiliation_del ON public.wb_councils` | `v6_115_people_sharing.sql` | — |
| `public.wb_fin_snapshot_linked ON public.wb_fin_snapshot` | `v6_73_ruya_live.sql` | — |
| `public.wb_fin_touch ON public.wb_item_finance` | `v6_70_finance_risk.sql` | — |
| `public.wb_finish_count_gap ON public.wb_councils` | `v6_106_governance.sql` | — |
| `public.wb_finish_seat_gap ON public.wb_council_seats` | `v6_106_governance.sql` | — |
| `public.wb_grant_log_append_only ON public.wb_grant_log` | `v6_79_caps_shadow.sql` | — |
| `public.wb_grant_log_no_truncate ON public.wb_grant_log` | `v6_79_caps_shadow.sql` | — |
| `public.wb_grants_log ON public.wb_grants` | `v6_79_caps_shadow.sql` | — |
| `public.wb_grants_stamp ON public.wb_grants` | `v6_79_caps_shadow.sql` | — |
| `public.wb_home_changed ON public.wb_concepts` | `v6_107_work_home.sql` | — |
| `public.wb_home_changed ON public.wb_items` | `v6_107_work_home.sql` | — |
| `public.wb_home_changed ON public.wb_portfolios` | `v6_107_work_home.sql` | — |
| `public.wb_item_finance_amount_guard ON public.wb_item_finance` | `v6_74_ssot_linked_amounts.sql` | — |
| `public.wb_item_links_stamp ON public.wb_item_links` | `v6_99b_item_links_guard.sql` | — |
| `public.wb_items_follow_tasks ON public.wb_items` | `v6_115_people_sharing.sql` | — |
| `public.wb_owner_all_councils ON public.wb_user_roles` | `v6_62c_council_access_closed.sql` | — |
| `public.wb_person_contacts_audit ON public.wb_person_contacts` | `v6_115_people_sharing.sql` | — |
| `public.wb_person_contacts_touch ON public.wb_person_contacts` | `v6_115_people_sharing.sql` | — |
| `public.wb_person_names_audit ON public.wb_person_names` | `v6_116_person_names.sql` | — |
| `public.wb_resource_orgs_log ON public.wb_resource_orgs` | `v6_115_people_sharing.sql` | — |
| `public.wb_risk_touch ON public.wb_risks` | `v6_70_finance_risk.sql` | — |
| `public.wb_risks_source_freeze ON public.wb_risks` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_risks_source_insert_guard ON public.wb_risks` | `v6_76_ruya_risks_import.sql` | — |
| `public.wb_seat_affiliation ON public.wb_council_seats` | `v6_115_people_sharing.sql` | — |
| `public.wb_settings_caps_guard ON public.wb_settings` | `v6_83_caps_switch.sql` | — |
| `public.wb_settings_no_truncate ON public.wb_grants` | `v6_83_caps_switch.sql` | — |
| `public.wb_settings_no_truncate ON public.wb_settings` | `v6_83_caps_switch.sql` | — |
| `public.wb_snap_blob_no_truncate ON public.wb_snap_blob` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_blob_ro ON public.wb_snap_blob` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_fin_no_truncate ON public.wb_snap_fin` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_ro ON public.wb_snap_fin` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_seal_no_truncate ON public.wb_snap_fin_seal` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_fin_seal_ro ON public.wb_snap_fin_seal` | `v6_88_snap_finance_variance.sql` | — |
| `public.wb_snap_health_no_truncate ON public.wb_snap_health` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_health_ro ON public.wb_snap_health` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_health_seal_no_truncate ON public.wb_snap_health_seal` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_health_seal_ro ON public.wb_snap_health_seal` | `v6_91_snap_health_seal.sql` | — |
| `public.wb_snap_member_no_truncate ON public.wb_snap_member` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_member_ro ON public.wb_snap_member` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_no_truncate ON public.wb_snap` | `v6_85_snap_core.sql` | — |
| `public.wb_snap_on_archive ON public.wb_items` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_on_decision ON public.wb_decisions` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_on_phase_gate ON public.wb_project_phases` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_on_restore ON public.wb_items` | `v6_89_snap_events_schedule.sql` | — |
| `public.wb_snap_ro ON public.wb_snap` | `v6_89_snap_events_schedule.sql` | `v6_85_snap_core.sql` |
| `public.wb_tasks_next_for_writer ON public.wb_tasks` | `v6_115_people_sharing.sql` | — |
