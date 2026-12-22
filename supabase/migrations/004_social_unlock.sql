-- Social tasks unlock Reptile Rush (the Lab and its levels are gone).
-- For a database that already ran schema.sql: run this, then re-run schema.sql
-- (that adds tasks_complete() and the new rush checks).

-- FCFS came from reaching Level 3 in the Lab, which no longer exists:
-- the whitelist is now GTD only, for Reptile Rush winners.
update app_config set value = 99 where key = 'fcfs_level';
