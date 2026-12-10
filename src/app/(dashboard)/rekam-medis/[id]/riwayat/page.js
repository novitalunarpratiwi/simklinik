'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '@/styles/form.css';

function formatRupiah(angka) {
  if (angka === null || angka === undefined || angka === '') return 'Rp 0';
  const num = Number(angka);
  if (!Number.isFinite(num)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(num);
}

function formatTanggalIndo(tgl) {
  if (!tgl) return '-';
  const d = new Date(tgl);
  if (Number.isNaN(d.getTime())) return String(tgl);
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function tampilStrip(val) {
  if (val === null || val === undefined) return '-';
  const str = String(val).trim();
  if (!str || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') {
    return '-';
  }
  return str;
}

function parseAngkaPositif(val) {
  if (val === null || val === undefined || val === '') return null;
  const cleaned = String(val).replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function parseRupiahKeAngka(str) {
  if (!str) return 0;
  const digitsOnly = String(str).replace(/[^\d]/g, '');
  const num = Number(digitsOnly);
  return Number.isFinite(num) ? num : 0;
}

function parseDaftarItem(rawText, tipe) {
  if (!rawText) return [];
  const parts = String(rawText)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return parts.map((part) => {
    const match = part.match(/^(.*?)\s*\((\d+)x\s*@\s*(Rp\s*[\d.,]+)\)$/i);
    if (match) {
      const namaPenuh = match[1].trim();
      const jumlah = Math.max(1, Number(match[2]) || 1);
      const hargaSatuan = parseRupiahKeAngka(match[3]);
      const subtotal = jumlah * hargaSatuan;

      if (tipe === 'obat') {
        const dosisMatch = namaPenuh.match(/\b(\d+\s*(?:mg|mcg|g|ml|iu|%))\b/i);
        const aturanMatch = namaPenuh.match(/\b(\d+\s*x\s*\d+(?:\s*(?:hari|jam))?|prn|bila perlu|sebelum makan|sesudah makan)\b/i);
        return {
          nama: namaPenuh,
          dosis: dosisMatch ? dosisMatch[1] : '-',
          aturanPakai: aturanMatch ? aturanMatch[1] : '-',
          jumlah,
          hargaSatuan,
          subtotal,
        };
      }

      return {
        nama: namaPenuh,
        jumlah,
        hargaSatuan,
        subtotal,
      };
    }

    if (tipe === 'obat') {
      return {
        nama: part,
        dosis: '-',
        aturanPakai: '-',
        jumlah: 1,
        hargaSatuan: 0,
        subtotal: 0,
      };
    }

    return {
      nama: part,
      jumlah: 1,
      hargaSatuan: 0,
      subtotal: 0,
    };
  });
}

function ekstrakDataTerstruktur(record) {
  const rawDiagnosa = String(record?.diagnosa || '').trim();
  let diagnosaUtama = rawDiagnosa;
  let diagnosaTambahan = '-';
  let catatanParsed = '';
  let ttvParsed = {};
  let fisikParsed = {};
  let tindakanParsed = [];
  let obatParsed = [];

  const parenMatch = rawDiagnosa.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    diagnosaUtama = parenMatch[1].trim() || '-';
    const segmenList = parenMatch[2]
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const seg of segmenList) {
      if (seg.toLowerCase().startsWith('catatan:')) {
        catatanParsed = seg.replace(/^catatan:\s*/i, '').trim();
      } else if (seg.toLowerCase().startsWith('ttv & antropometri:')) {
        const isiTtv = seg.replace(/^ttv & antropometri:\s*/i, '').trim();
        isiTtv.split(',').forEach((item) => {
          const trimmed = item.trim();
          if (/^td:/i.test(trimmed)) {
            const tdVal = trimmed.replace(/^td:\s*/i, '').trim();
            const tdParts = tdVal.replace(/\s*mmhg$/i, '').split('/');
            if (tdParts[0] && tdParts[0].trim() !== '-') ttvParsed.sistolik = tdParts[0].trim();
            if (tdParts[1] && tdParts[1].trim() !== '-') ttvParsed.diastolik = tdParts[1].trim();
          } else if (/^nadi:/i.test(trimmed)) {
            ttvParsed.nadi = trimmed.replace(/^nadi:\s*/i, '').replace(/\s*kali\/menit|\s*x\/menit/i, '').trim();
          } else if (/^suhu:/i.test(trimmed)) {
            ttvParsed.suhu = trimmed.replace(/^suhu:\s*/i, '').replace(/\s*°?c$/i, '').trim();
          } else if (/^rr:/i.test(trimmed)) {
            ttvParsed.rr = trimmed.replace(/^rr:\s*/i, '').replace(/\s*kali\/menit|\s*x\/menit/i, '').trim();
          } else if (/^tb:/i.test(trimmed)) {
            ttvParsed.tb = trimmed.replace(/^tb:\s*/i, '').replace(/\s*cm$/i, '').trim();
          } else if (/^bb:/i.test(trimmed)) {
            ttvParsed.bb = trimmed.replace(/^bb:\s*/i, '').replace(/\s*kg$/i, '').trim();
          } else if (/^imt:/i.test(trimmed)) {
            ttvParsed.imt = trimmed.replace(/^imt:\s*/i, '').replace(/\s*kg\/m²/i, '').trim();
          } else if (/^spo₂:|^spo2:/i.test(trimmed)) {
            ttvParsed.spo2 = trimmed.replace(/^spo₂:|^spo2:/i, '').replace(/%$/, '').trim();
          }
        });
      } else if (seg.toLowerCase().startsWith('pemeriksaan fisik:')) {
        const isiFisik = seg.replace(/^pemeriksaan fisik:\s*/i, '').trim();
        isiFisik.split(',').forEach((item) => {
          const trimmed = item.trim();
          if (/^ku:/i.test(trimmed)) fisikParsed.keadaanUmum = trimmed.replace(/^ku:\s*/i, '').trim();
          else if (/^kesadaran:/i.test(trimmed)) fisikParsed.kesadaran = trimmed.replace(/^kesadaran:\s*/i, '').trim();
          else if (/^kepala:/i.test(trimmed)) fisikParsed.kepala = trimmed.replace(/^kepala:\s*/i, '').trim();
          else if (/^mata & tht:/i.test(trimmed)) fisikParsed.mataTht = trimmed.replace(/^mata & tht:\s*/i, '').trim();
          else if (/^jantung:/i.test(trimmed)) fisikParsed.jantung = trimmed.replace(/^jantung:\s*/i, '').trim();
          else if (/^paru:/i.test(trimmed)) fisikParsed.paru = trimmed.replace(/^paru:\s*/i, '').trim();
          else if (/^abdomen:/i.test(trimmed)) fisikParsed.abdomen = trimmed.replace(/^abdomen:\s*/i, '').trim();
          else if (/^ekstremitas:/i.test(trimmed)) fisikParsed.ekstremitas = trimmed.replace(/^ekstremitas:\s*/i, '').trim();
        });
      } else if (seg.toLowerCase().startsWith('tindakan:')) {
        tindakanParsed = parseDaftarItem(seg.replace(/^tindakan:\s*/i, '').trim(), 'tindakan');
      } else if (seg.toLowerCase().startsWith('resep obat:')) {
        obatParsed = parseDaftarItem(seg.replace(/^resep obat:\s*/i, '').trim(), 'obat');
      } else if (seg.toLowerCase().startsWith('diagnosa tambahan:')) {
        diagnosaTambahan = seg.replace(/^diagnosa tambahan:\s*/i, '').trim() || '-';
      }
    }
  }

  const sistolikNum = parseAngkaPositif(record?.tekanan_darah_sistolik ?? ttvParsed.sistolik);
  const diastolikNum = parseAngkaPositif(record?.tekanan_darah_diastolik ?? ttvParsed.diastolik);

  let tekananDarah = '-';
  if (sistolikNum && diastolikNum) {
    tekananDarah = `${Math.round(sistolikNum)}/${Math.round(diastolikNum)} mmHg`;
  } else if (sistolikNum) {
    tekananDarah = `Sistolik ${Math.round(sistolikNum)} mmHg (Diastolik -)`;
  } else if (diastolikNum) {
    tekananDarah = `Diastolik ${Math.round(diastolikNum)} mmHg (Sistolik -)`;
  }

  const nadiNum = parseAngkaPositif(record?.nadi ?? ttvParsed.nadi);
  const suhuNum = parseAngkaPositif(record?.suhu_tubuh ?? ttvParsed.suhu);
  const rrNum = parseAngkaPositif(record?.frekuensi_napas ?? ttvParsed.rr);
  const spo2Num = parseAngkaPositif(record?.spo2 ?? ttvParsed.spo2);
  const tbNum = parseAngkaPositif(record?.tinggi_badan ?? ttvParsed.tb);
  const bbNum = parseAngkaPositif(record?.berat_badan ?? ttvParsed.bb);

  let imtTampil = '-';
  const imtDb = parseAngkaPositif(record?.imt ?? ttvParsed.imt);
  if (tbNum && bbNum) {
    const tinggiMeter = tbNum / 100;
    const calcImt = bbNum / (tinggiMeter * tinggiMeter);
    if (Number.isFinite(calcImt) && calcImt > 0) {
      imtTampil = `${calcImt.toFixed(1)} kg/m²`;
    }
  } else if (imtDb) {
    imtTampil = `${imtDb.toFixed(1)} kg/m²`;
  }

  const totalTindakanHitung = tindakanParsed.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
  const totalObatHitung = obatParsed.reduce((acc, item) => acc + Number(item.subtotal || 0), 0);
  const totalTagihanDb = Number(record?.total_biaya);

  const subtotalTindakan =
    tindakanParsed.length > 0
      ? totalTindakanHitung
      : obatParsed.length === 0 && Number.isFinite(totalTagihanDb) && totalTagihanDb > 0
      ? totalTagihanDb
      : 0;

  const subtotalObat =
    obatParsed.length > 0 ? totalObatHitung : 0;

  const totalTagihan =
    Number.isFinite(totalTagihanDb) && totalTagihanDb > 0
      ? totalTagihanDb
      : subtotalTindakan + subtotalObat;

  return {
    diagnosaUtama: tampilStrip(diagnosaUtama),
    diagnosaTambahan: tampilStrip(record?.diagnosa_tambahan ?? diagnosaTambahan),
    catatanEdukasi: tampilStrip(record?.catatan_dokter ?? catatanParsed),
    ttv: {
      tekananDarah,
      nadi: nadiNum ? `${Math.round(nadiNum)} kali/menit` : '-',
      suhuTubuh: suhuNum ? `${suhuNum} °C` : '-',
      frekuensiNapas: rrNum ? `${Math.round(rrNum)} kali/menit` : '-',
      spo2: spo2Num ? `${Math.round(spo2Num)} %` : '-',
      tinggiBadan: tbNum ? `${tbNum} cm` : '-',
      beratBadan: bbNum ? `${bbNum} kg` : '-',
      imt: imtTampil,
    },
    pemeriksaanFisik: {
      keadaanUmum: tampilStrip(record?.keadaan_umum ?? fisikParsed.keadaanUmum),
      kesadaran: tampilStrip(record?.kesadaran ?? fisikParsed.kesadaran),
      kepala: tampilStrip(record?.pemeriksaan_kepala ?? fisikParsed.kepala),
      mataTht: tampilStrip(record?.pemeriksaan_mata_tht ?? fisikParsed.mataTht),
      jantung: tampilStrip(record?.pemeriksaan_jantung ?? fisikParsed.jantung),
      paru: tampilStrip(record?.pemeriksaan_paru ?? fisikParsed.paru),
      abdomen: tampilStrip(record?.pemeriksaan_abdomen ?? fisikParsed.abdomen),
      ekstremitas: tampilStrip(record?.pemeriksaan_ekstremitas ?? fisikParsed.ekstremitas),
    },
    tindakanList: tindakanParsed,
    obatList: obatParsed,
    subtotalTindakan,
    subtotalObat,
    totalTagihan,
  };
}

export default function RiwayatKunjunganPage() {
  const params = useParams();
  const recordId = params?.id;

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [currentRecord, setCurrentRecord] = useState(null);
  const [patient, setPatient] = useState(null);
  const [relatedRecords, setRelatedRecords] = useState([]);

  const muatRiwayat = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    setErrorMsg('');

    const { data: recData, error: recError } = await supabase
      .from('medical_records')
      .select('*')
      .eq('id', recordId)
      .single();

    if (recError || !recData) {
      setErrorMsg(recError?.message || 'Data kunjungan tidak ditemukan.');
      setCurrentRecord(null);
      setPatient(null);
      setRelatedRecords([]);
      setLoading(false);
      return;
    }

    setCurrentRecord(recData);

    const pid = recData.patient_id;
    if (pid) {
      const [{ data: patData }, { data: allPatRecords }] = await Promise.all([
        supabase.from('patients').select('*').eq('id', pid).single(),
        supabase
          .from('medical_records')
          .select('*')
          .eq('patient_id', pid)
          .order('tgl_periksa', { ascending: false })
          .order('id', { ascending: false }),
      ]);

      setPatient(patData || null);
      setRelatedRecords(Array.isArray(allPatRecords) ? allPatRecords : [recData]);
    } else {
      setPatient(null);
      setRelatedRecords([recData]);
    }

    setLoading(false);
  }, [recordId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    muatRiwayat();
  }, [muatRiwayat]);

  const nomorKunjungan = useMemo(() => {
    if (!currentRecord) return '-';
    if (relatedRecords.length > 0) {
      const ascList = [...relatedRecords].sort((a, b) => Number(a.id) - Number(b.id));
      const idx = ascList.findIndex((item) => String(item.id) === String(currentRecord.id));
      if (idx >= 0) return `#${idx + 1}`;
    }
    return `#${currentRecord.id}`;
  }, [currentRecord, relatedRecords]);

  const nomorKunjunganMap = useMemo(() => {
    const map = new Map();
    const ascList = [...relatedRecords].sort((a, b) => Number(a.id) - Number(b.id));
    ascList.forEach((item, index) => {
      map.set(String(item.id), `#${index + 1}`);
    });
    return map;
  }, [relatedRecords]);

  const detailTerstruktur = useMemo(
    () => (currentRecord ? ekstrakDataTerstruktur(currentRecord) : null),
    [currentRecord]
  );

  function handleCetakKunjungan() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  return (
    <main className="form-page riwayat-page">
      <div className="riwayat-toolbar no-print">
        <Link href="/rekam-medis" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
          <span>Kembali ke Data Rekam Medis</span>
        </Link>

        <div className="riwayat-toolbar-actions">
          <button
            type="button"
            className="btn-secondary-outline"
            onClick={muatRiwayat}
            disabled={loading}
          >
            <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
            <span>Muat Ulang</span>
          </button>

          <button
            type="button"
            className="btn-submit"
            onClick={handleCetakKunjungan}
            disabled={loading || !currentRecord}
          >
            <i className="fa-solid fa-print" aria-hidden="true"></i>
            <span>Cetak Kunjungan Ini</span>
          </button>
        </div>
      </div>

      {loading ? (
        <section className="form-card riwayat-main-card">
          <p className="muted-note">Memuat detail rekam medis dan riwayat kunjungan...</p>
        </section>
      ) : errorMsg || !currentRecord ? (
        <section className="form-card riwayat-main-card">
          <div className="alert-error" role="alert">
            <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
            <span>{errorMsg || 'Data rekam medis tidak tersedia.'}</span>
          </div>
        </section>
      ) : (
        <>
          <section className="form-card riwayat-main-card print-area">
            {/* Kop Dokumen Khusus Cetak */}
            <div className="print-only-header">
              <h2>RINGKASAN REKAM MEDIS &amp; KUNJUNGAN PASIEN — SIMKLINIK</h2>
              <p>
                No. RM: {tampilStrip(patient?.no_rm)} | Kunjungan {nomorKunjungan} | Tanggal:{' '}
                {formatTanggalIndo(currentRecord.tgl_periksa)}
              </p>
            </div>

            {/* Header Identitas Pasien & Nomor Kunjungan */}
            <header className="riwayat-patient-header">
              <div className="riwayat-patient-identity">
                <div className="riwayat-badges">
                  <span className="riwayat-badge-rm">{tampilStrip(patient?.no_rm)}</span>
                  <span className="riwayat-badge-dot" aria-hidden="true">•</span>
                  <span className="riwayat-badge-visit">Kunjungan {nomorKunjungan}</span>
                </div>
                <h1 className="riwayat-patient-name">{tampilStrip(patient?.nama)}</h1>
                <p className="riwayat-patient-meta">
                  <span>Tanggal Pemeriksaan: {formatTanggalIndo(currentRecord.tgl_periksa)}</span>
                  {patient?.nik && <span>• NIK: {tampilStrip(patient.nik)}</span>}
                  {patient?.alergi && <span>• Alergi: {tampilStrip(patient.alergi)}</span>}
                </p>
              </div>

              <div className="riwayat-cost-box">
                <span className="riwayat-cost-label">Biaya Kunjungan Ini</span>
                <strong className="riwayat-cost-value">
                  {formatRupiah(detailTerstruktur.totalTagihan)}
                </strong>
              </div>
            </header>

            {/* Keluhan Utama / Anamnesa */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Keluhan Utama (Anamnesa)</h2>
              <p className="riwayat-block-text">{tampilStrip(currentRecord.keluhan)}</p>
            </div>

            {/* Tanda-Tanda Vital dan Antropometri */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Tanda-Tanda Vital dan Antropometri</h2>
              <div className="riwayat-ttv-grid">
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Tekanan Darah</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.tekananDarah}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Nadi</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.nadi}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Suhu Tubuh</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.suhuTubuh}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Frekuensi Pernapasan</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.frekuensiNapas}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">SpO₂</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.spo2}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Tinggi Badan (TB)</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.tinggiBadan}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Berat Badan (BB)</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.beratBadan}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">IMT / BMI</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.imt}</strong>
                </div>
              </div>
            </div>

            {/* Diagnosis */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Diagnosis</h2>
              <div className="riwayat-two-col">
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Diagnosis Utama</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.diagnosaUtama}</strong>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Diagnosis Tambahan</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.diagnosaTambahan}</strong>
                </div>
              </div>
            </div>

            {/* Pemeriksaan Fisik */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Pemeriksaan Fisik</h2>
              <div className="riwayat-fisik-grid">
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Keadaan Umum</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.keadaanUmum}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Kesadaran</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.kesadaran}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Kepala</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.kepala}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Mata dan THT</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.mataTht}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Jantung</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.jantung}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Paru</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.paru}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Abdomen</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.abdomen}</span>
                </div>
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Pemeriksaan Ekstremitas</span>
                  <span className="riwayat-kv-value">{detailTerstruktur.pemeriksaanFisik.ekstremitas}</span>
                </div>
              </div>
            </div>

            {/* Catatan / Edukasi */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Catatan / Edukasi</h2>
              <p className="riwayat-block-text">{detailTerstruktur.catatanEdukasi}</p>
            </div>

            {/* Tindakan Medis */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Tindakan Medis</h2>
              {detailTerstruktur.tindakanList.length === 0 ? (
                <p className="riwayat-empty-dash">-</p>
              ) : (
                <div className="riwayat-table-wrap">
                  <table className="riwayat-table">
                    <thead>
                      <tr>
                        <th>Nama Tindakan</th>
                        <th className="text-center">Jumlah</th>
                        <th className="text-right">Harga Satuan</th>
                        <th className="text-right">Subtotal Tindakan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailTerstruktur.tindakanList.map((item, i) => (
                        <tr key={i}>
                          <td>{tampilStrip(item.nama)}</td>
                          <td className="text-center">{item.jumlah ?? '-'}</td>
                          <td className="text-right">{formatRupiah(item.hargaSatuan)}</td>
                          <td className="text-right">{formatRupiah(item.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Resep Obat */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Resep Obat</h2>
              {detailTerstruktur.obatList.length === 0 ? (
                <p className="riwayat-empty-dash">-</p>
              ) : (
                <div className="riwayat-table-wrap">
                  <table className="riwayat-table">
                    <thead>
                      <tr>
                        <th>Nama Obat</th>
                        <th>Dosis</th>
                        <th className="text-center">Jumlah</th>
                        <th>Aturan Pakai</th>
                        <th className="text-right">Harga Satuan</th>
                        <th className="text-right">Subtotal Obat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailTerstruktur.obatList.map((item, i) => (
                        <tr key={i}>
                          <td>{tampilStrip(item.nama)}</td>
                          <td>{tampilStrip(item.dosis)}</td>
                          <td className="text-center">{item.jumlah ?? '-'}</td>
                          <td>{tampilStrip(item.aturanPakai)}</td>
                          <td className="text-right">{formatRupiah(item.hargaSatuan)}</td>
                          <td className="text-right">{formatRupiah(item.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Ringkasan Tagihan */}
            <div className="billing-summary riwayat-billing">
              <div className="billing-row">
                <span>Subtotal Tindakan</span>
                <span>{formatRupiah(detailTerstruktur.subtotalTindakan)}</span>
              </div>
              <div className="billing-row">
                <span>Subtotal Obat</span>
                <span>{formatRupiah(detailTerstruktur.subtotalObat)}</span>
              </div>
              <div className="billing-row billing-grand">
                <span>Total Tagihan Pemeriksaan</span>
                <strong>{formatRupiah(detailTerstruktur.totalTagihan)}</strong>
              </div>
            </div>
          </section>

          {/* Riwayat Kunjungan Terkait */}
          <section className="form-card riwayat-related-card no-print">
            <header className="riwayat-related-header">
              <h2 className="riwayat-related-title">
                Riwayat Kunjungan Terkait ({relatedRecords.length})
              </h2>
            </header>

            <div className="riwayat-related-list">
              {relatedRecords.map((item) => {
                const isSelected = String(item.id) === String(currentRecord.id);
                const parsedItem = ekstrakDataTerstruktur(item);
                const visitNo = nomorKunjunganMap.get(String(item.id)) || `#${item.id}`;

                return (
                  <article
                    key={item.id}
                    className={`riwayat-related-item ${isSelected ? 'is-selected' : ''}`}
                  >
                    <div className="riwayat-related-top">
                      <div className="riwayat-related-meta">
                        <i className="fa-regular fa-calendar" aria-hidden="true"></i>
                        <span>{formatTanggalIndo(item.tgl_periksa)}</span>
                        <span>•</span>
                        <span>Kunjungan {visitNo}</span>
                        {isSelected && (
                          <span className="riwayat-selected-tag">Kunjungan Dipilih</span>
                        )}
                      </div>

                      <div className="riwayat-related-actions">
                        {!isSelected && (
                          <Link
                            href={`/rekam-medis/${item.id}/riwayat`}
                            className="btn-detail-kunjungan"
                          >
                            Lihat Detail
                          </Link>
                        )}
                        {isSelected && (
                          <button
                            type="button"
                            className="btn-cetak-kecil"
                            onClick={handleCetakKunjungan}
                          >
                            <i className="fa-solid fa-print" aria-hidden="true"></i>
                            <span>Cetak</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="riwayat-related-diagnosis">
                      <strong>Diagnosis:</strong> {parsedItem.diagnosaUtama}
                    </div>

                    <div className="riwayat-related-complaint">
                      <strong>Keluhan Utama:</strong> {tampilStrip(item.keluhan)}
                    </div>

                    <div className="riwayat-related-total">
                      {formatRupiah(parsedItem.totalTagihan)}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}
    </main>
  );
}