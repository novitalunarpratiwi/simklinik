// src/app/api/rekam-medis/foto/[fotoId]/route.js
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const BUCKET_NAME = 'pemeriksaan-foto';

export async function DELETE(request, { params }) {
  try {
    const resolvedParams = await params;
    const fotoId = resolvedParams?.fotoId;

    if (!fotoId) {
      return NextResponse.json({ error: 'ID foto tidak valid.' }, { status: 400 });
    }

    const authHeader = request.headers.get('authorization') || '';
    const supabase = createClient(
      supabaseUrl,
      supabaseKey,
      authHeader ? { global: { headers: { Authorization: authHeader } } } : {}
    );

    // 1. Ambil metadata foto terlebih dahulu untuk mengetahui path_file di Storage
    const { data: fotoData, error: findError } = await supabase
      .from('pemeriksaan_foto')
      .select('id, path_file')
      .eq('id', fotoId)
      .single();

    if (findError || !fotoData) {
      return NextResponse.json(
        { error: 'Data foto tidak ditemukan.' },
        { status: 404 }
      );
    }

    // 2. Hapus file fisik dari Supabase Storage
    if (fotoData.path_file) {
      const { error: storageError } = await supabase.storage
        .from(BUCKET_NAME)
        .remove([fotoData.path_file]);

      if (storageError) {
        return NextResponse.json(
          { error: `Gagal menghapus file dari storage: ${storageError.message}` },
          { status: 500 }
        );
      }
    }

    // 3. Hapus metadata dari tabel pemeriksaan_foto
    const { error: dbError } = await supabase
      .from('pemeriksaan_foto')
      .delete()
      .eq('id', fotoId);

    if (dbError) {
      return NextResponse.json(
        { error: `Gagal menghapus data foto dari database: ${dbError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ message: 'Foto pemeriksaan berhasil dihapus.' });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Gagal menghapus foto pemeriksaan.' },
      { status: 500 }
    );
  }
}