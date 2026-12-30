-- Faith Gives Second Chances: undo Phase 3 security fixes
-- Paste this whole file into the Supabase SQL Editor and click Run only if
-- Phase 3 must be reversed. Safe to run more than once.
-- This restores the earlier member-sections rules. It does not delete member
-- accounts, profiles, messages, or photos.
-- Audit history and helper assignments from Phase 3 are removed.

drop trigger if exists on_admin_audit_no_update on public.admin_audit_log;
drop trigger if exists on_member_helper_audit on public.member_helpers;
drop trigger if exists on_member_helper_check on public.member_helpers;
drop trigger if exists on_section_row_audit on public.member_sections;
drop trigger if exists on_section_content_audit on public.member_section_content;
drop trigger if exists on_section_access_audit on public.section_access;
drop trigger if exists on_member_profile_audit on public.member_profiles;
drop trigger if exists on_member_role_access_sync on public.member_profiles;

drop policy if exists "Admins can read audit history" on public.admin_audit_log;
drop policy if exists "Admins can remove helpers" on public.member_helpers;
drop policy if exists "Admins can assign helpers" on public.member_helpers;
drop policy if exists "Admins can read helper assignments" on public.member_helpers;

drop table if exists public.admin_audit_log;
drop table if exists public.member_helpers;

-- Restore earlier storage rules before dropping Phase 3 helper functions.
drop policy if exists "Members can read allowed profile photos" on storage.objects;
create policy "Members can read allowed profile photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'member-photos'
    and (
      (select private.photo_owner_id(name)) = (select auth.uid())
      or (select private.is_admin())
      or (
        (select private.can_use_messenger((select auth.uid())))
        and (select private.can_use_messenger((select private.photo_owner_id(name))))
      )
    )
  );

drop policy if exists "Members can upload their own profile photo" on storage.objects;
create policy "Members can upload their own profile photo"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members can replace their own profile photo" on storage.objects;
create policy "Members can replace their own profile photo"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
  )
  with check (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Restore earlier table rules before dropping Phase 3 helper functions.
drop policy if exists "Admins can grant a section directly" on public.section_access;
create policy "Admins can grant a section directly"
  on public.section_access
  for insert
  to authenticated
  with check (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  );

drop policy if exists "Admins can approve deny or revoke others" on public.section_access;
create policy "Admins can approve deny or revoke others"
  on public.section_access
  for update
  to authenticated
  using (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  )
  with check (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  );

drop policy if exists "Members can ask again after denied or revoked" on public.section_access;
create policy "Members can ask again after denied or revoked"
  on public.section_access
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('denied', 'revoked')
  )
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
  );

drop policy if exists "Approved members can read the safe contact list" on public.member_directory;
create policy "Approved members can read the safe contact list"
  on public.member_directory
  for select
  to authenticated
  using (
    (select private.can_use_messenger((select auth.uid())))
    and (role_label <> '' or is_admin)
    and user_id <> (select auth.uid())
    and (
      (select private.is_admin())
      or (select private.can_use_messenger(user_id))
    )
  );

drop policy if exists "Approved members can start a thread" on public.message_threads;
create policy "Approved members can start a thread"
  on public.message_threads
  for insert
  to authenticated
  with check (
    (select auth.uid()) in (member_a, member_b)
    and (select private.can_use_messenger(member_a))
    and (select private.can_use_messenger(member_b))
  );

drop policy if exists "Participants can send thread messages" on public.messages;
create policy "Participants can send thread messages"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select private.is_thread_member(thread_id))
    and (select private.can_use_messenger((select auth.uid())))
  );

drop function if exists private.audit_member_helper();
drop function if exists private.check_member_helper();
drop function if exists private.audit_section_row();
drop function if exists private.audit_section_content();
drop function if exists private.audit_section_access();
drop function if exists private.audit_member_profile();
drop function if exists private.revoke_mismatched_access();
drop function if exists private.forbid_audit_mutation();
drop function if exists private.write_audit(text, uuid, uuid, jsonb);
drop function if exists private.has_conversation_with(uuid);
drop function if exists private.can_upload_profile_photo();
drop function if exists private.can_message_pair(uuid, uuid);
drop function if exists private.section_matches_user(uuid, uuid);
drop function if exists private.is_program_participant(uuid);

