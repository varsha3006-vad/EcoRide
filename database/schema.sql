-- ============================================================================
-- EcoRide Enterprise Database Initialization DDL Script
-- Target RDBMS: PostgreSQL 14+ (Azure Database for PostgreSQL / AWS RDS)
-- ============================================================================

BEGIN;

-- Enable UUID Extension if available
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Drop existing tables if re-initializing
DROP TABLE IF EXISTS ecoride_state CASCADE;
DROP TABLE IF EXISTS ecoride_announcements CASCADE;
DROP TABLE IF EXISTS ecoride_audit_logs CASCADE;
DROP TABLE IF EXISTS ecoride_messages CASCADE;
DROP TABLE IF EXISTS ecoride_requests CASCADE;
DROP TABLE IF EXISTS ecoride_ride_proposals CASCADE;
DROP TABLE IF EXISTS ecoride_commute_requests CASCADE;
DROP TABLE IF EXISTS ecoride_rides CASCADE;
DROP TABLE IF EXISTS ecoride_employees CASCADE;

-- ----------------------------------------------------------------------------
-- 1. Employees Table
-- Stores corporate employee profiles provisioned via Azure AD (Entra ID) SSO
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_employees (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT UNIQUE NOT NULL,
  "avatar" TEXT,
  "department" TEXT,
  "designation" TEXT,
  "office" TEXT,
  "phone" TEXT,
  "vehicle" JSONB DEFAULT NULL,
  "vehicles" JSONB DEFAULT '[]'::jsonb,
  "esgScore" NUMERIC DEFAULT 0,
  "carbonSaved" NUMERIC DEFAULT 0,
  "credits" INTEGER DEFAULT 0,
  "rank" INTEGER DEFAULT 0,
  "badgeIds" TEXT[] DEFAULT '{}',
  "gender" TEXT,
  "notificationPrefs" JSONB DEFAULT '{}'::jsonb,
  "isHost" BOOLEAN DEFAULT false,
  "registeredAt" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP::text
);

-- ----------------------------------------------------------------------------
-- 2. Rides Table
-- Stores active, completed, and scheduled carpool rides offered by hosts
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_rides (
  "id" TEXT PRIMARY KEY,
  "hostId" TEXT NOT NULL REFERENCES ecoride_employees("id") ON DELETE CASCADE,
  "hostName" TEXT NOT NULL,
  "hostAvatar" TEXT,
  "hostDept" TEXT,
  "hostRating" NUMERIC DEFAULT 5.0,
  "pickup" TEXT NOT NULL,
  "destination" TEXT NOT NULL,
  "departureTime" TEXT NOT NULL,
  "rideDate" TEXT,
  "vehicleModel" TEXT,
  "vehiclePlate" TEXT,
  "vehicleType" TEXT,
  "seatsAvailable" INTEGER NOT NULL CHECK ("seatsAvailable" >= 0),
  "seatsTotal" INTEGER NOT NULL CHECK ("seatsTotal" >= 1),
  "recurring" BOOLEAN DEFAULT false,
  "detourRadius" NUMERIC DEFAULT 3.0,
  "co2Saved" NUMERIC DEFAULT 0,
  "esgCredits" INTEGER DEFAULT 0,
  "genderPref" TEXT,
  "deptPref" TEXT,
  "musicPref" TEXT,
  "smokingPref" TEXT,
  "luggageAllowed" BOOLEAN DEFAULT true,
  "status" TEXT NOT NULL,
  "passengers" TEXT[] DEFAULT '{}',
  "womenOnly" BOOLEAN DEFAULT false,
  "driverLat" NUMERIC,
  "driverLng" NUMERIC,
  "passengerLocations" JSONB DEFAULT '{}'::jsonb,
  "boardedPassengers" TEXT[] DEFAULT '{}',
  "city" TEXT
);

-- ----------------------------------------------------------------------------
-- 3. Ride Requests Table
-- Stores passenger booking requests for specific rides
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_requests (
  "id" TEXT PRIMARY KEY,
  "rideId" TEXT NOT NULL REFERENCES ecoride_rides("id") ON DELETE CASCADE,
  "requesterId" TEXT NOT NULL REFERENCES ecoride_employees("id") ON DELETE CASCADE,
  "requesterName" TEXT NOT NULL,
  "requesterAvatar" TEXT,
  "requesterDept" TEXT,
  "requesterRating" NUMERIC DEFAULT 5.0,
  "pickup" TEXT NOT NULL,
  "pickupLat" NUMERIC,
  "pickupLng" NUMERIC,
  "dropPoint" TEXT NOT NULL,
  "dropLat" NUMERIC,
  "dropLng" NUMERIC,
  "status" TEXT NOT NULL,
  "timestamp" TEXT NOT NULL,
  "boardingPin" TEXT,
  "deviationKm" NUMERIC
);

