'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '../../../../styles/detail.css';

function hitungUsia(tglLahir) {
  if (!tglLahir) return '-';
  const lahir = new Date(tglLahir);
  if (Number.isNaN(lahir.getTime())) return '-';
  const hariIni = new Date();
  let usia = hariIni.getFullYear() - lahir.getFullYear();
  const bulanDiff = hariIni.getMonth() - lahir.getMonth();
  if (bulanDiff < 0 || (bulanDiff === 0 && hariIni.getDate() < lahir.getDate())) {
    usia--;
  }
  return `${Math.max(0, usia)} th`;
}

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

export default function DetailPasienPage() {
  const params = useParams();
  const id = params?.id;

  const [pasien, setPasien] = useState(null);
  const [riwayat, setRiwayat] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!id) return;

    let aktif = true;

    async function ambilDetail() {
      setLoading(true);
      setErrorMsg('');

      const { data: dataPasien, error: errPasien } = await supabase
        .from('patients')
        .select('*')
        .eq('id', id)
        .single();

      if (!aktif) return;

      if (errPasien || !dataPasien) {
        setErrorMsg('Data pasien tidak ditemukan.');
        setLoading(false);
        return;
      }

      setPasien(dataPasien);

      const { data: dataRekam, error: errRekam } = await supabase
        .from('medical_records')
        .select(`
          id,
          tgl_periksa,
          keluhan,
          diagnosa,
          catatan_dokter,
          total_biaya,
          medical_record_treatments (
            jumlah,
            harga_saat_itu,
            treatments ( nama_tindakan )
          ),
          medical_record_medicines (
            jumlah,
            harga_saat_itu,
            medicines ( nama_obat, satuan )
          )
        `)
        .eq('patient_id', id)
        .order('tgl_periksa', { ascending: false });

      if (!aktif) return;

      if (!errRekam && Array.isArray(dataRekam)) {
        setRiwayat(dataRekam);
      }

      setLoading(false);
    }

    ambilDetail();

    return () => {
      aktif = false;
    };
  }, [id]);

  if (loading) {
    return (
      <main className="detail-page">
        <div className="detail-card">
          <p className="empty-state">Memuat data pasien...</p>
        </div>
      </main>
    );
  }

  if (errorMsg || !pasien) {
    return (
      <main className="detail-page">
        <div className="detail-top-bar">
          <Link href="/pasien" className="back-link">
            <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            <span>Kembali ke Daftar Pasien</span>
          </Link>
        </div>
        <div className="detail-card">
          <p className="empty-state">{errorMsg || 'Data pasien tidak ditemukan.'}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="detail-page">
      <div className="detail-top-bar">
        <Link href="/pasien" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
          <span>Kembali ke Daftar Pasien</span>
        </Link>

        <Link
          href={`/rekam-medis/baru?patientId=${pasien.id}`}
          className="btn-primary-action"
        >
          <i className="fa-solid fa-stethoscope" aria-hidden="true"></i>
          <span>Tambah Pemeriksaan Baru</span>
        </Link>
      </div>

      <section className="detail-card profil-card">
        <div className="profil-header">
          <div>
            <span className="rm-badge">No. RM: {pasien.no_rm}</span>
            <h1 className="pasien-nama">{pasien.nama}</h1>
          </div>
          <div className="alergi-box">
            <span className="alergi-label">Riwayat Alergi</span>
            <strong className="alergi-value">
              {pasien.alergi ? pasien.alergi : 'Tidak ada catatan alergi'}
            </strong>
          </div>
        </div>

        <div className="biodata-grid">
          <div className="bio-item">
            <span className="bio-label">NIK</span>
            <span className="bio-value">{pasien.nik || '-'}</span>
          </div>
          <div className="bio-item">
            <span className="bio-label">Jenis Kelamin / Usia</span>
            <span className="bio-value">
              {pasien.jenis_kelamin === 'P' ? 'Perempuan (P)' : 'Laki-laki (L)'} &bull;{' '}
              {hitungUsia(pasien.tgl_lahir)}
            </span>
          </div>
          <div className="bio-item">
            <span className="bio-label">Tempat, Tgl. Lahir</span>
            <span className="bio-value">
              {pasien.tempat_lahir ? `${pasien.tempat_lahir}, ` : ''}
              {formatTanggal(pasien.tgl_lahir)}
            </span>
          </div>
          <div className="bio-item">
            <span className="bio-label">Golongan Darah</span>
            <span className="bio-value">{pasien.gol_darah || '-'}</span>
          </div>
          <div className="bio-item">
            <span className="bio-label">No. HP / Kontak</span>
            <span className="bio-value">{pasien.no_hp || '-'}</span>
          </div>
          <div className="bio-item">
            <span className="bio-label">Alamat</span>
            <span className="bio-value">{pasien.alamat || '-'}</span>
          </div>
        </div>
      </section>

      <section className="detail-card riwayat-section">
        <div className="section-head">
          <h2 className="section-title">Riwayat Pemeriksaan Medis</h2>
          <span className="count-pill">{riwayat.length} Kunjungan</span>
        </div>

        {riwayat.length === 0 ? (
          <p className="empty-state">
            Belum ada catatan pemeriksaan medis untuk pasien ini.
          </p>
        ) : (
          <div className="riwayat-list">
            {riwayat.map((item) => (
              <article key={item.id} className="kunjungan-card">
                <div className="kunjungan-top">
                  <div>
                    <span className="tgl-periksa">
                      <i className="fa-regular fa-calendar" aria-hidden="true"></i>{' '}
                      {formatTanggal(item.tgl_periksa)}
                    </span>
                    <h3 className="diagnosa-text">
                      Diagnosa: {item.diagnosa || '-'}
                    </h3>
                  </div>
                  <div className="biaya-box">
                    <span className="biaya-label">Total Biaya</span>
                    <strong className="biaya-nominal">
                      {formatRupiah(item.total_biaya)}
                    </strong>
                  </div>
                </div>

                <p className="keluhan-text">
                  <strong>Keluhan:</strong> {item.keluhan || '-'}
                </p>

                {item.catatan && (
                  <p className="catatan-text">
                    <strong>Catatan:</strong> {item.catatan}
                  </p>
                )}

                <div className="rincian-grid">
                  <div>
                    <h4 className="rincian-title">Tindakan</h4>
                    {item.medical_record_treatments?.length ? (
                      <ul className="rincian-list">
                        {item.medical_record_treatments.map((t, idx) => (
                          <li key={idx}>
                            {t.treatments?.nama_tindakan || 'Tindakan'} &times; {t.jumlah} (
                            {formatRupiah(t.harga_saat_itu)})
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="muted-dash">-</span>
                    )}
                  </div>

                  <div>
                    <h4 className="rincian-title">Resep Obat</h4>
                    {item.medical_record_medicines?.length ? (
                      <ul className="rincian-list">
                        {item.medical_record_medicines.map((m, idx) => (
                          <li key={idx}>
                            {m.medicines?.nama_obat || 'Obat'} &times; {m.jumlah}{' '}
                            {m.medicines?.satuan || ''} ({formatRupiah(m.harga_saat_itu)})
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="muted-dash">-</span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}