create or replace function private.has_section_access(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.section_access
    where user_id = (select auth.uid())
      and section_id = p_section_id
      and status = 'approved'
  );
$$;

create or replace function private.protect_member_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if new.about_me is not null and char_length(new.about_me) > 280 then
    raise exception 'About me is too long';
  end if;

  if new.photo_path is not null
     and new.photo_path <> new.user_id::text || '/avatar.jpg' then
    raise exception 'Profile photo path is not allowed';
  end if;

  if (select private.is_admin()) then
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.assigned_role is distinct from old.assigned_role
     or new.messaging_enabled is distinct from old.messaging_enabled
     or new.created_at is distinct from old.created_at then
    raise exception 'Members cannot change this profile field';
  end if;

  if old.profile_complete
     and (
       new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city_state is distinct from old.city_state
       or new.organization_name is distinct from old.organization_name
       or new.involvement is distinct from old.involvement
       or new.profile_complete is distinct from old.profile_complete
     ) then
    raise exception 'Members cannot change this profile field';
  end if;

  return new;
end;
$$;

revoke all on function private.protect_member_profile() from public, anon, authenticated;
grant execute on function private.has_section_access(uuid) to authenticated;

drop trigger if exists on_member_profile_protect on public.member_profiles;
create trigger on_member_profile_protect
  before update on public.member_profiles
  for each row
  execute function private.protect_member_profile();

drop policy if exists "Admins can grant a section directly" on public.section_access;
create policy "Admins can grant a section directly"
  on public.section_access
  for insert
  to authenticated
  with check (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  );

drop policy if exists "Admins can approve deny or revoke others" on public.section_access;
create policy "Admins can approve deny or revoke others"
  on public.section_access
  for update
  to authenticated
  using (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  )
  with check (
    (select private.is_admin())
    and user_id <> (select auth.uid())
  );

drop policy if exists "Members can ask again after denied or revoked" on public.section_access;
create policy "Members can ask again after denied or revoked"
  on public.section_access
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('denied', 'revoked')
  )
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
  );

drop policy if exists "Approved members can read the safe contact list" on public.member_directory;
create policy "Approved members can read the safe contact list"
  on public.member_directory
  for select
  to authenticated
  using (
    (select private.can_use_messenger((select auth.uid())))
    and (role_label <> '' or is_admin)
    and user_id <> (select auth.uid())
    and (
      (select private.is_admin())
      or (select private.can_use_messenger(user_id))
    )
  );

drop policy if exists "Approved members can start a thread" on public.message_threads;
create policy "Approved members can start a thread"
  on public.message_threads
  for insert
  to authenticated
  with check (
    (select auth.uid()) in (member_a, member_b)
    and (select private.can_use_messenger(member_a))
    and (select private.can_use_messenger(member_b))
  );

drop policy if exists "Participants can send thread messages" on public.messages;
create policy "Participants can send thread messages"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select private.is_thread_member(thread_id))
    and (select private.can_use_messenger((select auth.uid())))
  );

drop policy if exists "Members can read allowed profile photos" on storage.objects;
create policy "Members can read allowed profile photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'member-photos'
    and (
      (select private.photo_owner_id(name)) = (select auth.uid())
      or (select private.is_admin())
      or (
        (select private.can_use_messenger((select auth.uid())))
        and (select private.can_use_messenger((select private.photo_owner_id(name))))
      )
    )
  );

drop policy if exists "Members can upload their own profile photo" on storage.objects;
create policy "Members can upload their own profile photo"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members can replace their own profile photo" on storage.objects;
create policy "Members can replace their own profile photo"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
  )
  with check (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
