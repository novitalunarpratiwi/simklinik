'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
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

async function insertMedicalRecordSafe(payload) {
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
      const missingCol = missingColMatch[1];
      const nextPayload = { ...currentPayload };
      delete nextPayload[missingCol];
      currentPayload = nextPayload;
      continue;
    }

    const typeMatch = error.message?.match(/invalid input syntax for type (?:integer|bigint): "([^"]+)"/i);
    if (typeMatch && typeMatch[1]) {
      const badVal = Number(typeMatch[1]);
      let adjusted = false;
      const nextPayload = { ...currentPayload };

      Object.keys(nextPayload).forEach((key) => {
        const val = nextPayload[key];
        if (typeof val === 'number' && !Number.isInteger(val) && Math.round(val) === badVal) {
          nextPayload[key] = Math.round(val);
          adjusted = true;
        }
      });

      if (adjusted) {
        currentPayload = nextPayload;
        continue;
      }
    }

    return { data: null, error };
  }

  return { data: null, error: { message: 'Gagal menyesuaikan kolom tabel medical_records.' } };
}

function PemeriksaanBaruForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pickerRef = useRef(null);
  const inputCariRef = useRef(null);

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

  // Tanda-Tanda Vital & Antropometri (Tekanan Darah, TB, BB)
  const [tensiSistolik, setTensiSistolik] = useState('');
  const [tensiDiastolik, setTensiDiastolik] = useState('');
  const [tinggiBadan, setTinggiBadan] = useState('');
  const [beratBadan, setBeratBadan] = useState('');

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
      { nama: '', jumlah: 1, harga: 0, subtotal: 0 },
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
        if (field === 'harga') {
          const bersih = bersihkanInputAngka(value, { maxLength: 12 });
          if (bersih === null) return item;
          return { ...item, harga: bersih === '' ? '' : Math.max(0, Number(bersih) || 0) };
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

  // Subtotal Obat menjumlahkan kolom subtotal manual tiap baris obat secara otomatis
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
                `${m.nama.trim()} (${Number(m.jumlah || 1)}x @ ${formatRupiah(
                  Number(m.harga || 0)
                )} = ${formatRupiah(Number(m.subtotal || 0))})`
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

    const { error: errRekam } = await insertMedicalRecordSafe({
      patient_id: Number(patientId),
      tgl_periksa: normalisasiTeksOpsional(tglPeriksa) || getTanggalLokalHariIni(),
      keluhan: normalisasiTeksOpsional(keluhan) || '-',
      diagnosa: diagnosaFinal,
      total_biaya: grandTotal,
      tekanan_darah_sistolik: sisVal,
      tekanan_darah_diastolik: diaVal,
      tinggi_badan: tbVal,
      berat_badan: bbVal,
      catatan_dokter: normalisasiTeksOpsional(catatanDokter),
    });

    setSaving(false);

    if (errRekam) {
      setErrorMsg(`Gagal menyimpan rekam medis: ${errRekam.message}`);
      return;
    }

    router.push('/rekam-medis');
    router.refresh();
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
            Catat anamnesa, tanda vital, diagnosa, tindakan medis, dan resep obat pasien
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

          {/* 3. Tanda-Tanda Vital dan Antropometri */}
          <div className="sub-section pemeriksaan-section">
            <div className="sub-section-head">
              <div>
                <h3>Tanda-Tanda Vital dan Antropometri</h3>
              </div>
            </div>

            <div className="ttv-grid">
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
            </div>
          </div>

          {/* 4. Diagnosis */}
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

          {/* 5. Catatan / Edukasi */}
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

          {/* 6. Tindakan Medis */}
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

          {/* 7. Resep Obat (Harga Satuan & Subtotal diisi manual, Subtotal Obat menjumlah otomatis) */}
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
                  <div key={idx} className="manual-row item-card-row">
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
                      <span className="item-field-label">Jumlah</span>
                      <input
                        type="number"
                        min={1}
                        placeholder="Qty"
                        value={item.jumlah}
                        onChange={(e) => ubahObat(idx, 'jumlah', e.target.value)}
                        aria-label="Jumlah obat"
                      />
                    </div>
                    <div className="item-col-harga">
                      <span className="item-field-label">Harga Satuan</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        placeholder="Harga satuan (Rp)"
                        value={item.harga}
                        onChange={(e) => ubahObat(idx, 'harga', e.target.value)}
                        aria-label="Harga satuan obat"
                      />
                    </div>
                    <div className="item-col-subtotal">
                      <span className="item-field-label">Subtotal</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        placeholder="Subtotal (Rp)"
                        value={item.subtotal}
                        onChange={(e) => ubahObat(idx, 'subtotal', e.target.value)}
                        aria-label="Subtotal obat"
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

          {/* 8. Ringkasan Total Tagihan */}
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

          {/* 9. Tombol Simpan Rekam Medis */}
          <div className="form-footer pemeriksaan-sticky-footer">
            <Link href="/rekam-medis" className="btn-cancel">
              Batal
            </Link>
            <button type="submit" className="btn-submit" disabled={saving}>
              <i className="fa-solid fa-floppy-disk" aria-hidden="true"></i>
              <span>{saving ? 'Menyimpan...' : 'Simpan Rekam Medis'}</span>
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