-- Faith Gives Second Chances: profiles, types, and per-section access
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Apply after supabase/members-content.sql.
-- Registration answers except the password are stored on public.member_profiles.
-- Later forms can be added as their own tables, with RLS for who may see each
-- form and each answer. This migration does not build those forms.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.member_sections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.member_section_content (
  section_id uuid primary key references public.member_sections(id) on delete cascade,
  body text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'member',
  created_at timestamptz not null default now(),
  constraint member_profiles_role_check check (role in ('member', 'admin'))
);

alter table public.member_profiles add column if not exists full_name text;
alter table public.member_profiles add column if not exists phone text;
alter table public.member_profiles add column if not exists city_state text;
alter table public.member_profiles add column if not exists member_type text;
alter table public.member_profiles add column if not exists organization_name text;
alter table public.member_profiles add column if not exists why_joining text;
alter table public.member_profiles add column if not exists profile_complete boolean not null default false;

alter table public.member_profiles drop constraint if exists member_profiles_type_check;
alter table public.member_profiles
  add constraint member_profiles_type_check
  check (
    member_type is null
    or member_type in (
      'participant',
      'mentor',
      'volunteer',
      'church',
      'partner',
      'supporter'
    )
  );

create table if not exists public.member_section_types (
  section_id uuid not null references public.member_sections(id) on delete cascade,
  member_type text not null,
  primary key (section_id, member_type),
  constraint member_section_types_type_check check (
    member_type in ('participant', 'mentor', 'volunteer', 'church', 'partner', 'supporter')
  )
);

create table if not exists public.section_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  section_id uuid not null references public.member_sections(id) on delete cascade,
  status text not null,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  primary key (user_id, section_id),
  constraint section_access_status_check check (status in ('pending', 'approved', 'denied', 'revoked'))
);

alter table public.member_sections enable row level security;
alter table public.member_section_content enable row level security;
alter table public.member_section_types enable row level security;
alter table public.member_profiles enable row level security;
alter table public.section_access enable row level security;

revoke all on table public.member_sections from anon, authenticated, public;
revoke all on table public.member_section_content from anon, authenticated, public;
revoke all on table public.member_section_types from anon, authenticated, public;
revoke all on table public.member_profiles from anon, authenticated, public;
revoke all on table public.section_access from anon, authenticated, public;

grant select, insert, update on table public.member_sections to authenticated;
grant select, insert, update on table public.member_section_content to authenticated;
grant select, insert, delete on table public.member_section_types to authenticated;
grant select, update on table public.member_profiles to authenticated;
grant select, insert, update on table public.section_access to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_profiles
    where user_id = (select auth.uid())
      and role = 'admin'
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
    from public.section_access
    where user_id = (select auth.uid())
      and section_id = p_section_id
      and status = 'approved'
  );
$$;

create or replace function private.section_matches_member(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.member_section_types t
    join public.member_profiles p
      on p.user_id = (select auth.uid())
    where t.section_id = p_section_id
      and p.member_type is not null
      and t.member_type = p.member_type
  );
$$;

