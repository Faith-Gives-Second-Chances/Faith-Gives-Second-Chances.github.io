-- Faith Gives Second Chances: members-only page content
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- This does not contain passwords or secret keys.

create table if not exists public.members_content (
  id integer primary key default 1,
  heading text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint members_content_one_row check (id = 1)
);

alter table public.members_content enable row level security;

revoke all on table public.members_content from anon, authenticated, public;
grant select on table public.members_content to authenticated;

drop policy if exists "Signed-in members can read members content" on public.members_content;
create policy "Signed-in members can read members content"
  on public.members_content
  for select
  to authenticated
  using (true);

insert into public.members_content (id, heading, body)
values (
  1,
  'Welcome',
  'This is the members area for Faith Gives Second Chances.

More content will be added here. Please check back as the ministry grows.'
)
on conflict (id) do nothing;
