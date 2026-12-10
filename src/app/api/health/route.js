import { NextResponse } from 'next/server';
import { query } from '@/lib/db';

export async function GET() {
  try {
    const res = await query(
      'SELECT NOW() AS now, COUNT(*)::int AS total_admins FROM admins'
    );
    return NextResponse.json({
      ok: true,
      dbTime: res.rows[0]?.now,
      totalAdmins: res.rows[0]?.total_admins,
    });
  } catch (err) {
    console.error('DB health error:', err);
    return NextResponse.json(
      {
        ok: false,
        error: err?.message || 'Koneksi Supabase gagal',
        code: err?.code || null,
      },
      { status: 500 }
    );
  }
}