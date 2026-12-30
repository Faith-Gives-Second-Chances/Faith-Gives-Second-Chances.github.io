-- Faith Gives Second Chances: mentor matching, family links, and forms
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Apply after supabase/phase3-security.sql.
-- This file does not replace earlier files and does not redefine Phase 3 functions.
-- Private client records do not belong in these tables.

-- ---------------------------------------------------------------------------
-- Mentor matching
-- ---------------------------------------------------------------------------

create table if not exists public.mentor_settings (
  mentor_id uuid primary key references auth.users(id) on delete cascade,
  capacity integer,
  available boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint mentor_settings_capacity_check check (capacity is null or capacity >= 0)
);

create table if not exists public.mentor_matches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete cascade,
  mentor_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active',
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id) on delete set null,
  ended_at timestamptz,
  constraint mentor_matches_distinct check (client_id <> mentor_id),
  constraint mentor_matches_status_check check (status in ('active', 'ended'))
);

create unique index if not exists mentor_matches_one_active_client
  on public.mentor_matches (client_id)
  where status = 'active';

-- ---------------------------------------------------------------------------
-- Family links and explicit shares
-- ---------------------------------------------------------------------------

create table if not exists public.family_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  family_name text not null default '',
  client_name text not null default '',
  status text not null default 'proposed',
  proposed_at timestamptz not null default now(),
  proposed_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  constraint family_links_distinct check (family_id <> client_id),
  constraint family_links_status_check check (status in ('proposed', 'active', 'declined', 'revoked')),
  constraint family_links_pair unique (family_id, client_id)
);

create table if not exists public.family_shares (
  link_id uuid not null references public.family_links(id) on delete cascade,
  share_key text not null,
  shared_at timestamptz not null default now(),
  primary key (link_id, share_key),
  constraint family_shares_key_check check (share_key in ('display_name', 'about_me'))
);

-- ---------------------------------------------------------------------------
-- Forms, fields, and per-field answers
-- ---------------------------------------------------------------------------

create table if not exists public.form_forms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  notice text not null default 'Do not enter medical, addiction, legal, or case information. Private client records belong in a separate offline system.',
  created_at timestamptz not null default now()
);

create table if not exists public.form_fields (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.form_forms(id) on delete cascade,
  label text not null,
  audience text not null default 'admin_only',
  sort_order integer not null default 0,
  constraint form_fields_audience_check check (audience in ('admin_only', 'assigned_mentor', 'linked_family', 'self'))
);

