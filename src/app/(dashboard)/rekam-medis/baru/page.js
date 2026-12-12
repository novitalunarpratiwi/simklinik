'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import {
  formatUkuranFile,
  kompresFotoPemeriksaan,
  MAX_PHOTOS_PER_EXAM,
} from '@/lib/imageCompressor';
import '@/styles/form.css';

function getTanggalLokalHariIni() {
  const now = new Date();
  const tahun = now.getFullYear();
  const bulan = String(now.getMonth() + 1).padStart(2, '0');
  const tanggal = String(now.getDate()).padStart(2, '0');
  return `${tahun}-${bulan}-${tanggal}`;
}

function formatRupiah(angka) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(Number(angka || 0));
}

function bersihkanInputAngka(raw, { maxLength = 8, allowDecimal = false } = {}) {
  const str = String(raw ?? '');
  if (str === '' || str.trim() === '-') return str.trim();

  const normalized = allowDecimal ? str.replace(',', '.') : str.replace(/[^\d]/g, '');
  if (allowDecimal) {
    if (!/^\d*\.?\d*$/.test(normalized)) return null;
  } else if (!/^\d*$/.test(normalized)) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

function parseAngkaPositif(val, min = 0.0001, max = 999999999) {
  const str = String(val ?? '').trim();
  if (!str || str === '-') return null;

  const normalized = str.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num < min || num > max) return null;

  return num;
}

function formatTekananDarah(sistolik, diastolik) {
  const sisStr = String(sistolik ?? '').trim();
  const diaStr = String(diastolik ?? '').trim();

  const sis = parseAngkaPositif(sisStr, 1, 400);
  const dia = parseAngkaPositif(diaStr, 1, 300);

  if (!sis && !dia) return '-';
  const tampilSis = sis ? Math.round(sis) : sisStr && sisStr !== '-' ? sisStr : '-';
  const tampilDia = dia ? Math.round(dia) : diaStr && diaStr !== '-' ? diaStr : '-';

  return `${tampilSis}/${tampilDia} mmHg`;
}

function normalisasiTeksOpsional(val) {
  const trimmed = String(val ?? '').trim();
  if (!trimmed || trimmed === '-') return null;
  return trimmed;
}

function PemeriksaanBaruForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pickerRef = useRef(null);
  const inputCariRef = useRef(null);
  const fileInputRef = useRef(null);

  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState(
    () => searchParams.get('patientId') || ''
  );
  const [cariPasien, setCariPasien] = useState(null);
  const [bukaDropdownPasien, setBukaDropdownPasien] = useState(false);

  const [tglPeriksa, setTglPeriksa] = useState(() => getTanggalLokalHariIni());
  const [keluhan, setKeluhan] = useState('');
  const [diagnosa, setDiagnosa] = useState('');
  const [catatanDokter, setCatatanDokter] = useState('');

  // Tanda-Tanda Vital & Antropometri (Tekanan Darah, TB, BB, Suhu Tubuh)
  const [tensiSistolik, setTensiSistolik] = useState('');
  const [tensiDiastolik, setTensiDiastolik] = useState('');
  const [tinggiBadan, setTinggiBadan] = useState('');
  const [beratBadan, setBeratBadan] = useState('');
  const [suhuTubuh, setSuhuTubuh] = useState(''); // BARU: Input Suhu Tubuh (°C)

  // Dokumentasi Foto Pemeriksaan (BARU)
  const [fotoItems, setFotoItems] = useState([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [fotoErrorMsg, setFotoErrorMsg] = useState('');

  const [manualTreatments, setManualTreatments] = useState([]);
  const [manualMedicines, setManualMedicines] = useState([]);

  const [loadingPatients, setLoadingPatients] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let aktif = true;

    async function muatPasien() {
      setLoadingPatients(true);
      const { data, error } = await supabase
        .from('patients')
        .select('id, no_rm, nik, nama, alergi')
        .order('nama');

      if (!aktif) return;
      if (error) {
        setErrorMsg(`Gagal memuat daftar pasien: ${error.message}`);
        setPatients([]);
      } else {
        setPatients(Array.isArray(data) ? data : []);
      }
      setLoadingPatients(false);
    }

    muatPasien();
    return () => {
      aktif = false;
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e) {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setBukaDropdownPasien(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Bersihkan ObjectURL saat komponen di-unmount
  useEffect(() => {
    return () => {
      fotoItems.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pasienTerpilih = useMemo(
    () => patients.find((p) => String(p.id) === String(patientId)),
    [patients, patientId]
  );

  const nilaiInput =
    cariPasien ??
    (pasienTerpilih ? `${pasienTerpilih.no_rm || '-'} - ${pasienTerpilih.nama || '-'}` : '');

  const pasienTersaring = useMemo(() => {
    const q = nilaiInput.trim().toLowerCase();
    if (!q) return patients;

    return patients.filter((p) => {
      const nama = String(p.nama || '').toLowerCase();
      const noRm = String(p.no_rm || '').toLowerCase();
      const nik = String(p.nik || '').toLowerCase();
      return nama.includes(q) || noRm.includes(q) || nik.includes(q);
    });
  }, [patients, nilaiInput]);

  const tekananDarahTampil = useMemo(
    () => formatTekananDarah(tensiSistolik, tensiDiastolik),
    [tensiSistolik, tensiDiastolik]
  );

  function pilihPasien(p) {
    setErrorMsg('');
    setPatientId(String(p.id));
    setCariPasien(null);
    setBukaDropdownPasien(false);
  }

  function resetPilihanPasien() {
    setPatientId('');
    setCariPasien('');
    setBukaDropdownPasien(true);
    setTimeout(() => {
      inputCariRef.current?.focus();
    }, 0);
  }

  function handleAngkaChange(setter, raw, options) {
    const hasil = bersihkanInputAngka(raw, options);
    if (hasil === null) return;
    setter(hasil);
  }

  // BARU: Menangani pemilihan & kompresi otomatis foto baru (tanpa mengompres ulang foto yang sudah ada)
  async function prosesFileFotoBaru(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setFotoErrorMsg('');

    const sisaSlot = MAX_PHOTOS_PER_EXAM - fotoItems.length;
    if (sisaSlot <= 0) {
      setFotoErrorMsg(`Maksimal ${MAX_PHOTOS_PER_EXAM} foto untuk setiap pemeriksaan.`);
      return;
    }

    const filesToProcess = files.slice(0, sisaSlot);
    if (files.length > sisaSlot) {
      setFotoErrorMsg(
        `Hanya ${sisaSlot} foto pertama yang diproses karena batas maksimal ${MAX_PHOTOS_PER_EXAM} foto.`
      );
    }

    setIsCompressing(true);
    const hasilKompres = [];
    const pesanErrorList = [];

    for (const rawFile of filesToProcess) {
      try {
        const compressed = await kompresFotoPemeriksaan(rawFile);
        hasilKompres.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...compressed,
        });
      } catch (err) {
        pesanErrorList.push(err?.message || `Gagal memproses ${rawFile.name}`);
      }
    }

    if (hasilKompres.length > 0) {
      setFotoItems((prev) => [...prev, ...hasilKompres]);
    }

    if (pesanErrorList.length > 0) {
      setFotoErrorMsg(pesanErrorList.join(' '));
    }

    setIsCompressing(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function hapusFotoItem(id) {
    setFotoErrorMsg('');
    setFotoItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  }

  function tambahTindakan() {
    setManualTreatments((prev) => [...prev, { nama: '', jumlah: 1, harga: 0 }]);
  }

  function ubahTindakan(index, field, value) {
    setManualTreatments((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'nama') return { ...item, nama: value };
        if (field === 'jumlah') {
          const bersih = bersihkanInputAngka(value, { maxLength: 5 });
          if (bersih === null) return item;
          return { ...item, jumlah: bersih === '' ? '' : Math.max(1, Number(bersih) || 1) };
        }
        if (field === 'harga') {
          const bersih = bersihkanInputAngka(value, { maxLength: 12 });
          if (bersih === null) return item;
          return { ...item, harga: bersih === '' ? '' : Math.max(0, Number(bersih) || 0) };
        }
        return item;
      })
    );
  }

  function hapusTindakan(index) {
    setManualTreatments((prev) => prev.filter((_, idx) => idx !== index));
  }

  function tambahObat() {
    setManualMedicines((prev) => [
      ...prev,
      { nama: '', jumlah: 1, subtotal: 0 },
    ]);
  }

  function ubahObat(index, field, value) {
    setManualMedicines((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'nama') return { ...item, nama: value };
        if (field === 'jumlah') {
          const bersih = bersihkanInputAngka(value, { maxLength: 5 });
          if (bersih === null) return item;
          return { ...item, jumlah: bersih === '' ? '' : Math.max(1, Number(bersih) || 1) };
        }
        if (field === 'subtotal') {
          const bersih = bersihkanInputAngka(value, { maxLength: 12 });
          if (bersih === null) return item;
          return { ...item, subtotal: bersih === '' ? '' : Math.max(0, Number(bersih) || 0) };
        }
        return item;
      })
    );
  }

  function hapusObat(index) {
    setManualMedicines((prev) => prev.filter((_, idx) => idx !== index));
  }

  const totalTindakan = useMemo(
    () =>
      manualTreatments.reduce(
        (sum, item) => sum + Number(item.harga || 0) * Number(item.jumlah || 1),
        0
      ),
    [manualTreatments]
  );

  const totalObat = useMemo(
    () =>
      manualMedicines.reduce(
        (sum, item) => sum + Number(item.subtotal || 0),
        0
      ),
    [manualMedicines]
  );

  const grandTotal = totalTindakan + totalObat;

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (!patientId) {
      setErrorMsg('Silakan pilih pasien terlebih dahulu.');
      setBukaDropdownPasien(true);
      inputCariRef.current?.focus();
      return;
    }

    if (isCompressing) {
      setErrorMsg('Harap tunggu hingga proses kompresi foto selesai.');
      return;
    }

    // Validasi Suhu Tubuh jika diisi (opsional)
    const suhuTrimmed = String(suhuTubuh ?? '').trim();
    let suhuVal = null;
    if (suhuTrimmed && suhuTrimmed !== '-') {
      suhuVal = parseAngkaPositif(suhuTrimmed, 30, 45);
      if (suhuVal === null) {
        setErrorMsg('Suhu tubuh tidak valid. Masukkan angka antara 30.0 hingga 45.0 °C (contoh: 36.5).');
        return;
      }
      suhuVal = Number(suhuVal.toFixed(1));
    }

    const validTreatments = manualTreatments.filter((t) => String(t.nama || '').trim() !== '');
    const validMedicines = manualMedicines.filter((m) => String(m.nama || '').trim() !== '');

    const sisVal = parseAngkaPositif(tensiSistolik, 1, 400);
    const diaVal = parseAngkaPositif(tensiDiastolik, 1, 300);
    const tbVal = parseAngkaPositif(tinggiBadan, 1, 300);
    const bbVal = parseAngkaPositif(beratBadan, 1, 500);

    const ringkasanTtv = [
      sisVal || diaVal ? `TD: ${tekananDarahTampil}` : null,
      tbVal ? `TB: ${tbVal} cm` : null,
      bbVal ? `BB: ${bbVal} kg` : null,
      suhuVal !== null ? `Suhu: ${suhuVal} °C` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const ringkasanTindakan =
      validTreatments.length > 0
        ? 'Tindakan: ' +
          validTreatments
            .map(
              (t) =>
                `${t.nama.trim()} (${Number(t.jumlah || 1)}x @ ${formatRupiah(Number(t.harga || 0))})`
            )
            .join(', ')
        : '';

    const ringkasanObat =
      validMedicines.length > 0
        ? 'Resep Obat: ' +
          validMedicines
            .map(
              (m) =>
                `${m.nama.trim()} (${Number(m.jumlah || 1)}x = ${formatRupiah(
                  Number(m.subtotal || 0)
                )})`
            )
            .join(', ')
        : '';

    const infoTambahan = [
      normalisasiTeksOpsional(catatanDokter)
        ? `Catatan: ${normalisasiTeksOpsional(catatanDokter)}`
        : '',
      ringkasanTtv ? `TTV & Antropometri: ${ringkasanTtv}` : '',
      ringkasanTindakan,
      ringkasanObat,
    ]
      .filter(Boolean)
      .join(' | ');

    const diagnosaDasar = normalisasiTeksOpsional(diagnosa) || '-';
    const diagnosaFinal = infoTambahan
      ? `${diagnosaDasar} (${infoTambahan})`
      : diagnosaDasar;

    setSaving(true);

    try {
      const formData = new FormData();
      formData.append('patient_id', String(patientId));
      formData.append('tgl_periksa', normalisasiTeksOpsional(tglPeriksa) || getTanggalLokalHariIni());
      formData.append('keluhan', normalisasiTeksOpsional(keluhan) || '-');
      formData.append('diagnosa', diagnosaFinal);
      formData.append('total_biaya', String(grandTotal));

      if (sisVal !== null) formData.append('tekanan_darah_sistolik', String(sisVal));
      if (diaVal !== null) formData.append('tekanan_darah_diastolik', String(diaVal));
      if (tbVal !== null) formData.append('tinggi_badan', String(tbVal));
      if (bbVal !== null) formData.append('berat_badan', String(bbVal));
      if (suhuVal !== null) formData.append('suhu_tubuh', String(suhuVal));

      const catatanBersih = normalisasiTeksOpsional(catatanDokter);
      if (catatanBersih) formData.append('catatan_dokter', catatanBersih);

      // Lampirkan file foto hasil kompresi
      fotoItems.forEach((item) => {
        formData.append('fotos', item.file, item.namaFile);
      });

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      const response = await fetch('/api/rekam-medis', {
        method: 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        setSaving(false);
        setErrorMsg(result?.error || 'Gagal menyimpan rekam medis.');
        return;
      }

      setSaving(false);
      router.push('/rekam-medis');
      router.refresh();
    } catch (err) {
      setSaving(false);
      setErrorMsg(err?.message || 'Terjadi kesalahan jaringan saat menyimpan rekam medis.');
    }
  }

  return (
    <main className="form-page pemeriksaan-page">
      <div className="form-top-bar pemeriksaan-top-bar">
        <Link href="/rekam-medis" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
          <span>Kembali</span>
        </Link>
      </div>

      <section className="form-card pemeriksaan-card">
        <header className="form-card-header pemeriksaan-header">
          <h1 className="form-title">Pemeriksaan &amp; Rekam Medis Baru</h1>
          <p className="form-subtitle">
            Catat anamnesa, tanda vital, dokumentasi foto, diagnosa, tindakan medis, dan resep obat pasien
          </p>
        </header>

        {errorMsg && (
          <div className="alert-error" role="alert">
            <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="pemeriksaan-form" noValidate>
          {/* 1. Identitas Pasien dan Tanggal Pemeriksaan */}
          <div className="form-grid pemeriksaan-grid">
            <div className="form-group pasien-picker-group" ref={pickerRef}>
              <label htmlFor="cari_pasien">Pilih Pasien *</label>
              <div className="pasien-picker-box">
                <div className="pasien-picker-input-wrap">
                  <input
                    ref={inputCariRef}
                    id="cari_pasien"
                    type="text"
                    autoComplete="off"
                    className="pasien-picker-input pasien-picker-input-plain"
                    placeholder={
                      loadingPatients
                        ? 'Memuat data pasien...'
                        : 'Ketik No. RM, NIK, atau Nama Pasien...'
                    }
                    disabled={loadingPatients}
                    value={nilaiInput}
                    onClick={() => setBukaDropdownPasien(true)}
                    onFocus={() => setBukaDropdownPasien(true)}
                    onChange={(e) => {
                      setCariPasien(e.target.value);
                      setPatientId('');
                      setBukaDropdownPasien(true);
                    }}
                  />
                  {(nilaiInput || patientId) ? (
                    <button
                      type="button"
                      className="pasien-picker-clear"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={resetPilihanPasien}
                      aria-label="Reset pilihan pasien"
                      title="Ganti / reset pasien"
                    >
                      <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pasien-picker-clear"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setBukaDropdownPasien((prev) => !prev)}
                      aria-label="Tampilkan daftar pasien"
                      title="Tampilkan daftar pasien"
                    >
                      <i
                        className={`fa-solid ${bukaDropdownPasien ? 'fa-chevron-up' : 'fa-chevron-down'}`}
                        aria-hidden="true"
                      ></i>
                    </button>
                  )}
                </div>

                {bukaDropdownPasien && !loadingPatients && (
                  <div
                    className="pasien-picker-list"
                    role="listbox"
                    aria-label="Hasil pencarian pasien"
                  >
                    {pasienTersaring.length === 0 ? (
                      <div className="pasien-picker-empty">
                        Pasien tidak ditemukan.
                      </div>
                    ) : (
                      pasienTersaring.map((p) => {
                        const aktif = String(p.id) === String(patientId);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            role="option"
                            aria-selected={aktif}
                            className={`pasien-picker-item ${aktif ? 'is-selected' : ''}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pilihPasien(p)}
                          >
                            <span className="pasien-picker-main">
                              <strong className="pasien-picker-rm">
                                {p.no_rm || '-'}
                              </strong>
                              <span>{p.nama || '-'}</span>
                            </span>
                            <span className="pasien-picker-sub">
                              {p.nik ? `NIK: ${p.nik}` : 'Tanpa NIK'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {pasienTerpilih && (
                <div className="pasien-terpilih-info">
                  Terpilih: <strong>{pasienTerpilih.nama}</strong> ({pasienTerpilih.no_rm || '-'})
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="tgl_periksa">Tanggal Pemeriksaan</label>
              <input
                id="tgl_periksa"
                type="date"
                value={tglPeriksa}
                onChange={(e) => setTglPeriksa(e.target.value)}
              />
            </div>

            {pasienTerpilih?.alergi && (
              <div className="form-group full-col">
                <div className="alert-error pemeriksaan-alergi-alert">
                  <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                  <span>
                    <strong>Peringatan Alergi Pasien:</strong> {pasienTerpilih.alergi}
                  </span>
                </div>
              </div>
            )}

            {/* 2. Keluhan Utama (Anamnesa) */}
            <div className="form-group full-col">
              <label htmlFor="keluhan">Keluhan Utama (Anamnesa)</label>
              <textarea
                id="keluhan"
                rows={2}
                placeholder="Contoh: Demam sejak 2 hari lalu, pusing, batuk kering... (opsional)"
                value={keluhan}
                onChange={(e) => setKeluhan(e.target.value)}
              />
            </div>
          </div>

          {/* 3. Tanda-Tanda Vital dan Antropometri (Termasuk Suhu Tubuh °C) */}
          <div className="sub-section pemeriksaan-section">
            <div className="sub-section-head">
              <div>
                <h3>Tanda-Tanda Vital dan Antropometri</h3>
              </div>
            </div>

            <div className="ttv-grid ttv-grid-4">
              <div className="form-group ttv-td-group">
                <label htmlFor="tensi_sistolik">Tekanan Darah (mmHg)</label>
                <div className="td-pair-wrap">
                  <input
                    id="tensi_sistolik"
                    type="text"
                    inputMode="numeric"
                    placeholder="120"
                    aria-label="Tekanan Darah Sistolik (mmHg)"
                    value={tensiSistolik}
                    onChange={(e) =>
                      handleAngkaChange(setTensiSistolik, e.target.value, {
                        maxLength: 3,
                      })
                    }
                  />
                  <span className="td-slash" aria-hidden="true">/</span>
                  <input
                    id="tensi_diastolik"
                    type="text"
                    inputMode="numeric"
                    placeholder="80"
                    aria-label="Tekanan Darah Diastolik (mmHg)"
                    value={tensiDiastolik}
                    onChange={(e) =>
                      handleAngkaChange(setTensiDiastolik, e.target.value, {
                        maxLength: 3,
                      })
                    }
                  />
                  <span className="td-unit">mmHg</span>
                </div>
                <span className="field-meta">Tampilan: {tekananDarahTampil}</span>
              </div>

              <div className="form-group">
                <label htmlFor="tinggi_badan">Tinggi Badan / TB (cm)</label>
                <input
                  id="tinggi_badan"
                  type="text"
                  inputMode="decimal"
                  placeholder="Contoh: 165"
                  value={tinggiBadan}
                  onChange={(e) =>
                    handleAngkaChange(setTinggiBadan, e.target.value, {
                      maxLength: 5,
                      allowDecimal: true,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="berat_badan">Berat Badan / BB (kg)</label>
                <input
                  id="berat_badan"
                  type="text"
                  inputMode="decimal"
                  placeholder="Contoh: 60"
                  value={beratBadan}
                  onChange={(e) =>
                    handleAngkaChange(setBeratBadan, e.target.value, {
                      maxLength: 5,
                      allowDecimal: true,
                    })
                  }
                />
              </div>

              {/* BARU: Kolom Input Suhu Tubuh (°C) */}
              <div className="form-group">
                <label htmlFor="suhu_tubuh">Suhu Tubuh (°C)</label>
                <div className="input-unit-wrap">
                  <input
                    id="suhu_tubuh"
                    type="text"
                    inputMode="decimal"
                    placeholder="Contoh: 36.5"
                    aria-label="Suhu Tubuh dalam derajat Celsius"
                    value={suhuTubuh}
                    onChange={(e) =>
                      handleAngkaChange(setSuhuTubuh, e.target.value, {
                        maxLength: 4,
                        allowDecimal: true,
                      })
                    }
                  />
                  <span className="input-unit-badge" aria-hidden="true">°C</span>
                </div>
              </div>
            </div>
          </div>

          {/* 4. BARU: Dokumentasi Foto Pemeriksaan */}
          <div className="sub-section pemeriksaan-section">
            <div className="sub-section-head">
              <div>
                <h3>Dokumentasi Foto Pemeriksaan</h3>
                <p className="muted-note" style={{ marginTop: 2 }}>
                  Opsional • Maksimal {MAX_PHOTOS_PER_EXAM} foto (JPG, JPEG, PNG, WEBP, maks. 10 MB/foto, dikompres otomatis)
                </p>
              </div>
              <button
                type="button"
                className="btn-add-row"
                disabled={isCompressing || fotoItems.length >= MAX_PHOTOS_PER_EXAM}
                onClick={() => fileInputRef.current?.click()}
              >
                <i className="fa-solid fa-camera" aria-hidden="true"></i>
                <span>Pilih Foto</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => prosesFileFotoBaru(e.target.files)}
            />

            <div
              role="button"
              tabIndex={0}
              aria-label="Area unggah foto pemeriksaan"
              className={`foto-dropzone ${isDragOver ? 'is-dragover' : ''} ${
                fotoItems.length >= MAX_PHOTOS_PER_EXAM ? 'is-disabled' : ''
              }`}
              onClick={() => {
                if (!isCompressing && fotoItems.length < MAX_PHOTOS_PER_EXAM) {
                  fileInputRef.current?.click();
                }
              }}
              onKeyDown={(e) => {
                if (
                  (e.key === 'Enter' || e.key === ' ') &&
                  !isCompressing &&
                  fotoItems.length < MAX_PHOTOS_PER_EXAM
                ) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (fotoItems.length < MAX_PHOTOS_PER_EXAM) {
                  setIsDragOver(true);
                }
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (fotoItems.length < MAX_PHOTOS_PER_EXAM) {
                  prosesFileFotoBaru(e.dataTransfer.files);
                }
              }}
            >
              <div className="foto-dropzone-icon">
                <i className="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i>
              </div>
              <p className="foto-dropzone-title">
                Seret &amp; lepaskan foto di sini, atau klik untuk memilih foto
              </p>
              <p className="foto-dropzone-desc">
                Format JPG, JPEG, PNG, atau WEBP • Terpilih {fotoItems.length} dari {MAX_PHOTOS_PER_EXAM} foto
              </p>

              {isCompressing && (
                <div className="foto-compress-status" role="status">
                  <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                  <span>Mengompres foto secara otomatis...</span>
                </div>
              )}
            </div>

            {fotoErrorMsg && (
              <div className="alert-error" role="alert" style={{ marginTop: 10 }}>
                <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                <span>{fotoErrorMsg}</span>
              </div>
            )}

            {fotoItems.length > 0 && (
              <div className="foto-preview-grid">
                {fotoItems.map((item) => (
                  <div key={item.id} className="foto-preview-card">
                    <div className="foto-preview-thumb-wrap">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.namaFile}
                        className="foto-preview-thumb"
                      />
                      <button
                        type="button"
                        className="foto-preview-remove"
                        onClick={() => hapusFotoItem(item.id)}
                        title="Hapus foto ini"
                        aria-label={`Hapus foto ${item.namaFile}`}
                      >
                        <i className="fa-solid fa-trash" aria-hidden="true"></i>
                      </button>
                    </div>
                    <div className="foto-preview-meta">
                      <span className="foto-preview-name" title={item.namaFile}>
                        {item.namaFile}
                      </span>
                      <span className="foto-preview-size">
                        {formatUkuranFile(item.ukuranAsli)} →{' '}
                        <strong>{formatUkuranFile(item.ukuranKompres)}</strong>
                      </span>
                      <span className="foto-preview-badge">
                        <i className="fa-solid fa-check" aria-hidden="true"></i> Terkompres
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Diagnosis */}
          <div className="sub-section pemeriksaan-section">
            <div className="form-group full-col">
              <label htmlFor="diagnosa">Diagnosa</label>
              <input
                id="diagnosa"
                type="text"
                placeholder="Contoh: ISPA Akut / Observasi Febris (opsional)"
                value={diagnosa}
                onChange={(e) => setDiagnosa(e.target.value)}
              />
            </div>
          </div>

          {/* 6. Catatan / Edukasi */}
          <div className="sub-section pemeriksaan-section">
            <div className="form-group full-col">
              <label htmlFor="catatan_dokter">Catatan / Edukasi</label>
              <textarea
                id="catatan_dokter"
                rows={2}
                placeholder="Anjuran istirahat, aturan minum obat, kontrol ulang... (opsional)"
                value={catatanDokter}
                onChange={(e) => setCatatanDokter(e.target.value)}
              />
            </div>
          </div>

          {/* 7. Tindakan Medis */}
          <div className="sub-section pemeriksaan-section">
            <div className="sub-section-head">
              <h3>Tindakan Medis</h3>
              <button
                type="button"
                className="btn-add-row"
                onClick={tambahTindakan}
              >
                <i className="fa-solid fa-plus" aria-hidden="true"></i>
                <span>Tambah Tindakan</span>
              </button>
            </div>

            {manualTreatments.length === 0 ? (
              <p className="muted-note">Belum ada tindakan ditambahkan.</p>
            ) : (
              <div className="dynamic-list">
                {manualTreatments.map((item, idx) => {
                  const subtotalItem = Number(item.harga || 0) * Number(item.jumlah || 1);
                  return (
                    <div key={idx} className="manual-row item-card-row">
                      <div className="item-col-nama">
                        <span className="item-field-label">Nama Tindakan</span>
                        <input
                          type="text"
                          placeholder="Nama tindakan (mis. Konsultasi Dokter, Nebulizer)"
                          value={item.nama}
                          onChange={(e) => ubahTindakan(idx, 'nama', e.target.value)}
                        />
                      </div>
                      <div className="item-col-qty">
                        <span className="item-field-label">Jumlah</span>
                        <input
                          type="number"
                          min={1}
                          placeholder="Qty"
                          value={item.jumlah}
                          onChange={(e) => ubahTindakan(idx, 'jumlah', e.target.value)}
                          aria-label="Jumlah tindakan"
                        />
                      </div>
                      <div className="item-col-harga">
                        <span className="item-field-label">Harga Satuan</span>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          placeholder="Harga (Rp)"
                          value={item.harga}
                          onChange={(e) => ubahTindakan(idx, 'harga', e.target.value)}
                          aria-label="Harga tindakan"
                        />
                      </div>
                      <div className="item-col-subtotal">
                        <span className="item-field-label">Subtotal</span>
                        <span className="row-subtotal">{formatRupiah(subtotalItem)}</span>
                      </div>
                      <div className="item-col-aksi">
                        <button
                          type="button"
                          className="btn-del-row"
                          onClick={() => hapusTindakan(idx)}
                          title="Hapus baris"
                          aria-label="Hapus tindakan"
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true"></i>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 8. Resep Obat (Satu kolom Harga / Subtotal Obat) */}
          <div className="sub-section pemeriksaan-section">
            <div className="sub-section-head">
              <h3>Resep Obat</h3>
              <button
                type="button"
                className="btn-add-row"
                onClick={tambahObat}
              >
                <i className="fa-solid fa-plus" aria-hidden="true"></i>
                <span>Tambah Obat</span>
              </button>
            </div>

            {manualMedicines.length === 0 ? (
              <p className="muted-note">Belum ada resep obat ditambahkan.</p>
            ) : (
              <div className="dynamic-list">
                {manualMedicines.map((item, idx) => (
                  <div
                    key={idx}
                    className="manual-row item-card-row"
                    style={{ gridTemplateColumns: '1fr 90px 150px 40px' }}
                  >
                    <div className="item-col-nama">
                      <span className="item-field-label">Nama Obat &amp; Aturan Pakai</span>
                      <input
                        type="text"
                        placeholder="Nama obat & aturan pakai (mis. Paracetamol 500mg 3x1)"
                        value={item.nama}
                        onChange={(e) => ubahObat(idx, 'nama', e.target.value)}
                      />
                    </div>
                    <div className="item-col-qty">
                      <span className="item-field-label">Hari</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="Qty"
                        value={item.jumlah}
                        onChange={(e) => ubahObat(idx, 'jumlah', e.target.value)}
                        aria-label="Jumlah obat"
                      />
                    </div>
                    <div className="item-col-subtotal">
                      <span className="item-field-label">Harga / Subtotal</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        placeholder="Harga obat (Rp)"
                        value={item.subtotal}
                        onChange={(e) => ubahObat(idx, 'subtotal', e.target.value)}
                        aria-label="Harga subtotal obat"
                      />
                    </div>
                    <div className="item-col-aksi">
                      <button
                        type="button"
                        className="btn-del-row"
                        onClick={() => hapusObat(idx)}
                        title="Hapus baris"
                        aria-label="Hapus obat"
                      >
                        <i className="fa-solid fa-trash" aria-hidden="true"></i>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 9. Ringkasan Total Tagihan */}
          <div className="billing-summary pemeriksaan-billing">
            <div className="billing-row">
              <span>Subtotal Tindakan</span>
              <span>{formatRupiah(totalTindakan)}</span>
            </div>
            <div className="billing-row">
              <span>Subtotal Obat</span>
              <span>{formatRupiah(totalObat)}</span>
            </div>
            <div className="billing-row billing-grand">
              <span>Total Tagihan Pemeriksaan</span>
              <strong>{formatRupiah(grandTotal)}</strong>
            </div>
          </div>

          {/* 10. Tombol Simpan Rekam Medis */}
          <div className="form-footer pemeriksaan-sticky-footer">
            <Link href="/rekam-medis" className="btn-cancel">
              Batal
            </Link>
            <button
              type="submit"
              className="btn-submit"
              disabled={saving || isCompressing}
            >
              <i className="fa-solid fa-floppy-disk" aria-hidden="true"></i>
              <span>
                {saving
                  ? 'Menyimpan...'
                  : isCompressing
                  ? 'Mengompres Foto...'
                  : 'Simpan Rekam Medis'}
              </span>
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

export default function PemeriksaanBaruPage() {
  return (
    <Suspense fallback={null}>
      <PemeriksaanBaruForm />
    </Suspense>
  );
}