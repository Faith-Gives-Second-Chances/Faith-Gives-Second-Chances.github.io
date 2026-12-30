-- Faith Gives Second Chances: member messenger trivia
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run more than once. Does not contain passwords or secret keys.
-- Apply after supabase/members-content.sql and supabase/member-sections.sql.
-- This file does not alter existing tables, policies, or shared functions.
-- Sample draft for review. Questions and rewards are illustrative only.
-- Scripture quotations are from the World English Bible (public domain).

create table if not exists public.trivia_questions (
  id text primary key,
  category text not null,
  prompt text not null,
  choice_a text not null,
  choice_b text not null,
  choice_c text not null,
  choice_d text not null,
  explanation text not null,
  scripture_ref text,
  sort_order integer not null default 0,
  constraint trivia_questions_category_check check (category in ('bible', 'recovery'))
);

create table if not exists public.trivia_answer_keys (
  question_id text primary key references public.trivia_questions(id) on delete cascade,
  correct_choice text not null,
  constraint trivia_answer_keys_choice_check check (correct_choice in ('a', 'b', 'c', 'd'))
);

create table if not exists public.trivia_rewards (
  id text primary key,
  title text not null,
  description text not null,
  points_required integer not null,
  sort_order integer not null default 0,
  constraint trivia_rewards_points_check check (points_required >= 0)
);

create table if not exists public.trivia_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  total_points integer not null default 0,
  questions_answered integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint trivia_progress_points_check check (total_points >= 0),
  constraint trivia_progress_answered_check check (questions_answered >= 0)
);

create table if not exists public.trivia_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  round_points integer not null default 0,
  constraint trivia_rounds_points_check check (round_points >= 0)
);

create table if not exists public.trivia_round_questions (
  round_id uuid not null references public.trivia_rounds(id) on delete cascade,
  question_id text not null references public.trivia_questions(id) on delete cascade,
  position integer not null,
  primary key (round_id, question_id),
  constraint trivia_round_questions_position_check check (position between 1 and 5),
  constraint trivia_round_questions_round_position unique (round_id, position)
);

create table if not exists public.trivia_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  round_id uuid not null references public.trivia_rounds(id) on delete cascade,
  question_id text not null references public.trivia_questions(id) on delete cascade,
  chosen_choice text not null,
  is_correct boolean not null,
  points_awarded integer not null default 0,
  answered_at timestamptz not null default now(),
  constraint trivia_answers_choice_check check (chosen_choice in ('a', 'b', 'c', 'd')),
  constraint trivia_answers_points_check check (points_awarded >= 0),
  constraint trivia_answers_once unique (user_id, question_id)
);

create table if not exists public.trivia_unlocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_id text not null references public.trivia_rewards(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, reward_id)
);

create index if not exists trivia_rounds_user_started_idx
  on public.trivia_rounds (user_id, started_at desc);
create index if not exists trivia_answers_user_idx
  on public.trivia_answers (user_id);
create index if not exists trivia_round_questions_round_idx
  on public.trivia_round_questions (round_id, position);

alter table public.trivia_questions enable row level security;
alter table public.trivia_answer_keys enable row level security;
alter table public.trivia_rewards enable row level security;
alter table public.trivia_progress enable row level security;
alter table public.trivia_rounds enable row level security;
alter table public.trivia_round_questions enable row level security;
alter table public.trivia_answers enable row level security;
alter table public.trivia_unlocks enable row level security;

revoke all on table public.trivia_questions from anon, authenticated, public;
revoke all on table public.trivia_answer_keys from anon, authenticated, public;
revoke all on table public.trivia_rewards from anon, authenticated, public;
revoke all on table public.trivia_progress from anon, authenticated, public;
revoke all on table public.trivia_rounds from anon, authenticated, public;
revoke all on table public.trivia_round_questions from anon, authenticated, public;
revoke all on table public.trivia_answers from anon, authenticated, public;
revoke all on table public.trivia_unlocks from anon, authenticated, public;

