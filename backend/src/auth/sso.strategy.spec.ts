import { UnauthorizedException } from '@nestjs/common';
import { AzureAdStrategy, GoogleWorkspaceStrategy } from './sso.strategy';

describe('SSO Strategies', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AZURE_TENANT_ID: 'tenant-123',
      AZURE_CLIENT_ID: 'azure-client-123',
      AZURE_CLIENT_SECRET: 'azure-secret-123',
      GOOGLE_CLIENT_ID: 'google-client-123',
      GOOGLE_CLIENT_SECRET: 'google-secret-123',
      ALLOWED_ENTERPRISE_DOMAINS: 'company.com,enterprise.org',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('GoogleWorkspaceStrategy', () => {
    it('accepts verified Google Workspace account with matching hd claim', async () => {
      const strategy = new GoogleWorkspaceStrategy();
      const done = jest.fn();

      await strategy.validate(
        'access',
        'refresh',
        {
          id: 'g-1',
          displayName: 'Priya Sharma',
          emails: [{ value: 'priya@company.com', verified: true }],
          _json: { email_verified: true, hd: 'company.com' },
        },
        done,
      );

      expect(done).toHaveBeenCalledWith(null, {
        ssoProvider: 'GoogleWorkspace',
        ssoId: 'g-1',
        email: 'priya@company.com',
        fullName: 'Priya Sharma',
        avatarUrl: undefined,
      });
    });

    it('rejects account when hd claim is missing (e.g., personal or non-Workspace account)', async () => {
      const strategy = new GoogleWorkspaceStrategy();
      const done = jest.fn();

      await strategy.validate(
        'access',
        'refresh',
        {
          id: 'g-2',
          displayName: 'Spoof User',
          emails: [{ value: 'spoof@company.com', verified: true }],
          _json: { email_verified: true },
        },
        done,
      );

      expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
      expect(done.mock.calls[0][1]).toBe(false);
    });

    it('rejects account when email_verified is false', async () => {
      const strategy = new GoogleWorkspaceStrategy();
      const done = jest.fn();

      await strategy.validate(
        'access',
        'refresh',
        {
          id: 'g-3',
          displayName: 'Unverified User',
          emails: [{ value: 'user@company.com', verified: false }],
          _json: { email_verified: false, hd: 'company.com' },
        },
        done,
      );

      expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
      expect(done.mock.calls[0][1]).toBe(false);
    });
  });

  describe('AzureAdStrategy', () => {
    it('accepts valid Azure AD corporate profile', async () => {
      const strategy = new AzureAdStrategy();
      const user = await strategy.validate({
        oid: 'oid-1',
        upn: 'rahul@company.com',
        displayName: 'Rahul Verma',
        _json: { tid: 'tenant-123' },
      });

      expect(user).toEqual({
        ssoProvider: 'AzureAD',
        ssoId: 'oid-1',
        email: 'rahul@company.com',
        fullName: 'Rahul Verma',
      });
    });

    it('rejects tenant mismatch', async () => {
      const strategy = new AzureAdStrategy();
      await expect(
        strategy.validate({
          oid: 'oid-2',
          upn: 'rahul@company.com',
          _json: { tid: 'wrong-tenant' },
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
