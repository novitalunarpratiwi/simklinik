import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(request) {
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        {
          message:
            'Konfigurasi NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terbaca. Restart server Next.js setelah mengubah .env.local.',
        },
        { status: 500 }
      );
    }

    const body = await request.json();

    const no_rm = String(body.no_rm || '').trim().toUpperCase();
    const nama = String(body.nama || '').trim();
    const nik = body.nik ? String(body.nik).trim() : null;

    if (!no_rm || !nama) {
      return NextResponse.json(
        { message: 'No. Rekam Medis dan Nama Lengkap wajib diisi.' },
        { status: 400 }
      );
    }

    if (nik && nik.length !== 16) {
      return NextResponse.json(
        { message: 'NIK harus terdiri dari 16 digit angka.' },
        { status: 400 }
      );
    }

    const payload = {
      no_rm,
      nik,
      nama,
      tempat_lahir: body.tempat_lahir ? String(body.tempat_lahir).trim() : null,
      tgl_lahir: body.tgl_lahir || null,
      jenis_kelamin: body.jenis_kelamin === 'P' ? 'P' : 'L',
      alamat: body.alamat ? String(body.alamat).trim() : null,
      no_hp: body.no_hp ? String(body.no_hp).trim() : null,
      gol_darah: body.gol_darah || '-',
      alergi: body.alergi ? String(body.alergi).trim() : null,
    };

    const { data, error } = await supabaseAdmin
      .from('patients')
      .insert([payload])
      .select('id')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { message: 'Nomor Rekam Medis sudah terdaftar. Silakan buat nomor baru.' },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { message: `Gagal menyimpan data pasien: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ id: data.id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { message: err?.message || 'Terjadi kesalahan pada server saat menyimpan data pasien.' },
      { status: 500 }
    );
  }
}