create table if not exists public.form_answers (
  field_id uuid not null references public.form_fields(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answer text not null default '',
  audience_at_write text,
  updated_at timestamptz not null default now(),
  primary key (field_id, user_id),
  constraint form_answers_length check (char_length(answer) <= 500)
);

alter table public.form_answers add column if not exists audience_at_write text;

create table if not exists public.form_field_shares (
  field_id uuid not null references public.form_fields(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid not null references public.family_links(id) on delete cascade,
  primary key (field_id, user_id, link_id)
);

alter table public.mentor_settings enable row level security;
alter table public.mentor_matches enable row level security;
alter table public.family_links enable row level security;
alter table public.family_shares enable row level security;
alter table public.form_forms enable row level security;
alter table public.form_fields enable row level security;
alter table public.form_answers enable row level security;
alter table public.form_field_shares enable row level security;

revoke all on table public.mentor_settings from anon, authenticated, public;
revoke all on table public.mentor_matches from anon, authenticated, public;
revoke all on table public.family_links from anon, authenticated, public;
revoke all on table public.family_shares from anon, authenticated, public;
revoke all on table public.form_forms from anon, authenticated, public;
revoke all on table public.form_fields from anon, authenticated, public;
revoke all on table public.form_answers from anon, authenticated, public;
revoke all on table public.form_field_shares from anon, authenticated, public;

grant select, insert, update on table public.mentor_settings to authenticated;
grant select, insert, update on table public.mentor_matches to authenticated;
grant select, insert, update on table public.family_links to authenticated;
grant select, insert, delete on table public.family_shares to authenticated;
grant select, insert, update on table public.form_forms to authenticated;
grant select, insert, update, delete on table public.form_fields to authenticated;
grant select, insert, update on table public.form_answers to authenticated;
grant select, insert, delete on table public.form_field_shares to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers. is_client_mentor is the stable check for other portal work.
-- ---------------------------------------------------------------------------

create or replace function private.relationships_member_ready()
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
      and (p.role = 'admin' or p.assigned_role is not null)
  );
$$;

create or replace function private.form_audience_allows_mentor(p_audience text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_audience = 'assigned_mentor';
$$;

create or replace function private.form_audience_allows_family(p_audience text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_audience = 'linked_family';
$$;

create or replace function private.is_client_mentor(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.mentor_matches m
    where m.client_id = p_client_id
      and m.mentor_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function private.has_active_family_link(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_links l
    where l.client_id = p_client_id
      and l.family_id = (select auth.uid())
      and l.status = 'active'
  );
$$;

create or replace function private.family_shared_field(p_field_id uuid, p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.form_field_shares s
    join public.family_links l on l.id = s.link_id
    where s.field_id = p_field_id
      and s.user_id = p_client_id
      and l.client_id = p_client_id
      and l.family_id = (select auth.uid())
      and l.status = 'active'
  );
$$;

create or replace function private.mentor_can_take_client(p_mentor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_profiles p
    where p.user_id = p_mentor_id
      and p.assigned_role = 'mentor'
  )
  and coalesce((
    select s.available
    from public.mentor_settings s
    where s.mentor_id = p_mentor_id
  ), true)
  and (
    (
      select s.capacity
      from public.mentor_settings s
      where s.mentor_id = p_mentor_id
    ) is null
    or (
      select count(*)
      from public.mentor_matches m
      where m.mentor_id = p_mentor_id
        and m.status = 'active'
    ) < (
      select s.capacity
      from public.mentor_settings s
      where s.mentor_id = p_mentor_id
    )
  );
$$;

create or replace function private.sync_mentor_helper()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' then
    insert into public.member_helpers (client_id, helper_id, assigned_by)
    values (new.client_id, new.mentor_id, coalesce(new.assigned_by, (select auth.uid())))
    on conflict (client_id, helper_id) do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'active' and new.status = 'ended' then
    delete from public.member_helpers
    where client_id = new.client_id
      and helper_id = new.mentor_id;
  end if;
  return new;
end;
$$;

create or replace function private.end_match_when_helper_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mentor_matches
  set status = 'ended',
      ended_at = now()
  where client_id = old.client_id
    and mentor_id = old.helper_id
    and status = 'active';
  return old;
end;
$$;

create or replace function private.check_mentor_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and not exists (
    select 1 from public.member_profiles p
    where p.user_id = new.client_id
      and p.assigned_role in ('client', 'family_member')
  ) then
    raise exception 'A mentor match needs a client or family member';
  end if;
  if new.status = 'active'
     and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and not (select private.mentor_can_take_client(new.mentor_id)) then
    raise exception 'That mentor is unavailable or already at capacity';
  end if;
  if new.assigned_by is null then
    new.assigned_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create or replace function private.check_family_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.member_profiles p
      where p.user_id = new.family_id and p.assigned_role = 'family_member'
    ) then
      raise exception 'A family link needs a family member account';
    end if;
    if not exists (
      select 1 from public.member_profiles p
      where p.user_id = new.client_id and p.assigned_role = 'client'
    ) then
      raise exception 'A family link needs a client account';
    end if;
    new.status := 'proposed';
    select coalesce(nullif(full_name, ''), 'Family member') into new.family_name
    from public.member_profiles where user_id = new.family_id;
    select coalesce(nullif(full_name, ''), 'Client') into new.client_name
    from public.member_profiles where user_id = new.client_id;
    if new.proposed_by is null then
      new.proposed_by := (select auth.uid());
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.protect_family_link_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.family_id is distinct from old.family_id
     or new.client_id is distinct from old.client_id
     or new.family_name is distinct from old.family_name
     or new.client_name is distinct from old.client_name
     or new.proposed_by is distinct from old.proposed_by
     or new.proposed_at is distinct from old.proposed_at then
    raise exception 'Family link details cannot be changed';
  end if;
  if (select private.is_admin()) then
    if new.status = 'active' and old.status is distinct from 'active' then
      raise exception 'Only the client can accept this family link';
    end if;
    if old.status = 'revoked' and new.status is distinct from 'revoked' then
      raise exception 'A revoked family link cannot be reopened';
    end if;
    return new;
  end if;
  if new.family_id is distinct from old.family_id
     or new.client_id is distinct from old.client_id
     or new.family_name is distinct from old.family_name
     or new.client_name is distinct from old.client_name
     or new.proposed_by is distinct from old.proposed_by
     or new.proposed_at is distinct from old.proposed_at then
    raise exception 'Family link details cannot be changed';
  end if;
  if old.client_id = (select auth.uid()) then
    if old.status = 'proposed' and new.status in ('active', 'declined') then
      new.decided_at := now();
      return new;
    end if;
    if old.status in ('proposed', 'active') and new.status = 'revoked' then
      new.decided_at := now();
      return new;
    end if;
  end if;
  raise exception 'Only the client can accept or revoke this family link';
end;
$$;

create or replace function private.clear_inactive_family_shares()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from 'active' then
    delete from public.family_shares where link_id = new.id;
    delete from public.form_field_shares where link_id = new.id;
  end if;
  return new;
end;
$$;

create or replace function private.stamp_form_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not (select private.relationships_member_ready()) then
    raise exception 'Only an approved member can save a form answer';
  end if;
  if (select auth.uid()) is not null
     and new.user_id is distinct from (select auth.uid())
     and not (select private.is_admin()) then
    raise exception 'Members can save only their own form answers';
  end if;
  select f.audience into new.audience_at_write
  from public.form_fields f
  where f.id = new.field_id;
  if new.audience_at_write is null then
    raise exception 'That form field was not found';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.audit_form_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit(
    case when tg_op = 'INSERT' then 'form_answer_saved' else 'form_answer_updated' end,
    new.user_id,
    null,
    jsonb_build_object('field_id', new.field_id)
  );
  return new;
end;
$$;

create or replace function private.end_relationships_on_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_role is not distinct from old.assigned_role then
    return new;
  end if;

  update public.mentor_matches
  set status = 'ended', ended_at = now()
  where status = 'active'
    and (
      (client_id = new.user_id and (new.assigned_role is null or new.assigned_role not in ('client', 'family_member')))
      or (mentor_id = new.user_id and (new.assigned_role is null or new.assigned_role <> 'mentor'))
    );

  update public.family_links
  set status = 'revoked', decided_at = now()
  where status in ('proposed', 'active')
    and (
      (client_id = new.user_id and (new.assigned_role is null or new.assigned_role <> 'client'))
      or (family_id = new.user_id and (new.assigned_role is null or new.assigned_role <> 'family_member'))
    );

  return new;
end;
$$;

create or replace function private.audit_relationship_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'mentor_matches' then
    perform private.write_audit(
      case when tg_op = 'INSERT' then 'mentor_match_assigned' else 'mentor_match_' || new.status end,
      new.client_id,
      null,
      jsonb_build_object('mentor_id', new.mentor_id, 'status', new.status)
    );
    return new;
  end if;
  if tg_table_name = 'family_links' then
    perform private.write_audit(
      case when tg_op = 'INSERT' then 'family_link_proposed' else 'family_link_' || new.status end,
      new.client_id,
      null,
      jsonb_build_object('family_id', new.family_id, 'status', new.status)
    );
    return new;
  end if;
  if tg_table_name = 'form_forms' then
    perform private.write_audit(
      case when tg_op = 'INSERT' then 'form_created' else 'form_updated' end,
      null,
      null,
      jsonb_build_object('title', new.title)
    );
    return new;
  end if;
  if tg_table_name = 'form_fields' then
    perform private.write_audit(
      case when tg_op = 'INSERT' then 'form_field_created' else 'form_field_updated' end,
      null,
      null,
      jsonb_build_object('label', new.label, 'audience', new.audience)
    );
    return new;
  end if;
  return coalesce(new, old);
end;
$$;

revoke all on function private.relationships_member_ready() from public, anon;
revoke all on function private.form_audience_allows_mentor(text) from public, anon;
revoke all on function private.form_audience_allows_family(text) from public, anon;
revoke all on function private.is_client_mentor(uuid) from public, anon;
revoke all on function private.has_active_family_link(uuid) from public, anon;
revoke all on function private.family_shared_field(uuid, uuid) from public, anon;
revoke all on function private.mentor_can_take_client(uuid) from public, anon;
revoke all on function private.sync_mentor_helper() from public, anon, authenticated;
revoke all on function private.end_match_when_helper_removed() from public, anon, authenticated;
revoke all on function private.check_mentor_match() from public, anon, authenticated;
revoke all on function private.check_family_link() from public, anon, authenticated;
revoke all on function private.protect_family_link_update() from public, anon, authenticated;
revoke all on function private.clear_inactive_family_shares() from public, anon, authenticated;
revoke all on function private.stamp_form_answer() from public, anon, authenticated;
revoke all on function private.audit_form_answer() from public, anon, authenticated;
revoke all on function private.end_relationships_on_role_change() from public, anon, authenticated;
revoke all on function private.audit_relationship_row() from public, anon, authenticated;

grant execute on function private.relationships_member_ready() to authenticated;
grant execute on function private.form_audience_allows_mentor(text) to authenticated;
grant execute on function private.form_audience_allows_family(text) to authenticated;
grant execute on function private.is_client_mentor(uuid) to authenticated;
grant execute on function private.has_active_family_link(uuid) to authenticated;
grant execute on function private.family_shared_field(uuid, uuid) to authenticated;
grant execute on function private.mentor_can_take_client(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

drop trigger if exists on_mentor_match_check on public.mentor_matches;
create trigger on_mentor_match_check
  before insert or update on public.mentor_matches
  for each row execute function private.check_mentor_match();

drop trigger if exists on_mentor_match_helper_sync on public.mentor_matches;
create trigger on_mentor_match_helper_sync
  after insert or update on public.mentor_matches
  for each row execute function private.sync_mentor_helper();

drop trigger if exists on_mentor_match_audit on public.mentor_matches;
create trigger on_mentor_match_audit
  after insert or update on public.mentor_matches
  for each row execute function private.audit_relationship_row();

drop trigger if exists on_member_helper_end_match on public.member_helpers;
create trigger on_member_helper_end_match
  after delete on public.member_helpers
  for each row execute function private.end_match_when_helper_removed();

drop trigger if exists on_family_link_check on public.family_links;
create trigger on_family_link_check
  before insert on public.family_links
  for each row execute function private.check_family_link();

drop trigger if exists on_family_link_protect on public.family_links;
create trigger on_family_link_protect
  before update on public.family_links
  for each row execute function private.protect_family_link_update();

drop trigger if exists on_family_link_audit on public.family_links;
create trigger on_family_link_audit
  after insert or update on public.family_links
  for each row execute function private.audit_relationship_row();

drop trigger if exists on_family_link_clear_shares on public.family_links;
create trigger on_family_link_clear_shares
  after update on public.family_links
  for each row execute function private.clear_inactive_family_shares();

drop trigger if exists on_form_answer_stamp on public.form_answers;
create trigger on_form_answer_stamp
  before insert or update on public.form_answers
  for each row execute function private.stamp_form_answer();

drop trigger if exists on_form_answer_audit on public.form_answers;
create trigger on_form_answer_audit
  after insert or update on public.form_answers
  for each row execute function private.audit_form_answer();

drop trigger if exists on_form_audit on public.form_forms;
create trigger on_form_audit
  after insert or update on public.form_forms
  for each row execute function private.audit_relationship_row();

drop trigger if exists on_form_field_audit on public.form_fields;
create trigger on_form_field_audit
  after insert or update on public.form_fields
  for each row execute function private.audit_relationship_row();

drop trigger if exists on_relationship_role_change on public.member_profiles;
create trigger on_relationship_role_change
  after update on public.member_profiles
  for each row execute function private.end_relationships_on_role_change();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

drop policy if exists "Mentors and admins can read mentor settings" on public.mentor_settings;
create policy "Mentors and admins can read mentor settings"
  on public.mentor_settings for select to authenticated
  using (
    (select private.relationships_member_ready())
    and ((select private.is_admin()) or mentor_id = (select auth.uid()))
  );

drop policy if exists "Admins and mentors can save mentor settings" on public.mentor_settings;
create policy "Admins and mentors can save mentor settings"
  on public.mentor_settings for insert to authenticated
  with check (
    (select private.is_admin())
    or (
      mentor_id = (select auth.uid())
      and exists (
        select 1 from public.member_profiles p
        where p.user_id = (select auth.uid()) and p.assigned_role = 'mentor'
      )
    )
  );

drop policy if exists "Admins and mentors can update mentor settings" on public.mentor_settings;
create policy "Admins and mentors can update mentor settings"
  on public.mentor_settings for update to authenticated
  using (
    (select private.relationships_member_ready())
    and ((select private.is_admin()) or mentor_id = (select auth.uid()))
  )
  with check (
    (select private.relationships_member_ready())
    and ((select private.is_admin()) or mentor_id = (select auth.uid()))
  );

drop policy if exists "Match participants and admins can read matches" on public.mentor_matches;
create policy "Match participants and admins can read matches"
  on public.mentor_matches for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or client_id = (select auth.uid())
      or mentor_id = (select auth.uid())
    )
  );

drop policy if exists "Admins can assign mentor matches" on public.mentor_matches;
create policy "Admins can assign mentor matches"
  on public.mentor_matches for insert to authenticated
  with check ((select private.is_admin()) and status = 'active');

drop policy if exists "Admins can end mentor matches" on public.mentor_matches;
create policy "Admins can end mentor matches"
  on public.mentor_matches for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Link participants and admins can read family links" on public.family_links;
create policy "Link participants and admins can read family links"
  on public.family_links for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or client_id = (select auth.uid())
      or family_id = (select auth.uid())
    )
  );

