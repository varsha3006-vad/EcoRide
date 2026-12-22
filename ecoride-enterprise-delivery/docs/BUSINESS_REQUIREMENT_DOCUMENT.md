# EcoRide Enterprise – Business Requirement Document (BRD)

**Project Name**: EcoRide Enterprise (Corporate Carpooling & ESG Mobility Platform)  
**Document Version**: 1.0 (Production Release)  
**Date**: November 2026  
**Confidentiality Level**: Enterprise Confidential – For Customer IT & Architecture Review  

---

## 1. Executive Summary

### 1.1 Project Overview
**EcoRide Enterprise** is a private, corporate-grade carpooling and Environmental, Social, and Governance (ESG) mobility platform designed specifically for verified corporate employees. The platform transforms everyday employee commuting by pairing colleagues traveling along common routes, dramatically reducing single-occupancy vehicle (SOV) trips, cutting corporate parking congestion, fostering cross-functional workplace collaboration, and providing auditable Scope 3 greenhouse gas (GHG) reduction metrics for corporate sustainability reporting.

### 1.2 Business Problem Statement
Modern enterprises face critical mobility challenges:
- **Scope 3 Carbon Footprint**: Employee commuting represents 15% to 30% of standard enterprise Scope 3 greenhouse gas emissions. Most organizations lack accurate, auditable mechanisms to quantify or reduce commute emissions.
- **Facility & Parking Strain**: Overcrowded corporate parking lots incur severe real estate and leasing overheads, requiring expensive facilities management.
- **Workplace Siloing**: Distributed and large-scale enterprises lack informal channels for employees across different departments to connect, collaborate, and build internal networks.
- **Safety & Verification Concerns**: Commercial ride-hailing services lack corporate domain verification, posing safety, privacy, and duty-of-care liabilities for corporate commuters.

### 1.3 Strategic Business Objectives
| Strategic Goal | Target KPI | Business Value |
| :--- | :--- | :--- |
| **Carbon Abatement** | 20%–35% reduction in commuter $CO_2$ emissions | Supports net-zero goals, CSRD, and GHG Protocol compliance |
| **Parking Optimization** | 15%–25% reduction in peak parking slot demand | Saves substantial facility lease and parking maintenance capital |
| **Employee Wellbeing** | Lower commuter stress and fuel expenses | Improves employee satisfaction and informal inter-departmental networking |
| **Enterprise Security** | 100% verified corporate employee network | Guarantees safety, zero strangers, and strict corporate governance |

---

## 2. Target Audience & Stakeholders

| Stakeholder Role | Responsibilities & Interests in EcoRide |
| :--- | :--- |
| **Corporate Employees (Commuters)** | Uses the web/mobile PWA application to offer rides or find carpooling colleagues, earn ESG credits, and track personal environmental savings. |
| **Corporate Facility & Workplace Management** | Monitors parking lot congestion, EV charger utilization, and facility traffic flow. |
| **Chief Sustainability Officer (CSO) / ESG Team** | Extracts verified carbon reduction audit reports for annual ESG filings and sustainability benchmarks. |
| **Enterprise IT & InfoSec Architecture** | Governs Single Sign-On (Azure AD/Entra ID), data privacy (GDPR/SOC2/ISO27001), network security, and database lifecycle. |
| **HR & Corporate Security** | Maintains duty-of-care compliance, reviews incident/SOS triggers, and administers corporate community standards. |

---

## 3. User Personas & Role Matrix

EcoRide employs a **Unified Single Profile Architecture**: employees do not switch accounts or log into separate "driver" and "passenger" portals. Every verified employee can seamlessly act as a Host or a Passenger on demand.

```mermaid
flowchart TD
    A[Corporate Employee] -->|Offer Empty Seats| B(Ride Host)
    A -->|Search & Book Seats| C(Ride Passenger)
    A -->|Post Commute Need| D(Commute Requester)
    
    E[Enterprise Admin] -->|Monitor Operations| F(Real-time Ride Tracker)
    E -->|ESG Reporting| G(Carbon Savings Audit)
    E -->|Security & Access| H(Audit Logs & Announcements)
```