grant select on table public.trivia_questions to authenticated;
grant select on table public.trivia_rewards to authenticated;
grant select on table public.trivia_progress to authenticated;
grant select on table public.trivia_rounds to authenticated;
grant select on table public.trivia_round_questions to authenticated;
grant select on table public.trivia_answers to authenticated;
grant select on table public.trivia_unlocks to authenticated;

create or replace function private.trivia_is_approved()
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

create or replace function private.trivia_unlock_rewards(p_user_id uuid, p_points integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trivia_unlocks (user_id, reward_id)
  select p_user_id, r.id
  from public.trivia_rewards r
  where r.points_required <= coalesce(p_points, 0)
  on conflict (user_id, reward_id) do nothing;
end;
$$;

create or replace function private.trivia_question_payload(p_question_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', q.id,
    'category', q.category,
    'prompt', q.prompt,
    'choices', jsonb_build_object(
      'a', q.choice_a,
      'b', q.choice_b,
      'c', q.choice_c,
      'd', q.choice_d
    ),
    'scripture_ref', q.scripture_ref
  )
  from public.trivia_questions q
  where q.id = p_question_id;
$$;

revoke all on function private.trivia_is_approved() from public, anon;
revoke all on function private.trivia_unlock_rewards(uuid, integer) from public, anon, authenticated;
revoke all on function private.trivia_question_payload(text) from public, anon, authenticated;
grant execute on function private.trivia_is_approved() to authenticated;

drop policy if exists trivia_approved_read_questions on public.trivia_questions;
create policy trivia_approved_read_questions
  on public.trivia_questions
  for select
  to authenticated
  using ((select private.trivia_is_approved()));

drop policy if exists trivia_approved_read_rewards on public.trivia_rewards;
create policy trivia_approved_read_rewards
  on public.trivia_rewards
  for select
  to authenticated
  using ((select private.trivia_is_approved()));

drop policy if exists trivia_read_own_progress on public.trivia_progress;
create policy trivia_read_own_progress
  on public.trivia_progress
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.trivia_is_approved())
  );

drop policy if exists trivia_read_own_rounds on public.trivia_rounds;
create policy trivia_read_own_rounds
  on public.trivia_rounds
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.trivia_is_approved())
  );

drop policy if exists trivia_read_own_round_questions on public.trivia_round_questions;
create policy trivia_read_own_round_questions
  on public.trivia_round_questions
  for select
  to authenticated
  using (
    (select private.trivia_is_approved())
    and exists (
      select 1
      from public.trivia_rounds r
      where r.id = round_id
        and r.user_id = (select auth.uid())
    )
  );

drop policy if exists trivia_read_own_answers on public.trivia_answers;
create policy trivia_read_own_answers
  on public.trivia_answers
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.trivia_is_approved())
  );

drop policy if exists trivia_read_own_unlocks on public.trivia_unlocks;
create policy trivia_read_own_unlocks
  on public.trivia_unlocks
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.trivia_is_approved())
  );

create or replace function public.trivia_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_points integer := 0;
  v_answered integer := 0;
  v_round public.trivia_rounds%rowtype;
  v_questions jsonb := '[]'::jsonb;
  v_rewards jsonb := '[]'::jsonb;
