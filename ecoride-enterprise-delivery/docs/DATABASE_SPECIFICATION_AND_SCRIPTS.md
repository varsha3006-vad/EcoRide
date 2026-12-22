# EcoRide Enterprise – Database Specification & Scripts Guide

**Target Audience**: Database Administrators (DBAs), DevOps Engineers, and Cloud Infrastructure Architects  
**Target RDBMS**: PostgreSQL 14+, 15+, 16+  
**Certified Cloud Environments**:  
- Azure Database for PostgreSQL Flexible Server  
- AWS RDS for PostgreSQL / Amazon Aurora PostgreSQL  
- Supabase Managed PostgreSQL  
- Self-Hosted Containerized PostgreSQL (Docker / Kubernetes)  

---

## 1. Supported Database Versions & Prerequisites

| Specification | Requirement | Details & Recommendations |
| :--- | :--- | :--- |
| **Engine Type** | Relational SQL (RDBMS) | PostgreSQL |
| **Certified Versions** | **PostgreSQL 14.x, 15.x, 16.x** | Tested and verified for JSONB indexing, array operators, and RLS |
| **Recommended Minimum Spec** | Burstable B2s (Azure) / db.t4g.small (AWS) | 2 vCPUs, 4 GB RAM, 32 GB SSD Storage with Auto-grow |
| **Production Spec** | General Purpose D2ds_v5 / db.m6g.large | 4 vCPUs, 16 GB RAM, 128 GB Storage, Zone-Redundant HA |
| **Port & Protocols** | TCP Port `5432` | Standard PostgreSQL protocol |
| **SSL / TLS Enforcement** | **Mandatory** (`sslmode=require`) | TLS 1.2 or TLS 1.3 enforced for all client connections |
| **Required Extensions** | `"uuid-ossp"` | Used for standard UUID generation functions |
| **Collation & Encoding** | `UTF8` / `en_US.UTF-8` | Case-sensitive and multi-byte Unicode emoji character support |

---

## 2. Directory Structure of Database Scripts

The delivery package contains the complete SQL DDL, seed data, and teardown scripts located in `database/`:

```
ecoride-enterprise-delivery/
└── database/
    ├── 1. schema.sql        # Core DDL: Tables, constraints, checks, indexes, and RLS policies
    ├── 2. seed_admin.sql    # Bootstrap seed: Initial System Administrator employee record
    ├── 3. rollback.sql      # Teardown: Cascading drop script for clean rollback / reset
    └── migrate.js           # Automated Node.js migration execution script
```

---

## 3. Step-by-Step Script Execution Sequence

Follow this exact order when provisioning a new EcoRide Enterprise environment (do **not** use `/api/migrate` in production—it is disabled by default):

```mermaid
flowchart LR
    A[Step 1: Create Database] --> B[Step 2: schema.sql OR migrate.js]
    B --> C[Step 3: seed_admin.sql]
    C --> D[Step 4: Verify Deployment]
    D -.->|In case of rollback| E[rollback.sql]
```

### Step 3.1: Create the Database & User
Connect as your PostgreSQL server administrator and run:

```sql
-- Create dedicated database
CREATE DATABASE ecoride_production;

-- Create application service user (Optional if already managed by Azure/AWS)
CREATE USER ecoride_app WITH ENCRYPTED PASSWORD 'YourStrongAppPasswordGoesHere!';
GRANT ALL PRIVILEGES ON DATABASE ecoride_production TO ecoride_app;
```

---

### Step 3.2: Execute `database/schema.sql`
This is the foundational script that creates the 9 core tables, foreign keys with `ON DELETE CASCADE`, check constraints, performance indexes, and Row Level Security (RLS) policies.

#### Option A: Via Command Line (`psql`)
```bash
psql "host=<your-db-host>.postgres.database.azure.com port=5432 dbname=ecoride_production user=ecoride_app password='YourPassword' sslmode=require" -f database/schema.sql
```

#### Option B: Via GUI Tool (Azure Portal Query Editor / pgAdmin / DBeaver)
1. Connect to the `ecoride_production` database.
2. Open the SQL Query tool.
3. Paste the contents of `database/schema.sql`.
4. Click **Run / Execute (F5)**.

---

### Step 3.3: Execute `database/seed_admin.sql`
Seeds the initial System Administrator profile into `ecoride_employees` to enable immediate administrative access:

```bash
psql "host=<your-db-host>.postgres.database.azure.com port=5432 dbname=ecoride_production user=ecoride_app password='YourPassword' sslmode=require" -f database/seed_admin.sql
```

*Note: Update the administrator email inside `seed_admin.sql` to your corporate IT admin email address (e.g., `admin@yourcompany.com`) before execution if desired.*

---

### Step 3.4: Alternative – Automated Node.js Migration
If you prefer running migrations via Node.js script:

```bash
cd database
npm install pg
DATABASE_URL="postgresql://ecoride_app:YourPassword@<your-db-host>:5432/ecoride_production?sslmode=require" node migrate.js
```

### Step 3.5: Rollback & Teardown Script (`database/rollback.sql`)
If you ever need to completely reset the database to a blank slate:

```bash
psql "host=<your-db-host>.postgres.database.azure.com port=5432 dbname=ecoride_production user=ecoride_app password='YourPassword' sslmode=require" -f database/rollback.sql
```
> [!CAUTION]
> Running `rollback.sql` permanently drops all tables, employee records, active rides, and audit logs with `CASCADE`. Execute only in non-production or during controlled teardown.

---

## 4. Comprehensive Data Dictionary (The 9 Core Tables)

### Table 1: `ecoride_employees`
Stores employee identities provisioned via corporate SSO, vehicle specs, and gamified ESG standings.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Corporate Employee ID / SSO Subject Identifier |
| `name` | `TEXT` | `NOT NULL` | Full legal name |
| `email` | `TEXT` | `UNIQUE NOT NULL` | Corporate email address (domain whitelisted) |
| `avatar` | `TEXT` | `NULLABLE` | Profile avatar URL or emoji identifier |
| `department` | `TEXT` | `NULLABLE` | Employee corporate division (e.g., Engineering) |
| `designation` | `TEXT` | `NULLABLE` | Corporate title |
| `office` | `TEXT` | `NULLABLE` | Base office campus or building |
| `phone` | `TEXT` | `NULLABLE` | Emergency / contact telephone number |
| `vehicle` | `JSONB` | `DEFAULT NULL` | Primary registered vehicle object |
| `vehicles` | `JSONB` | `DEFAULT '[]'` | Fleet of employee-owned vehicles |
| `esgScore` | `NUMERIC` | `DEFAULT 0` | Cumulative ESG carbon score |
| `carbonSaved`| `NUMERIC` | `DEFAULT 0` | Total kilograms of avoided $CO_2$ |
| `credits` | `INTEGER` | `DEFAULT 0` | Gamified reward credits balance |
| `rank` | `INTEGER` | `DEFAULT 0` | Department / enterprise leaderboard rank |
| `badgeIds` | `TEXT[]` | `DEFAULT '{}'` | Array of earned sustainability achievement badges |
| `gender` | `TEXT` | `NULLABLE` | Gender identity (used for safety & preferences) |
| `notificationPrefs` | `JSONB` | `DEFAULT '{}'` | Push / email notification preferences |
| `isHost` | `BOOLEAN` | `DEFAULT false`| Flag indicating if user offers rides |
| `registeredAt` | `TEXT` | `DEFAULT CURRENT_TIMESTAMP` | Initial provisioning timestamp |

---

