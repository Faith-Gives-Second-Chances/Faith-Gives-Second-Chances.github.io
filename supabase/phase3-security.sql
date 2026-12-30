-- Faith Gives Second Chances: Phase 3 security fixes
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Apply after supabase/members-content.sql and supabase/member-sections.sql.
-- This file does not replace those earlier files.
-- Existing member records are kept. Mismatched section approvals are revoked,
-- not deleted.

-- ---------------------------------------------------------------------------
-- Helper assignment: clients and family members may message only assigned helpers
-- ---------------------------------------------------------------------------

create table if not exists public.member_helpers (
  client_id uuid not null references auth.users(id) on delete cascade,
  helper_id uuid not null references auth.users(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id) on delete set null,
  primary key (client_id, helper_id),
  constraint member_helpers_distinct check (client_id <> helper_id)
);

alter table public.member_helpers enable row level security;
revoke all on table public.member_helpers from anon, authenticated, public;
grant select, insert, delete on table public.member_helpers to authenticated;

-- ---------------------------------------------------------------------------
-- Tamper-resistant admin history
-- ---------------------------------------------------------------------------

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  target_user_id uuid,
  target_section_id uuid,
  details jsonb not null default '{}'::jsonb
);

alter table public.admin_audit_log enable row level security;
revoke all on table public.admin_audit_log from anon, authenticated, public;
grant select on table public.admin_audit_log to authenticated;

create index if not exists admin_audit_log_occurred_at_idx
  on public.admin_audit_log (occurred_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

create or replace function private.is_program_participant(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_profiles p
    where p.user_id = p_user_id
      and p.assigned_role in ('client', 'family_member')
  );
$$;

create or replace function private.section_matches_user(p_user_id uuid, p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_section_roles t
    join public.member_profiles p
      on p.user_id = p_user_id
    where t.section_id = p_section_id
      and p.assigned_role is not null
      and t.role_id = p.assigned_role
  );
$$;

create or replace function private.can_message_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_a is not null
    and p_b is not null
    and p_a <> p_b
    and (select private.can_use_messenger(p_a))
    and (select private.can_use_messenger(p_b))
    and (
      (
        not (select private.is_program_participant(p_a))
        and not (select private.is_program_participant(p_b))
      )
      or exists (
        select 1
        from public.member_profiles p
        where p.user_id in (p_a, p_b)
          and p.role = 'admin'
      )
      or exists (
        select 1
        from public.member_helpers h
        where (h.client_id = p_a and h.helper_id = p_b)
           or (h.client_id = p_b and h.helper_id = p_a)
      )
    );
$$;

create or replace function private.can_upload_profile_photo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_profiles p
    where p.user_id = (select auth.uid())
      and p.profile_complete = true
      and (
        p.role = 'admin'
        or p.assigned_role is not null
      )
  );
$$;

create or replace function private.has_conversation_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.message_threads t
    where p_other is not null
      and (select auth.uid()) in (t.member_a, t.member_b)
      and p_other in (t.member_a, t.member_b)
  );
$$;

create or replace function private.has_section_access(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.section_access a
    where a.user_id = (select auth.uid())
      and a.section_id = p_section_id
      and a.status = 'approved'
      and (select private.section_matches_member(p_section_id))
  );
$$;

