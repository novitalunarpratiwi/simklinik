'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '@/styles/pasien.css';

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

function parseAngkaPositif(val) {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str || str === '-') return null;
  const cleaned = str.replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!cleaned) return null;
  const num = Number(cleaned[0]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function bersihkanInputAngka(raw, { min = 0, max = 999999999, allowDecimal = false } = {}) {
  const str = String(raw ?? '').trim();
  if (str === '' || str === '-') return '';
  const normalized = allowDecimal ? str.replace(',', '.') : str;
  if (!/^\d*\.?\d*$/.test(normalized)) return null;
  const num = Number(normalized);
  if (Number.isNaN(num)) return null;
  if (num < min) return String(min);
  if (num > max) return String(max);
  return normalized;
}

function formatTekananDarah(sistolik, diastolik) {
  const sis = parseAngkaPositif(sistolik);
  const dia = parseAngkaPositif(diastolik);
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

  // Format baru: Nama (5x @ Rp 3.000 = Rp 15.000)
  const fullMatch = clean.match(/^(.*?)\s*\((\d+)x\s*@\s*([^=]+?)\s*=\s*([^\)]+)\)\s*$/i);
  if (fullMatch) {
    return {
      nama: fullMatch[1].trim(),
      jumlah: Math.max(1, Number(fullMatch[2]) || 1),
      harga: parseAngkaRupiah(fullMatch[3]),
      subtotal: parseAngkaRupiah(fullMatch[4]),
    };
  }

  // Format sebelumnya: Nama (5x = Rp 15.000)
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

  // Format lama: Nama (5x @ Rp 3.000)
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
    sistolik: record.tekanan_darah_sistolik ? String(record.tekanan_darah_sistolik) : '',
    diastolik: record.tekanan_darah_diastolik ? String(record.tekanan_darah_diastolik) : '',
    tb: record.tinggi_badan ? String(record.tinggi_badan) : '',
    bb: record.berat_badan ? String(record.berat_badan) : '',
  };

  if (firstOpen !== -1 && lastClose > firstOpen) {
    diagnosaInti = teks.slice(0, firstOpen).trim();
    const isiDalam = teks.slice(firstOpen + 1, lastClose).trim();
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

  return {
    diagnosa: diagnosaInti === '-' ? '' : diagnosaInti,
    catatan: catatan === '-' ? '' : catatan,
    ttv: ttvParsed,
    treatments,
    medicines,
    fallbackTotal: Number(fallbackTotal || 0),
  };
}