### Table 2: `ecoride_rides`
Stores carpools published by employee hosts.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique Ride UUID |
| `hostId` | `TEXT` | `NOT NULL REFERENCES ecoride_employees(id) ON DELETE CASCADE` | Host employee ID |
| `hostName` | `TEXT` | `NOT NULL` | Host full name |
| `hostAvatar` | `TEXT` | `NULLABLE` | Host avatar |
| `hostDept` | `TEXT` | `NULLABLE` | Host department |
| `hostRating` | `NUMERIC`| `DEFAULT 5.0` | Host safety rating (1.0 – 5.0) |
| `pickup` | `TEXT` | `NOT NULL` | Human-readable starting address |
| `destination`| `TEXT` | `NOT NULL` | Human-readable destination campus |
| `departureTime`| `TEXT` | `NOT NULL` | Formatted departure time string |
| `rideDate` | `TEXT` | `NULLABLE` | Scheduled ride date (YYYY-MM-DD) |
| `vehicleModel`| `TEXT` | `NULLABLE` | Vehicle make & model (e.g., Tesla Model 3) |
| `vehiclePlate`| `TEXT` | `NULLABLE` | License plate registration number |
| `vehicleType` | `TEXT` | `NULLABLE` | Propulsion type (`EV`, `Hybrid`, `Gasoline`) |
| `seatsAvailable`| `INTEGER`| `NOT NULL CHECK (seatsAvailable >= 0)` | Available unbooked seats |
| `seatsTotal` | `INTEGER` | `NOT NULL CHECK (seatsTotal >= 1)` | Total vehicle capacity |
| `recurring` | `BOOLEAN` | `DEFAULT false` | Weekly recurring commute flag |
| `detourRadius`| `NUMERIC` | `DEFAULT 3.0` | Max detour allowance in kilometers |
| `co2Saved` | `NUMERIC` | `DEFAULT 0` | Calculated $CO_2$ reduction in kg |
| `esgCredits` | `INTEGER` | `DEFAULT 0` | Reward credits awarded upon completion |
| `status` | `TEXT` | `NOT NULL` | Status (`Scheduled`, `Active`, `Completed`, `Cancelled`) |
| `passengers` | `TEXT[]` | `DEFAULT '{}'` | Array of confirmed passenger employee IDs |
| `womenOnly` | `BOOLEAN` | `DEFAULT false` | Women-only ride safety filter |
| `driverLat` | `NUMERIC` | `NULLABLE` | Live driver GPS latitude |
| `driverLng` | `NUMERIC` | `NULLABLE` | Live driver GPS longitude |
| `passengerLocations` | `JSONB` | `DEFAULT '{}'` | Waypoints for passenger pickups |
| `boardedPassengers` | `TEXT[]` | `DEFAULT '{}'` | List of passengers whose boarding PIN was validated |
| `city` | `TEXT` | `NULLABLE` | Metro / geographic operating zone |

---

### Table 3: `ecoride_requests`
Stores passenger seat reservations and booking states.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique request UUID |
| `rideId` | `TEXT` | `NOT NULL REFERENCES ecoride_rides(id) ON DELETE CASCADE` | Associated ride ID |
| `requesterId`| `TEXT` | `NOT NULL REFERENCES ecoride_employees(id) ON DELETE CASCADE`| Passenger employee ID |
| `requesterName` | `TEXT` | `NOT NULL` | Passenger full name |
| `pickup` | `TEXT` | `NOT NULL` | Requested pickup point |
| `pickupLat` | `NUMERIC`| `NULLABLE` | Pickup latitude |
| `pickupLng` | `NUMERIC`| `NULLABLE` | Pickup longitude |
| `dropPoint` | `TEXT` | `NOT NULL` | Requested drop-off point |
| `status` | `TEXT` | `NOT NULL` | `Pending`, `Accepted`, `Rejected`, `Completed` |
| `timestamp` | `TEXT` | `NOT NULL` | ISO timestamp of booking |
| `boardingPin`| `TEXT` | `NULLABLE` | 4-digit verification PIN |
| `deviationKm`| `NUMERIC`| `NULLABLE` | Additional route deviation in km |

---

### Table 4: `ecoride_messages`
Encrypted real-time group chat messages for active carpools.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique message UUID |
| `rideId` | `TEXT` | `NOT NULL REFERENCES ecoride_rides(id) ON DELETE CASCADE` | Carpool group ID |
| `senderId` | `TEXT` | `NOT NULL REFERENCES ecoride_employees(id) ON DELETE CASCADE` | Sender employee ID |
| `senderName` | `TEXT` | `NOT NULL` | Sender name |
| `text` | `TEXT` | `NOT NULL` | Message payload |
| `timestamp` | `TEXT` | `NOT NULL` | Message sent timestamp |

---

### Table 5: `ecoride_audit_logs`
Immutable enterprise compliance and security event ledger.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Audit entry UUID |
| `eventType` | `TEXT` | `NOT NULL` | Event tag (`USER_LOGIN_SSO`, `RIDE_CREATED`, `SOS_TRIGGER`) |
| `severity` | `TEXT` | `NOT NULL` | `INFO`, `WARNING`, `SECURITY_CRITICAL` |
| `message` | `TEXT` | `NOT NULL` | Detailed contextual description |
| `timestamp` | `TEXT` | `NOT NULL` | High-precision event timestamp |

---

### Table 6: `ecoride_announcements`
Corporate sustainability notices and site-wide alerts.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Announcement UUID |
| `title` | `TEXT` | `NOT NULL` | Subject / headline |
| `message` | `TEXT` | `NOT NULL` | Body text |
| `timestamp` | `TEXT` | `NOT NULL` | Published timestamp |
| `type` | `TEXT` | `NOT NULL` | Type (`INFO`, `ALERT`, `MAINTENANCE`, `ESG`) |

