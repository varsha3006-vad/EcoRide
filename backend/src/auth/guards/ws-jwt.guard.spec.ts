import { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';
import { getJwtSecret } from '../jwt.config';
import { WsJwtGuard } from './ws-jwt.guard';

describe('WsJwtGuard', () => {
  const jwtService = new JwtService({ secret: getJwtSecret() });
  const guard = new WsJwtGuard(jwtService);

  const mockWsContext = (client: any): ExecutionContext =>
    ({
      switchToWs: () => ({
        getClient: () => client,
      }),
    }) as unknown as ExecutionContext;

  it('rejects connections without a JWT token', async () => {
    const client = { handshake: { auth: {}, headers: {} }, data: {} };
    await expect(guard.canActivate(mockWsContext(client))).rejects.toThrow(WsException);
  });

  it('rejects invalid JWT tokens', async () => {
    const client = {
      handshake: { auth: { token: 'invalid.jwt.token' }, headers: {} },
      data: {},
    };
    await expect(guard.canActivate(mockWsContext(client))).rejects.toThrow(WsException);
  });

  it('accepts valid JWT tokens and populates client.data.user', async () => {
    const token = await jwtService.signAsync(
      { sub: 'emp-1', email: 'alice@company.com', name: 'Alice', role: 'Employee' },
      { secret: getJwtSecret() },
    );
    const client = { handshake: { auth: { token }, headers: {} }, data: {} as any };

    const result = await guard.canActivate(mockWsContext(client));
    expect(result).toBe(true);
    expect(client.data.user.email).toBe('alice@company.com');
  });
});