### 3.1 Role Hierarchy
1. **Employee (End-User)**:
   - Dynamic Host (posts carpool routes, vehicle specs, detour tolerance).
   - Dynamic Passenger (searches rides, requests seats, verifies boarding via PIN).
2. **System Administrator (Corporate Operations & Security)**:
   - Full visibility across active corporate rides, user rosters, safety audit logs, ESG aggregate metrics, and system broadcasts.

---

## 4. Detailed Functional Requirements (FRD)

### Module 1: Corporate Identity & SSO Authentication (FR-1)
- **FR-1.1 SSO Integration**: Must integrate with enterprise Identity Providers via OpenID Connect (OIDC) / OAuth2, specifically Microsoft Entra ID (Azure AD) and Google Workspace.
- **FR-1.2 Corporate Domain Whitelisting**: The system must enforce strict domain filtering. Authentication must be rejected for personal email domains (e.g., `@gmail.com`, `@yahoo.com`, `@outlook.com`).
- **FR-1.3 Zero Hardcoded Credentials**: Passwords are never stored or managed within the application; user lifecycles adhere to enterprise directory provisioning (SCIM/SSO).
- **FR-1.4 Profile Auto-Provisioning**: On first successful SSO authentication, the system provisions an employee profile including name, corporate email, department, designation, and default safety preferences.

### Module 2: Unified Commute & Ride Offer Management (FR-2)
- **FR-2.1 Ride Publishing**: Verified employees can publish ride offers by specifying:
  - Starting location (with Google Maps autocomplete / geocoding)
  - Destination office campus
  - Departure timestamp and recurring schedule flags (e.g., Monday through Friday)
  - Vehicle details: Make, Model, License Plate, and Propulsion Type (Electric Vehicle, Hybrid, Gasoline/Diesel)
  - Available passenger capacity (1 to 6 seats)
  - Maximum allowable detour tolerance radius (1 km to 10 km)
- **FR-2.2 Preferences & Filtering**: Host can specify commuting preferences (e.g., Gender preference / Women-only option, Department affinity, Quiet ride / Music, Non-smoking).
- **FR-2.3 Ride Cancellation & Rescheduling**: Hosts can cancel or reschedule rides with automatic real-time push and in-app notifications sent to confirmed passengers.

### Module 3: Smart Route Matching & Passenger Booking (FR-3)
- **FR-3.1 Geospatial Proximity Search**: Search algorithm dynamically evaluates passenger pickup/drop-off points against the host's driving corridor using haversine distance and detour tolerance.
- **FR-3.2 Passenger Commute Requests**: Employees without rides can post a "Commute Request" with desired departure window and route. Hosts traveling nearby receive matching notifications to propose a ride.
- **FR-3.3 Instant & Host-Confirmed Booking**: Passengers request seats; hosts review passenger department, ratings, and detour impact before accepting or declining.
- **FR-3.4 Automated Capacity Deductions**: Confirmed bookings immediately decrement available vehicle seat count. Once capacity reaches zero, the ride status transitions to Full.

### Module 4: Boarding Verification & In-Ride Safety (FR-4)
- **FR-4.1 Deterministic 4-Digit Boarding PIN**: To eliminate passenger misidentification and ensure duty-of-care verification, the system generates a cryptographically deterministic 4-digit PIN for each passenger-ride pairing.
- **FR-4.2 Boarding Validation**: The host enters the passenger's PIN upon pickup. Successful validation changes passenger status to "Boarded" and logs a verification timestamp in the database.
- **FR-4.3 Live GPS Telemetry & Waypoints**: Active rides display real-time vehicle coordinates on an interactive Google Map, showing route polyline, driver marker, and passenger pickup pins.
- **FR-4.4 Emergency SOS Panic Trigger**: A high-visibility SOS trigger is accessible during active rides. Activating SOS instantly captures GPS coordinates, alerts enterprise security administrators, logs a `SECURITY_CRITICAL` entry in `ecoride_audit_logs`, and provides immediate emergency hotline access.

