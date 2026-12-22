import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { OIDCStrategy } from 'passport-azure-ad';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';

const DEFAULT_ENTERPRISE_DOMAINS = [
  'company.com',
  'enterprise.org',
  'ecoride-partner.corp',
];

export function getAllowedEnterpriseDomains(): string[] {
  const raw = process.env.ALLOWED_ENTERPRISE_DOMAINS;
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_ENTERPRISE_DOMAINS;
  }
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

@Injectable()
export class AzureAdStrategy extends PassportStrategy(OIDCStrategy, 'azure-ad') {
  constructor() {
    const tenantId = process.env.AZURE_TENANT_ID || 'common';
    const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';
    super({
      identityMetadata: `https://login.microsoftonline.com/${tenantId}/v2.0/.well-known/openid-configuration`,
      clientID: process.env.AZURE_CLIENT_ID || 'unconfigured-azure-client-id',
      responseType: 'code id_token',
      responseMode: 'form_post',
      redirectUrl: `${backendUrl}/api/v1/auth/azure/callback`,
      allowHttpForRedirectUrl: process.env.NODE_ENV !== 'production',
      clientSecret: process.env.AZURE_CLIENT_SECRET || 'unconfigured-azure-client-secret',
      validateIssuer: true,
      passReqToCallback: false,
      loggingLevel: 'info',
      scope: ['openid', 'profile', 'email'],
    });
  }

  async validate(profile: any): Promise<any> {
    if (!process.env.AZURE_CLIENT_ID || !process.env.AZURE_TENANT_ID) {
      throw new UnauthorizedException('Azure AD SSO is not configured on this server');
    }

    const rawEmail =
      profile?.upn ||
      profile?.preferred_username ||
      profile?._json?.preferred_username ||
      profile?.email;
    if (!rawEmail) {
      throw new UnauthorizedException(
        'Authentication credentials missing from Microsoft Azure profile',
      );
    }

    const expectedTenant = process.env.AZURE_TENANT_ID;
    const tokenTenant = profile?.tid || profile?._json?.tid;
    if (expectedTenant && tokenTenant && tokenTenant !== expectedTenant) {
      throw new UnauthorizedException('Azure AD tenant mismatch');
    }

    const email = String(rawEmail).toLowerCase();
    const domain = email.split('@')[1];
    const allowedDomains = getAllowedEnterpriseDomains();

    if (!domain || !allowedDomains.includes(domain)) {
      throw new UnauthorizedException(
        `Access Denied: The domain '${domain}' is not authorized. EcoRide requires a verified corporate SSO email.`,
      );
    }

    return {
      ssoProvider: 'AzureAD',
      ssoId: profile.oid || profile.sub,
      email,
      fullName:
        profile.displayName ||
        [profile.givenName, profile.familyName].filter(Boolean).join(' ') ||
        email,
    };
  }
}

@Injectable()
export class GoogleWorkspaceStrategy extends PassportStrategy(GoogleStrategy, 'google') {
  constructor() {
    const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';
    super({
      clientID: process.env.GOOGLE_CLIENT_ID || 'unconfigured-google-client-id',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'unconfigured-google-client-secret',
      callbackURL: `${backendUrl}/api/v1/auth/google/callback`,
      scope: ['email', 'profile'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: any,
    done: (err: any, user?: any) => void,
  ): Promise<any> {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return done(
        new UnauthorizedException('Google Workspace SSO is not configured on this server'),
        false,
      );
    }

    const emailEntry = profile?.emails?.[0];
    const email: string | undefined = emailEntry?.value?.toLowerCase();
    const isVerified =
      profile?._json?.email_verified === true ||
      emailEntry?.verified === true ||
      emailEntry?.verified === 'true';

    if (!email || !isVerified) {
      return done(
        new UnauthorizedException(
          'Access Denied: Verified corporate email address is required from Google Workspace.',
        ),
        false,
      );
    }

    const domain = email.split('@')[1];
    const hostedDomain: string | undefined = profile?._json?.hd?.toLowerCase();
    const allowedDomains = getAllowedEnterpriseDomains();

    if (!hostedDomain || hostedDomain !== domain || !allowedDomains.includes(hostedDomain)) {
      return done(
        new UnauthorizedException(
          `Access Denied: Personal or unverified Google domains are not permitted. Verified Google Workspace hosted domain ('hd') is required.`,
        ),
        false,
      );
    }

    return done(null, {
      ssoProvider: 'GoogleWorkspace',
      ssoId: profile.id,
      email,
      fullName: profile.displayName || email,
      avatarUrl: profile.photos?.[0]?.value,
    });
  }
}
