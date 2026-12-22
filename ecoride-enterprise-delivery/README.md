# EcoRide Enterprise Package - Customer Delivery Guide

Welcome to the **EcoRide Enterprise Delivery Package**. This repository contains the production source code, database migration DDLs, Docker container files, and step-by-step deployment documentation required to deploy EcoRide within your corporate environment.

---

## 🏗️ Architecture Overview

EcoRide Enterprise is designed to run natively within your corporate cloud infrastructure:

- **Application Hosting**: Azure App Service (Linux Web App / Docker Container)
- **Identity Provider**: Azure Active Directory / Microsoft Entra ID (Single Sign-On via OIDC/OAuth2)
- **Database**: Azure Database for PostgreSQL Flexible Server or AWS RDS PostgreSQL 14+
- **External API Services**: Google Maps Platform API (Directions, Geocoding, Places) & VAPID WebPush Notifications

---

## 📁 Delivery Package Structure

```text
ecoride-enterprise-delivery/
├── 📁 database/
│   ├── schema.sql                         # Complete PostgreSQL DDL (Tables, Indexes, RLS, Foreign Keys)
│   ├── seed_admin.sql                     # Baseline System Administrator seed script
│   └── rollback.sql                       # Clean database schema teardown script
├── 📁 docker/
│   ├── Dockerfile                         # Multi-stage production container build for Azure App Service
│   ├── docker-compose.yml                 # Local & staging container orchestration stack
│   └── nginx.conf                         # Reverse proxy SSL/TLS configuration
├── 📁 config/
│   └── .env.enterprise.example            # Environment variable template with Azure AD & Database keys
├── 📁 docs/
│   ├── ARCHITECTURE_AND_HANDOVER_GUIDE.md # Complete architecture, auth, ride/SOS, ESG & security guide
│   ├── BUSINESS_REQUIREMENT_DOCUMENT.md   # Official Business Requirement Document (BRD)
│   ├── DATABASE_SPECIFICATION_AND_SCRIPTS.md # DB versions, table specs, and execution guide
│   ├── AZURE_APP_SERVICE_DEPLOYMENT_GUIDE.md # Detailed DevOps deployment manual for Azure
│   ├── AZURE_AD_SSO_SETUP_GUIDE.md        # Step-by-step Entra ID / Azure AD App Registration guide
│   └── SECURITY_AND_COMPLIANCE.md         # RLS, encryption, audit logs, and compliance details
└── README.md                              # This document
```

---

## 🚀 Quick Start Deployment Summary

### Step 1: Provision the Database
Execute `database/schema.sql` on your **Azure Database for PostgreSQL** or **AWS RDS PostgreSQL** instance using `psql` or Azure Query Editor.

```bash
psql "host=your-db-host.postgres.database.azure.com port=5432 dbname=ecoride user=ecorideadmin password=YourSecurePassword sslmode=require" -f database/schema.sql
```

### Step 2: Register Azure AD (Entra ID) Single Sign-On
1. Navigate to **Azure Portal -> Microsoft Entra ID -> App Registrations**.
2. Create a new registration named **EcoRide Enterprise SSO**.
3. Set Web Redirect URI to `https://<your-app-service-name>.azurewebsites.net/api/auth/callback/azure-ad`.
4. Create a Client Secret and record your **Tenant ID**, **Client ID**, and **Client Secret**.

### Step 3: Configure Environment Variables
Copy `config/.env.enterprise.example` to Azure App Service **Configuration -> Application Settings**:

- `POSTGRES_URL`: Enterprise PostgreSQL connection string
- `AZURE_AD_TENANT_ID`, `AZURE_AD_CLIENT_ID`, `AZURE_AD_CLIENT_SECRET`: Entra ID credentials
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`: Enterprise Google Maps Platform API Key

### Step 4: Deploy to Azure App Service
Deploy the application container via Azure CLI, GitHub Actions, or Azure DevOps pipelines using `docker/Dockerfile`.

---

## 📚 Detailed Documentation Links

- 🏗️ [Technical Architecture & Self-Service Handover Guide](docs/ARCHITECTURE_AND_HANDOVER_GUIDE.md)
- 📄 [Business Requirement Document (BRD)](docs/BUSINESS_REQUIREMENT_DOCUMENT.md)
- 🗄️ [Database Specification & Scripts Guide](docs/DATABASE_SPECIFICATION_AND_SCRIPTS.md)
- 📖 [Azure App Service Deployment Manual](docs/AZURE_APP_SERVICE_DEPLOYMENT_GUIDE.md)
- 🔐 [Azure AD (Entra ID) SSO Setup Guide](docs/AZURE_AD_SSO_SETUP_GUIDE.md)
- 🛡️ [Security, Data Privacy & Compliance](docs/SECURITY_AND_COMPLIANCE.md)
