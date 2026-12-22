# EcoRide Enterprise – Technical Architecture & Self-Service Handover Guide

This document provides a complete technical walkthrough of the EcoRide Enterprise platform so engineering, security, DevOps, and DBA teams can review, build, and deploy the system end-to-end without requiring a live handover session.

---

## 1. System Architecture & How Components Fit Together

EcoRide ships with two aligned tiers in the repository:

1. **Active Production Application (`frontend/`) — Next.js 16 + React 19 + Supabase/PostgreSQL**:
   - All live employee and admin workflows run inside the Next.js App Router application (`frontend/src/app/page.tsx` + `frontend/src/context/StateContext.tsx`).
   - Next.js server routes under `frontend/src/app/api/` handle:
     - `/api/migrate` (`frontend/src/app/api/migrate/route.ts`): PostgreSQL DDL bootstrap using `pg`.
     - `/api/push` & `/api/push/send`: WebPush subscription persistence (`ecoride_state`) and notification dispatch (`web-push`).
     - `/api/version`: Build/commit version metadata for PWA updates.
   - Real-time state synchronization uses Supabase Realtime (`postgres_changes` subscriptions on `ecoride_rides`, `ecoride_requests`, `ecoride_employees`, etc.) plus `ecoride_state` JSONB sync.

2. **Standalone NestJS API & WebSocket Service (`backend/`)**:
   - Complete NestJS 10 REST + Socket.IO WebSocket service (`src/main.ts`, `src/app.module.ts`, `auth/`, `users/`, `rides/`, `esg/`).
   - Ready to build and deploy independently via `docker/Dockerfile.backend` and `k8s/deployment.yaml` when running a dedicated API/WebSocket microservice tier in front of Azure Database for PostgreSQL / AWS RDS.

3. **Database Layer (`database/` & `ecoride-enterprise-delivery/database/`)**:
   - Both folders are synchronized and define the authoritative **9 `ecoride_*` PostgreSQL tables** (`ecoride_employees`, `ecoride_rides`, `ecoride_requests`, `ecoride_messages`, `ecoride_audit_logs`, `ecoride_announcements`, `ecoride_commute_requests`, `ecoride_ride_proposals`, and `ecoride_state`).
   - `database/migrate.js` executes `schema.sql` statement-by-statement against `DATABASE_URL`.

---

## 2. Authentication & Authorization Flow

### 2.1 Enterprise SSO Flow (`backend/src/auth/`)
1. **Initiation**: User navigates to `GET /auth/azure` (Microsoft Entra ID / Azure AD) or `GET /auth/google` (Google Workspace).
2. **Provider Validation (`sso.strategy.ts`)**:
   - **Azure AD (`AzureAdStrategy`)**: Validates issuer, checks `AZURE_TENANT_ID` (`tid` match), and enforces corporate domain membership against `ALLOWED_ENTERPRISE_DOMAINS`.
   - **Google Workspace (`GoogleWorkspaceStrategy`)**: Enforces `email_verified === true`, requires the Google Workspace hosted domain claim (`hd`) to exist and match the email domain, and checks `hd` against `ALLOWED_ENTERPRISE_DOMAINS` (blocking personal `@gmail.com` accounts).
3. **Callback & Token Issuance (`auth.controller.ts` & `auth.service.ts`)**:
   - `POST /auth/azure/callback` and `GET /auth/google/callback` upsert the employee profile via `UsersService` and sign a HS256 JWT (`sub`, `email`, `name`, `role`, `ssoProvider`) using `JWT_SECRET`.
4. **API & WebSocket Guarding**:
   - HTTP REST controllers (`UsersController`, `RidesController`, `EsgController`, `GET /auth/me`) are protected by `JwtAuthGuard` (`Authorization: Bearer <token>`).
   - Socket.IO gateway (`RidesGateway`) verifies the JWT in `handleConnection` and via `@UseGuards(WsJwtGuard)` on every message handler, disconnecting unauthenticated clients immediately.

### 2.2 Live Frontend Note
- In the standalone Next.js + Supabase preview mode (`frontend/src/context/StateContext.tsx`), `login(email)` performs corporate domain checks (`company.com`, `enterprise.org`) and initializes local/Supabase session state. For enterprise production deployment behind Entra ID, configure Azure App Service Authentication (Easy Auth) or NextAuth/OIDC using `AZURE_AD_TENANT_ID`, `AZURE_AD_CLIENT_ID`, and `AZURE_AD_CLIENT_SECRET`, and replace permissive `USING (true)` PostgreSQL RLS rules with tenant/user-scoped policies.

---

## 3. Ride Lifecycle, Geofencing & SOS Handling

### 3.1 Ride Lifecycle
1. **Creation**: Host publishes a ride (`POST /rides` in NestJS or `createRide` in `StateContext.tsx`) with origin, destination, departure time, vehicle propulsion type, and seat capacity.
2. **Discovery & Booking**:
   - Passengers search rides filtered by commute scope (intra-city / inter-city), active city geofence, and optional preferences (`womenOnly`, department, vehicle type), or post a `commute_request` that hosts can respond to with `ride_proposals`.
   - Passenger requests a seat (`POST /rides/:id/book`); host approves or rejects (`PATCH /rides/:id/requests/:requestId`). Approval decrements `seatsAvailable` and generates a 4-digit boarding PIN.
