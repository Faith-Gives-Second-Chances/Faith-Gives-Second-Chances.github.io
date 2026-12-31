-- Faith Gives Second Chances: The Way lessons and completion progress
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Apply after supabase/members-content.sql, supabase/member-sections.sql,
-- and supabase/phase3-security.sql.
-- This file does not alter existing tables, policies, or shared functions.
-- Written reflections are not stored. Only lesson completion is saved.
-- Sample lesson text is a draft for review.

create table if not exists public.the_way_lessons (
  id uuid primary key default gen_random_uuid(),
  month_number integer not null,
  phase_number integer not null,
  phase_title text not null,
  title text not null,
  scripture_ref text not null,
  scripture_text text not null,
  teaching text not null,
  reflection_prompts text[] not null default '{}',
  action_step text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint the_way_lessons_month_unique unique (month_number),
  constraint the_way_lessons_month_check check (month_number between 1 and 12),
  constraint the_way_lessons_phase_check check (phase_number between 1 and 4)
);

create table if not exists public.the_way_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.the_way_lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

alter table public.the_way_lessons enable row level security;
alter table public.the_way_progress enable row level security;

revoke all on table public.the_way_lessons from anon, authenticated, public;
revoke all on table public.the_way_progress from anon, authenticated, public;

grant select on table public.the_way_lessons to authenticated;
grant select, insert on table public.the_way_progress to authenticated;

create or replace function private.the_way_is_approved_member()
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

revoke all on function private.the_way_is_approved_member() from public, anon;
grant execute on function private.the_way_is_approved_member() to authenticated;

drop policy if exists "the_way_approved_members_can_read_lessons" on public.the_way_lessons;
create policy "the_way_approved_members_can_read_lessons"
  on public.the_way_lessons
  for select
  to authenticated
  using ((select private.the_way_is_approved_member()));

drop policy if exists "the_way_members_can_read_own_progress" on public.the_way_progress;
create policy "the_way_members_can_read_own_progress"
  on public.the_way_progress
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists "the_way_members_can_mark_own_progress" on public.the_way_progress;
create policy "the_way_members_can_mark_own_progress"
  on public.the_way_progress
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.the_way_is_approved_member())
  );