begin
  if v_uid is null or not (select private.trivia_is_approved()) then
    raise exception 'Trivia is available to approved members.';
  end if;

  insert into public.trivia_progress (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  select total_points, questions_answered
    into v_points, v_answered
  from public.trivia_progress
  where user_id = v_uid;

  perform private.trivia_unlock_rewards(v_uid, v_points);

  select *
    into v_round
  from public.trivia_rounds
  where user_id = v_uid
    and finished_at is null
  order by started_at desc
  limit 1;

  if v_round.id is not null then
    select coalesce(jsonb_agg(item order by position), '[]'::jsonb)
      into v_questions
    from (
      select
        rq.position,
        private.trivia_question_payload(rq.question_id) || jsonb_build_object(
          'answered', a.question_id is not null,
          'chosen_choice', a.chosen_choice,
          'is_correct', a.is_correct,
          'points_awarded', a.points_awarded,
          'explanation', case when a.question_id is not null then q.explanation else null end,
          'correct_choice', case when a.question_id is not null then k.correct_choice else null end
        ) as item
      from public.trivia_round_questions rq
      join public.trivia_questions q on q.id = rq.question_id
      join public.trivia_answer_keys k on k.question_id = rq.question_id
      left join public.trivia_answers a
        on a.user_id = v_uid
       and a.question_id = rq.question_id
      where rq.round_id = v_round.id
    ) s;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'title', r.title,
    'description', r.description,
    'points_required', r.points_required,
    'unlocked', u.reward_id is not null
  ) order by r.sort_order), '[]'::jsonb)
    into v_rewards
  from public.trivia_rewards r
  left join public.trivia_unlocks u
    on u.reward_id = r.id
   and u.user_id = v_uid;

  return jsonb_build_object(
    'total_points', v_points,
    'questions_answered', v_answered,
    'round_id', v_round.id,
    'round_points', coalesce(v_round.round_points, 0),
    'round_finished', v_round.finished_at is not null,
    'questions', v_questions,
    'rewards', v_rewards
  );
end;
$$;

create or replace function public.trivia_start_round()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_round_id uuid;
  v_ids text[];
begin
  if v_uid is null or not (select private.trivia_is_approved()) then
    raise exception 'Trivia is available to approved members.';
  end if;

  update public.trivia_rounds
  set finished_at = coalesce(finished_at, now())
  where user_id = v_uid
    and finished_at is null;

  select array_agg(id)
    into v_ids
  from (
    select q.id
    from public.trivia_questions q
    where not exists (
      select 1
      from public.trivia_answers a
      where a.user_id = v_uid
        and a.question_id = q.id
    )
    order by random()
    limit 5
  ) unanswered;

  if v_ids is null then
    v_ids := array[]::text[];
  end if;

  if array_length(v_ids, 1) is null or array_length(v_ids, 1) < 5 then
    select v_ids || coalesce(array_agg(id), array[]::text[])
      into v_ids
    from (
      select q.id
      from public.trivia_questions q
      where q.id <> all (v_ids)
      order by random()
      limit greatest(0, 5 - coalesce(array_length(v_ids, 1), 0))
    ) recycled;
  end if;

  if v_ids is null or array_length(v_ids, 1) < 5 then
    raise exception 'Trivia questions are not ready yet.';
  end if;

  insert into public.trivia_rounds (user_id)
  values (v_uid)
  returning id into v_round_id;

  insert into public.trivia_round_questions (round_id, question_id, position)
  select v_round_id, v_ids[i], i
  from generate_subscripts(v_ids, 1) as i;

  return public.trivia_status();
end;
$$;

