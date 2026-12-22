# Azure AD / Microsoft Entra ID Single Sign-On (SSO) Setup Guide

This document outlines the step-by-step procedure for configuring **Microsoft Entra ID (formerly Azure Active Directory)** Single Sign-On for EcoRide Enterprise.

---

## 🎯 Overview

EcoRide Enterprise uses OAuth 2.0 / OpenID Connect (OIDC) to authenticate employees seamlessly using their corporate Microsoft Entra ID credentials (`@yourcompany.com`).

Upon successful login:
1. Azure AD returns an encrypted ID Token containing the user's Principal Name (`userPrincipalName`), Email (`mail`), Display Name (`displayName`), Department (`department`), and Office Location (`physicalDeliveryOfficeName`).
2. EcoRide automatically provisions or updates the corresponding record in the PostgreSQL `ecoride_employees` table.

---

## 🛠️ Step 1: Create Azure AD App Registration

1. Log into the **Azure Portal** ([portal.azure.com](https://portal.azure.com)).
2. In the top search bar, navigate to **Microsoft Entra ID**.
3. In the left menu, select **App registrations** -> **New registration**.
4. Configure the registration options:
   - **Name**: `EcoRide Enterprise SSO`
   - **Supported account types**: `Accounts in this organizational directory only (Single tenant)`
   - **Redirect URI (optional)**: Select **Web** and enter:
     `https://<your-app-service-name>.azurewebsites.net/api/auth/callback/azure-ad`
     *(If testing locally, also add `http://localhost:3000/api/auth/callback/azure-ad`)*
5. Click **Register**.

---

## 🔑 Step 2: Obtain Tenant ID & Client ID

1. On the **Overview** page of your newly created App Registration, copy the following values:
   - **Application (client) ID**: `AZURE_AD_CLIENT_ID`
   - **Directory (tenant) ID**: `AZURE_AD_TENANT_ID`

---

## 🔐 Step 3: Create Client Secret

1. In the left navigation, select **Certificates & secrets**.
2. Click **New client secret**.
3. Description: `EcoRide Enterprise Production Secret`.
4. Expires: Select **730 days (24 months)** or as dictated by corporate policy.
5. Click **Add**.
6. **IMPORTANT**: Copy the secret **Value** immediately. *(This value will not be shown again).*
   - **Client Secret**: `AZURE_AD_CLIENT_SECRET`

---

## 📋 Step 4: Configure User Optional Claims & Permissions

### API Permissions
1. Select **API permissions** -> **Add a permission**.
2. Select **Microsoft Graph** -> **Delegated permissions**.
3. Ensure the following permissions are checked:
   - `User.Read` (Sign in and read user profile)
   - `email` (View user's email address)
   - `openid` (Authenticate users)
   - `profile` (View user's basic profile)
4. Click **Grant admin consent for <Your Organization>** so individual users do not see consent prompts.

### Optional Claims
1. Select **Token configuration** -> **Add optional claim**.
2. Token type: **ID**.
3. Select: `email`, `given_name`, `family_name`, `department`, `office`.
4. Click **Add**.

---

## ⚙️ Step 5: Update EcoRide Environment Variables

In your Azure App Service Application Settings (or `.env` file), supply the recorded credentials:

```env
AZURE_AD_TENANT_ID="00000000-0000-0000-0000-000000000000"
AZURE_AD_CLIENT_ID="00000000-0000-0000-0000-000000000000"
AZURE_AD_CLIENT_SECRET="your-azure-ad-client-secret"
NEXTAUTH_URL="https://your-app-service.azurewebsites.net"
```

---

## 🧪 Step 6: Test Single Sign-On Flow

1. Open an Incognito / InPrivate browser window.
2. Navigate to `https://your-app-service.azurewebsites.net`.
3. Click **Login with Corporate SSO**.
4. You will be redirected to `login.microsoftonline.com`.
5. Enter your corporate credentials and complete Multi-Factor Authentication (MFA).
6. Upon authorization, you will be redirected back to EcoRide Enterprise logged in with your corporate identity!