insert into public.the_way_lessons (
  month_number, phase_number, phase_title, title,
  scripture_ref, scripture_text, teaching, reflection_prompts, action_step, sort_order
)
values
(
  1, 1, 'Identity in Christ', 'You are received, not discarded',
  'John 1:12 (WEB)',
  'But as many as received him, to them he gave the right to become God’s children, to those who believe in his name:',
  'Sample draft for review. Jesus walked with ordinary people and called them into God’s family. A record, a relapse, or a season in prison does not cancel that invitation. In Christ, you are received as a child of God. This month, begin with who God says you are.',
  array[
    'What labels have you carried, and how do they differ from being God’s child?',
    'Where have you already seen God receive you, even in a hard season?'
  ],
  'Write John 1:12 in your own words and keep it where you will see it this week.',
  1
),
(
  2, 1, 'Identity in Christ', 'Fearfully and wonderfully made',
  'Psalm 139:14 (WEB)',
  'I will give thanks to you, for I am fearfully and wonderfully made. Your works are wonderful. My soul knows that very well.',
  'Sample draft for review. God does not wait for a polished life before He calls someone worthy of care. Your worth is His work, not a score you have to earn. Thank Him for the life He is still shaping.',
  array[
    'When is it hardest to believe that your life has worth?',
    'What is one good gift in you that hardship has not erased?'
  ],
  'Thank God out loud for one way He made you, then tell one safe person that same thanks.',
  2
),
(
  3, 1, 'Identity in Christ', 'No condemnation in Christ',
  'Romans 8:1 (WEB)',
  'There is therefore now no condemnation to those who are in Christ Jesus, who don’t walk according to the flesh, but according to the Spirit.',
  'Sample draft for review. Shame says the past is the last word. The gospel says there is no condemnation for those who are in Christ Jesus. You can face the truth of your story without living under a sentence of hopelessness.',
  array[
    'Where does shame still try to name you?',
    'What would it look like to walk this week by the Spirit instead of by old patterns?'
  ],
  'When a condemning thought comes, answer it with Romans 8:1 and take the next faithful step in front of you.',
  3
),
(
  4, 2, 'Brokenness, responsibility and healing', 'God is near the brokenhearted',
  'Psalm 34:18 (WEB)',
  'Yahweh is near to those who have a broken heart, and saves those who have a crushed spirit.',
  'Sample draft for review. Brokenness is not a surprise to God. He draws near to a crushed spirit. You do not have to hide the hurt in order to be close to Him. Bring the honest story, and let His nearness be the first healing.',
  array[
    'What part of your story still feels crushed or unfinished?',
    'Who is a safe person you could sit with instead of carrying this alone?'
  ],
  'Spend ten quiet minutes telling God the truth about one wound, without rushing to fix it.',
  4
),
(
  5, 2, 'Brokenness, responsibility and healing', 'Honest confession and cleansing',
  '1 John 1:9 (WEB)',
  'If we confess our sins, he is faithful and righteous to forgive us the sins and to cleanse us from all unrighteousness.',
  'Sample draft for review. Responsibility is not the same as self-hatred. Confession brings sin into the light so God can forgive and cleanse. You can own what you have done and still receive mercy.',
  array[
    'What choice do you need to name honestly before God?',
    'How is receiving forgiveness different from pretending nothing happened?'
  ],
  'Confess one specific wrong to God, receive His forgiveness, and make one practical repair if it is safe to do so.',
  5
),
(
  6, 2, 'Brokenness, responsibility and healing', 'Good news for the bound',
  'Isaiah 61:1 (WEB)',
  'The Lord Yahweh’s Spirit is on me, because Yahweh has anointed me to preach good news to the humble. He has sent me to bind up the broken hearted, to proclaim liberty to the captives and release to those who are bound,',
  'Sample draft for review. Jesus announced good news to the humble, the brokenhearted, and people who felt bound. Healing can include surrender, forgiveness, and asking for help. Freedom grows as you walk with Him one day at a time.',
  array[
    'Where do you still feel bound by fear, habit, or an old identity?',
    'What would humble courage look like this week?'
  ],
  'Tell one trusted person one place you want freedom, and ask them to pray with you.',
  6
),
(
  7, 3, 'A new life through Christ', 'A new creation',
  '2 Corinthians 5:17 (WEB)',
  'Therefore if anyone is in Christ, he is a new creation. The old things have passed away. Behold, all things have become new.',
  'Sample draft for review. New life in Christ does not erase your history, but it does give you a new center. Old things can lose their rule. Practice the new life in ordinary choices: prayer, honesty, rest, and the next right step.',
  array[
    'What old pattern is ready to lose its hold?',
    'What new practice would help you live as a new creation this month?'
  ],
  'Choose one daily habit that belongs to your new life, and keep it for seven days.',
  7
),
(
  8, 3, 'A new life through Christ', 'A renewed mind',
  'Romans 12:2 (WEB)',
  'Don’t be conformed to this world, but be transformed by the renewing of your mind, so that you may prove what is the good, well-pleasing, and perfect will of God.',
  'Sample draft for review. Change often begins in the mind. The world’s patterns and old survival habits can feel automatic. God renews the mind through His Word, prayer, and repeated faithful choices.',
  array[
    'Which thought pattern most often pulls you back toward an old life?',
    'What truth from Scripture can you put in its place?'
  ],
  'Each morning this week, read Romans 12:2 and name one choice that matches a renewed mind.',
  8
),
(
  9, 3, 'A new life through Christ', 'Fruit that can grow',
  'Galatians 5:22-23 (WEB)',
  'But the fruit of the Spirit is love, joy, peace, patience, kindness, goodness, faith, gentleness, and self-control. Against such things there is no law.',
  'Sample draft for review. A new life shows up as fruit: love, patience, kindness, and self-control. These grow as you stay with Jesus, not as a performance. Ask the Spirit to grow one fruit in a real relationship or routine.',
  array[
    'Which fruit of the Spirit do you most want to see grow?',
    'Where would that fruit change the way you treat someone this week?'
  ],
  'Practice one fruit of the Spirit on purpose each day, and notice where it is hardest.',
  9
),
(
  10, 4, 'Discipleship, service and purpose', 'Follow me',
  'Matthew 4:19 (WEB)',
  'He said to them, “Come after me, and I will make you fishers for men.”',
  'Sample draft for review. Jesus did not wait for the disciples to have everything figured out. He said, “Come after me,” and then He taught them. Discipleship is walking with Him and learning His way in ordinary days.',
  array[
    'What would it look like to follow Jesus in your current daily routine?',
    'Who has walked with you, and how did that help you keep going?'
  ],
  'Set aside a regular time this week to read a Gospel story and ask, “Jesus, how do I follow You today?”',
  10
),
(
  11, 4, 'Discipleship, service and purpose', 'Serve the least of these',
  'Matthew 25:40 (WEB)',
  '“The King will answer them, ‘Most certainly I tell you, because you did it to one of the least of these my brothers, you did it to me.’”',
  'Sample draft for review. Jesus taught His disciples to serve people who are hungry, hurting, or overlooked. Service is part of a restored life. Start with a small, safe act of care in your home, church, or neighborhood.',
  array[
    'Who around you might need a simple act of kindness?',
    'How does serving others help you remember that your life has purpose?'
  ],
  'Do one practical kindness for someone this week, without expecting anything back.',
  11
),
(
  12, 4, 'Discipleship, service and purpose', 'Keep walking and help others follow',
  'Matthew 28:19-20 (WEB)',
  'Go and make disciples of all nations, baptizing them in the name of the Father and of the Son and of the Holy Spirit, teaching them to observe all things that I commanded you. Behold, I am with you always, even to the end of the age.” Amen.',
  'Sample draft for review. The Way is a year of learning to follow Jesus, and it is also a beginning. He stays with His people. As you keep growing, you can encourage someone else with the same patience He showed you.',
  array[
    'What has changed in how you see God, yourself, and your next steps?',
    'Who could you encourage as you keep following Jesus?'
  ],
  'Write a short note of hope to yourself or to someone who is still rebuilding, and keep walking with Jesus after this month.',
  12
)
on conflict (month_number) do update
  set phase_number = excluded.phase_number,
      phase_title = excluded.phase_title,
      title = excluded.title,
      scripture_ref = excluded.scripture_ref,
      scripture_text = excluded.scripture_text,
      teaching = excluded.teaching,
      reflection_prompts = excluded.reflection_prompts,
      action_step = excluded.action_step,
      sort_order = excluded.sort_order;
