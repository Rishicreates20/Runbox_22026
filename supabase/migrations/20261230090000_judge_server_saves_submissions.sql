-- Apply this only once the judge server (judge/) is deployed with SUPABASE_SERVICE_ROLE_KEY.
--
-- The judge saves every submission with the service role key after it has
-- really run the code, so browsers no longer need to (or may) insert rows.
-- Without this, a user could still write any verdict into their own history.
drop policy if exists "Users create their submissions" on public.submissions;
revoke insert on public.submissions from authenticated;