create or replace function private.write_audit(
  p_action text,
  p_target_user_id uuid,
  p_target_section_id uuid,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_log (
    actor_id, action, target_user_id, target_section_id, details
  )
  values (
    (select auth.uid()),
    p_action,
    p_target_user_id,
    p_target_section_id,
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

create or replace function private.forbid_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Audit history cannot be changed';
end;
$$;

create or replace function private.protect_member_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- SQL Editor runs with no signed-in user. Browser requests always have auth.uid().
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

  -- Admin power cannot be granted or removed from the website.
  if new.role is distinct from old.role then
    raise exception 'Admin power cannot be changed from the website';
  end if;

  if new.photo_path is distinct from old.photo_path
     and new.photo_path is not null
     and not (select private.can_upload_profile_photo())
     and not (select private.is_admin()) then
    raise exception 'A profile photo can be added after an admin assigns a role';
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

create or replace function private.revoke_mismatched_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_role is not distinct from old.assigned_role then
    return new;
  end if;

  update public.section_access a
  set status = 'revoked',
      decided_at = now(),
      decided_by = (select auth.uid())
  where a.user_id = new.user_id
    and a.status in ('pending', 'approved')
    and not exists (
      select 1
      from public.member_section_roles t
      where t.section_id = a.section_id
        and new.assigned_role is not null
        and t.role_id = new.assigned_role
    );

  delete from public.member_helpers h
  where (
      h.client_id = new.user_id
      and (new.assigned_role is null or new.assigned_role not in ('client', 'family_member'))
    )
     or (
      h.helper_id = new.user_id
      and new.assigned_role in ('client', 'family_member')
    );

  return new;
end;
$$;

create or replace function private.audit_member_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_role is distinct from old.assigned_role then
    perform private.write_audit(
      'role_assigned',
      new.user_id,
      null,
      jsonb_build_object('from', old.assigned_role, 'to', new.assigned_role)
    );
  end if;
  if new.messaging_enabled is distinct from old.messaging_enabled then
    perform private.write_audit(
      'messaging_changed',
      new.user_id,
      null,
      jsonb_build_object('from', old.messaging_enabled, 'to', new.messaging_enabled)
    );
  end if;
  if new.role is distinct from old.role then
    perform private.write_audit(
      'admin_role_changed',
      new.user_id,
      null,
      jsonb_build_object('from', old.role, 'to', new.role)
    );
  end if;
  if new.photo_path is distinct from old.photo_path and new.photo_path is null then
    perform private.write_audit(
      'photo_removed',
      new.user_id,
      null,
      '{}'::jsonb
    );
  end if;
  return new;
end;
$$;

create or replace function private.audit_section_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(
      'section_access_' || new.status,
      new.user_id,
      new.section_id,
      jsonb_build_object('status', new.status)
    );
    return new;
  end if;
  if new.status is distinct from old.status then
    perform private.write_audit(
      'section_access_' || new.status,
      new.user_id,
      new.section_id,
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;
  return new;
end;
$$;

create or replace function private.audit_section_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit(
    'section_content_saved',
    null,
    new.section_id,
    jsonb_build_object('updated', true)
  );
  return new;
end;
$$;

create or replace function private.audit_section_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit(
    case when tg_op = 'INSERT' then 'section_added' else 'section_edited' end,
    null,
    new.id,
    jsonb_build_object('title', new.title)
  );
  return new;
end;
$$;

create or replace function private.audit_member_helper()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(
      'helper_assigned',
      new.client_id,
      null,
      jsonb_build_object('helper_id', new.helper_id)
    );
    return new;
  end if;
  perform private.write_audit(
    'helper_removed',
    old.client_id,
    null,
    jsonb_build_object('helper_id', old.helper_id)
  );
  return old;
end;
$$;

create or replace function private.check_member_helper()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_program_participant(new.client_id)) then
    raise exception 'Helpers can be assigned only to a client or family member';
  end if;
  if (select private.is_program_participant(new.helper_id)) then
    raise exception 'A client or family member cannot be assigned as a helper';
  end if;
  if not exists (
    select 1
    from public.member_profiles p
    where p.user_id = new.helper_id
      and (
        p.role = 'admin'
        or p.assigned_role is not null
      )
  ) then
    raise exception 'A helper must already have a ministry role';
  end if;
  if new.assigned_by is null then
    new.assigned_by := (select auth.uid());
  end if;
  return new;
end;
$$;

revoke all on function private.is_program_participant(uuid) from public, anon;
revoke all on function private.section_matches_user(uuid, uuid) from public, anon;
revoke all on function private.can_message_pair(uuid, uuid) from public, anon;
revoke all on function private.can_upload_profile_photo() from public, anon;
revoke all on function private.has_conversation_with(uuid) from public, anon;
revoke all on function private.write_audit(text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.forbid_audit_mutation() from public, anon, authenticated;
revoke all on function private.protect_member_profile() from public, anon, authenticated;
revoke all on function private.revoke_mismatched_access() from public, anon, authenticated;
revoke all on function private.audit_member_profile() from public, anon, authenticated;
revoke all on function private.audit_section_access() from public, anon, authenticated;
revoke all on function private.audit_section_content() from public, anon, authenticated;
revoke all on function private.audit_section_row() from public, anon, authenticated;
revoke all on function private.audit_member_helper() from public, anon, authenticated;
revoke all on function private.check_member_helper() from public, anon, authenticated;

grant execute on function private.is_program_participant(uuid) to authenticated;
grant execute on function private.section_matches_user(uuid, uuid) to authenticated;
grant execute on function private.can_message_pair(uuid, uuid) to authenticated;
grant execute on function private.can_upload_profile_photo() to authenticated;
grant execute on function private.has_conversation_with(uuid) to authenticated;
grant execute on function private.has_section_access(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

drop trigger if exists on_member_profile_protect on public.member_profiles;
create trigger on_member_profile_protect
  before update on public.member_profiles
  for each row
  execute function private.protect_member_profile();

drop trigger if exists on_member_role_access_sync on public.member_profiles;
create trigger on_member_role_access_sync
  after update on public.member_profiles
  for each row
  execute function private.revoke_mismatched_access();

drop trigger if exists on_member_profile_audit on public.member_profiles;
create trigger on_member_profile_audit
  after update on public.member_profiles
  for each row
  execute function private.audit_member_profile();

drop trigger if exists on_section_access_audit on public.section_access;
create trigger on_section_access_audit
  after insert or update on public.section_access
  for each row
  execute function private.audit_section_access();

drop trigger if exists on_section_content_audit on public.member_section_content;
create trigger on_section_content_audit
  after insert or update on public.member_section_content
  for each row
  execute function private.audit_section_content();

drop trigger if exists on_section_row_audit on public.member_sections;
create trigger on_section_row_audit
  after insert or update on public.member_sections
  for each row
  execute function private.audit_section_row();

drop trigger if exists on_member_helper_check on public.member_helpers;
create trigger on_member_helper_check
  before insert on public.member_helpers
  for each row
  execute function private.check_member_helper();

drop trigger if exists on_member_helper_audit on public.member_helpers;
create trigger on_member_helper_audit
  after insert or delete on public.member_helpers
  for each row
  execute function private.audit_member_helper();

drop trigger if exists on_admin_audit_no_update on public.admin_audit_log;
create trigger on_admin_audit_no_update
  before update or delete on public.admin_audit_log
  for each row
  execute function private.forbid_audit_mutation();

-- ---------------------------------------------------------------------------
-- Tighten existing access rules
-- ---------------------------------------------------------------------------

drop policy if exists "Admins can grant a section directly" on public.section_access;
create policy "Admins can grant a section directly"
  on public.section_access
  for insert
  to authenticated
  with check (
    (select private.is_admin())
    and user_id <> (select auth.uid())
    and (
      status <> 'approved'
      or (select private.section_matches_user(user_id, section_id))
    )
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
    and (
      status <> 'approved'
      or (select private.section_matches_user(user_id, section_id))
    )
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
    and decided_at is null
    and decided_by is null
    and (select private.section_matches_member(section_id))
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
    and (select private.can_message_pair((select auth.uid()), user_id))
  );

drop policy if exists "Approved members can start a thread" on public.message_threads;
create policy "Approved members can start a thread"
  on public.message_threads
  for insert
  to authenticated
  with check (
    (select auth.uid()) in (member_a, member_b)
    and (select private.can_message_pair(member_a, member_b))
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
    and exists (
      select 1
      from public.message_threads t
      where t.id = thread_id
        and (select private.can_message_pair(t.member_a, t.member_b))
    )
  );

drop policy if exists "Admins can read helper assignments" on public.member_helpers;
create policy "Admins can read helper assignments"
  on public.member_helpers
  for select
  to authenticated
  using (
    (select private.is_admin())
    or client_id = (select auth.uid())
    or helper_id = (select auth.uid())
  );

drop policy if exists "Admins can assign helpers" on public.member_helpers;
create policy "Admins can assign helpers"
  on public.member_helpers
  for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can remove helpers" on public.member_helpers;
create policy "Admins can remove helpers"
  on public.member_helpers
  for delete
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "Admins can read audit history" on public.admin_audit_log;
create policy "Admins can read audit history"
  on public.admin_audit_log
  for select
  to authenticated
  using ((select private.is_admin()));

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
        and (select private.has_conversation_with(private.photo_owner_id(name)))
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
    and (select private.can_upload_profile_photo())
  );

drop policy if exists "Members can replace their own profile photo" on storage.objects;
create policy "Members can replace their own profile photo"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (select private.can_upload_profile_photo())
  )
  with check (
    bucket_id = 'member-photos'
    and name = (select auth.uid())::text || '/avatar.jpg'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.can_upload_profile_photo())
  );

-- Revoke any current approvals that no longer match the member's role.
update public.section_access a
set status = 'revoked',
    decided_at = coalesce(a.decided_at, now())
where a.status in ('pending', 'approved')
  and not exists (
    select 1
    from public.member_profiles p
    join public.member_section_roles t
      on t.section_id = a.section_id
     and t.role_id = p.assigned_role
    where p.user_id = a.user_id
  )
  and not exists (
    select 1
    from public.member_profiles p
    where p.user_id = a.user_id
      and p.role = 'admin'
  );
