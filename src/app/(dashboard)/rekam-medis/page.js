'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import {
  formatUkuranFile,
  kompresFotoPemeriksaan,
  MAX_PHOTOS_PER_EXAM,
} from '@/lib/imageCompressor';
import '@/styles/pasien.css';
import '@/styles/form.css';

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

function parseAngkaRupiah(str) {
  const digits = String(str || '').replace(/[^\d]/g, '');
  return Number(digits || 0);
}

function parseAngkaPositif(val, min = 0.0001, max = 999999999) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str || str === '-') return null;
  const cleaned = str.replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num < min || num > max) return null;
  return num;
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

function formatTekananDarah(sistolik, diastolik) {
  const sis = parseAngkaPositif(sistolik, 1, 400);
  const dia = parseAngkaPositif(diastolik, 1, 300);
  if (!sis && !dia) return '-';
  if (sis && dia) return `${Math.round(sis)}/${Math.round(dia)} mmHg`;
  if (sis) return `Sistolik ${Math.round(sis)} mmHg (Diastolik -)`;
  return `Diastolik ${Math.round(dia)} mmHg (Sistolik -)`;
}

function normalisasiTeksOpsional(val) {
  const trimmed = String(val ?? '').trim();
  if (!trimmed || trimmed === '-') return null;
  return trimmed;
}