---

### Table 7: `ecoride_commute_requests`
Employee commute needs posted before a driver publishes a matching ride.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Request UUID |
| `requesterId`| `TEXT` | `NOT NULL REFERENCES ecoride_employees(id) ON DELETE CASCADE` | Commuter employee ID |
| `pickup` | `TEXT` | `NOT NULL` | Origin address |
| `destination`| `TEXT` | `NOT NULL` | Office destination |
| `rideDate` | `TEXT` | `NOT NULL` | Desired date |
| `desiredTime`| `TEXT` | `NOT NULL` | Desired departure time |
| `seatsNeeded`| `INTEGER` | `NOT NULL DEFAULT 1` | Seats required |
| `status` | `TEXT` | `NOT NULL DEFAULT 'Pending'` | `Pending`, `Matched`, `Cancelled` |
| `city` | `TEXT` | `NOT NULL` | City / Zone |
| `urgent` | `BOOLEAN` | `DEFAULT false` | Urgent flag |

---

### Table 8: `ecoride_ride_proposals`
Driver proposals paired to passenger commute requests.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Proposal UUID |
| `requestId` | `TEXT` | `NOT NULL REFERENCES ecoride_commute_requests(id) ON DELETE CASCADE`| Commute request ID |
| `hostId` | `TEXT` | `NOT NULL REFERENCES ecoride_employees(id) ON DELETE CASCADE` | Proposing host ID |
| `proposedTimeOffset`| `INTEGER` | `NOT NULL` | Offset in minutes |
| `proposedDepartureTime`| `TEXT` | `NOT NULL` | Suggested departure time |
| `rideId` | `TEXT` | `REFERENCES ecoride_rides(id) ON DELETE CASCADE` | Assigned ride ID once confirmed |
| `status` | `TEXT` | `NOT NULL DEFAULT 'Pending'` | `Pending`, `Accepted`, `Declined` |

---

### Table 9: `ecoride_state`
Shared key-value JSONB synchronization store (including WebPush subscriptions under `push_subscriptions`).

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `key` | `TEXT` | `PRIMARY KEY` | State namespace key (e.g., `push_subscriptions`) |
| `value` | `JSONB` | `NOT NULL DEFAULT '{}'` | JSON state payload |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last modification timestamp |

---

## 5. Performance Indexes & Row-Level Security (RLS)

### 5.1 Indexes Created in `schema.sql`
The following 11 performance indexes are automatically created to guarantee sub-millisecond query execution:
- `idx_ecoride_employees_email`: Accelerated SSO user lookup by email.
- `idx_ecoride_rides_host`: Fast retrieval of rides offered by an employee.
- `idx_ecoride_rides_status`: Optimization for active ride search queries.
- `idx_ecoride_rides_city`: Geospatial partition filter by corporate operating campus.
- `idx_ecoride_requests_ride`: Fast lookups of passengers booked for a specific ride.
- `idx_ecoride_requests_requester`: Employee booking history queries.
- `idx_ecoride_messages_ride`: Sub-second message delivery within ride chat rooms.
- `idx_ecoride_commute_requests_req`: Commute request search by employee.
- `idx_ecoride_commute_requests_city`: Commute request grouping by campus.
- `idx_ecoride_ride_proposals_req`: Driver proposals linked to passenger requests.
- `idx_ecoride_ride_proposals_host`: Driver proposal history.

### 5.2 Row-Level Security (RLS)
PostgreSQL Row-Level Security is enabled across all 8 operational tables (plus `ecoride_announcements` can optionally enable RLS if tenant-scoped):
```sql
ALTER TABLE ecoride_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_commute_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_ride_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE ecoride_state ENABLE ROW LEVEL SECURITY;
```
Permissive enterprise policies (`USING (true)`) are defined for the application service role. Custom multi-tenant or department-restricted policies can be configured on top of these base rules as required by corporate InfoSec.

---

## 6. Connection String Configuration

Configure the `POSTGRES_URL` environment variable within Azure App Service Configuration or AWS Secrets Manager:

```text
POSTGRES_URL="postgresql://<username>:<password>@<db-host>.postgres.database.azure.com:5432/<dbname>?sslmode=require"
```
Ensure `sslmode=require` is present to enforce encrypted transit under enterprise InfoSec guidelines.