drop policy if exists "Admins can propose family links" on public.family_links;
create policy "Admins can propose family links"
  on public.family_links for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Clients and admins can update family links" on public.family_links;
create policy "Clients and admins can update family links"
  on public.family_links for update to authenticated
  using ((select private.is_admin()) or client_id = (select auth.uid()))
  with check ((select private.is_admin()) or client_id = (select auth.uid()));

drop policy if exists "Link participants and admins can read family shares" on public.family_shares;
create policy "Link participants and admins can read family shares"
  on public.family_shares for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or exists (
        select 1 from public.family_links l
        where l.id = link_id
          and l.client_id = (select auth.uid())
      )
      or exists (
        select 1 from public.family_links l
        where l.id = link_id
          and l.family_id = (select auth.uid())
          and l.status = 'active'
      )
    )
  );

drop policy if exists "Clients can share with an active family link" on public.family_shares;
create policy "Clients can share with an active family link"
  on public.family_shares for insert to authenticated
  with check (
    exists (
      select 1 from public.family_links l
      where l.id = link_id
        and l.client_id = (select auth.uid())
        and l.status = 'active'
    )
  );

drop policy if exists "Clients can stop sharing with family" on public.family_shares;
create policy "Clients can stop sharing with family"
  on public.family_shares for delete to authenticated
  using (
    exists (
      select 1 from public.family_links l
      where l.id = link_id and l.client_id = (select auth.uid())
    )
  );