function parseListItem(partText, tipe = 'tindakan') {
  const clean = String(partText || '').trim();

  const fullMatch = clean.match(/^(.*?)\s*\((\d+)x\s*@\s*([^=]+?)\s*=\s*([^\)]+)\)\s*$/i);
  if (fullMatch) {
    return {
      nama: fullMatch[1].trim(),
      jumlah: Math.max(1, Number(fullMatch[2]) || 1),
      harga: parseAngkaRupiah(fullMatch[3]),
      subtotal: parseAngkaRupiah(fullMatch[4]),
    };
  }

  const manualMatch = clean.match(/^(.*?)\s*\((\d+)x\s*=\s*([^\)]+)\)\s*$/i);
  if (manualMatch) {
    const val = parseAngkaRupiah(manualMatch[3]);
    return {
      nama: manualMatch[1].trim(),
      jumlah: Math.max(1, Number(manualMatch[2]) || 1),
      harga: val,
      subtotal: val,
    };
  }

  const unitMatch = clean.match(/^(.*?)\s*\((\d+)x\s*@\s*([^\)]+)\)\s*$/i);
  if (unitMatch) {
    const qty = Math.max(1, Number(unitMatch[2]) || 1);
    const unitPrice = parseAngkaRupiah(unitMatch[3]);
    return {
      nama: unitMatch[1].trim(),
      jumlah: qty,
      harga: unitPrice,
      subtotal: tipe === 'obat' ? unitPrice * qty : unitPrice,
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

function parseDiagnosaGabungan(rawDiagnosa, fallbackTotal, record = {}) {
  const teks = String(rawDiagnosa || '').trim();
  const firstOpen = teks.indexOf('(');
  const lastClose = teks.lastIndexOf(')');

  let diagnosaInti = teks;
  let catatan = record.catatan_dokter ? String(record.catatan_dokter) : '';
  const treatments = [];
  const medicines = [];

  const ttvParsed = {
    sistolik:
      record.tekanan_darah_sistolik !== null && record.tekanan_darah_sistolik !== undefined
        ? String(record.tekanan_darah_sistolik)
        : '',
    diastolik:
      record.tekanan_darah_diastolik !== null && record.tekanan_darah_diastolik !== undefined
        ? String(record.tekanan_darah_diastolik)
        : '',
    tb:
      record.tinggi_badan !== null && record.tinggi_badan !== undefined
        ? String(record.tinggi_badan)
        : '',
    bb:
      record.berat_badan !== null && record.berat_badan !== undefined
        ? String(record.berat_badan)
        : '',
    suhu:
      record.suhu_tubuh !== null && record.suhu_tubuh !== undefined
        ? String(record.suhu_tubuh)
        : '',
  };

  if (firstOpen !== -1 && lastClose > firstOpen) {
    const isiDalam = teks.slice(firstOpen + 1, lastClose).trim();
    const isStructuredMeta =
      /(?:^|\|\s*)(?:catatan|ttv\s*&\s*antropometri|tindakan|resep\s*obat)\s*:/i.test(isiDalam);

    if (isStructuredMeta) {
      diagnosaInti = teks.slice(0, firstOpen).trim();
      const segmenList = splitTopLevelPipe(isiDalam);

      for (const segmen of segmenList) {
        if (/^catatan\s*:/i.test(segmen)) {
          if (!catatan) {
            catatan = segmen.replace(/^catatan\s*:/i, '').trim();
          }
        } else if (/^ttv\s*&\s*antropometri\s*:/i.test(segmen)) {
          const isiTtv = segmen.replace(/^ttv\s*&\s*antropometri\s*:/i, '').trim();
          splitTopLevelComma(isiTtv).forEach((part) => {
            const p = part.trim();
            if (!ttvParsed.sistolik && !ttvParsed.diastolik && /^td\s*:/i.test(p)) {
              const tdVal = p.replace(/^td\s*:/i, '').replace(/\s*mmhg$/i, '').trim();
              const tdParts = tdVal.split('/');
              if (tdParts[0] && tdParts[0].trim() !== '-') {
                const sNum = parseAngkaPositif(tdParts[0]);
                if (sNum) ttvParsed.sistolik = String(Math.round(sNum));
              }
              if (tdParts[1] && tdParts[1].trim() !== '-') {
                const dNum = parseAngkaPositif(tdParts[1]);
                if (dNum) ttvParsed.diastolik = String(Math.round(dNum));
              }
            } else if (!ttvParsed.tb && /^tb\s*:/i.test(p)) {
              const tbNum = parseAngkaPositif(p.replace(/^tb\s*:/i, ''));
              if (tbNum) ttvParsed.tb = String(tbNum);
            } else if (!ttvParsed.bb && /^bb\s*:/i.test(p)) {
              const bbNum = parseAngkaPositif(p.replace(/^bb\s*:/i, ''));
              if (bbNum) ttvParsed.bb = String(bbNum);
            } else if (!ttvParsed.suhu && /^suhu\s*:/i.test(p)) {
              const suhuNum = parseAngkaPositif(p.replace(/^suhu\s*:/i, ''), 30, 45);
              if (suhuNum) ttvParsed.suhu = String(suhuNum);
            }
          });
        } else if (/^tindakan\s*:/i.test(segmen)) {
          const isiTindakan = segmen.replace(/^tindakan\s*:/i, '').trim();
          if (isiTindakan) {
            splitTopLevelComma(isiTindakan).forEach((item) => {
              const parsed = parseListItem(item, 'tindakan');
              if (parsed.nama) treatments.push(parsed);
            });
          }
        } else if (/^resep\s*obat\s*:/i.test(segmen)) {
          const isiObat = segmen.replace(/^resep\s*obat\s*:/i, '').trim();
          if (isiObat) {
            splitTopLevelComma(isiObat).forEach((item) => {
              const parsed = parseListItem(item, 'obat');
              if (parsed.nama) medicines.push(parsed);
            });
          }
        }
      }
    }
  }

  return {
    diagnosa: diagnosaInti === '-' ? '' : diagnosaInti,
    catatan: catatan === '-' ? '' : catatan,
    ttv: ttvParsed,
    treatments,
    medicines,
    fallbackTotal: Number(fallbackTotal || 0),
  };
}

function ambilKeyTanggalRm(item) {
  const raw = item.created_at || item.tgl_periksa || item.tanggal || '';
  if (!raw) return '';

  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function DaftarRekamMedisPage() {
  const [records, setRecords] = useState([]);
  const [keyword, setKeyword] = useState('');
  const [tglDari, setTglDari] = useState('');
  const [tglSampai, setTglSampai] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const fileInputEditRef = useRef(null);

  const [editingRecord, setEditingRecord] = useState(null);
  const [editForm, setEditForm] = useState({
    keluhan: '',
    diagnosa: '',
    catatan: '',
    manualBiaya: 0,
    tensi_sistolik: '',
    tensi_diastolik: '',
    tinggi_badan: '',
    berat_badan: '',
    suhu_tubuh: '',
  });
  const [editTreatments, setEditTreatments] = useState([]);
  const [editMedicines, setEditMedicines] = useState([]);

  // State Foto Pemeriksaan di Modal Edit
  const [loadingFotoEdit, setLoadingFotoEdit] = useState(false);
  const [existingFotosEdit, setExistingFotosEdit] = useState([]);
  const [deletedFotoIdsEdit, setDeletedFotoIdsEdit] = useState([]);
  const [newFotoItemsEdit, setNewFotoItemsEdit] = useState([]);
  const [isCompressingEdit, setIsCompressingEdit] = useState(false);
  const [isDragOverEdit, setIsDragOverEdit] = useState(false);
  const [fotoErrorEditMsg, setFotoErrorEditMsg] = useState('');
  const [modalEditErrorMsg, setModalEditErrorMsg] = useState('');

  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  function resetFilterRm() {
    setKeyword('');
    setTglDari('');
    setTglSampai('');
  }

  const adaFilterAktif = Boolean(keyword.trim() || tglDari || tglSampai);

  async function ambilRekamMedis() {
    setLoading(true);
    setErrorMsg('');

    const [resRecords, resPatients] = await Promise.all([
      supabase
        .from('medical_records')
        .select('*')
        .order('id', { ascending: false }),
      supabase
        .from('patients')
        .select('id, no_rm, nama'),
    ]);

    if (resRecords.error) {
      setErrorMsg(`Gagal memuat rekam medis: ${resRecords.error.message}`);
      setRecords([]);
      setLoading(false);
      return;
    }

    const mapPasien = new Map();
    (resPatients.data || []).forEach((p) => {
      mapPasien.set(String(p.id), p);
    });

    const gabungan = (resRecords.data || []).map((r) => ({
      ...r,
      patient: mapPasien.get(String(r.patient_id)) || null,
    }));

    setRecords(gabungan);
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    ambilRekamMedis();
  }, []);

  function bersihkanObjectUrlBaru(items) {
    (items || []).forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
  }

  async function bukaEdit(item) {
    setInfoMsg('');
    setErrorMsg('');
    setModalEditErrorMsg('');
    setFotoErrorEditMsg('');
    bersihkanObjectUrlBaru(newFotoItemsEdit);
    setNewFotoItemsEdit([]);
    setDeletedFotoIdsEdit([]);
    setExistingFotosEdit([]);
    setEditingRecord(item);

    const parsed = parseDiagnosaGabungan(item.diagnosa, item.total_biaya, item);
    const subtotalParsed =
      parsed.treatments.reduce((s, t) => s + t.harga * t.jumlah, 0) +
      parsed.medicines.reduce((s, m) => s + Number(m.subtotal || 0), 0);

    const selisihBiaya =
      parsed.treatments.length === 0 && parsed.medicines.length === 0
        ? parsed.fallbackTotal
        : Math.max(0, parsed.fallbackTotal - subtotalParsed);

    setEditForm({
      keluhan: item.keluhan && item.keluhan !== '-' ? item.keluhan : '',
      diagnosa: parsed.diagnosa || '',
      catatan: parsed.catatan || '',
      manualBiaya: selisihBiaya,
      tensi_sistolik: parsed.ttv.sistolik || '',
      tensi_diastolik: parsed.ttv.diastolik || '',
      tinggi_badan: parsed.ttv.tb || '',
      berat_badan: parsed.ttv.bb || '',
      suhu_tubuh: parsed.ttv.suhu || '',
    });
    setEditTreatments(parsed.treatments);
    setEditMedicines(parsed.medicines);

    // Ambil dokumentasi foto yang sudah tersimpan untuk pemeriksaan ini
    setLoadingFotoEdit(true);
    const { data: fotoRows, error: fotoErr } = await supabase
      .from('pemeriksaan_foto')
      .select('*')
      .eq('pemeriksaan_id', item.id)
      .order('id', { ascending: true });

    if (!fotoErr && Array.isArray(fotoRows)) {
      const mapped = fotoRows.map((f) => {
        const { data: pubData } = supabase.storage
          .from('pemeriksaan-foto')
          .getPublicUrl(f.path_file);
        return {
          ...f,
          publicUrl: pubData?.publicUrl || '',
        };
      });
      setExistingFotosEdit(mapped);
    }
    setLoadingFotoEdit(false);
  }

  function tutupEdit() {
    if (savingEdit || isCompressingEdit) return;
    bersihkanObjectUrlBaru(newFotoItemsEdit);
    setNewFotoItemsEdit([]);
    setDeletedFotoIdsEdit([]);
    setExistingFotosEdit([]);
    setModalEditErrorMsg('');
    setFotoErrorEditMsg('');
    setEditingRecord(null);
  }

  function ubahAngkaEdit(field, raw, options) {
    const hasil = bersihkanInputAngka(raw, options);
    if (hasil === null) return;
    setEditForm((prev) => ({ ...prev, [field]: hasil }));
  }

  const totalFotoAktifEdit = existingFotosEdit.length + newFotoItemsEdit.length;

  async function prosesFileFotoEdit(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setFotoErrorEditMsg('');

    const sisaSlot = MAX_PHOTOS_PER_EXAM - totalFotoAktifEdit;
    if (sisaSlot <= 0) {
      setFotoErrorEditMsg(`Maksimal ${MAX_PHOTOS_PER_EXAM} foto untuk setiap pemeriksaan.`);
      return;
    }

    const filesToProcess = files.slice(0, sisaSlot);
    if (files.length > sisaSlot) {
      setFotoErrorEditMsg(
        `Hanya ${sisaSlot} foto pertama yang diproses karena batas maksimal ${MAX_PHOTOS_PER_EXAM} foto.`
      );
    }

    setIsCompressingEdit(true);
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
      setNewFotoItemsEdit((prev) => [...prev, ...hasilKompres]);
    }
    if (pesanErrorList.length > 0) {
      setFotoErrorEditMsg(pesanErrorList.join(' '));
    }

    setIsCompressingEdit(false);
    if (fileInputEditRef.current) fileInputEditRef.current.value = '';
  }

  function tandaiHapusFotoLamaEdit(fotoId) {
    setFotoErrorEditMsg('');
    setExistingFotosEdit((prev) => prev.filter((item) => item.id !== fotoId));
    setDeletedFotoIdsEdit((prev) => [...prev, fotoId]);
  }

  function hapusFotoBaruEdit(id) {
    setFotoErrorEditMsg('');
    setNewFotoItemsEdit((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }

  function tambahTindakanEdit() {
    setEditTreatments((prev) => [...prev, { nama: '', jumlah: 1, harga: 0 }]);
  }

  function ubahTindakanEdit(index, field, value) {
    setEditTreatments((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'nama') return { ...item, nama: value };
        if (field === 'jumlah') return { ...item, jumlah: Math.max(1, Number(value) || 1) };
        if (field === 'harga') return { ...item, harga: Math.max(0, Number(value) || 0) };
        return item;
      })
    );
  }

  function hapusTindakanEdit(index) {
    setEditTreatments((prev) => prev.filter((_, idx) => idx !== index));
  }

  function tambahObatEdit() {
    setEditMedicines((prev) => [...prev, { nama: '', jumlah: 1, subtotal: 0 }]);
  }

  function ubahObatEdit(index, field, value) {
    setEditMedicines((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'nama') return { ...item, nama: value };
        if (field === 'jumlah') return { ...item, jumlah: Math.max(1, Number(value) || 1) };
        if (field === 'subtotal') return { ...item, subtotal: Math.max(0, Number(value) || 0) };
        return item;
      })
    );
  }

  function hapusObatEdit(index) {
    setEditMedicines((prev) => prev.filter((_, idx) => idx !== index));
  }

  const tekananDarahEditTampil = useMemo(
    () => formatTekananDarah(editForm.tensi_sistolik, editForm.tensi_diastolik),
    [editForm.tensi_sistolik, editForm.tensi_diastolik]
  );

  const totalTindakanEdit = useMemo(
    () =>
      editTreatments.reduce(
        (sum, item) => sum + Number(item.harga || 0) * Number(item.jumlah || 1),
        0
      ),
    [editTreatments]
  );

  const totalObatEdit = useMemo(
    () => editMedicines.reduce((sum, item) => sum + Number(item.subtotal || 0), 0),
    [editMedicines]
  );

  const grandTotalEdit =
    totalTindakanEdit + totalObatEdit + Number(editForm.manualBiaya || 0);

  async function simpanEdit(e) {
    e.preventDefault();
    if (!editingRecord) return;

    setModalEditErrorMsg('');
    setErrorMsg('');

    if (isCompressingEdit) {
      setModalEditErrorMsg('Harap tunggu hingga proses kompresi foto selesai.');
      return;
    }

    // Validasi Suhu Tubuh (opsional, rentang 30.0 - 45.0 °C)
    const suhuTrimmed = String(editForm.suhu_tubuh ?? '').trim();
    let suhuVal = null;
    if (suhuTrimmed && suhuTrimmed !== '-') {
      suhuVal = parseAngkaPositif(suhuTrimmed, 30, 45);
      if (suhuVal === null) {
        setModalEditErrorMsg(
          'Suhu tubuh tidak valid. Masukkan angka antara 30.0 hingga 45.0 °C (contoh: 36.5).'
        );
        return;
      }
      suhuVal = Number(suhuVal.toFixed(1));
    }

    setSavingEdit(true);

    const validTreatments = editTreatments.filter((t) => String(t.nama || '').trim() !== '');
    const validMedicines = editMedicines.filter((m) => String(m.nama || '').trim() !== '');

    const sisVal = parseAngkaPositif(editForm.tensi_sistolik, 1, 400);
    const diaVal = parseAngkaPositif(editForm.tensi_diastolik, 1, 300);
    const tbVal = parseAngkaPositif(editForm.tinggi_badan, 1, 300);
    const bbVal = parseAngkaPositif(editForm.berat_badan, 1, 500);

    const ringkasanTtv = [
      sisVal || diaVal ? `TD: ${tekananDarahEditTampil}` : null,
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
      normalisasiTeksOpsional(editForm.catatan)
        ? `Catatan: ${normalisasiTeksOpsional(editForm.catatan)}`
        : '',
      ringkasanTtv ? `TTV & Antropometri: ${ringkasanTtv}` : '',
      ringkasanTindakan,
      ringkasanObat,
    ]
      .filter(Boolean)
      .join(' | ');

    const diagnosaInti = normalisasiTeksOpsional(editForm.diagnosa) || '-';
    const diagnosaFinal = infoTambahan
      ? `${diagnosaInti} (${infoTambahan})`
      : diagnosaInti;

    try {
      const formData = new FormData();
      if (editingRecord.patient_id) {
        formData.append('patient_id', String(editingRecord.patient_id));
      }
      if (editingRecord.tgl_periksa) {
        formData.append('tgl_periksa', String(editingRecord.tgl_periksa).slice(0, 10));
      }
      formData.append('keluhan', normalisasiTeksOpsional(editForm.keluhan) || '-');
      formData.append('diagnosa', diagnosaFinal);
      formData.append('total_biaya', String(grandTotalEdit));

      if (sisVal !== null) formData.append('tekanan_darah_sistolik', String(sisVal));
      if (diaVal !== null) formData.append('tekanan_darah_diastolik', String(diaVal));
      if (tbVal !== null) formData.append('tinggi_badan', String(tbVal));
      if (bbVal !== null) formData.append('berat_badan', String(bbVal));
      if (suhuVal !== null) formData.append('suhu_tubuh', String(suhuVal));

      const catatanBersih = normalisasiTeksOpsional(editForm.catatan);
      if (catatanBersih) formData.append('catatan_dokter', catatanBersih);

      if (deletedFotoIdsEdit.length > 0) {
        formData.append('deleted_foto_ids', JSON.stringify(deletedFotoIdsEdit));
      }

      newFotoItemsEdit.forEach((item) => {
        formData.append('fotos', item.file, item.namaFile);
      });

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      const response = await fetch(`/api/rekam-medis/${editingRecord.id}`, {
        method: 'PUT',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: formData,
      });

      const result = await response.json();

      setSavingEdit(false);

      if (!response.ok) {
        setModalEditErrorMsg(result?.error || 'Gagal memperbarui rekam medis.');
        return;
      }

      bersihkanObjectUrlBaru(newFotoItemsEdit);
      setNewFotoItemsEdit([]);
      setDeletedFotoIdsEdit([]);
      setExistingFotosEdit([]);
      setEditingRecord(null);
      setInfoMsg('Data rekam medis berhasil diperbarui.');
      await ambilRekamMedis();
    } catch (err) {
      setSavingEdit(false);
      setModalEditErrorMsg(
        err?.message || 'Terjadi kesalahan jaringan saat memperbarui rekam medis.'
      );
    }
  }

  async function handleHapus(item) {
    const namaPasien = item.patient?.nama || 'pasien';
    const yakin = window.confirm(
      `Hapus data rekam medis #${item.id} milik "${namaPasien}"? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!yakin) return;

    setDeletingId(item.id);
    setErrorMsg('');
    setInfoMsg('');

    // Hapus file foto di Supabase Storage terlebih dahulu jika ada
    const { data: fotoList } = await supabase
      .from('pemeriksaan_foto')
      .select('path_file')
      .eq('pemeriksaan_id', item.id);

    if (Array.isArray(fotoList) && fotoList.length > 0) {
      const paths = fotoList.map((f) => f.path_file).filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from('pemeriksaan-foto').remove(paths);
      }
      await supabase.from('pemeriksaan_foto').delete().eq('pemeriksaan_id', item.id);
    }

    const { error } = await supabase
      .from('medical_records')
      .delete()
      .eq('id', item.id);

    setDeletingId(null);

    if (error) {
      setErrorMsg(`Gagal menghapus rekam medis: ${error.message}`);
      return;
    }

    setInfoMsg('Data rekam medis berhasil dihapus.');
    setRecords((prev) => prev.filter((r) => r.id !== item.id));
  }

  const filtered = records.filter((item) => {
    const q = keyword.trim().toLowerCase();
    if (q) {
      const nama = String(
        item.nama_pasien || item.patient?.nama || item.patients?.nama || ''
      ).toLowerCase();
      const noRm = String(
        item.no_rm || item.patient?.no_rm || item.patients?.no_rm || ''
      ).toLowerCase();
      const diagnosa = String(item.diagnosa || '').toLowerCase();
      const keluhan = String(item.keluhan || '').toLowerCase();
      const cocokKeyword =
        nama.includes(q) || noRm.includes(q) || diagnosa.includes(q) || keluhan.includes(q);
      if (!cocokKeyword) return false;
    }

    if (tglDari || tglSampai) {
      const tglItem = ambilKeyTanggalRm(item);
      if (!tglItem) return false;
      if (tglDari && tglItem < tglDari) return false;
      if (tglSampai && tglItem > tglSampai) return false;
    }

    return true;
  });

  return (
    <main className="pasien-page">
      <header className="pasien-header">
        <div>
          <h1 className="pasien-title">Data Rekam Medis</h1>
          <p className="pasien-subtitle">
            Daftar seluruh pemeriksaan, diagnosa, dan rincian biaya kunjungan pasien
          </p>
        </div>
        <div className="pasien-actions">
          <button
            type="button"
            className="btn-outline"
            onClick={ambilRekamMedis}
            disabled={loading}
          >
            <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
            <span>Muat Ulang</span>
          </button>
          <Link href="/rekam-medis/baru" className="btn-solid">
            <i className="fa-solid fa-stethoscope" aria-hidden="true"></i>
            <span>Pemeriksaan Baru</span>
          </Link>
        </div>
      </header>

      {errorMsg && (
        <div className="alert-error pasien-alert-spaced" role="alert">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div className="alert-success pasien-alert-spaced" role="status">
          <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
          <span>{infoMsg}</span>
        </div>
      )}

      <section className="rm-search-card">
        <div className="rm-search-filter-bar">
          <div className="rm-search-input-wrap">
            <i className="fa-solid fa-magnifying-glass rm-search-ico" aria-hidden="true"></i>
            <input
              type="text"
              className="rm-search-input"
              placeholder="Cari berdasarkan No. RM, Nama Pasien, atau Diagnosa..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            {keyword && (
              <button
                type="button"
                className="rm-clear-btn"
                onClick={() => setKeyword('')}
                aria-label="Hapus pencarian"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            )}
          </div>

          <div className="rm-date-filter-row">
            <div className="rm-date-filter-group">
              <label htmlFor="rm-tgl-dari" className="rm-date-filter-label">
                Dari Tanggal
              </label>
              <input
                id="rm-tgl-dari"
                type="date"
                className="rm-date-filter-input"
                value={tglDari}
                onChange={(e) => setTglDari(e.target.value)}
              />
            </div>

            <div className="rm-date-filter-group">
              <label htmlFor="rm-tgl-sampai" className="rm-date-filter-label">
                Sampai Tanggal
              </label>
              <input
                id="rm-tgl-sampai"
                type="date"
                className="rm-date-filter-input"
                value={tglSampai}
                onChange={(e) => setTglSampai(e.target.value)}
              />
            </div>

            {adaFilterAktif && (
              <button
                type="button"
                className="rm-btn-reset-filter"
                onClick={resetFilterRm}
              >
                <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="list-card">
        <div className="table-wrap">
          <table className="pasien-table">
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
                  <td colSpan={6} className="table-info">
                    Memuat data rekam medis...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-info">
                    Belum ada data rekam medis.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id}>
                    <td className="mono-cell">
                      {formatTanggal(item.created_at || item.tgl_periksa || item.tanggal)}
                    </td>
                    <td className="mono-cell">{item.patient?.no_rm || '-'}</td>
                    <td className="name-cell">{item.patient?.nama || '-'}</td>
                    <td>{item.diagnosa || '-'}</td>
                    <td className="mono-cell">{formatRupiah(item.total_biaya)}</td>
                    <td className="aksi-cell">
                      <Link
                        href={`/rekam-medis/${item.id}/riwayat`}
                        className="link-detail"
                      >
                        <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
                        <span>Riwayat</span>
                      </Link>
                      <Link
                        href={`/rekam-medis/${item.id}/cetak`}
                        className="link-periksa"
                      >
                        <i className="fa-solid fa-print" aria-hidden="true"></i>
                        <span>Cetak</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => bukaEdit(item)}
                        className="btn-aksi-edit"
                      >
                        <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHapus(item)}
                        disabled={deletingId === item.id}
                        className="btn-aksi-hapus"
                      >
                        <i className="fa-solid fa-trash" aria-hidden="true"></i>
                        <span>{deletingId === item.id ? 'Menghapus...' : 'Hapus'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {editingRecord && (
        <div
          className="pasien-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-edit-rm-title"
        >
          <div className="pasien-modal-card pasien-modal-card-wide">
            <h2 id="modal-edit-rm-title" className="pasien-modal-title">
              Edit Rekam Medis — {editingRecord.patient?.nama || 'Pasien'}
            </h2>

            {modalEditErrorMsg && (
              <div className="alert-error" role="alert" style={{ marginBottom: 14 }}>
                <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                <span>{modalEditErrorMsg}</span>
              </div>
            )}

            <form onSubmit={simpanEdit} noValidate>
              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-rm-keluhan">Keluhan Utama (Anamnesa)</label>
                  <textarea
                    id="edit-rm-keluhan"
                    rows={2}
                    placeholder="Contoh: Demam sejak 2 hari lalu, pusing, batuk kering... (opsional)"
                    value={editForm.keluhan}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, keluhan: e.target.value }))
                    }
                  />
                </div>
              </div>

              {/* Tanda-Tanda Vital dan Antropometri (termasuk Suhu Tubuh) */}
              <div className="rm-edit-section">
                <div className="rm-edit-section-head">
                  <div>
                    <h3>Tanda-Tanda Vital dan Antropometri</h3>
                  </div>
                </div>

                <div className="ttv-grid ttv-grid-4">
                  <div className="form-group ttv-td-group">
                    <label htmlFor="edit-rm-tensi-sistolik">Tekanan Darah (mmHg)</label>
                    <div className="td-pair-wrap">
                      <input
                        id="edit-rm-tensi-sistolik"
                        type="text"
                        inputMode="numeric"
                        placeholder="120"
                        aria-label="Tekanan Darah Sistolik (mmHg)"
                        value={editForm.tensi_sistolik}
                        onChange={(e) =>
                          ubahAngkaEdit('tensi_sistolik', e.target.value, { maxLength: 3 })
                        }
                      />
                      <span className="td-slash" aria-hidden="true">/</span>
                      <input
                        id="edit-rm-tensi-diastolik"
                        type="text"
                        inputMode="numeric"
                        placeholder="80"
                        aria-label="Tekanan Darah Diastolik (mmHg)"
                        value={editForm.tensi_diastolik}
                        onChange={(e) =>
                          ubahAngkaEdit('tensi_diastolik', e.target.value, { maxLength: 3 })
                        }
                      />
                      <span className="td-unit">mmHg</span>
                    </div>
                    <span className="field-meta">Tampilan: {tekananDarahEditTampil}</span>
                  </div>

                  <div className="form-group">
                    <label htmlFor="edit-rm-tb">Tinggi Badan / TB (cm)</label>
                    <input
                      id="edit-rm-tb"
                      type="text"
                      inputMode="decimal"
                      placeholder="Contoh: 165"
                      value={editForm.tinggi_badan}
                      onChange={(e) =>
                        ubahAngkaEdit('tinggi_badan', e.target.value, {
                          maxLength: 5,
                          allowDecimal: true,
                        })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="edit-rm-bb">Berat Badan / BB (kg)</label>
                    <input
                      id="edit-rm-bb"
                      type="text"
                      inputMode="decimal"
                      placeholder="Contoh: 60"
                      value={editForm.berat_badan}
                      onChange={(e) =>
                        ubahAngkaEdit('berat_badan', e.target.value, {
                          maxLength: 5,
                          allowDecimal: true,
                        })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="edit-rm-suhu">Suhu Tubuh (°C)</label>
                    <div className="input-unit-wrap">
                      <input
                        id="edit-rm-suhu"
                        type="text"
                        inputMode="decimal"
                        placeholder="Contoh: 36.5"
                        value={editForm.suhu_tubuh}
                        onChange={(e) =>
                          ubahAngkaEdit('suhu_tubuh', e.target.value, {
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

              {/* Dokumentasi Foto Pemeriksaan */}
              <div className="rm-edit-section">
                <div className="rm-edit-section-head">
                  <div>
                    <h3>Dokumentasi Foto Pemeriksaan</h3>
                    <p className="rm-muted" style={{ marginTop: 2 }}>
                      Opsional • Maksimal {MAX_PHOTOS_PER_EXAM} foto total (JPG, JPEG, PNG, WEBP, maks. 10 MB/foto)
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-outline rm-btn-sm"
                    disabled={
                      loadingFotoEdit ||
                      isCompressingEdit ||
                      totalFotoAktifEdit >= MAX_PHOTOS_PER_EXAM
                    }
                    onClick={() => fileInputEditRef.current?.click()}
                  >
                    <i className="fa-solid fa-camera" aria-hidden="true"></i>
                    <span>Pilih Foto</span>
                  </button>
                </div>

                <input
                  ref={fileInputEditRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => prosesFileFotoEdit(e.target.files)}
                />

                {loadingFotoEdit ? (
                  <p className="rm-muted">Memuat dokumentasi foto tersimpan...</p>
                ) : (
                  <>
                    <div
                      role="button"
                      tabIndex={0}
                      className={`foto-dropzone ${isDragOverEdit ? 'is-dragover' : ''} ${
                        totalFotoAktifEdit >= MAX_PHOTOS_PER_EXAM ? 'is-disabled' : ''
                      }`}
                      onClick={() => {
                        if (!isCompressingEdit && totalFotoAktifEdit < MAX_PHOTOS_PER_EXAM) {
                          fileInputEditRef.current?.click();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (
                          (e.key === 'Enter' || e.key === ' ') &&
                          !isCompressingEdit &&
                          totalFotoAktifEdit < MAX_PHOTOS_PER_EXAM
                        ) {
                          e.preventDefault();
                          fileInputEditRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (totalFotoAktifEdit < MAX_PHOTOS_PER_EXAM) setIsDragOverEdit(true);
                      }}
                      onDragLeave={() => setIsDragOverEdit(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragOverEdit(false);
                        if (totalFotoAktifEdit < MAX_PHOTOS_PER_EXAM) {
                          prosesFileFotoEdit(e.dataTransfer.files);
                        }
                      }}
                    >
                      <div className="foto-dropzone-icon">
                        <i className="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i>
                      </div>
                      <p className="foto-dropzone-title">
                        Seret &amp; lepaskan foto di sini, atau klik untuk menambah foto
                      </p>
                      <p className="foto-dropzone-desc">
                        Total terpasang {totalFotoAktifEdit} dari {MAX_PHOTOS_PER_EXAM} foto
                      </p>

                      {isCompressingEdit && (
                        <div className="foto-compress-status" role="status">
                          <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                          <span>Mengompres foto secara otomatis...</span>
                        </div>
                      )}
                    </div>

                    {fotoErrorEditMsg && (
                      <div className="alert-error" role="alert" style={{ marginTop: 10 }}>
                        <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                        <span>{fotoErrorEditMsg}</span>
                      </div>
                    )}

                    {(existingFotosEdit.length > 0 || newFotoItemsEdit.length > 0) && (
                      <div className="foto-preview-grid">
                        {/* Foto yang sudah tersimpan di database */}
                        {existingFotosEdit.map((foto) => (
                          <div key={`existing-${foto.id}`} className="foto-preview-card">
                            <div className="foto-preview-thumb-wrap">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={foto.publicUrl}
                                alt={foto.nama_file}
                                className="foto-preview-thumb"
                              />
                              <button
                                type="button"
                                className="foto-preview-remove"
                                onClick={() => tandaiHapusFotoLamaEdit(foto.id)}
                                title="Hapus foto tersimpan"
                                aria-label={`Hapus foto ${foto.nama_file}`}
                              >
                                <i className="fa-solid fa-trash" aria-hidden="true"></i>
                              </button>
                            </div>
                            <div className="foto-preview-meta">
                              <span className="foto-preview-name" title={foto.nama_file}>
                                {foto.nama_file}
                              </span>
                              <span className="foto-preview-size">
                                Tersimpan • <strong>{formatUkuranFile(foto.ukuran_file)}</strong>
                              </span>
                            </div>
                          </div>
                        ))}

                        {/* Foto baru yang baru saja dipilih & dikompres */}
                        {newFotoItemsEdit.map((item) => (
                          <div key={`new-${item.id}`} className="foto-preview-card">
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
                                onClick={() => hapusFotoBaruEdit(item.id)}
                                title="Batal unggah foto ini"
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
                                <i className="fa-solid fa-check" aria-hidden="true"></i> Baru (Terkompres)
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-rm-diagnosa">Diagnosa</label>
                  <input
                    id="edit-rm-diagnosa"
                    type="text"
                    placeholder="Contoh: ISPA Akut / Observasi Febris (opsional)"
                    value={editForm.diagnosa}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, diagnosa: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-rm-catatan">Catatan / Edukasi</label>
                  <textarea
                    id="edit-rm-catatan"
                    rows={2}
                    placeholder="Anjuran istirahat, aturan minum obat, kontrol ulang... (opsional)"
                    value={editForm.catatan}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, catatan: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="rm-edit-section">
                <div className="rm-edit-section-head">
                  <h3>Tindakan Medis</h3>
                  <button
                    type="button"
                    className="btn-outline rm-btn-sm"
                    onClick={tambahTindakanEdit}
                  >
                    <i className="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Tambah Tindakan</span>
                  </button>
                </div>

                {editTreatments.length === 0 ? (
                  <p className="rm-muted">Belum ada tindakan.</p>
                ) : (
                  <div className="rm-item-list">
                    {editTreatments.map((item, idx) => (
                      <div key={idx} className="rm-item-row">
                        <input
                          type="text"
                          placeholder="Nama tindakan"
                          value={item.nama}
                          onChange={(e) => ubahTindakanEdit(idx, 'nama', e.target.value)}
                        />
                        <input
                          type="number"
                          min={1}
                          placeholder="Qty"
                          value={item.jumlah}
                          onChange={(e) => ubahTindakanEdit(idx, 'jumlah', e.target.value)}
                          aria-label="Jumlah tindakan"
                        />
                        <input
                          type="number"
                          min={0}
                          step={500}
                          placeholder="Harga"
                          value={item.harga}
                          onChange={(e) => ubahTindakanEdit(idx, 'harga', e.target.value)}
                          aria-label="Harga tindakan"
                        />
                        <span className="rm-item-subtotal">
                          {formatRupiah(item.harga * item.jumlah)}
                        </span>
                        <button
                          type="button"
                          className="btn-aksi-hapus"
                          onClick={() => hapusTindakanEdit(idx)}
                          title="Hapus tindakan"
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rm-edit-section">
                <div className="rm-edit-section-head">
                  <h3>Resep Obat</h3>
                  <button
                    type="button"
                    className="btn-outline rm-btn-sm"
                    onClick={tambahObatEdit}
                  >
                    <i className="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Tambah Obat</span>
                  </button>
                </div>

                {editMedicines.length === 0 ? (
                  <p className="rm-muted">Belum ada resep obat.</p>
                ) : (
                  <div className="rm-item-list">
                    {editMedicines.map((item, idx) => (
                      <div
                        key={idx}
                        className="rm-item-row"
                        style={{ gridTemplateColumns: '1fr 80px 150px 36px' }}
                      >
                        <input
                          type="text"
                          placeholder="Nama obat & aturan pakai"
                          value={item.nama}
                          onChange={(e) => ubahObatEdit(idx, 'nama', e.target.value)}
                        />
                        <input
                          type="number"
                          min={1}
                          placeholder="Qty"
                          value={item.jumlah}
                          onChange={(e) => ubahObatEdit(idx, 'jumlah', e.target.value)}
                          aria-label="Jumlah obat"
                        />
                        <input
                          type="number"
                          min={0}
                          step={500}
                          placeholder="Harga / Subtotal"
                          value={item.subtotal}
                          onChange={(e) => ubahObatEdit(idx, 'subtotal', e.target.value)}
                          aria-label="Harga subtotal obat"
                        />
                        <button
                          type="button"
                          className="btn-aksi-hapus"
                          onClick={() => hapusObatEdit(idx)}
                          title="Hapus obat"
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rm-edit-summary">
                <div className="rm-summary-line">
                  <span>Subtotal Tindakan</span>
                  <span>{formatRupiah(totalTindakanEdit)}</span>
                </div>
                <div className="rm-summary-line">
                  <span>Subtotal Obat</span>
                  <span>{formatRupiah(totalObatEdit)}</span>
                </div>
                {Number(editForm.manualBiaya || 0) > 0 && (
                  <div className="rm-summary-line">
                    <span>Biaya Tambahan / Administrasi</span>
                    <span>{formatRupiah(editForm.manualBiaya)}</span>
                  </div>
                )}
                <div className="rm-summary-line rm-summary-total">
                  <span>Total Tagihan</span>
                  <strong>{formatRupiah(grandTotalEdit)}</strong>
                </div>
              </div>

              <div className="pasien-modal-footer">
                <button
                  type="button"
                  onClick={tutupEdit}
                  disabled={savingEdit || isCompressingEdit}
                  className="btn-outline"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || isCompressingEdit}
                  className="btn-solid"
                >
                  <span>
                    {savingEdit
                      ? 'Menyimpan...'
                      : isCompressingEdit
                      ? 'Mengompres Foto...'
                      : 'Simpan Perubahan'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}