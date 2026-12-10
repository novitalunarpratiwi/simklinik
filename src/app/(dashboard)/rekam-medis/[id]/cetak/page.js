'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import '@/styles/cetak-rm.css';

function formatTanggalLengkap(tgl) {
  if (!tgl) return '-';
  return new Date(tgl).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatRupiah(angka) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(Number(angka || 0));
}

export default function CetakRekamMedisPage() {
  const params = useParams();
  const recordId = params?.id;

  const [record, setRecord] = useState(null);
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function muatDetail() {
      if (!recordId) return;
      setLoading(true);
      setErrorMsg('');

      const { data: recData, error: recError } = await supabase
        .from('medical_records')
        .select('*')
        .eq('id', recordId)
        .maybeSingle();

      if (recError) {
        setErrorMsg(`Gagal memuat data rekam medis: ${recError.message}`);
        setLoading(false);
        return;
      }

      if (!recData) {
        setErrorMsg('Data rekam medis tidak ditemukan.');
        setLoading(false);
        return;
      }

      setRecord(recData);

      if (recData.patient_id) {
        const { data: patData } = await supabase
          .from('patients')
          .select('*')
          .eq('id', recData.patient_id)
          .maybeSingle();
        setPatient(patData || null);
      }

      setLoading(false);
    }

    muatDetail();
  }, [recordId]);

  return (
    <main className="cetak-page">
      <div className="cetak-toolbar no-print">
        <div className="cetak-nav-group">
          <Link href="/rekam-medis" className="cetak-btn-outline">
            <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            <span>Kembali ke Daftar</span>
          </Link>
          {record && (
            <Link
              href={`/rekam-medis/${record.id}/riwayat`}
              className="cetak-btn-outline"
            >
              <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
              <span>Riwayat</span>
            </Link>
          )}
        </div>

        {record && (
          <button
            type="button"
            className="cetak-btn-solid"
            onClick={() => window.print()}
          >
            <i className="fa-solid fa-print" aria-hidden="true"></i>
            <span>Cetak Lembar</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="cetak-alert-error" role="alert">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <section className="cetak-sheet">
          <p className="cetak-muted">Memuat lembar rekam medis...</p>
        </section>
      ) : !record ? (
        <section className="cetak-sheet">
          <p className="cetak-muted">Data tidak tersedia.</p>
        </section>
      ) : (
        <section className="cetak-sheet">
          <header className="cetak-kop">
            <div>
              <h1 className="cetak-klinik-nama">SIMKLINIK</h1>
              <p className="cetak-klinik-sub">Ringkasan Pemeriksaan &amp; Rincian Biaya</p>
            </div>
            <div className="cetak-meta-kanan cetak-mono">
              <div>No. Kunjungan: #{record.id}</div>
              <div>
                Tanggal:{' '}
                {formatTanggalLengkap(
                  record.created_at || record.tgl_periksa || record.tanggal
                )}
              </div>
            </div>
          </header>

          <div className="cetak-pasien-box">
            <div>
              <span className="cetak-label">Nama Pasien</span>
              <strong className="cetak-val">{patient?.nama || '-'}</strong>
            </div>
            <div>
              <span className="cetak-label">No. Rekam Medis</span>
              <strong className="cetak-val cetak-mono">{patient?.no_rm || '-'}</strong>
            </div>
            <div>
              <span className="cetak-label">NIK</span>
              <strong className="cetak-val cetak-mono">{patient?.nik || '-'}</strong>
            </div>
            <div>
              <span className="cetak-label">Jenis Kelamin / Gol. Darah</span>
              <strong className="cetak-val">
                {patient?.jenis_kelamin || patient?.jk || '-'} /{' '}
                {patient?.gol_darah || patient?.golongan_darah || '-'}
              </strong>
            </div>
          </div>

          <div className="cetak-body-section">
            <h2 className="cetak-sec-title">Keluhan Utama</h2>
            <p className="cetak-text">{record.keluhan || '-'}</p>
          </div>

          <div className="cetak-body-section">
            <h2 className="cetak-sec-title">Diagnosa, Tindakan &amp; Resep</h2>
            <p className="cetak-text">{record.diagnosa || '-'}</p>
          </div>

          <div className="cetak-total-box">
            <span>Total Biaya Pemeriksaan</span>
            <strong className="cetak-total-nominal cetak-mono">
              {formatRupiah(record.total_biaya)}
            </strong>
          </div>

          <footer className="cetak-footer">
            <div>
              <p className="cetak-note">
                Dokumen ini dicetak dari sistem informasi klinik.
              </p>
            </div>
            <div className="cetak-ttd">
              <span>Petugas / Pemeriksa</span>
              <div className="cetak-ttd-space"></div>
              <span>( ____________________ )</span>
            </div>
          </footer>
        </section>
      )}
    </main>
  );
}