drop policy if exists "Signed-in members can read forms" on public.form_forms;
create policy "Signed-in members can read forms"
  on public.form_forms for select to authenticated
  using ((select private.relationships_member_ready()));

drop policy if exists "Admins can create forms" on public.form_forms;
create policy "Admins can create forms"
  on public.form_forms for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can edit forms" on public.form_forms;
create policy "Admins can edit forms"
  on public.form_forms for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Members can read fields they may answer or review" on public.form_fields;
create policy "Members can read fields they may answer or review"
  on public.form_fields for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or audience in ('self', 'assigned_mentor', 'linked_family')
    )
  );

drop policy if exists "Admins can create form fields" on public.form_fields;
create policy "Admins can create form fields"
  on public.form_fields for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can edit form fields" on public.form_fields;
create policy "Admins can edit form fields"
  on public.form_fields for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Admins can delete form fields" on public.form_fields;
create policy "Admins can delete form fields"
  on public.form_fields for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists "People can read answers allowed by field audience" on public.form_answers;
create policy "People can read answers allowed by field audience"
  on public.form_answers for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or user_id = (select auth.uid())
      or exists (
        select 1 from public.form_fields f
        where f.id = field_id
          and (select private.form_audience_allows_mentor(f.audience))
          and (select private.form_audience_allows_mentor(form_answers.audience_at_write))
          and (select private.is_client_mentor(form_answers.user_id))
      )
      or exists (
        select 1 from public.form_fields f
        where f.id = field_id
          and (select private.form_audience_allows_family(f.audience))
          and (select private.form_audience_allows_family(form_answers.audience_at_write))
          and (select private.family_shared_field(f.id, form_answers.user_id))
      )
    )
  );

