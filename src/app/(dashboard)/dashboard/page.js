'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '@/styles/dashboard.css';

function formatTanggal(tgl) {
  if (!tgl) return '-';
  return new Date(tgl).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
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

function getKeyTanggalLokal(tgl) {
  if (!tgl) return '';
  const str = String(tgl).trim();

  // Jika format tanggal murni YYYY-MM-DD (mis. tgl_periksa), pakai langsung tanpa geser zona waktu
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // Jika timestamp lengkap (created_at UTC), konversi ke tanggal lokal browser (WIB)
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str.slice(0, 10);

  const tahun = d.getFullYear();
  const bulan = String(d.getMonth() + 1).padStart(2, '0');
  const hari = String(d.getDate()).padStart(2, '0');
  return `${tahun}-${bulan}-${hari}`;
}

export default function DashboardPage() {
  const [totalPasien, setTotalPasien] = useState(0);
  const [totalKunjungan, setTotalKunjungan] = useState(0);
  const [totalPendapatan, setTotalPendapatan] = useState(0);
  const [kunjunganHariIni, setKunjunganHariIni] = useState(0);
  const [recentRecords, setRecentRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  async function muatRingkasan() {
    setLoading(true);
    setErrorMsg('');

    const [resPatients, resRecords] = await Promise.all([
      supabase.from('patients').select('id, nama, no_rm'),
      supabase
        .from('medical_records')
        .select('*')
        .order('id', { ascending: false }),
    ]);

    if (resPatients.error || resRecords.error) {
      setErrorMsg(
        `Gagal memuat data dashboard: ${
          resPatients.error?.message || resRecords.error?.message
        }`
      );
      setLoading(false);
      return;
    }

    const daftarPasien = Array.isArray(resPatients.data) ? resPatients.data : [];
    const daftarRm = Array.isArray(resRecords.data) ? resRecords.data : [];

    const mapPasien = new Map(
      daftarPasien.map((p) => [String(p.id), p])
    );

    const hariIniStr = getKeyTanggalLokal(new Date());
    let hitungHariIni = 0;
    let akumulasiBiaya = 0;

    for (const rm of daftarRm) {
      akumulasiBiaya += Number(rm.total_biaya || 0);
      const rawTgl = rm.created_at || rm.tgl_periksa || rm.tanggal;
      if (getKeyTanggalLokal(rawTgl) === hariIniStr) {
        hitungHariIni += 1;
      }
    }

    const terbaru = daftarRm.slice(0, 5).map((rm) => {
      const p = mapPasien.get(String(rm.patient_id));
      return {
        ...rm,
        nama_pasien: p?.nama || '-',
        no_rm: p?.no_rm || '-',
      };
    });

    setTotalPasien(daftarPasien.length);
    setTotalKunjungan(daftarRm.length);
    setTotalPendapatan(akumulasiBiaya);
    setKunjunganHariIni(hitungHariIni);
    setRecentRecords(terbaru);
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muatRingkasan();
  }, []);

  return (
    <main className="dash-page">
      <header className="dash-header">
        <div>
          <h1 className="dash-title">Dashboard SIMKLINIK</h1>
          <p className="dash-subtitle">
            Ringkasan aktivitas pelayanan pasien, rekam medis, dan pendapatan klinik
          </p>
        </div>

        <div className="dash-actions">
          <button
            type="button"
            className="dash-btn-outline"
            onClick={muatRingkasan}
            disabled={loading}
          >
            <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
            <span>Muat Ulang</span>
          </button>
          <Link href="/pasien/baru" className="dash-btn-outline">
            <i className="fa-solid fa-user-plus" aria-hidden="true"></i>
            <span>Pasien Baru</span>
          </Link>
          <Link href="/rekam-medis/baru" className="dash-btn-solid">
            <i className="fa-solid fa-stethoscope" aria-hidden="true"></i>
            <span>Pemeriksaan Baru</span>
          </Link>
        </div>
      </header>

      {errorMsg && (
        <div className="dash-alert-error" role="alert">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{errorMsg}</span>
        </div>
      )}

      <section className="dash-stats-grid" aria-label="Ringkasan Statistik">
        <article className="dash-stat-card">
          <div className="dash-stat-icon">
            <i className="fa-solid fa-users" aria-hidden="true"></i>
          </div>
          <div>
            <span className="dash-stat-label">Total Pasien Terdaftar</span>
            <strong className="dash-stat-value">
              {loading ? '...' : totalPasien}
            </strong>
          </div>
        </article>

        <article className="dash-stat-card">
          <div className="dash-stat-icon">
            <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>
          </div>
          <div>
            <span className="dash-stat-label">Kunjungan Hari Ini</span>
            <strong className="dash-stat-value">
              {loading ? '...' : kunjunganHariIni}
            </strong>
          </div>
        </article>

        <article className="dash-stat-card">
          <div className="dash-stat-icon">
            <i className="fa-solid fa-file-medical" aria-hidden="true"></i>
          </div>
          <div>
            <span className="dash-stat-label">Total Rekam Medis</span>
            <strong className="dash-stat-value">
              {loading ? '...' : totalKunjungan}
            </strong>
          </div>
        </article>

        <article className="dash-stat-card">
          <div className="dash-stat-icon">
            <i className="fa-solid fa-wallet" aria-hidden="true"></i>
          </div>
          <div>
            <span className="dash-stat-label">Total Pendapatan</span>
            <strong className="dash-stat-value dash-mono">
              {loading ? '...' : formatRupiah(totalPendapatan)}
            </strong>
          </div>
        </article>
      </section>

      <section className="dash-card">
        <div className="dash-card-head">
          <div>
            <h2 className="dash-card-title">Pemeriksaan Terbaru</h2>
            <p className="dash-card-sub">5 kunjungan terakhir yang tercatat di sistem</p>
          </div>
          <Link href="/rekam-medis" className="dash-link-all">
            <span>Lihat Semua Rekam Medis</span>
            <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
          </Link>
        </div>

        <div className="dash-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>TANGGAL</th>
                <th>NO. RM</th>
                <th>NAMA PASIEN</th>
                <th>DIAGNOSA</th>
                <th>TOTAL BIAYA</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="dash-table-info">
                    Memuat data pemeriksaan...
                  </td>
                </tr>
              ) : recentRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dash-table-info">
                    Belum ada data rekam medis.
                  </td>
                </tr>
              ) : (
                recentRecords.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {formatTanggal(
                        item.created_at || item.tgl_periksa || item.tanggal
                      )}
                    </td>
                    <td className="dash-mono">{item.no_rm}</td>
                    <td className="dash-name">{item.nama_pasien}</td>
                    <td className="dash-diagnosa">{item.diagnosa || '-'}</td>
                    <td className="dash-mono">{formatRupiah(item.total_biaya)}</td>
                    <td className="dash-aksi-cell">
                      <Link
                        href={`/rekam-medis/${item.id}/riwayat`}
                        className="dash-aksi-link"
                      >
                        <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
                        <span>Riwayat</span>
                      </Link>
                      <Link
                        href={`/rekam-medis/${item.id}/cetak`}
                        className="dash-aksi-link"
                      >
                        <i className="fa-solid fa-print" aria-hidden="true"></i>
                        <span>Cetak</span>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}