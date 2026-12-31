-- Faith Gives Second Chances: undo messenger trivia
-- The draft branch did not include a rollback file. This release adds one
-- so the database can be reversed after the website files are restored.
-- Safe to run more than once. Does not delete member accounts or messages.

drop function if exists public.trivia_finish_round(uuid);
drop function if exists public.trivia_submit_answer(uuid, text, text);
drop function if exists public.trivia_start_round();
drop function if exists public.trivia_status();
drop table if exists public.trivia_unlocks;
drop table if exists public.trivia_answers;
drop table if exists public.trivia_round_questions;
drop table if exists public.trivia_rounds;
drop table if exists public.trivia_progress;
drop table if exists public.trivia_rewards;
drop table if exists public.trivia_answer_keys;
drop table if exists public.trivia_questions;
drop function if exists private.trivia_question_payload(text);
drop function if exists private.trivia_unlock_rewards(uuid, integer);
drop function if exists private.trivia_is_approved();
