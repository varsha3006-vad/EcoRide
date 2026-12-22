-- ============================================================================
-- EcoRide Enterprise Seed Administrator Script
-- Run this script after schema.sql to provision initial System Admin account
-- ============================================================================

INSERT INTO ecoride_employees (
  "id", 
  "name", 
  "email", 
  "avatar", 
  "department", 
  "designation", 
  "office", 
  "phone", 
  "vehicle", 
  "vehicles", 
  "esgScore", 
  "carbonSaved", 
  "credits", 
  "rank", 
  "badgeIds", 
  "gender", 
  "isHost", 
  "registeredAt"
) VALUES (
  'sys-admin-001', 
  'Enterprise Administrator', 
  'admin@company.com', 
  '🛡️', 
  'IT & Enterprise Security', 
  'System Administrator', 
  'Corporate HQ', 
  '+10000000000', 
  NULL, 
  '[]'::jsonb, 
  100, 
  0.0, 
  1000, 
  1, 
  '{}', 
  'Other', 
  false, 
  CURRENT_TIMESTAMP::text
) ON CONFLICT (email) DO NOTHING;
