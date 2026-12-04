-- Wallet submission box (no wallet connection / signature any more).
-- For a database that already ran an older schema.sql:
-- 1) Run this file once (it removes the old sign-a-message functions).
-- 2) Re-run supabase/schema.sql (adds submit_wallet; safe to re-run).

drop function if exists claim_whitelist();
drop function if exists create_wallet_challenge(text);
drop function if exists link_verified_wallet(uuid);
drop table if exists wallet_challenges;