create or replace function public.trivia_submit_answer(
  p_round_id uuid,
  p_question_id text,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_round public.trivia_rounds%rowtype;
  v_key public.trivia_answer_keys%rowtype;
  v_question public.trivia_questions%rowtype;
  v_existing public.trivia_answers%rowtype;
  v_correct boolean;
  v_points integer := 0;
  v_already boolean := false;
  v_total integer := 0;
  v_round_points integer := 0;
  v_answered_in_round integer := 0;
begin
  if v_uid is null or not (select private.trivia_is_approved()) then
    raise exception 'Trivia is available to approved members.';
  end if;

  if p_choice is null or p_choice not in ('a', 'b', 'c', 'd') then
    raise exception 'Please choose one answer.';
  end if;

  select *
    into v_round
  from public.trivia_rounds
  where id = p_round_id
    and user_id = v_uid;

  if v_round.id is null then
    raise exception 'That trivia round was not found.';
  end if;

  if v_round.finished_at is not null then
    raise exception 'That trivia round is already finished.';
  end if;

  if not exists (
    select 1
    from public.trivia_round_questions rq
    where rq.round_id = p_round_id
      and rq.question_id = p_question_id
  ) then
    raise exception 'That question is not in this round.';
  end if;

  select * into v_question from public.trivia_questions where id = p_question_id;
  select * into v_key from public.trivia_answer_keys where question_id = p_question_id;
  if v_question.id is null or v_key.question_id is null then
    raise exception 'That question is not available.';
  end if;

  select * into v_existing
  from public.trivia_answers
  where user_id = v_uid
    and question_id = p_question_id;

  if v_existing.id is not null then
    v_already := true;
    v_correct := v_existing.is_correct;
    v_points := 0;
  else
    v_correct := (p_choice = v_key.correct_choice);
    v_points := case when v_correct then 10 else 0 end;

    insert into public.trivia_answers (
      user_id, round_id, question_id, chosen_choice, is_correct, points_awarded
    )
    values (
      v_uid, p_round_id, p_question_id, p_choice, v_correct, v_points
    );

    insert into public.trivia_progress (user_id, total_points, questions_answered, updated_at)
    values (v_uid, v_points, 1, now())
    on conflict (user_id) do update
      set total_points = public.trivia_progress.total_points + excluded.total_points,
          questions_answered = public.trivia_progress.questions_answered + 1,
          updated_at = now();

    update public.trivia_rounds
    set round_points = round_points + v_points
    where id = p_round_id
      and user_id = v_uid;
  end if;

  select total_points into v_total
  from public.trivia_progress
  where user_id = v_uid;

  perform private.trivia_unlock_rewards(v_uid, coalesce(v_total, 0));

  select round_points into v_round_points
  from public.trivia_rounds
  where id = p_round_id;

  select count(*) into v_answered_in_round
  from public.trivia_round_questions rq
  join public.trivia_answers a
    on a.user_id = v_uid
   and a.question_id = rq.question_id
  where rq.round_id = p_round_id;

  if v_answered_in_round >= 5 then
    update public.trivia_rounds
    set finished_at = coalesce(finished_at, now())
    where id = p_round_id
      and user_id = v_uid;
  end if;

  return jsonb_build_object(
    'question_id', p_question_id,
    'chosen_choice', case when v_already then v_existing.chosen_choice else p_choice end,
    'correct_choice', v_key.correct_choice,
    'is_correct', v_correct,
    'points_awarded', v_points,
    'already_answered', v_already,
    'explanation', v_question.explanation,
    'scripture_ref', v_question.scripture_ref,
    'round_points', coalesce(v_round_points, 0),
    'total_points', coalesce(v_total, 0),
    'round_complete', v_answered_in_round >= 5
  );
end;
$$;

create or replace function public.trivia_finish_round(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not (select private.trivia_is_approved()) then
    raise exception 'Trivia is available to approved members.';
  end if;

  update public.trivia_rounds
  set finished_at = coalesce(finished_at, now())
  where id = p_round_id
    and user_id = v_uid;

  if not found then
    raise exception 'That trivia round was not found.';
  end if;

  return public.trivia_status();
end;
$$;

revoke all on function public.trivia_status() from public, anon;
revoke all on function public.trivia_start_round() from public, anon;
revoke all on function public.trivia_submit_answer(uuid, text, text) from public, anon;
revoke all on function public.trivia_finish_round(uuid) from public, anon;
grant execute on function public.trivia_status() to authenticated;
grant execute on function public.trivia_start_round() to authenticated;
grant execute on function public.trivia_submit_answer(uuid, text, text) to authenticated;
grant execute on function public.trivia_finish_round(uuid) to authenticated;

insert into public.trivia_questions (
  id, category, prompt, choice_a, choice_b, choice_c, choice_d, explanation, scripture_ref, sort_order
)
values
  (
    'bible-01', 'bible',
    'In Psalm 23:1, who is the shepherd?',
    'A hired guide', 'Yahweh', 'A distant king', 'The traveler alone',
    'The verse says, “Yahweh is my shepherd: I shall lack nothing.”',
    'Psalm 23:1, World English Bible', 1
  ),
  (
    'bible-02', 'bible',
    'John 3:16 says God so loved what?',
    'Only the strong', 'A single nation', 'The world', 'Only those who never fail',
    'The verse says God loved the world and gave his one and only Son.',
    'John 3:16, World English Bible', 2
  ),
  (
    'bible-03', 'bible',
    'Philippians 4:13 says, “I can do all things through…” whom?',
    'Luck', 'Christ, who strengthens me', 'My own willpower alone', 'A secret formula',
    'The verse says, “I can do all things through Christ, who strengthens me.”',
    'Philippians 4:13, World English Bible', 3
  ),
  (
    'bible-04', 'bible',
    'In Matthew 11:28, what does Jesus offer to those who labor and are heavily burdened?',
    'A contest', 'Rest', 'A prize', 'Silence',
    'Jesus says, “Come to me, all you who labor and are heavily burdened, and I will give you rest.”',
    'Matthew 11:28, World English Bible', 4
  ),
  (
    'bible-05', 'bible',
    'Proverbs 3:5 says to trust in Yahweh with what?',
    'Half a heart', 'All your heart', 'Only leftover time', 'Other people’s plans',
    'The verse says, “Trust in Yahweh with all your heart, and don’t lean on your own understanding.”',
    'Proverbs 3:5, World English Bible', 5
  ),
  (
    'bible-06', 'bible',
    'Isaiah 41:10 tells God’s people not to be afraid, because…',
    'Trouble never comes', 'God is with them', 'They must hide', 'Strength comes from worry',
    'The verse says, “Don’t you be afraid, for I am with you.”',
    'Isaiah 41:10, World English Bible', 6
  ),
  (
    'bible-07', 'bible',
    '1 Peter 5:7 says to cast worries on God because…',
    'He cares for you', 'Worry is a contest', 'No one else exists', 'Feelings do not matter',
    'The verse says, “casting all your worries on him, because he cares for you.”',
    '1 Peter 5:7, World English Bible', 7
  ),
  (
    'bible-08', 'bible',
    'Galatians 6:2 asks believers to bear one another’s what?',
    'Burdens', 'Scores', 'Secrets for gossip', 'Prizes',
    'The verse says, “Bear one another’s burdens, and so fulfill the law of Christ.”',
    'Galatians 6:2, World English Bible', 8
  ),
  (
    'bible-09', 'bible',
    'Psalm 46:1 calls God our refuge and…',
    'A distant memory', 'Strength', 'A locked door', 'A last resort only',
    'The verse says, “God is our refuge and strength, a very present help in trouble.”',
    'Psalm 46:1, World English Bible', 9
  ),
  (
    'bible-10', 'bible',
    'James 1:5 says that if anyone lacks wisdom, they should…',
    'Keep it to themselves', 'Ask of God', 'Guess at random', 'Wait for a prize',
    'The verse says to ask of God, who gives to all liberally and without reproach.',
    'James 1:5, World English Bible', 10
  ),
  (
    'recovery-01', 'recovery',
    'What is a healthy first step when a hard day feels heavy?',
    'Keep every struggle hidden', 'Ask a trusted person for support', 'Pretend the day is easy', 'Give up on the next hour',
    'Asking for support is a brave, hopeful step. You do not have to carry a hard day alone.',
    null, 11
  ),
  (
    'recovery-02', 'recovery',
    'Why can a simple daily routine help?',
    'It gives the day a steady shape', 'It replaces prayer', 'It earns a cash prize', 'It hides every feeling',
    'A gentle routine can make the next right step easier to see.',
    null, 12
  ),
  (
    'recovery-03', 'recovery',
    'What is a kind way to speak to yourself after a setback?',
    'I am finished', 'I can begin again with God’s help', 'I must never tell anyone', 'I should keep score against others',
    'A setback is not the end of the story. Grace leaves room to begin again.',
    null, 13
  ),
  (
    'recovery-04', 'recovery',
    'What does honest rest support?',
    'A clearer next step', 'Avoiding every responsibility forever', 'Keeping everyone at a distance', 'Winning a contest',
    'Rest is a gift. A rested heart can take the next faithful step more steadily.',
    null, 14
  ),
  (
    'recovery-05', 'recovery',
    'Why share honestly with a trusted helper or friend?',
    'Isolation can make hard days heavier', 'Secrets always heal faster', 'Help is only for other people', 'Honesty is a contest',
    'Trusted community can bring encouragement, prayer, and a reminder that you are not alone.',
    null, 15
  ),
  (
    'recovery-06', 'recovery',
    'What is a wise pause when an old habit starts calling?',
    'Stop, pray, and reach out', 'Handle it with no support', 'Shame yourself into silence', 'Wait until the day is lost',
    'A pause, a prayer, and a trusted person can interrupt an old pattern with hope.',
    null, 16
  ),
  (
    'recovery-07', 'recovery',
    'What does celebrating a small step do?',
    'It honors progress without waiting for perfection', 'It means the journey is over', 'It replaces the next step', 'It is only for other people',
    'Small faithful steps matter. Noticing them can keep hope warm.',
    null, 17
  ),
  (
    'recovery-08', 'recovery',
    'What is a healthy boundary?',
    'Saying no to what pulls you away from healing', 'Never speaking to anyone', 'Keeping every door open to harm', 'Hiding from church and friends',
    'A kind boundary protects the life you are rebuilding.',
    null, 18
  ),
  (
    'recovery-09', 'recovery',
    'Why keep meeting with supportive people?',
    'Encouragement grows stronger in community', 'Faith is only private', 'Meetings are a contest', 'Isolation is always safer',
    'Hebrews 10:24-25 encourages believers not to forsake gathering, but to exhort one another. Supportive community can do the same in recovery.',
    'Hebrews 10:24-25, World English Bible', 19
  ),
  (
    'recovery-10', 'recovery',
    'What is a hopeful way to start the morning?',
    'Thank God and choose one good next step', 'Replay every failure first', 'Avoid water, rest, and prayer', 'Compare your journey with someone else’s score',
    'A new morning can begin with thanks and one faithful next step. God’s compassion is new every morning.',
    'Lamentations 3:22-23, World English Bible', 20
  )
on conflict (id) do update
  set category = excluded.category,
      prompt = excluded.prompt,
      choice_a = excluded.choice_a,
      choice_b = excluded.choice_b,
      choice_c = excluded.choice_c,
      choice_d = excluded.choice_d,
      explanation = excluded.explanation,
      scripture_ref = excluded.scripture_ref,
      sort_order = excluded.sort_order;

insert into public.trivia_answer_keys (question_id, correct_choice)
values
  ('bible-01', 'b'),
  ('bible-02', 'c'),
  ('bible-03', 'b'),
  ('bible-04', 'b'),
  ('bible-05', 'b'),
  ('bible-06', 'b'),
  ('bible-07', 'a'),
  ('bible-08', 'a'),
  ('bible-09', 'b'),
  ('bible-10', 'b'),
  ('recovery-01', 'b'),
  ('recovery-02', 'a'),
  ('recovery-03', 'b'),
  ('recovery-04', 'a'),
  ('recovery-05', 'a'),
  ('recovery-06', 'a'),
  ('recovery-07', 'a'),
  ('recovery-08', 'a'),
  ('recovery-09', 'a'),
  ('recovery-10', 'a')
on conflict (question_id) do update
  set correct_choice = excluded.correct_choice;

insert into public.trivia_rewards (id, title, description, points_required, sort_order)
values
  ('first-answer', 'First Faithful Answer', 'A sample badge for earning your first trivia points.', 10, 1),
  ('hopeful-learner', 'Hopeful Learner', 'A sample badge for gathering 30 points of faith and encouragement.', 30, 2),
  ('steady-encourager', 'Steady Encourager', 'A sample milestone for 50 points. Keep taking the next kind step.', 50, 3),
  ('second-chance-scholar', 'Second Chance Scholar', 'A sample milestone for 100 points. These rewards are badges only, never cash or prizes of chance.', 100, 4)
on conflict (id) do update
  set title = excluded.title,
      description = excluded.description,
      points_required = excluded.points_required,
      sort_order = excluded.sort_order;
