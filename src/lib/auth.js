import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '@/lib/session';

export async function getSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token);
  if (!payload || !payload.sub) return null;

  return {
    id: Number(payload.sub),
    username: payload.username,
    nama: payload.nama,
  };
}

export async function requireAdminPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  return user;
}

export async function requireAdminApi() {
  const user = await getSessionUser();
  if (!user) {
    return null;
  }
  return user;
}