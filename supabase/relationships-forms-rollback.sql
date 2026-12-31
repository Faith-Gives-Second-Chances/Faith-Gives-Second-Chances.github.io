-- Faith Gives Second Chances: undo mentor matching, family links, and forms
-- Paste this whole file into the Supabase SQL Editor and click Run only if
-- this change must be reversed. Safe to run more than once.
-- Export admin history and these new tables before rollback if you need them.
-- This does not delete member accounts, profiles, messages, or photos.
-- Helper rows created by mentor matches are removed.

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'mentor_matches'
  ) then
    delete from public.member_helpers h
    where exists (
      select 1
      from public.mentor_matches m
      where m.client_id = h.client_id
        and m.mentor_id = h.helper_id
    );
  end if;
end $$;

drop trigger if exists on_relationship_role_change on public.member_profiles;
drop trigger if exists on_member_helper_end_match on public.member_helpers;

drop table if exists public.form_field_shares;
drop table if exists public.form_answers;
drop table if exists public.form_fields;
drop table if exists public.form_forms;
drop table if exists public.family_shares;
drop table if exists public.family_links;
drop table if exists public.mentor_matches;
drop table if exists public.mentor_settings;

drop function if exists private.audit_form_answer();
drop function if exists private.stamp_form_answer();
drop function if exists private.clear_inactive_family_shares();
drop function if exists private.audit_relationship_row();
drop function if exists private.end_relationships_on_role_change();
drop function if exists private.protect_family_link_update();
drop function if exists private.check_family_link();
drop function if exists private.check_mentor_match();
drop function if exists private.end_match_when_helper_removed();
drop function if exists private.sync_mentor_helper();
drop function if exists private.mentor_can_take_client(uuid);
drop function if exists private.family_shared_field(uuid, uuid);
drop function if exists private.has_active_family_link(uuid);
drop function if exists private.is_client_mentor(uuid);
drop function if exists private.form_audience_allows_family(text);
drop function if exists private.form_audience_allows_mentor(text);
drop function if exists private.relationships_member_ready();