drop policy if exists "Members can save their own form answers" on public.form_answers;
create policy "Members can save their own form answers"
  on public.form_answers for insert to authenticated
  with check (
    (select private.relationships_member_ready())
    and user_id = (select auth.uid())
  );

drop policy if exists "Members can update their own form answers" on public.form_answers;
create policy "Members can update their own form answers"
  on public.form_answers for update to authenticated
  using (
    (select private.relationships_member_ready())
    and user_id = (select auth.uid())
  )
  with check (
    (select private.relationships_member_ready())
    and user_id = (select auth.uid())
  );

drop policy if exists "People can read field shares for their links" on public.form_field_shares;
create policy "People can read field shares for their links"
  on public.form_field_shares for select to authenticated
  using (
    (select private.relationships_member_ready())
    and (
      (select private.is_admin())
      or user_id = (select auth.uid())
      or exists (
        select 1 from public.family_links l
        where l.id = link_id
          and l.family_id = (select auth.uid())
          and l.status = 'active'
      )
    )
  );

drop policy if exists "Clients can share a field with linked family" on public.form_field_shares;
create policy "Clients can share a field with linked family"
  on public.form_field_shares for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.family_links l
      where l.id = link_id
        and l.client_id = (select auth.uid())
        and l.status = 'active'
    )
  );

