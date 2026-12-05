-- ============================================================================
-- DEPRECATED / NEUTRALISED
--
-- This migration used to disable RLS and create "allow all" policies on
-- bookings, customers, profiles and vehicles. Any signed-in (or anonymous)
-- user could then read and write every row. It must never run again.
--
-- Row ownership and admin policies are now defined in
-- 20261129_security_hardening.sql and zzzz_security_hardening_final.sql.
-- This file is intentionally a no-op so a full migration replay cannot
-- re-open the database.
-- ============================================================================

select 1;