### Module 5: Real-Time In-Ride Chat & Announcements (FR-5)
- **FR-5.1 Dedicated Ride Chat Room**: An ephemeral, authenticated chat room is provisioned for each confirmed carpool group, allowing hosts and passengers to coordinate pickup points.
- **FR-5.2 Corporate Site-Wide Announcements**: Administrators can broadcast corporate-wide sustainability, weather warning, or facility notifications that display banner alerts across all employee portals.

### Module 6: MILO – Conversational AI Commute Assistant (FR-6)
- **FR-6.1 Natural Language Commute Inquiries**: An embedded AI assistant ("MILO") enables employees to search, book, or cancel carpools using conversational English (e.g., *"Find me an EV ride to Building 3 leaving around 9:00 AM"*).
- **FR-6.2 Intent Parsing & Dialogue Engine**: Parses entities (origin, destination, date, time, propulsion type) and maps requests directly into platform booking actions.

### Module 7: ESG Carbon Accounting & Gamified Incentive Vault (FR-7)
- **FR-7.1 Standardized Emission Abatement Calculation**: The platform computes avoided $CO_2$ emissions per ride using standard EPA / DEFRA formulas:
  $$\text{Avoided CO}_2\text{ (kg)} = (D \times E_{\text{SOV}} \times N) - (D \times E_{\text{Vehicle}})$$
  - $D$ = Distance traveled in kilometers
  - $E_{\text{SOV}}$ = Single-occupancy baseline factor ($0.171\text{ kg CO}_2\text{/km}$)
  - $N$ = Number of passengers in carpool
  - $E_{\text{Vehicle}}$ = Propulsion factor ($0.0\text{ for EV}$, $0.052\text{ for Hybrid}$, $0.12\text{ for ICE}$)
- **FR-7.2 Gamified ESG Credits**:
  - Distance credits earned per passenger-kilometer
  - Clean vehicle bonus (+25 credits for Electric Vehicles)
  - Carpool occupancy bonus (+10 credits for $\ge 3$ passengers)
  - Deductions for unnotified cancellations or no-shows
- **FR-7.3 Corporate Leaderboard & Badging**: Dynamic rankings based on monthly carbon avoided, recognizing top eco-commuters across departments.

### Module 8: Enterprise Executive & Administrative Portal (FR-8)
- **FR-8.1 Real-Time Operations Dashboard**: Displays active carpools, total commuters on the road, pending join requests, and system health.
- **FR-8.2 ESG Analytics & Export**: Generates aggregate metrics (Total $CO_2$ abated, vehicle kilometers eliminated, fuel expenditure saved) exportable for annual CSRD / Scope 3 filings.
- **FR-8.3 Immutable Audit Trail**: Comprehensive audit log view tracking logins, ride updates, administrative actions, and safety triggers with search and export capabilities.

---

## 5. Non-Functional Requirements (NFR)

### 5.1 Performance & Latency
- **API Response Latency**: 95th percentile response time $< 250\text{ ms}$ for standard queries.
- **Map & Geospatial Telemetry**: Geospatial marker and polyline rendering $< 500\text{ ms}$.
- **Concurrent Users**: Architectural support for up to 10,000 active concurrent employees per corporate tenant.

### 5.2 Security & Data Privacy
- **Encryption at Rest**: All database tables, audit trails, and backups encrypted using AES-256 (Azure Storage Service Encryption / AWS KMS).
- **Encryption in Transit**: Strict HTTPS/TLS 1.2+ across all client-server and database connections (`sslmode=require`).
- **Database Row-Level Security (RLS)**: PostgreSQL tables enforce granular RLS policies to maintain tenant data isolation.
- **Compliance Alignment**: Complies with GDPR/CCPA data minimization, SOC 2 Type II controls, and ISO 27001 data security mandates.

### 5.3 Reliability & Availability
- **System Availability SLA**: 99.9% uptime target during business operating hours.
- **High Availability & Failover**: Multi-zone deployment options utilizing Azure App Service Linux and PostgreSQL Flexible Server with automated zone redundancy.
- **Recovery Point Objective (RPO)**: $< 1\text{ hour}$ using continuous automated WAL archiving and daily database backups.
- **Recovery Time Objective (RTO)**: $< 2\text{ hours}$ for full database and application tier restoration.