create or replace function private.file_type_requests(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  select member_type into v_type
  from public.member_profiles
  where user_id = p_user_id;

  if v_type is null then
    return;
  end if;

  insert into public.section_access (user_id, section_id, status)
  select p_user_id, t.section_id, 'pending'
  from public.member_section_types t
  where t.member_type = v_type
  on conflict (user_id, section_id) do nothing;
end;
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_type text := nullif(meta ->> 'member_type', '');
  v_org text := nullif(meta ->> 'organization_name', '');
  v_complete boolean := false;
begin
  if v_type in ('participant', 'mentor', 'volunteer', 'church', 'partner', 'supporter')
     and nullif(meta ->> 'full_name', '') is not null
     and nullif(meta ->> 'phone', '') is not null
     and nullif(meta ->> 'city_state', '') is not null
     and nullif(meta ->> 'why_joining', '') is not null
     and (
       v_type not in ('church', 'partner')
       or v_org is not null
     )
  then
    v_complete := true;
  else
    v_type := null;
  end if;

  insert into public.member_profiles (
    user_id, email, role, full_name, phone, city_state, member_type,
    organization_name, why_joining, profile_complete
  )
  values (
    new.id,
    coalesce(new.email, ''),
    'member',
    nullif(meta ->> 'full_name', ''),
    nullif(meta ->> 'phone', ''),
    nullif(meta ->> 'city_state', ''),
    v_type,
    v_org,
    nullif(meta ->> 'why_joining', ''),
    v_complete
  )
  on conflict (user_id) do update
    set email = excluded.email;

  if v_complete then
    perform private.file_type_requests(new.id);
  end if;

  return new;
end;
$$;

revoke all on function private.is_admin() from public, anon;
revoke all on function private.has_section_access(uuid) from public, anon;
revoke all on function private.section_matches_member(uuid) from public, anon;
revoke all on function private.file_type_requests(uuid) from public, anon, authenticated;
revoke all on function private.handle_new_user() from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.has_section_access(uuid) to authenticated;
grant execute on function private.section_matches_member(uuid) to authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();

create or replace function private.handle_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.profile_complete
     and new.member_type is not null
     and (
       old.profile_complete is distinct from true
       or new.member_type is distinct from old.member_type
     )
  then
    perform private.file_type_requests(new.user_id);
  end if;
  return new;
end;
$$;

revoke all on function private.handle_profile_change() from public, anon, authenticated;

drop trigger if exists on_member_profile_changed on public.member_profiles;
create trigger on_member_profile_changed
  after update on public.member_profiles
  for each row
  execute function private.handle_profile_change();

insert into public.member_profiles (user_id, email, role)
select id, coalesce(email, ''), 'member'
from auth.users
on conflict (user_id) do update
  set email = excluded.email;

update public.member_profiles
set role = 'admin'
where user_id = '21585464-a3f8-477e-915d-51fb70580966';

insert into public.member_sections (slug, title, sort_order)
values
  ('welcome', 'Welcome', 1),
  ('the-way-program', 'The Way Program', 2),
  ('mentors', 'Mentors', 3),
  ('volunteer-corner', 'Volunteer Corner', 4),
  ('church-and-partners', 'Church and Partners', 5),
  ('supporters', 'Supporters', 6)
on conflict (slug) do nothing;

insert into public.member_section_content (section_id, body)
select s.id,
  case s.slug
    when 'welcome' then coalesce(
      (select body from public.members_content where id = 1),
      'This is the members area for Faith Gives Second Chances.'
    )
    when 'the-way-program' then
      'Placeholder section: The Way Program.' || chr(10) || chr(10) ||
      'Private notes for program participants and mentors will appear here.'
    when 'mentors' then
      'Placeholder section: Mentors.' || chr(10) || chr(10) ||
      'Private mentor notes will appear here after Raymond adds them.'
    when 'volunteer-corner' then
      'Placeholder section: Volunteer Corner.' || chr(10) || chr(10) ||
      'Private volunteer notes will appear here after Raymond adds them.'
    when 'church-and-partners' then
      'Placeholder section: Church and Partners.' || chr(10) || chr(10) ||
      'Private notes for churches and partner organizations will appear here.'
    when 'supporters' then
      'Placeholder section: Supporters.' || chr(10) || chr(10) ||
      'Private supporter notes will appear here after Raymond adds them.'
    else ''
  end
from public.member_sections s
where s.slug in (
  'welcome', 'the-way-program', 'mentors', 'volunteer-corner', 'church-and-partners', 'supporters'
)
on conflict (section_id) do nothing;

insert into public.member_section_types (section_id, member_type)
select s.id, t.member_type
from public.member_sections s
join (
  values
    ('welcome', 'participant'),
    ('welcome', 'mentor'),
    ('welcome', 'volunteer'),
    ('welcome', 'church'),
    ('welcome', 'partner'),
    ('welcome', 'supporter'),
    ('the-way-program', 'participant'),
    ('the-way-program', 'mentor'),
    ('mentors', 'participant'),
    ('mentors', 'mentor'),
    ('volunteer-corner', 'volunteer'),
    ('church-and-partners', 'church'),
    ('church-and-partners', 'partner'),
    ('supporters', 'supporter')
) as t(slug, member_type) on t.slug = s.slug
on conflict do nothing;

insert into public.section_access (user_id, section_id, status, decided_at, decided_by)
select
  '21585464-a3f8-477e-915d-51fb70580966'::uuid,
  s.id,
  'approved',
  now(),
  '21585464-a3f8-477e-915d-51fb70580966'::uuid
from public.member_sections s
on conflict (user_id, section_id) do update
  set status = 'approved',
      decided_at = now(),
      decided_by = '21585464-a3f8-477e-915d-51fb70580966'::uuid;

drop policy if exists "Signed-in members can read members content" on public.members_content;
drop policy if exists "Approved members can read members content" on public.members_content;
create policy "Approved members can read members content"
  on public.members_content
  for select
  to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1
      from public.member_sections s
      where s.slug = 'welcome'
        and (select private.has_section_access(s.id))
    )
  );

