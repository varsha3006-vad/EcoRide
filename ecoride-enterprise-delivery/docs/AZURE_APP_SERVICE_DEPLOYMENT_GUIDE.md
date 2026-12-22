# EcoRide Enterprise - Azure App Service & Azure Postgres Deployment Manual

This guide provides step-by-step instructions for IT and DevOps engineers deploying EcoRide to **Azure App Service (Linux)** with **Azure Database for PostgreSQL Flexible Server** or **AWS RDS PostgreSQL**.

---

## 📋 Prerequisites & Azure Resources Required

Before starting, ensure your Azure Subscription has the following resources provisioned:

1. **Azure Resource Group**: `rg-ecoride-prod`
2. **Azure Database for PostgreSQL Flexible Server**:
   - Version: PostgreSQL 14 or higher
   - Compute: Burstable (B2s) or General Purpose (D2ds_v5)
   - Storage: 128 GB (Auto-grow enabled)
   - Firewall: Allow access to Azure services enabled (or VNet Integration)
3. **Azure App Service Plan**:
   - OS: Linux
   - Pricing Tier: Basic B1 (Testing) or Premium P1v3 (Production)
4. **Azure Web App**: `app-ecoride-prod` (Docker Container / Node 20 runtime)
5. **Azure Container Registry (ACR)** *(Optional for custom Docker builds)*: `acrecorideprod.azurecr.io`

---

## 🗄️ Phase 1: Database Provisioning & Schema Initialization

### Step 1.1: Connect to Azure PostgreSQL Instance
Using `psql` or Azure Portal Query Editor, connect to your PostgreSQL server:

```bash
psql "host=ecoride-db.postgres.database.azure.com port=5432 dbname=postgres user=ecorideadmin password=YourSecurePassword sslmode=require"
```

### Step 1.2: Create Database & User
```sql
CREATE DATABASE ecoride_production;
```

### Step 1.3: Run Schema DDL Script
Execute the provided `database/schema.sql` script to create all 8 tables, indexes, row-level security (RLS) policies, and foreign key cascades:

```bash
psql "host=ecoride-db.postgres.database.azure.com port=5432 dbname=ecoride_production user=ecorideadmin password=YourSecurePassword sslmode=require" -f ../database/schema.sql
```

### Step 1.4: Seed Initial Administrator
```bash
psql "host=ecoride-db.postgres.database.azure.com port=5432 dbname=ecoride_production user=ecorideadmin password=YourSecurePassword sslmode=require" -f ../database/seed_admin.sql
```

---

## 🚀 Phase 2: Deploying to Azure App Service

### Option A: Direct Deployment via Azure CLI

#### 1. Login to Azure CLI
```bash
az login
az account set --subscription "Your-Azure-Subscription-ID"
```

#### 2. Create App Service Plan & Web App
```bash
# Create Resource Group
az group create --name rg-ecoride-prod --location eastus

# Create App Service Plan (Linux)
az appservice plan create --name plan-ecoride-prod --resource-group rg-ecoride-prod --sku P1v3 --is-linux

# Create Web App with Node 20 runtime
az webapp create --name app-ecoride-prod --plan plan-ecoride-prod --resource-group rg-ecoride-prod --runtime "NODE:20-lts"
```

#### 3. Configure Environment Variables in App Service
Navigate to **Azure Portal -> Web App (`app-ecoride-prod`) -> Configuration -> Application Settings**, or run:

```bash
az webapp config appsettings set --name app-ecoride-prod --resource-group rg-ecoride-prod --settings \
  POSTGRES_URL="postgresql://ecorideadmin:YourPassword@ecoride-db.postgres.database.azure.com:5432/ecoride_production?sslmode=require" \
  AZURE_AD_TENANT_ID="your-tenant-id" \
  AZURE_AD_CLIENT_ID="your-client-id" \
  AZURE_AD_CLIENT_SECRET="your-client-secret" \
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY="AIzaSyYourEnterpriseGoogleMapsApiKey" \
  NODE_ENV="production" \
  WEBSITES_PORT="3000"
```

---

### Option B: Container Deployment via Azure Container Registry (ACR)

#### 1. Build & Push Container to ACR
```bash
# Login to ACR
az acr login --name acrecorideprod

# Build and tag image using docker/Dockerfile
docker build -t acrecorideprod.azurecr.io/ecoride-enterprise:v1.3.2 -f ../docker/Dockerfile ../

# Push to Azure Container Registry
docker push acrecorideprod.azurecr.io/ecoride-enterprise:v1.3.2
```

#### 2. Configure Web App to pull from ACR
```bash
az webapp config container set --name app-ecoride-prod --resource-group rg-ecoride-prod \
  --docker-custom-image-name acrecorideprod.azurecr.io/ecoride-enterprise:v1.3.2 \
  --docker-registry-server-url https://acrecorideprod.azurecr.io
```

---

## 🔒 Phase 3: Custom Domain & SSL/TLS Binding

1. Go to **Azure Web App -> Custom domains**.
2. Add your corporate domain (e.g. `carpool.yourcompany.com`).
3. Add CNAME record pointing `carpool.yourcompany.com` to `app-ecoride-prod.azurewebsites.net`.
4. Click **Add Binding -> Create App Service Managed Certificate (TLS/SSL)**.
5. Force HTTPS only in **Web App Settings -> TLS/SSL settings -> HTTPS Only = On**.

---

## 📊 Phase 4: Verification & Health Check

1. Open browser and navigate to `https://app-ecoride-prod.azurewebsites.net/api/version`.
2. Expected response:
```json
{
  "version": "v1.3.2",
  "displayVersion": "v1.3.2",
  "timestamp": "2026-09-17T16:00:00.000Z"
}
```
3. Test login with corporate Azure AD credentials.
