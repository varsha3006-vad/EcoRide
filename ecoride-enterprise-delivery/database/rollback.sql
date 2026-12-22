-- ============================================================================
-- EcoRide Enterprise Database Rollback / Teardown Script
-- WARNING: This will permanently remove all EcoRide tables and data
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS ecoride_state CASCADE;
DROP TABLE IF EXISTS ecoride_ride_proposals CASCADE;
DROP TABLE IF EXISTS ecoride_commute_requests CASCADE;
DROP TABLE IF EXISTS ecoride_announcements CASCADE;
DROP TABLE IF EXISTS ecoride_audit_logs CASCADE;
DROP TABLE IF EXISTS ecoride_messages CASCADE;
DROP TABLE IF EXISTS ecoride_requests CASCADE;
DROP TABLE IF EXISTS ecoride_rides CASCADE;
DROP TABLE IF EXISTS ecoride_employees CASCADE;

COMMIT;