drop policy if exists "Signed-in members can list sections" on public.member_sections;
drop policy if exists "Members see sections for their type" on public.member_sections;
create policy "Members see sections for their type"
  on public.member_sections
  for select
  to authenticated
  using (
    (select private.is_admin())
    or (select private.section_matches_member(id))
  );

drop policy if exists "Admins can add sections" on public.member_sections;
create policy "Admins can add sections"
  on public.member_sections
  for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can edit sections" on public.member_sections;
create policy "Admins can edit sections"
  on public.member_sections
  for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Approved members or admins can read section content" on public.member_section_content;
create policy "Approved members or admins can read section content"
  on public.member_section_content
  for select
  to authenticated
  using (
    (select private.is_admin())
    or (select private.has_section_access(section_id))
  );

drop policy if exists "Admins can add section content" on public.member_section_content;
create policy "Admins can add section content"
  on public.member_section_content
  for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can edit section content" on public.member_section_content;
create policy "Admins can edit section content"
  on public.member_section_content
  for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Members can read matching section types" on public.member_section_types;
create policy "Members can read matching section types"
  on public.member_section_types
  for select
  to authenticated
  using (
    (select private.is_admin())
    or (select private.section_matches_member(section_id))
  );

drop policy if exists "Admins can tag section types" on public.member_section_types;
create policy "Admins can tag section types"
  on public.member_section_types
  for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "Admins can untag section types" on public.member_section_types;
create policy "Admins can untag section types"
  on public.member_section_types
  for delete
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "Members can read their own profile" on public.member_profiles;
create policy "Members can read their own profile"
  on public.member_profiles
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists "Members can complete their profile once" on public.member_profiles;
create policy "Members can complete their profile once"
  on public.member_profiles
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and profile_complete = false
    and role = 'member'
  )
  with check (
    user_id = (select auth.uid())
    and role = 'member'
    and profile_complete = true
    and member_type in ('participant', 'mentor', 'volunteer', 'church', 'partner', 'supporter')
  );

drop policy if exists "Admins can update member profiles" on public.member_profiles;
create policy "Admins can update member profiles"
  on public.member_profiles
  for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "Members can read their own access rows" on public.section_access;
create policy "Members can read their own access rows"
  on public.section_access
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists "Members can request access for themselves" on public.section_access;
create policy "Members can request access for themselves"
  on public.section_access
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and decided_at is null
    and decided_by is null
    and (select private.section_matches_member(section_id))
  );

drop policy if exists "Admins can grant a section directly" on public.section_access;
create policy "Admins can grant a section directly"
  on public.section_access
  for insert
  to authenticated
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
