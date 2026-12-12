'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { formatUkuranFile } from '@/lib/imageCompressor';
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

function splitTopLevel(str, delimiter) {
  const parts = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (ch === delimiter && depth === 0) {
      if (current.trim()) parts.push(current.trim());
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

function parseDaftarItem(rawText, tipe) {
  if (!rawText) return [];
  const parts = splitTopLevel(String(rawText), ',');

  return parts.map((part) => {
    const fullMatch = part.match(
      /^(.*?)\s*\((\d+)x\s*@\s*(Rp\s*[\d.,]+)\s*=\s*(Rp\s*[\d.,]+)\)\s*$/i
    );
    const manualMatch = part.match(
      /^(.*?)\s*\((\d+)x\s*=\s*(Rp\s*[\d.,]+)\)\s*$/i
    );
    const unitMatch = part.match(
      /^(.*?)\s*\((\d+)x\s*@\s*(Rp\s*[\d.,]+)\)\s*$/i
    );

    if (fullMatch || manualMatch || unitMatch) {
      let namaPenuh = '';
      let jumlah = 1;
      let hargaSatuan = 0;
      let subtotal = 0;

      if (fullMatch) {
        namaPenuh = fullMatch[1].trim();
        jumlah = Math.max(1, Number(fullMatch[2]) || 1);
        hargaSatuan = parseRupiahKeAngka(fullMatch[3]);
        subtotal = parseRupiahKeAngka(fullMatch[4]);
      } else if (manualMatch) {
        namaPenuh = manualMatch[1].trim();
        jumlah = Math.max(1, Number(manualMatch[2]) || 1);
        hargaSatuan = parseRupiahKeAngka(manualMatch[3]);
        subtotal = hargaSatuan;
      } else {
        namaPenuh = unitMatch[1].trim();
        jumlah = Math.max(1, Number(unitMatch[2]) || 1);
        hargaSatuan = parseRupiahKeAngka(unitMatch[3]);
        subtotal = jumlah * hargaSatuan;
      }

      if (tipe === 'obat') {
        const dosisMatch = namaPenuh.match(/\b(\d+\s*(?:mg|mcg|g|ml|iu|%))\b/i);
        const aturanMatch = namaPenuh.match(
          /\b(\d+\s*x\s*\d+(?:\s*(?:hari|jam))?|prn|bila perlu|sebelum makan|sesudah makan)\b/i
        );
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
  const ttvParsed = {};
  let tindakanParsed = [];
  let obatParsed = [];

  const firstOpen = rawDiagnosa.indexOf('(');
  const lastClose = rawDiagnosa.lastIndexOf(')');

  if (firstOpen !== -1 && lastClose > firstOpen) {
    const isiDalam = rawDiagnosa.slice(firstOpen + 1, lastClose).trim();
    const isStructuredMeta =
      /(?:^|\|\s*)(?:catatan|ttv\s*&\s*antropometri|tindakan|resep\s*obat|diagnosa\s*tambahan)\s*:/i.test(
        isiDalam
      );

    if (isStructuredMeta) {
      diagnosaUtama = rawDiagnosa.slice(0, firstOpen).trim() || '-';
      const segmenList = splitTopLevel(isiDalam, '|');

      for (const seg of segmenList) {
        if (/^catatan\s*:/i.test(seg)) {
          catatanParsed = seg.replace(/^catatan\s*:\s*/i, '').trim();
        } else if (/^ttv\s*&\s*antropometri\s*:/i.test(seg)) {
          const isiTtv = seg.replace(/^ttv\s*&\s*antropometri\s*:\s*/i, '').trim();
          splitTopLevel(isiTtv, ',').forEach((item) => {
            const trimmed = item.trim();
            if (/^td\s*:/i.test(trimmed)) {
              const tdVal = trimmed.replace(/^td\s*:\s*/i, '').trim();
              const tdParts = tdVal.replace(/\s*mmhg$/i, '').split('/');
              if (tdParts[0] && tdParts[0].trim() !== '-') ttvParsed.sistolik = tdParts[0].trim();
              if (tdParts[1] && tdParts[1].trim() !== '-') ttvParsed.diastolik = tdParts[1].trim();
            } else if (/^tb\s*:/i.test(trimmed)) {
              ttvParsed.tb = trimmed.replace(/^tb\s*:\s*/i, '').replace(/\s*cm$/i, '').trim();
            } else if (/^bb\s*:/i.test(trimmed)) {
              ttvParsed.bb = trimmed.replace(/^bb\s*:\s*/i, '').replace(/\s*kg$/i, '').trim();
            } else if (/^suhu\s*:/i.test(trimmed)) {
              ttvParsed.suhu = trimmed.replace(/^suhu\s*:\s*/i, '').replace(/\s*°?c$/i, '').trim();
            }
          });
        } else if (/^tindakan\s*:/i.test(seg)) {
          tindakanParsed = parseDaftarItem(
            seg.replace(/^tindakan\s*:\s*/i, '').trim(),
            'tindakan'
          );
        } else if (/^resep\s*obat\s*:/i.test(seg)) {
          obatParsed = parseDaftarItem(
            seg.replace(/^resep\s*obat\s*:\s*/i, '').trim(),
            'obat'
          );
        } else if (/^diagnosa\s*tambahan\s*:/i.test(seg)) {
          diagnosaTambahan = seg.replace(/^diagnosa\s*tambahan\s*:\s*/i, '').trim() || '-';
        }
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

  const tbNum = parseAngkaPositif(record?.tinggi_badan ?? ttvParsed.tb);
  const bbNum = parseAngkaPositif(record?.berat_badan ?? ttvParsed.bb);
  const suhuNum = parseAngkaPositif(record?.suhu_tubuh ?? ttvParsed.suhu);

  const totalTindakanHitung = tindakanParsed.reduce(
    (acc, item) => acc + Number(item.subtotal || 0),
    0
  );
  const totalObatHitung = obatParsed.reduce(
    (acc, item) => acc + Number(item.subtotal || 0),
    0
  );
  const totalTagihanDb = Number(record?.total_biaya);

  const subtotalTindakan =
    tindakanParsed.length > 0
      ? totalTindakanHitung
      : obatParsed.length === 0 && Number.isFinite(totalTagihanDb) && totalTagihanDb > 0
      ? totalTagihanDb
      : 0;

  const subtotalObat = obatParsed.length > 0 ? totalObatHitung : 0;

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
      tinggiBadan: tbNum ? `${tbNum} cm` : '-',
      beratBadan: bbNum ? `${bbNum} kg` : '-',
      suhuTubuh: suhuNum ? `${suhuNum} °C` : '-',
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
  const [fotoList, setFotoList] = useState([]);
  const [deletingFotoId, setDeletingFotoId] = useState(null);

  const muatRiwayat = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    setErrorMsg('');

    const [{ data: recData, error: recError }, { data: fotoData }] = await Promise.all([
      supabase
        .from('medical_records')
        .select('*')
        .eq('id', recordId)
        .single(),
      supabase
        .from('pemeriksaan_foto')
        .select('*')
        .eq('pemeriksaan_id', recordId)
        .order('id', { ascending: true }),
    ]);

    if (recError || !recData) {
      setErrorMsg(recError?.message || 'Data kunjungan tidak ditemukan.');
      setCurrentRecord(null);
      setPatient(null);
      setRelatedRecords([]);
      setFotoList([]);
      setLoading(false);
      return;
    }

    setCurrentRecord(recData);

    // Bangun URL publik storage untuk setiap foto
    const mappedFotos = (Array.isArray(fotoData) ? fotoData : []).map((f) => {
      const { data: pubData } = supabase.storage
        .from('pemeriksaan-foto')
        .getPublicUrl(f.path_file);
      return {
        ...f,
        publicUrl: pubData?.publicUrl || '',
      };
    });
    setFotoList(mappedFotos);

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

  async function handleHapusFoto(foto) {
    const yakin = window.confirm(
      `Hapus foto "${foto.nama_file}" dari dokumentasi pemeriksaan ini?`
    );
    if (!yakin) return;

    setDeletingFotoId(foto.id);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      const res = await fetch(`/api/rekam-medis/foto/${foto.id}`, {
        method: 'DELETE',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      const json = await res.json();

      if (!res.ok) {
        alert(json?.error || 'Gagal menghapus foto.');
      } else {
        setFotoList((prev) => prev.filter((item) => item.id !== foto.id));
      }
    } catch (err) {
      alert(err?.message || 'Gagal menghapus foto.');
    } finally {
      setDeletingFotoId(null);
    }
  }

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
                {formatTanggalIndo(currentRecord.created_at || currentRecord.tgl_periksa)}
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
                  <span>
                    Tanggal Pemeriksaan:{' '}
                    {formatTanggalIndo(currentRecord.created_at || currentRecord.tgl_periksa)}
                  </span>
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

            {/* Tanda-Tanda Vital dan Antropometri (Termasuk Suhu Tubuh) */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Tanda-Tanda Vital dan Antropometri</h2>
              <div className="riwayat-ttv-grid riwayat-ttv-grid-4">
                <div className="riwayat-kv-item">
                  <span className="riwayat-kv-label">Tekanan Darah</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.tekananDarah}</strong>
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
                  <span className="riwayat-kv-label">Suhu Tubuh</span>
                  <strong className="riwayat-kv-value">{detailTerstruktur.ttv.suhuTubuh}</strong>
                </div>
              </div>
            </div>

            {/* BARU: Dokumentasi Foto Pemeriksaan */}
            <div className="riwayat-block">
              <h2 className="riwayat-block-title">Dokumentasi Foto Pemeriksaan</h2>
              {fotoList.length === 0 ? (
                <p className="riwayat-empty-dash">-</p>
              ) : (
                <div className="riwayat-foto-grid">
                  {fotoList.map((foto) => (
                    <div key={foto.id} className="riwayat-foto-card">
                      <a
                        href={foto.publicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="riwayat-foto-link"
                        title="Klik untuk memperbesar foto"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={foto.publicUrl}
                          alt={foto.nama_file}
                          className="riwayat-foto-img"
                        />
                      </a>
                      <div className="riwayat-foto-caption">
                        <div className="riwayat-foto-info">
                          <span className="riwayat-foto-nama" title={foto.nama_file}>
                            {foto.nama_file}
                          </span>
                          <span className="riwayat-foto-ukuran">
                            {formatUkuranFile(foto.ukuran_file)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn-aksi-hapus no-print"
                          disabled={deletingFotoId === foto.id}
                          onClick={() => handleHapusFoto(foto)}
                          title="Hapus foto pemeriksaan"
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true"></i>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
                        <span>{formatTanggalIndo(item.created_at || item.tgl_periksa)}</span>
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