drop policy if exists "Clients can stop sharing a field" on public.form_field_shares;
create policy "Clients can stop sharing a field"
  on public.form_field_shares for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Sample forms for non-sensitive ministry use
-- ---------------------------------------------------------------------------

insert into public.form_forms (slug, title, notice)
values
  (
    'volunteer-availability',
    'Volunteer availability',
    'Sample form for non-sensitive ministry use. Do not enter medical, addiction, legal, or case information. Private client records belong in a separate offline system.'
  ),
  (
    'prayer-encouragement',
    'Prayer and encouragement preferences',
    'Sample form for non-sensitive ministry use. Do not enter medical, addiction, legal, or case information. Private client records belong in a separate offline system.'
  )
on conflict (slug) do update
  set title = excluded.title,
      notice = excluded.notice;

insert into public.form_fields (form_id, label, audience, sort_order)
select f.id, v.label, v.audience, v.sort_order
from public.form_forms f
join (
  values
    ('volunteer-availability', 'Days you can usually help', 'self', 1),
    ('volunteer-availability', 'Best way for staff to reach you about serving', 'admin_only', 2),
    ('prayer-encouragement', 'How you prefer to receive encouragement', 'self', 1),
    ('prayer-encouragement', 'A short prayer request you choose to share with your mentor', 'assigned_mentor', 2),
    ('prayer-encouragement', 'A note you choose to share with linked family', 'linked_family', 3)
) as v(slug, label, audience, sort_order) on v.slug = f.slug
where not exists (
  select 1 from public.form_fields existing
  where existing.form_id = f.id and existing.label = v.label
);

update public.form_answers a
set audience_at_write = f.audience
from public.form_fields f
where f.id = a.field_id
  and a.audience_at_write is null;
