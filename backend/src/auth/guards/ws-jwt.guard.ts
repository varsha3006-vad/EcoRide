import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { getJwtSecret, JwtUserPayload } from '../jwt.config';

/**
 * Extracts and verifies a JWT from a Socket.IO handshake or Authorization header.
 */
export function extractSocketToken(client: Socket): string | null {
  const authToken = client.handshake?.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.startsWith('Bearer ') ? authToken.slice(7).trim() : authToken.trim();
  }

  const headerAuth = client.handshake?.headers?.authorization;
  if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
    const token = headerAuth.slice(7).trim();
    return token.length > 0 ? token : null;
  }

  return null;
}

/**
 * WebSocket guard enforcing valid JWT authentication on Socket.IO events.
 */
@Injectable()
export class WsJwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient<Socket>();
    const token = extractSocketToken(client);

    if (!token) {
      throw new WsException('Unauthorized: Missing WebSocket JWT token');
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtUserPayload>(token, {
        secret: getJwtSecret(),
      });
      client.data = { ...client.data, user: payload };
      return true;
    } catch {
      throw new WsException('Unauthorized: Invalid or expired WebSocket JWT token');
    }
  }
}