3. **Live Tracking & Geofencing**:
   - During an active (`Started`) ride, the host broadcasts GPS coordinates (`updateLiveLocation` on WebSocket or `driverLat`/`driverLng` updates in `ecoride_rides`).
   - City geofencing filters rides to the user's active operating metro (`frontend/src/app/page.tsx`), and `geofenceReached` notifies passengers when the host enters the office campus perimeter.
   - In `RidesGateway`, `joinRideRoom`, `sendChatMessage`, and `triggerEmergencySos` verify `ridesService.isRideParticipant(...)`; `updateLiveLocation` and `geofenceReached` verify `ridesService.isRideHost(...)`.
4. **Completion**: Host completes the ride (`POST /rides/:id/complete` or `completeRide`), clearing ephemeral chat messages and settling ESG CO2 offsets and credits.

### 3.2 What Happens When SOS Is Raised
- **In the Frontend UI (`frontend/src/app/page.tsx`)**:
  - Clicking **SOS (112)** on an active trip opens the **SOS Emergency Assistance Modal**, displaying direct 1-tap `tel:112` (National Emergency Helpline) and `tel:1800102112` (Corporate Security Patrol) call actions alongside live route, vehicle model/plate, and host details for first responders.
- **In the NestJS Backend (`POST /rides/:id/sos` & WebSocket `triggerEmergencySos`)**:
  - Verifies the caller is a participant of the ride.
  - Creates a `SECURITY_CRITICAL` incident record (`SosIncidentRecord`) with `rideId`, user identity, GPS coordinates (`lat`, `lng`), and ISO timestamp.
  - Emits `sosAlert` to the ride room and, if `SOS_WEBHOOK_URL` is configured, POSTs the critical incident payload to your corporate security / SIEM webhook.

---

## 4. ESG Carbon Accounting & Verification

### 4.1 Formulas & Emission Factors
- **NestJS `EsgService` (`backend/src/esg/esg.service.ts`)**:
  - Single-occupancy baseline: `0.171 kg CO₂/km` (DEFRA/EPA average ICE passenger car).
  - Carpool baseline: `0.052 kg CO₂/km` × propulsion multiplier (`Electric: 0.0`, `Hybrid: 0.35`, `ICE_Gasoline: 1.0`, `ICE_Diesel: 1.1`).
  - Formula: `CO₂ Saved (kg) = max(0, (0.171 × distanceKm × passengerCount) - (0.052 × distanceKm × propulsionMultiplier))`.
  - Credits: `round(distanceKm × 1.2)` + Electric (`+25`) or Hybrid (`+15`) + 3+ passengers (`+10`) + recurring (`+15`) + peak hour (`+10`). Penalties: Late cancellation (`-25`), No-show (`-50`), Repeated rejections (`-15`).
- **Frontend Live Settlement (`frontend/src/context/StateContext.tsx` `completeRide`)**:
  - Uses GPS-tracked `actualDrivenKm` and confirmed `passengers` count (excluding host) with per-vehicle factors (`Electric: 0.02`, `Hybrid: 0.07`, `ICE: 0.14`) and awards 100% of host credits to the driver and 50% to each passenger.

### 4.2 Distance & Passenger Verification
- **Distance**: Frontend tracks `actualDrivenKm` via browser Geolocation API telemetry in `InteractiveMap.tsx` during `Started` trips (and `POST /rides/:id/complete` validates `distanceKm > 0`).
- **Passenger Count**: Verified via accepted booking records (`ecoride_requests` / `passengers` array excluding `hostId`) and 4-digit boarding PIN validation (`boardedPassengers`).

---

## 5. Deployment, Environments & Secrets Management

| Target Stack | Build Definition | Runtime Port | Where Secrets Are Managed |
| :--- | :--- | :---: | :--- |
| **Next.js + Supabase (Active Web App)** | `ecoride-enterprise-delivery/docker/Dockerfile` | `3000` | Azure App Service Application Settings / Key Vault (`ecoride-enterprise-delivery/config/.env.enterprise.example`) |
| **NestJS Backend (Standalone API/WS)** | `docker/Dockerfile.backend` | `4000` | Kubernetes `ecoride-secrets` (`k8s/deployment.yaml`) or Azure App Settings (`backend/.env.example`) |
| **Multi-Service Local Stack** | `docker/docker-compose.yml` | `3000`, `4000`, `5432`, `6379` | Local `.env` / shell environment (`${JWT_SECRET}`, etc.) |

### Security Hardening Applied
- Removed hardcoded Google Maps API key fallback from `frontend/src/components/InteractiveMap.tsx` (strictly reads `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`).
- Removed hardcoded VAPID public/private keys from `frontend/src/app/api/push/send/route.ts` and `frontend/src/components/ServiceWorkerRegister.tsx` (strictly reads `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`).
- Replaced hardcoded `JWT_SECRET` in `docker/docker-compose.yml` with `${JWT_SECRET}`.
- Implemented `WsJwtGuard` + `JwtAuthGuard` + ride membership & host checks in `backend/src/rides/rides.gateway.ts`.
- Added `email_verified` and Google Workspace `hd` (hosted domain) validation in `backend/src/auth/sso.strategy.ts`.
