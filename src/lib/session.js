import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE_NAME = 'simklinik_session';

const DEFAULT_DEV_SECRET = 'simklinik-dev-secret-change-in-production';

function getSecretKey() {
  const secret = process.env.SESSION_SECRET || DEFAULT_DEV_SECRET;
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(payload) {
  return await new SignJWT({
    sub: String(payload.id),
    username: payload.username,
    nama: payload.nama,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getSecretKey());
}

export async function verifySessionToken(token) {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      algorithms: ['HS256'],
    });
    return payload;
  } catch {
    return null;
  }
}