### 5.4 Usability & Accessibility
- **Progressive Web App (PWA)**: Installable on iOS and Android devices, featuring service-worker offline caching and VAPID WebPush alerts.
- **Responsive Design**: Fluid UI matching desktop, tablet, and mobile device form factors.
- **Accessibility Standards**: WCAG 2.1 Level AA compliant color contrast, typography, and keyboard accessibility.

---

## 6. Enterprise Data Model (Entity Relationship Summary)

The database consists of 8 interconnected production tables managed within PostgreSQL 14+:

```
                                  ┌───────────────────────┐
                                  │   ecoride_employees   │
                                  │ (User Profiles & ESG) │
                                  └───────────┬───────────┘
                                              │ 1
                         ┌────────────────────┼───────────────────┐
                         │ *                  │ *                 │ *
               ┌─────────▼────────┐  ┌────────▼────────┐  ┌───────▼───────────┐
               │  ecoride_rides   │  │ecoride_commute_ │  │ecoride_audit_logs │
               │ (Carpool Offers) │  │    requests     │  │ (Security Trail)  │
               └─────────┬────────┘  └────────┬────────┘  └───────────────────┘
                         │ 1                  │ 1
        ┌────────────────┼────────────────┐   │
        │ *              │ *              │ * │ *
┌───────▼────────┐┌──────▼────────┐┌──────▼───▼────┐
│ecoride_requests││ecoride_message││ ecoride_ride_ │
│(Seat Bookings) ││(In-Ride Chats)││   proposals   │
└────────────────┘└───────────────┘└───────────────┘
```

1. **`ecoride_employees`**: Employee master data, verified emails, department, vehicle fleet, ESG scores, accumulated credits.
2. **`ecoride_rides`**: Carpool ride instances, host ID, origins/destinations, seat capacity, vehicle specs, and live coordinates.
3. **`ecoride_requests`**: Passenger seat reservations, booking status (`Pending`, `Approved`, `Rejected`, `Completed`), and boarding PINs.
4. **`ecoride_messages`**: Real-time group messages indexed by ride ID.
5. **`ecoride_audit_logs`**: System audit trails containing timestamps, event categories, and severity levels.
6. **`ecoride_announcements`**: Broadcast communication messages.
7. **`ecoride_commute_requests`**: Employee ride requests posted before a host offers a ride.
8. **`ecoride_ride_proposals`**: Driver offers paired with passenger commute requests.

---

## 7. Third-Party Integrations & External Dependencies

| Service / API | Purpose | Configuration Location |
| :--- | :--- | :--- |
| **Microsoft Entra ID (Azure AD)** | Enterprise Employee Single Sign-On (OIDC/OAuth2) | `AZURE_AD_CLIENT_ID`, `AZURE_AD_CLIENT_SECRET`, `AZURE_AD_TENANT_ID` |
| **Google Maps Platform** | Geocoding, Places Autocomplete, Directions API | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` |
| **VAPID WebPush** | Native push notifications for ride updates and SOS alerts | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` |
| **PostgreSQL 14+** | Relational data persistence, RLS, spatial/index queries | `POSTGRES_URL` (Azure Database for PostgreSQL / AWS RDS) |

---

## 8. Assumptions, Constraints & Exclusions

### 8.1 Assumptions
- Customer provisions Azure App Service (or AWS equivalent) and a managed PostgreSQL 14+ instance.
- Customer configures Microsoft Entra ID App Registration with appropriate OpenID Connect redirect URIs.
- Google Maps Platform API key is provided by the enterprise with Places and Directions APIs enabled.

### 8.2 Out of Scope (Exclusions)
- Commercial fare payments or credit card processing (the platform operates purely on internal corporate ESG credits; commercial taxi meters are excluded by design).
- Unverified public ridership (strictly limited to company-authorized email domains).
- Hardware GPS dongles or telematics OBD-II devices (uses standard browser/mobile HTML5 Geolocation API).
