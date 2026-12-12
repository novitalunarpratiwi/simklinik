'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '@/styles/laporan.css';

function formatTanggal(tgl) {
  if (!tgl) return '-';
  const d = new Date(tgl);
  if (Number.isNaN(d.getTime())) return String(tgl);
  return d.toLocaleDateString('id-ID', {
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

function parseAngkaRupiah(str) {
  const digits = String(str || '').replace(/[^\d]/g, '');
  return Number(digits || 0);
}

function parseListItem(partText) {
  const clean = String(partText || '').trim();

  // Format lengkap: Nama (10x @ Rp 5.000 = Rp 50.000) atau (10x @ Rp0 = Rp42.000)
  const fullMatch = clean.match(
    /^(.*?)\s*\((\d+)x\s*@\s*(Rp\s*[\d.,]+)\s*=\s*(Rp\s*[\d.,]+)\)\s*$/i
  );
  if (fullMatch) {
    const jumlah = Math.max(1, Number(fullMatch[2]) || 1);
    const harga = parseAngkaRupiah(fullMatch[3]);
    const subtotal = parseAngkaRupiah(fullMatch[4]);
    return {
      nama: fullMatch[1].trim(),
      jumlah,
      harga,
      subtotal,
    };
  }

  // Format manual tanpa harga satuan: Nama (10x = Rp 42.000)
  const manualMatch = clean.match(
    /^(.*?)\s*\((\d+)x\s*=\s*(Rp\s*[\d.,]+)\)\s*$/i
  );
  if (manualMatch) {
    const jumlah = Math.max(1, Number(manualMatch[2]) || 1);
    const subtotal = parseAngkaRupiah(manualMatch[3]);
    return {
      nama: manualMatch[1].trim(),
      jumlah,
      harga: 0,
      subtotal,
    };
  }

  // Format lama: Nama (1x @ Rp 50.000)
  const unitMatch = clean.match(
    /^(.*?)\s*\((\d+)x\s*@\s*(Rp\s*[\d.,]+)\)\s*$/i
  );
  if (unitMatch) {
    const jumlah = Math.max(1, Number(unitMatch[2]) || 1);
    const harga = parseAngkaRupiah(unitMatch[3]);
    return {
      nama: unitMatch[1].trim(),
      jumlah,
      harga,
      subtotal: jumlah * harga,
    };
  }

  return {
    nama: clean,
    jumlah: 1,
    harga: 0,
    subtotal: 0,
  };
}

function splitTopLevelPipe(str) {
  const parts = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (ch === '|' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

function splitTopLevelComma(str) {
  const parts = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

function ekstrakRincianRekamMedis(record) {
  const teks = String(record?.diagnosa || '').trim();
  const firstOpen = teks.indexOf('(');
  const lastClose = teks.lastIndexOf(')');

  let diagnosaInti = teks || '-';
  const treatments = [];
  const medicines = [];

  if (firstOpen !== -1 && lastClose > firstOpen) {
    const isiDalam = teks.slice(firstOpen + 1, lastClose).trim();
    const isStructuredMeta =
      /(?:^|\|\s*)(?:catatan|ttv\s*&\s*antropometri|tindakan|resep\s*obat|diagnosa\s*tambahan)\s*:/i.test(
        isiDalam
      );

    if (isStructuredMeta) {
      diagnosaInti = teks.slice(0, firstOpen).trim() || '-';
      const segmenList = splitTopLevelPipe(isiDalam);

      for (const segmen of segmenList) {
        if (/^tindakan\s*:/i.test(segmen)) {
          const isiTindakan = segmen.replace(/^tindakan\s*:/i, '').trim();
          if (isiTindakan) {
            splitTopLevelComma(isiTindakan).forEach((item) => {
              const parsed = parseListItem(item);
              if (parsed.nama) {
                treatments.push(parsed);
              }
            });
          }
        } else if (/^resep\s*obat\s*:/i.test(segmen)) {
          const isiObat = segmen.replace(/^resep\s*obat\s*:/i, '').trim();
          if (isiObat) {
            splitTopLevelComma(isiObat).forEach((item) => {
              const parsed = parseListItem(item);
              if (parsed.nama) {
                medicines.push(parsed);
              }
            });
          }
        }
      }
    }
  }

  const totalTindakan = treatments.reduce((s, t) => s + Number(t.subtotal || 0), 0);
  const totalObat = medicines.reduce((s, m) => s + Number(m.subtotal || 0), 0);
  const totalBiaya = Number(record?.total_biaya || 0);
  const biayaLain =
    treatments.length === 0 && medicines.length === 0
      ? totalBiaya
      : Math.max(0, totalBiaya - totalTindakan - totalObat);

  return {
    diagnosaInti,
    treatments,
    medicines,
    totalTindakan,
    totalObat,
    biayaLain,
    totalBiaya,
  };
}

function ambilKeyTanggal(item) {
  const raw = item?.created_at || item?.tgl_periksa || item?.tanggal || '';
  if (!raw) return '';
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str.slice(0, 10);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function LaporanPage() {
  const [records, setRecords] = useState([]);
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [tglDari, setTglDari] = useState('');
  const [tglSampai, setTglSampai] = useState('');
  const [activeTab, setActiveTab] = useState('keuangan');

  async function muatDataLaporan() {
    setLoading(true);
    setErrorMsg('');

    const [resRecords, resPatients] = await Promise.all([
      supabase
        .from('medical_records')
        .select('*')
        .order('id', { ascending: false }),
      supabase
        .from('patients')
        .select('*')
        .order('nama', { ascending: true }),
    ]);

    if (resRecords.error) {
      setErrorMsg(`Gagal memuat data rekam medis: ${resRecords.error.message}`);
      setRecords([]);
      setPatients([]);
      setLoading(false);
      return;
    }

    if (resPatients.error) {
      setErrorMsg(`Gagal memuat data pasien: ${resPatients.error.message}`);
    }

    setRecords(Array.isArray(resRecords.data) ? resRecords.data : []);
    setPatients(Array.isArray(resPatients.data) ? resPatients.data : []);
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muatDataLaporan();
  }, []);

  function resetFilter() {
    setTglDari('');
    setTglSampai('');
  }

  const mapPasien = useMemo(() => {
    const map = new Map();
    patients.forEach((p) => {
      map.set(String(p.id), p);
    });
    return map;
  }, [patients]);

  const recordsTersaring = useMemo(() => {
    return records
      .filter((r) => {
        if (!tglDari && !tglSampai) return true;
        const keyTgl = ambilKeyTanggal(r);
        if (!keyTgl) return false;
        if (tglDari && keyTgl < tglDari) return false;
        if (tglSampai && keyTgl > tglSampai) return false;
        return true;
      })
      .map((r) => {
        const pasien = mapPasien.get(String(r.patient_id)) || null;
        const rincian = ekstrakRincianRekamMedis(r);
        return {
          ...r,
          tglKey: ambilKeyTanggal(r),
          patient: pasien,
          rincian,
        };
      });
  }, [records, tglDari, tglSampai, mapPasien]);

  const ringkasan = useMemo(() => {
    const pasienUnikSet = new Set();
    let totalPendapatan = 0;
    let totalTindakan = 0;
    let totalObatRupiah = 0;
    let totalBiayaLain = 0;
    let totalQtyObat = 0;

    const mapObat = new Map();
    const kunjunganPerPasien = new Map();

    recordsTersaring.forEach((r) => {
      const pid = r.patient_id ? String(r.patient_id) : '';
      if (pid) {
        pasienUnikSet.add(pid);
        kunjunganPerPasien.set(pid, (kunjunganPerPasien.get(pid) || 0) + 1);
      }

      totalPendapatan += Number(r.rincian.totalBiaya || 0);
      totalTindakan += Number(r.rincian.totalTindakan || 0);
      totalObatRupiah += Number(r.rincian.totalObat || 0);
      totalBiayaLain += Number(r.rincian.biayaLain || 0);

      r.rincian.medicines.forEach((m) => {
        totalQtyObat += Number(m.jumlah || 0);
        const key = m.nama.trim().toLowerCase();
        const existing = mapObat.get(key) || {
          nama: m.nama.trim(),
          jumlah: 0,
          frekuensi: 0,
          subtotal: 0,
          hargaTerakhir: Number(m.harga || 0),
        };
        existing.jumlah += Number(m.jumlah || 0);
        existing.frekuensi += 1;
        existing.subtotal += Number(m.subtotal || 0);
        if (Number(m.harga || 0) > 0) {
          existing.hargaTerakhir = Number(m.harga || 0);
        }
        mapObat.set(key, existing);
      });
    });

    const daftarObat = Array.from(mapObat.values()).sort(
      (a, b) => b.subtotal - a.subtotal || b.jumlah - a.jumlah
    );

    const daftarPasienLaporan = patients.map((p) => {
      const jmlKunjungan = kunjunganPerPasien.get(String(p.id)) || 0;
      return {
        ...p,
        jumlahKunjungan: jmlKunjungan,
      };
    });

    const pasienTerlayaniPeriode = daftarPasienLaporan.filter(
      (p) => p.jumlahKunjungan > 0
    );

    return {
      jumlahKunjungan: recordsTersaring.length,
      jumlahPasienUnik: pasienUnikSet.size,
      totalPasienTerdaftar: patients.length,
      totalPendapatan,
      totalTindakan,
      totalObatRupiah,
      totalBiayaLain,
      totalQtyObat,
      jenisObatUnik: daftarObat.length,
      daftarObat,
      daftarPasienLaporan,
      pasienTerlayaniPeriode,
    };
  }, [recordsTersaring, patients]);

  const labelPeriode = useMemo(() => {
    if (tglDari && tglSampai) {
      return `${formatTanggal(tglDari)} s/d ${formatTanggal(tglSampai)}`;
    }
    if (tglDari) {
      return `Mulai ${formatTanggal(tglDari)}`;
    }
    if (tglSampai) {
      return `Sampai ${formatTanggal(tglSampai)}`;
    }
    return 'Semua Tanggal';
  }, [tglDari, tglSampai]);

  function handleCetakPdf() {
    window.print();
  }

  function handleExportExcel() {
    const lines = [];

    lines.push(['LAPORAN SIMKLINIK'].map(escapeCsvCell).join(','));
    lines.push(['Periode', labelPeriode].map(escapeCsvCell).join(','));
    lines.push([]);

    lines.push(['RINGKASAN UTAMA'].map(escapeCsvCell).join(','));
    lines.push(['Jumlah Kunjungan / Pemeriksaan', ringkasan.jumlahKunjungan].map(escapeCsvCell).join(','));
    lines.push(['Jumlah Pasien Unik Terlayani', ringkasan.jumlahPasienUnik].map(escapeCsvCell).join(','));
    lines.push(['Total Pasien Terdaftar', ringkasan.totalPasienTerdaftar].map(escapeCsvCell).join(','));
    lines.push(['Total Pendapatan (Rp)', ringkasan.totalPendapatan].map(escapeCsvCell).join(','));
    lines.push(['Subtotal Tindakan (Rp)', ringkasan.totalTindakan].map(escapeCsvCell).join(','));
    lines.push(['Subtotal Resep Obat (Rp)', ringkasan.totalObatRupiah].map(escapeCsvCell).join(','));
    lines.push(['Biaya Lain / Admin (Rp)', ringkasan.totalBiayaLain].map(escapeCsvCell).join(','));
    lines.push(['Total Unit Obat Keluar', ringkasan.totalQtyObat].map(escapeCsvCell).join(','));
    lines.push(['Jenis Obat Unik', ringkasan.jenisObatUnik].map(escapeCsvCell).join(','));
    lines.push([]);

    lines.push(['LAPORAN KEUANGAN & KUNJUNGAN'].map(escapeCsvCell).join(','));
    lines.push(
      [
        'Tanggal',
        'No. RM',
        'Nama Pasien',
        'Diagnosa',
        'Tindakan',
        'Resep Obat',
        'Subtotal Tindakan (Rp)',
        'Subtotal Obat (Rp)',
        'Total Biaya (Rp)',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    recordsTersaring.forEach((r) => {
      const tindakanText = r.rincian.treatments
        .map((t) => `${t.nama} (${t.jumlah}x)`)
        .join('; ');
      const obatText = r.rincian.medicines
        .map((m) => `${m.nama} (${m.jumlah}x)`)
        .join('; ');

      lines.push(
        [
          r.tglKey || formatTanggal(r.created_at || r.tgl_periksa),
          r.patient?.no_rm || '-',
          r.patient?.nama || '-',
          r.rincian.diagnosaInti || '-',
          tindakanText || '-',
          obatText || '-',
          r.rincian.totalTindakan,
          r.rincian.totalObat,
          r.rincian.totalBiaya,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    });

    lines.push([]);
    lines.push(['LAPORAN PEMAKAIAN OBAT'].map(escapeCsvCell).join(','));
    lines.push(
      [
        'Nama Obat',
        'Total Unit Keluar',
        'Frekuensi Resep',
        'Harga Satuan Acuan (Rp)',
        'Total Nilai Obat (Rp)',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    ringkasan.daftarObat.forEach((o) => {
      lines.push(
        [o.nama, o.jumlah, o.frekuensi, o.hargaTerakhir, o.subtotal]
          .map(escapeCsvCell)
          .join(',')
      );
    });

    lines.push([]);
    lines.push(['LAPORAN DATA PASIEN'].map(escapeCsvCell).join(','));
    lines.push(
      [
        'No. RM',
        'Nama Pasien',
        'NIK',
        'No. HP / Telepon',
        'Jumlah Kunjungan (Periode)',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    ringkasan.daftarPasienLaporan.forEach((p) => {
      lines.push(
        [
          p.no_rm || '-',
          p.nama || '-',
          p.nik || '-',
          p.no_hp || p.telepon || p.hp || '-',
          p.jumlahKunjungan,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    });

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix =
      tglDari || tglSampai
        ? `${tglDari || 'awal'}_sd_${tglSampai || 'akhir'}`
        : 'semua-tanggal';

    link.href = url;
    link.setAttribute('download', `laporan-simklinik-${suffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <main className="lap-page">
      <header className="lap-header">
        <div>
          <span className="lap-kicker">SIMKLINIK • REKAPITULASI &amp; ANALITIK</span>
          <h1 className="lap-title">Laporan Klinik</h1>
          <p className="lap-subtitle">
            Ringkasan jumlah pasien, keuangan klinik, dan pemakaian obat • Periode:{' '}
            <strong>{labelPeriode}</strong>
          </p>
        </div>

        <div className="lap-actions no-print">
          <button
            type="button"
            className="lap-btn lap-btn-outline"
            onClick={muatDataLaporan}
            disabled={loading}
          >
            <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            className="lap-btn lap-btn-excel"
            onClick={handleExportExcel}
            disabled={loading}
          >
            <i className="fa-solid fa-file-excel" aria-hidden="true"></i>
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            className="lap-btn lap-btn-primary"
            onClick={handleCetakPdf}
            disabled={loading}
          >
            <i className="fa-solid fa-file-pdf" aria-hidden="true"></i>
            <span>Cetak / PDF</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="lap-alert-error no-print" role="alert">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Rentang Tanggal */}
      <section className="lap-filter-card no-print" aria-label="Filter tanggal laporan">
        <div className="lap-filter-row">
          <div className="lap-filter-group">
            <label htmlFor="lap-tgl-dari" className="lap-filter-label">
              Dari Tanggal
            </label>
            <input
              id="lap-tgl-dari"
              type="date"
              className="lap-date-input"
              value={tglDari}
              onChange={(e) => setTglDari(e.target.value)}
            />
          </div>

          <div className="lap-filter-group">
            <label htmlFor="lap-tgl-sampai" className="lap-filter-label">
              Sampai Tanggal
            </label>
            <input
              id="lap-tgl-sampai"
              type="date"
              className="lap-date-input"
              value={tglSampai}
              onChange={(e) => setTglSampai(e.target.value)}
            />
          </div>

          {(tglDari || tglSampai) && (
            <button
              type="button"
              className="lap-btn lap-btn-outline lap-btn-sm"
              onClick={resetFilter}
            >
              <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
              <span>Reset Tanggal</span>
            </button>
          )}
        </div>
      </section>

      {/* Kartu Ringkasan Utama (Pasien, Keuangan, Obat) */}
      <section className="lap-kpi-grid" aria-label="Ringkasan laporan">
        <article className="lap-kpi-card">
          <div className="lap-kpi-top">
            <span className="lap-kpi-label">Jumlah Pasien Terlayani</span>
            <span className="lap-kpi-icon lap-icon-teal">
              <i className="fa-solid fa-users" aria-hidden="true"></i>
            </span>
          </div>
          <div className="lap-kpi-value">{ringkasan.jumlahPasienUnik} Pasien</div>
          <p className="lap-kpi-meta">
            {ringkasan.jumlahKunjungan} kunjungan • {ringkasan.totalPasienTerdaftar} total pasien terdaftar
          </p>
        </article>

        <article className="lap-kpi-card">
          <div className="lap-kpi-top">
            <span className="lap-kpi-label">Total Keuangan / Pendapatan</span>
            <span className="lap-kpi-icon lap-icon-green">
              <i className="fa-solid fa-wallet" aria-hidden="true"></i>
            </span>
          </div>
          <div className="lap-kpi-value">{formatRupiah(ringkasan.totalPendapatan)}</div>
          <p className="lap-kpi-meta">
            Tindakan: {formatRupiah(ringkasan.totalTindakan)} • Obat: {formatRupiah(ringkasan.totalObatRupiah)}
          </p>
        </article>

        <article className="lap-kpi-card">
          <div className="lap-kpi-top">
            <span className="lap-kpi-label">Pemakaian Obat</span>
            <span className="lap-kpi-icon lap-icon-amber">
              <i className="fa-solid fa-pills" aria-hidden="true"></i>
            </span>
          </div>
          <div className="lap-kpi-value">{ringkasan.totalQtyObat} Unit</div>
          <p className="lap-kpi-meta">
            {ringkasan.jenisObatUnik} jenis obat • Nilai {formatRupiah(ringkasan.totalObatRupiah)}
          </p>
        </article>

        <article className="lap-kpi-card">
          <div className="lap-kpi-top">
            <span className="lap-kpi-label">Rincian Pendapatan Tindakan</span>
            <span className="lap-kpi-icon lap-icon-slate">
              <i className="fa-solid fa-stethoscope" aria-hidden="true"></i>
            </span>
          </div>
          <div className="lap-kpi-value">{formatRupiah(ringkasan.totalTindakan)}</div>
          <p className="lap-kpi-meta">
            Biaya lain/admin: {formatRupiah(ringkasan.totalBiayaLain)}
          </p>
        </article>
      </section>

      {/* Navigasi Tab di Layar (Saat cetak PDF semua bagian tampil rapi) */}
      <div className="lap-tabs no-print" role="tablist" aria-label="Kategori laporan">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'keuangan'}
          className={`lap-tab-btn ${activeTab === 'keuangan' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('keuangan')}
        >
          <i className="fa-solid fa-receipt" aria-hidden="true"></i>
          <span>Keuangan &amp; Kunjungan ({recordsTersaring.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'obat'}
          className={`lap-tab-btn ${activeTab === 'obat' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('obat')}
        >
          <i className="fa-solid fa-capsules" aria-hidden="true"></i>
          <span>Laporan Obat ({ringkasan.daftarObat.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pasien'}
          className={`lap-tab-btn ${activeTab === 'pasien' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('pasien')}
        >
          <i className="fa-solid fa-user-injured" aria-hidden="true"></i>
          <span>Laporan Pasien ({ringkasan.daftarPasienLaporan.length})</span>
        </button>
      </div>

      {/* Bagian 1: Laporan Keuangan & Kunjungan */}
      <section
        className={`lap-section-card ${activeTab !== 'keuangan' ? 'lap-hidden-screen' : ''}`}
      >
        <div className="lap-section-head">
          <div>
            <h2 className="lap-section-title">Laporan Keuangan &amp; Kunjungan</h2>
            <p className="lap-section-desc">
              Rincian pemasukan tindakan medis, resep obat, dan total tagihan per kunjungan
            </p>
          </div>
          <span className="lap-badge">Periode: {labelPeriode}</span>
        </div>

        <div className="lap-table-wrap">
          <table className="lap-table">
            <thead>
              <tr>
                <th>TANGGAL</th>
                <th>NO. RM</th>
                <th>NAMA PASIEN</th>
                <th>DIAGNOSA</th>
                <th className="text-right">TINDAKAN</th>
                <th className="text-right">OBAT</th>
                <th className="text-right">TOTAL BIAYA</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="lap-table-empty">
                    Memuat laporan keuangan...
                  </td>
                </tr>
              ) : recordsTersaring.length === 0 ? (
                <tr>
                  <td colSpan={7} className="lap-table-empty">
                    Tidak ada data kunjungan pada periode yang dipilih.
                  </td>
                </tr>
              ) : (
                recordsTersaring.map((r) => (
                  <tr key={r.id}>
                    <td className="lap-mono">
                      {formatTanggal(r.created_at || r.tgl_periksa || r.tanggal)}
                    </td>
                    <td className="lap-mono">{r.patient?.no_rm || '-'}</td>
                    <td className="lap-strong">{r.patient?.nama || '-'}</td>
                    <td>{r.rincian.diagnosaInti}</td>
                    <td className="lap-mono text-right">
                      {formatRupiah(r.rincian.totalTindakan)}
                    </td>
                    <td className="lap-mono text-right">
                      {formatRupiah(r.rincian.totalObat)}
                    </td>
                    <td className="lap-mono text-right lap-strong">
                      {formatRupiah(r.rincian.totalBiaya)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {!loading && recordsTersaring.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4} className="text-right lap-strong">
                    TOTAL PERIODE
                  </td>
                  <td className="lap-mono text-right lap-strong">
                    {formatRupiah(ringkasan.totalTindakan)}
                  </td>
                  <td className="lap-mono text-right lap-strong">
                    {formatRupiah(ringkasan.totalObatRupiah)}
                  </td>
                  <td className="lap-mono text-right lap-strong">
                    {formatRupiah(ringkasan.totalPendapatan)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Bagian 2: Laporan Pemakaian Obat */}
      <section
        className={`lap-section-card ${activeTab !== 'obat' ? 'lap-hidden-screen' : ''}`}
      >
        <div className="lap-section-head">
          <div>
            <h2 className="lap-section-title">Laporan Pemakaian Obat</h2>
            <p className="lap-section-desc">
              Akumulasi jumlah unit keluar, frekuensi resep, dan nilai obat berdasarkan resep kunjungan
            </p>
          </div>
          <span className="lap-badge">{ringkasan.totalQtyObat} Total Unit</span>
        </div>

        <div className="lap-table-wrap">
          <table className="lap-table">
            <thead>
              <tr>
                <th>NO</th>
                <th>NAMA OBAT / ATURAN PAKAI</th>
                <th className="text-right">UNIT KELUAR</th>
                <th className="text-right">FREKUENSI RESEP</th>
                <th className="text-right">HARGA SATUAN</th>
                <th className="text-right">TOTAL NILAI OBAT</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="lap-table-empty">
                    Memuat laporan pemakaian obat...
                  </td>
                </tr>
              ) : ringkasan.daftarObat.length === 0 ? (
                <tr>
                  <td colSpan={6} className="lap-table-empty">
                    Belum ada pemakaian obat pada periode yang dipilih.
                  </td>
                </tr>
              ) : (
                ringkasan.daftarObat.map((obat, idx) => (
                  <tr key={`${obat.nama}-${idx}`}>
                    <td className="lap-mono">{idx + 1}</td>
                    <td className="lap-strong">{obat.nama}</td>
                    <td className="lap-mono text-right">{obat.jumlah}</td>
                    <td className="lap-mono text-right">{obat.frekuensi}x</td>
                    <td className="lap-mono text-right">
                      {formatRupiah(obat.hargaTerakhir)}
                    </td>
                    <td className="lap-mono text-right lap-strong">
                      {formatRupiah(obat.subtotal)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {!loading && ringkasan.daftarObat.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2} className="text-right lap-strong">
                    TOTAL PEMAKAIAN OBAT
                  </td>
                  <td className="lap-mono text-right lap-strong">
                    {ringkasan.totalQtyObat} Unit
                  </td>
                  <td colSpan={2}></td>
                  <td className="lap-mono text-right lap-strong">
                    {formatRupiah(ringkasan.totalObatRupiah)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Bagian 3: Laporan Jumlah & Data Pasien */}
      <section
        className={`lap-section-card ${activeTab !== 'pasien' ? 'lap-hidden-screen' : ''}`}
      >
        <div className="lap-section-head">
          <div>
            <h2 className="lap-section-title">Laporan Pasien</h2>
            <p className="lap-section-desc">
              {ringkasan.jumlahPasienUnik} pasien terlayani pada periode ini dari{' '}
              {ringkasan.totalPasienTerdaftar} pasien terdaftar di klinik
            </p>
          </div>
          <Link href="/pasien" className="lap-link-inline no-print">
            <span>Kelola Data Pasien</span>
            <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
          </Link>
        </div>

        <div className="lap-table-wrap">
          <table className="lap-table">
            <thead>
              <tr>
                <th>NO. RM</th>
                <th>NAMA PASIEN</th>
                <th>NIK</th>
                <th>NO. HP / KONTAK</th>
                <th className="text-right">KUNJUNGAN (PERIODE)</th>
                <th>STATUS PERIODE</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="lap-table-empty">
                    Memuat laporan pasien...
                  </td>
                </tr>
              ) : ringkasan.daftarPasienLaporan.length === 0 ? (
                <tr>
                  <td colSpan={6} className="lap-table-empty">
                    Belum ada data pasien terdaftar.
                  </td>
                </tr>
              ) : (
                ringkasan.daftarPasienLaporan.map((p) => {
                  const terlayani = p.jumlahKunjungan > 0;
                  return (
                    <tr key={p.id}>
                      <td className="lap-mono">{p.no_rm || '-'}</td>
                      <td className="lap-strong">{p.nama || '-'}</td>
                      <td className="lap-mono">{p.nik || '-'}</td>
                      <td className="lap-mono">{p.no_hp || p.telepon || p.hp || '-'}</td>
                      <td className="lap-mono text-right lap-strong">
                        {p.jumlahKunjungan}x
                      </td>
                      <td>
                        <span
                          className={`lap-status-pill ${
                            terlayani ? 'is-active' : 'is-idle'
                          }`}
                        >
                          {terlayani ? 'Terlayani' : 'Tidak ada kunjungan'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}