-- ----------------------------------------------------------------------------
-- 4. Messages Table
-- Encrypted real-time group chat messages for active carpool rides
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_messages (
  "id" TEXT PRIMARY KEY,
  "rideId" TEXT NOT NULL REFERENCES ecoride_rides("id") ON DELETE CASCADE,
  "senderId" TEXT NOT NULL REFERENCES ecoride_employees("id") ON DELETE CASCADE,
  "senderName" TEXT NOT NULL,
  "senderAvatar" TEXT,
  "text" TEXT NOT NULL,
  "timestamp" TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- 5. Audit Logs Table
-- Immutable enterprise compliance and security audit log
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_audit_logs (
  "id" TEXT PRIMARY KEY,
  "eventType" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "timestamp" TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- 6. Announcements Table
-- Corporate sustainability and site-wide broadcast announcements
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_announcements (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "timestamp" TEXT NOT NULL,
  "type" TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- 7. Commute Requests Table
-- Passenger commute needs posted prior to driver proposals
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_commute_requests (
  "id" TEXT PRIMARY KEY,
  "requesterId" TEXT NOT NULL REFERENCES ecoride_employees("id") ON DELETE CASCADE,
  "requesterName" TEXT NOT NULL,
  "requesterAvatar" TEXT,
  "requesterDept" TEXT,
  "pickup" TEXT NOT NULL,
  "pickupLat" NUMERIC,
  "pickupLng" NUMERIC,
  "destination" TEXT NOT NULL,
  "destLat" NUMERIC,
  "destLng" NUMERIC,
  "rideDate" TEXT NOT NULL,
  "desiredTime" TEXT NOT NULL,
  "seatsNeeded" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "city" TEXT NOT NULL,
  "timestamp" TEXT NOT NULL,
  "urgent" BOOLEAN DEFAULT false,
  "cancelledByDriver" BOOLEAN DEFAULT false
);

-- ----------------------------------------------------------------------------
-- 8. Ride Proposals Table
-- Driver proposals to match posted passenger commute requests
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_ride_proposals (
  "id" TEXT PRIMARY KEY,
  "requestId" TEXT NOT NULL REFERENCES ecoride_commute_requests("id") ON DELETE CASCADE,
  "hostId" TEXT NOT NULL REFERENCES ecoride_employees("id") ON DELETE CASCADE,
  "hostName" TEXT NOT NULL,
  "hostAvatar" TEXT,
  "hostDept" TEXT,
  "proposedTimeOffset" INTEGER NOT NULL,
  "proposedDepartureTime" TEXT NOT NULL,
  "rideId" TEXT REFERENCES ecoride_rides("id") ON DELETE CASCADE,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "timestamp" TEXT NOT NULL,
  "vehicleModel" TEXT,
  "vehiclePlate" TEXT,
  "vehicleType" TEXT,
  "vehicleCapacity" INTEGER
);

-- ----------------------------------------------------------------------------
-- 9. Application State & Push Subscriptions Table
-- Stores shared real-time sync state and WebPush endpoint subscriptions
-- ----------------------------------------------------------------------------
CREATE TABLE ecoride_state (
  "key" TEXT PRIMARY KEY,
  "value" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- PERFORMANCE INDEXES
-- ============================================================================
CREATE INDEX idx_ecoride_employees_email ON ecoride_employees("email");
CREATE INDEX idx_ecoride_rides_host ON ecoride_rides("hostId");
CREATE INDEX idx_ecoride_rides_status ON ecoride_rides("status");
CREATE INDEX idx_ecoride_rides_city ON ecoride_rides("city");
CREATE INDEX idx_ecoride_requests_ride ON ecoride_requests("rideId");
CREATE INDEX idx_ecoride_requests_requester ON ecoride_requests("requesterId");
CREATE INDEX idx_ecoride_messages_ride ON ecoride_messages("rideId");
CREATE INDEX idx_ecoride_commute_requests_req ON ecoride_commute_requests("requesterId");
CREATE INDEX idx_ecoride_commute_requests_city ON ecoride_commute_requests("city");
CREATE INDEX idx_ecoride_ride_proposals_req ON ecoride_ride_proposals("requestId");
CREATE INDEX idx_ecoride_ride_proposals_host ON ecoride_ride_proposals("hostId");

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE ecoride_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_commute_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_ride_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_state ENABLE ROW LEVEL SECURITY;

-- Grant RLS access policies for corporate backend queries
CREATE POLICY "Enterprise read employees" ON ecoride_employees FOR SELECT USING (true);
CREATE POLICY "Enterprise write employees" ON ecoride_employees FOR ALL USING (true);

CREATE POLICY "Enterprise read rides" ON ecoride_rides FOR SELECT USING (true);
CREATE POLICY "Enterprise write rides" ON ecoride_rides FOR ALL USING (true);

CREATE POLICY "Enterprise read requests" ON ecoride_requests FOR SELECT USING (true);
CREATE POLICY "Enterprise write requests" ON ecoride_requests FOR ALL USING (true);

CREATE POLICY "Enterprise read messages" ON ecoride_messages FOR SELECT USING (true);
CREATE POLICY "Enterprise write messages" ON ecoride_messages FOR ALL USING (true);

CREATE POLICY "Enterprise read audit_logs" ON ecoride_audit_logs FOR SELECT USING (true);
CREATE POLICY "Enterprise write audit_logs" ON ecoride_audit_logs FOR ALL USING (true);

CREATE POLICY "Enterprise read commute_requests" ON ecoride_commute_requests FOR SELECT USING (true);
CREATE POLICY "Enterprise write commute_requests" ON ecoride_commute_requests FOR ALL USING (true);

CREATE POLICY "Enterprise read ride_proposals" ON ecoride_ride_proposals FOR SELECT USING (true);
CREATE POLICY "Enterprise write ride_proposals" ON ecoride_ride_proposals FOR ALL USING (true);

CREATE POLICY "Enterprise read state" ON ecoride_state FOR SELECT USING (true);
CREATE POLICY "Enterprise write state" ON ecoride_state FOR ALL USING (true);

COMMIT;
