import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { getJwtSecret, JwtUserPayload } from './jwt.config';

export interface SsoUserInput {
  ssoProvider: 'AzureAD' | 'GoogleWorkspace';
  ssoId: string;
  email: string;
  fullName: string;
}

/**
 * Issues JWT session tokens for SSO-authenticated corporate employees.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async loginWithSso(ssoUser: SsoUserInput): Promise<{
    accessToken: string;
    user: {
      id: string;
      email: string;
      name: string;
      role: 'Employee' | 'Admin';
      ssoProvider: string;
    };
  }> {
    const employee = await this.usersService.upsertFromSso({
      ssoId: ssoUser.ssoId,
      email: ssoUser.email,
      fullName: ssoUser.fullName,
    });

    const payload: JwtUserPayload = {
      sub: employee.id,
      email: employee.email,
      name: employee.name,
      role: employee.role,
      ssoProvider: ssoUser.ssoProvider,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: getJwtSecret(),
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });

    return {
      accessToken,
      user: {
        id: employee.id,
        email: employee.email,
        name: employee.name,
        role: employee.role,
        ssoProvider: ssoUser.ssoProvider,
      },
    };
  }

  async verifyToken(token: string): Promise<JwtUserPayload> {
    return this.jwtService.verifyAsync<JwtUserPayload>(token, {
      secret: getJwtSecret(),
    });
  }
}
