/**
 * Shared JWT configuration helper for REST and WebSocket authentication.
 */
export function getJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable must be set in production');
  }
  return 'ecoride-dev-only-jwt-secret-change-me';
}

export interface JwtUserPayload {
  sub: string;
  email: string;
  name: string;
  role: 'Employee' | 'Admin';
  ssoProvider?: string;
}
