-- Faith Gives Second Chances: undo The Way lessons and progress
-- The draft branch did not include a rollback file. This release adds one
-- so the database can be reversed after the website files are restored.
-- Safe to run more than once. Does not delete member accounts or section notes.

drop policy if exists "the_way_members_can_mark_own_progress" on public.the_way_progress;
drop policy if exists "the_way_members_can_read_own_progress" on public.the_way_progress;
drop policy if exists "the_way_approved_members_can_read_lessons" on public.the_way_lessons;
drop table if exists public.the_way_progress;
drop table if exists public.the_way_lessons;
drop function if exists private.the_way_is_approved_member();
