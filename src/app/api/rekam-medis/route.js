// src/app/api/rekam-medis/route.js
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const BUCKET_NAME = 'pemeriksaan-foto';
const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_FILES = 5;
const MAX_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB per file terkompresi

function getSupabaseServerClient(authHeader) {
  const options = {};
  if (authHeader) {
    options.global = {
      headers: { Authorization: authHeader },
    };
  }
  return createClient(supabaseUrl, supabaseKey, options);
}

function parseNullableNumber(val, min, max) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str || str === '-' || str.toLowerCase() === 'null') return null;
  const num = Number(str.replace(',', '.'));
  if (!Number.isFinite(num)) return NaN;
  if (num < min || num > max) return NaN;
  return num;
}

async function insertMedicalRecordSafe(supabase, payload) {
  let currentPayload = { ...payload };

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const { data, error } = await supabase
      .from('medical_records')
      .insert([currentPayload])
      .select()
      .single();

    if (!error) {
      return { data, error: null };
    }

    const missingColMatch = error.message?.match(/Could not find the '([^']+)' column/);
    if (missingColMatch && missingColMatch[1] && missingColMatch[1] in currentPayload) {
      const nextPayload = { ...currentPayload };
      delete nextPayload[missingColMatch[1]];
      currentPayload = nextPayload;
      continue;
    }

    return { data: null, error };
  }

  return { data: null, error: { message: 'Gagal menyesuaikan kolom tabel medical_records.' } };
}

export async function POST(request) {
  const authHeader = request.headers.get('authorization') || '';
  const supabase = getSupabaseServerClient(authHeader);

  let createdRecordId = null;
  const uploadedPaths = [];

  try {
    const formData = await request.formData();

    const patientIdRaw = String(formData.get('patient_id') || '').trim();
    if (!patientIdRaw) {
      return NextResponse.json(
        { error: 'Pasien wajib dipilih terlebih dahulu.' },
        { status: 400 }
      );
    }

    // Validasi Suhu Tubuh (opsional, NULL jika kosong)
    const suhuTubuh = parseNullableNumber(formData.get('suhu_tubuh'), 30, 45);
    if (Number.isNaN(suhuTubuh)) {
      return NextResponse.json(
        { error: 'Nilai suhu tubuh tidak valid (rentang normal 30.0 - 45.0 °C).' },
        { status: 400 }
      );
    }

    const sistolik = parseNullableNumber(formData.get('tekanan_darah_sistolik'), 1, 400);
    const diastolik = parseNullableNumber(formData.get('tekanan_darah_diastolik'), 1, 300);
    const tinggiBadan = parseNullableNumber(formData.get('tinggi_badan'), 1, 300);
    const beratBadan = parseNullableNumber(formData.get('berat_badan'), 1, 500);

    if (
      Number.isNaN(sistolik) ||
      Number.isNaN(diastolik) ||
      Number.isNaN(tinggiBadan) ||
      Number.isNaN(beratBadan)
    ) {
      return NextResponse.json(
        { error: 'Format angka pada Tanda-Tanda Vital tidak valid.' },
        { status: 400 }
      );
    }

    // Validasi file foto yang dikirim
    const rawFiles = formData.getAll('fotos').filter(
      (item) => item && typeof item === 'object' && typeof item.arrayBuffer === 'function' && item.size > 0
    );

    if (rawFiles.length > MAX_FILES) {
      return NextResponse.json(
        { error: `Maksimal ${MAX_FILES} foto yang dapat diunggah per pemeriksaan.` },
        { status: 400 }
      );
    }

    for (const file of rawFiles) {
      const mime = String(file.type || '').toLowerCase();
      if (!ALLOWED_MIME.includes(mime)) {
        return NextResponse.json(
          { error: `Format file "${file.name}" tidak diizinkan. Gunakan JPG, JPEG, PNG, atau WEBP.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_UPLOAD_SIZE_BYTES) {
        return NextResponse.json(
          { error: `Ukuran file "${file.name}" setelah kompresi melebihi batas 2 MB.` },
          { status: 400 }
        );
      }
    }

    const totalBiaya = Number(formData.get('total_biaya') || 0);
    const tglPeriksa = String(formData.get('tgl_periksa') || '').trim() || new Date().toISOString().slice(0, 10);
    const keluhan = String(formData.get('keluhan') || '').trim() || '-';
    const diagnosa = String(formData.get('diagnosa') || '').trim() || '-';
    const catatanRaw = String(formData.get('catatan_dokter') || '').trim();
    const catatanDokter = !catatanRaw || catatanRaw === '-' ? null : catatanRaw;

    const patientIdVal = /^\d+$/.test(patientIdRaw) ? Number(patientIdRaw) : patientIdRaw;

    // 1. Simpan data pemeriksaan ke medical_records
    const { data: insertedRecord, error: insertError } = await insertMedicalRecordSafe(supabase, {
      patient_id: patientIdVal,
      tgl_periksa: tglPeriksa,
      keluhan,
      diagnosa,
      total_biaya: Number.isFinite(totalBiaya) ? totalBiaya : 0,
      tekanan_darah_sistolik: sistolik ? Math.round(sistolik) : null,
      tekanan_darah_diastolik: diastolik ? Math.round(diastolik) : null,
      tinggi_badan: tinggiBadan,
      berat_badan: beratBadan,
      suhu_tubuh: suhuTubuh !== null ? Number(suhuTubuh.toFixed(1)) : null,
      catatan_dokter: catatanDokter,
    });

    if (insertError || !insertedRecord) {
      return NextResponse.json(
        { error: `Gagal menyimpan data pemeriksaan: ${insertError?.message || 'Unknown error'}` },
        { status: 500 }
      );
    }

    createdRecordId = insertedRecord.id;

    // 2. Upload foto ke Supabase Storage dan simpan metadata ke pemeriksaan_foto
    const fotoMetadataRows = [];

    for (let i = 0; i < rawFiles.length; i += 1) {
      const file = rawFiles[i];
      const safeOriginalName = String(file.name || `foto-${i + 1}.webp`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 180);
      const storagePath = `pemeriksaan-${createdRecordId}/${Date.now()}-${i + 1}-${safeOriginalName}`;

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const { error: uploadError } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Gagal mengunggah foto "${file.name}": ${uploadError.message}`);
      }

      uploadedPaths.push(storagePath);

      fotoMetadataRows.push({
        pemeriksaan_id: createdRecordId,
        nama_file: safeOriginalName,
        path_file: storagePath,
        mime_type: file.type,
        ukuran_file: file.size,
      });
    }

    if (fotoMetadataRows.length > 0) {
      const { error: metaError } = await supabase
        .from('pemeriksaan_foto')
        .insert(fotoMetadataRows);

      if (metaError) {
        throw new Error(`Gagal menyimpan metadata foto: ${metaError.message}`);
      }
    }

    return NextResponse.json({
      message: 'Rekam medis dan dokumentasi foto berhasil disimpan.',
      data: insertedRecord,
      fotoCount: fotoMetadataRows.length,
    });
  } catch (err) {
    // Rollback: hapus file di storage & record medical_records jika terjadi kegagalan di tengah proses
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(BUCKET_NAME).remove(uploadedPaths);
    }
    if (createdRecordId !== null) {
      await supabase.from('medical_records').delete().eq('id', createdRecordId);
    }

    return NextResponse.json(
      { error: err?.message || 'Terjadi kesalahan saat menyimpan rekam medis.' },
      { status: 500 }
    );
  }
}