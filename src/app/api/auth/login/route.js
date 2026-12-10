import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
} from '@/lib/session';

export async function POST(request) {
  try {
    const body = await request.json();
    const username = String(body?.username || '').trim();
    const password = String(body?.password || '');

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Username dan password wajib diisi.' },
        { status: 400 }
      );
    }

    const result = await query(
      `SELECT id, username, password_hash, nama
       FROM admins
       WHERE username = $1
       LIMIT 1`,
      [username]
    );

    const admin = result.rows[0];
    if (!admin) {
      return NextResponse.json(
        { error: 'Username atau password salah.' },
        { status: 401 }
      );
    }

    const isValid = await verifyPassword(password, admin.password_hash);
    if (!isValid) {
      return NextResponse.json(
        { error: 'Username atau password salah.' },
        { status: 401 }
      );
    }

    const token = await createSessionToken({
      id: admin.id,
      username: admin.username,
      nama: admin.nama,
    });

    const response = NextResponse.json({
      message: 'Login berhasil.',
      user: {
        id: admin.id,
        username: admin.username,
        nama: admin.nama,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json(
      { error: 'Gagal terhubung ke database atau memverifikasi akun.' },
      { status: 500 }
    );
  }
}