async function updateMedicalRecordSafe(recordId, payload) {
  let currentPayload = { ...payload };

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { error } = await supabase
      .from('medical_records')
      .update(currentPayload)
      .eq('id', recordId);

    if (!error) {
      return { error: null };
    }

    const match = error.message?.match(/Could not find the '([^']+)' column/);
    if (match && match[1] && match[1] in currentPayload) {
      const missingCol = match[1];
      const nextPayload = { ...currentPayload };
      delete nextPayload[missingCol];
      currentPayload = nextPayload;
      continue;
    }

    return { error };
  }

  return { error: { message: 'Gagal menyesuaikan kolom tabel medical_records.' } };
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
  });
  const [editTreatments, setEditTreatments] = useState([]);
  const [editMedicines, setEditMedicines] = useState([]);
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

  function bukaEdit(item) {
    setInfoMsg('');
    setErrorMsg('');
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
    });
    setEditTreatments(parsed.treatments);
    setEditMedicines(parsed.medicines);
  }

  function tutupEdit() {
    if (savingEdit) return;
    setEditingRecord(null);
  }

  function ubahAngkaEdit(field, raw, options) {
    const hasil = bersihkanInputAngka(raw, options);
    if (hasil === null) return;
    setEditForm((prev) => ({ ...prev, [field]: hasil }));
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
    setEditMedicines((prev) => [...prev, { nama: '', jumlah: 1, harga: 0, subtotal: 0 }]);
  }

  function ubahObatEdit(index, field, value) {
    setEditMedicines((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        if (field === 'nama') return { ...item, nama: value };
        if (field === 'jumlah') return { ...item, jumlah: Math.max(1, Number(value) || 1) };
        if (field === 'harga') return { ...item, harga: Math.max(0, Number(value) || 0) };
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

    setSavingEdit(true);
    setErrorMsg('');

    const validTreatments = editTreatments.filter((t) => String(t.nama || '').trim() !== '');
    const validMedicines = editMedicines.filter((m) => String(m.nama || '').trim() !== '');

    const sisVal = parseAngkaPositif(editForm.tensi_sistolik);
    const diaVal = parseAngkaPositif(editForm.tensi_diastolik);
    const tbVal = parseAngkaPositif(editForm.tinggi_badan);
    const bbVal = parseAngkaPositif(editForm.berat_badan);

    const ringkasanTtv = [
      sisVal || diaVal ? `TD: ${tekananDarahEditTampil}` : null,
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

    const payload = {
      keluhan: normalisasiTeksOpsional(editForm.keluhan) || '-',
      diagnosa: diagnosaFinal,
      total_biaya: grandTotalEdit,
      tekanan_darah_sistolik: sisVal ? Math.round(sisVal) : null,
      tekanan_darah_diastolik: diaVal ? Math.round(diaVal) : null,
      tinggi_badan: tbVal,
      berat_badan: bbVal,
      catatan_dokter: normalisasiTeksOpsional(editForm.catatan),
    };

    const { error } = await updateMedicalRecordSafe(editingRecord.id, payload);

    setSavingEdit(false);

    if (error) {
      setErrorMsg(`Gagal memperbarui rekam medis: ${error.message}`);
      return;
    }

    setEditingRecord(null);
    setInfoMsg('Data rekam medis berhasil diperbarui.');
    await ambilRekamMedis();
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

            <form onSubmit={simpanEdit} noValidate>
              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-rm-keluhan">Keluhan Utama (Anamnesa)</label>
                  <textarea
                    id="edit-rm-keluhan"
                    rows={2}
                    value={editForm.keluhan}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, keluhan: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="rm-edit-section">
                <div className="rm-edit-section-head">
                  <div>
                    <h3>Tanda-Tanda Vital dan Antropometri</h3>
                  </div>
                </div>

                <div className="ttv-grid">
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
                          ubahAngkaEdit('tensi_sistolik', e.target.value, { min: 40, max: 300 })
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
                          ubahAngkaEdit('tensi_diastolik', e.target.value, { min: 20, max: 200 })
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
                      placeholder="165"
                      value={editForm.tinggi_badan}
                      onChange={(e) =>
                        ubahAngkaEdit('tinggi_badan', e.target.value, {
                          min: 30,
                          max: 260,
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
                      placeholder="60"
                      value={editForm.berat_badan}
                      onChange={(e) =>
                        ubahAngkaEdit('berat_badan', e.target.value, {
                          min: 1,
                          max: 400,
                          allowDecimal: true,
                        })
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-rm-diagnosa">Diagnosa</label>
                  <input
                    id="edit-rm-diagnosa"
                    type="text"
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
                      <div key={idx} className="rm-item-row">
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
                          placeholder="Harga satuan"
                          value={item.harga}
                          onChange={(e) => ubahObatEdit(idx, 'harga', e.target.value)}
                          aria-label="Harga satuan obat"
                        />
                        <input
                          type="number"
                          min={0}
                          step={500}
                          placeholder="Subtotal"
                          value={item.subtotal}
                          onChange={(e) => ubahObatEdit(idx, 'subtotal', e.target.value)}
                          aria-label="Subtotal obat"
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
                  disabled={savingEdit}
                  className="btn-outline"
                >
                  Batal
                </button>
                <button type="submit" disabled={savingEdit} className="btn-solid">
                  <span>{savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}