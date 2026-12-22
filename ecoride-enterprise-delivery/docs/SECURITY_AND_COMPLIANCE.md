# EcoRide Enterprise Security & Compliance Whitepaper

This document details the security posture, data privacy safeguards, encryption standards, and compliance features embedded within EcoRide Enterprise.

---

## 🔒 1. Data Encryption & Storage Security

### Data at Rest
- **PostgreSQL Encryption**: Azure Database for PostgreSQL Flexible Server and AWS RDS employ AES-256 encryption at rest for database storage, backups, and temporary files.
- **Sensitive Fields**: Employee phone numbers and notification tokens are stored as encrypted JSON payloads.

### Data in Transit
- **TLS 1.3 Strict Encryption**: All HTTPS connections to Azure App Service enforce TLS 1.2 / TLS 1.3. Plain HTTP traffic is automatically upgraded to HTTPS.
- **Database Connection Security**: Database connection strings enforce SSL Mode (`sslmode=require`) with CA certificate verification.

---

## 🛡️ 2. Identity & Access Management (IAM)

- **Zero Hardcoded Passwords**: All user authentication is delegated to Microsoft Entra ID (Azure AD) via OpenID Connect (OIDC).
- **Row-Level Security (RLS)**: PostgreSQL tables (`ecoride_employees`, `ecoride_rides`, `ecoride_messages`) enforce Row-Level Security policies to prevent unauthorized data cross-talk.
- **Session Tokens**: JWT authentication tokens are signed using high-entropy HS256 / RS256 algorithms stored securely in HTTP-only, Secure, SameSite cookies.

---

## 📜 3. Enterprise Audit Logging

All administrative, ride creation, passenger booking, and security events are logged into the immutable `ecoride_audit_logs` table with standard severity tags (`INFO`, `WARNING`, `SECURITY_CRITICAL`):

```sql
SELECT "timestamp", "eventType", "severity", "message" 
FROM ecoride_audit_logs 
ORDER BY "timestamp" DESC;
```

Logged event types include:
- `USER_LOGIN_SSO`: Corporate SSO sign-in event.
- `RIDE_CREATED`: Carpool ride offered by host employee.
- `COMMUTE_BOOKED`: Passenger ride reservation confirmed.
- `DATA_PURGED`: Administrator database maintenance action.

---

## 🌿 4. Environmental (ESG) Audit Verification

EcoRide calculates carbon savings ($CO_2$ avoided in kg) using DEFRA / EPA corporate commuting emission factors:
- Electric Vehicles (EV): 0.19 kg $CO_2$ saved per passenger-km.
- Hybrid Vehicles: 0.12 kg $CO_2$ saved per passenger-km.
- Gas / Diesel Vehicles: 0.08 kg $CO_2$ saved per passenger-km.

All ESG metrics are stored with precision floating numbers to support annual CSRD / Scope 3 Corporate ESG reporting.
