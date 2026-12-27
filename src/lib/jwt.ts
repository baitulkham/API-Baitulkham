import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { unauthorized } from './errors.js';

export interface TokenPayload {
  sub: string;
  role: string;
  tv: number;
}

function secretKey(): Uint8Array {
  return new TextEncoder().encode(env.jwtSecret);
}

export async function signAccessToken(payload: TokenPayload): Promise<string> {
  return new SignJWT({ role: payload.role, tv: payload.tv })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.jwtTtlSeconds}s`)
    .sign(secretKey());
}

export async function verifyAccessToken(token: string): Promise<TokenPayload> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      algorithms: ['HS256'],
    });
    const sub = payload.sub;
    const role = payload.role;
    const tv = payload.tv;
    if (typeof sub !== 'string' || typeof role !== 'string' || typeof tv !== 'number') {
      throw unauthorized();
    }
    return { sub, role, tv };
  } catch {
    throw unauthorized('Invalid or expired token');
  }
}
