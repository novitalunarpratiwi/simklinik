'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '@/styles/pasien.css';

function ambilKeyTanggal(pasien) {
  const raw =
    pasien.created_at ||
    pasien.tanggal_daftar ||
    pasien.tgl_daftar ||
    pasien.tanggal ||
    '';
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

function ambilTanggalLahir(pasien) {
  return pasien?.tanggal_lahir || pasien?.tgl_lahir || '';
}

function formatTanggalLahir(val) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function hitungUmur(val) {
  if (!val) return '';
  const lahir = new Date(val);
  if (Number.isNaN(lahir.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - lahir.getFullYear();
  const m = today.getMonth() - lahir.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < lahir.getDate())) {
    age--;
  }
  return age >= 0 ? `${age} th` : '';
}

export default function DataPasienPage() {
  const [patients, setPatients] = useState([]);
  const [latestRecordMap, setLatestRecordMap] = useState({});
  const [keyword, setKeyword] = useState('');
  const [tglDari, setTglDari] = useState('');
  const [tglSampai, setTglSampai] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const [detailPatient, setDetailPatient] = useState(null);

  const [editingPatient, setEditingPatient] = useState(null);
  const [editForm, setEditForm] = useState({
    nama: '',
    nik: '',
    jenis_kelamin: 'L',
    gol_darah: '',
    alergi: '',
    no_hp: '',
    alamat: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  async function ambilPasien() {
    setLoading(true);
    setErrorMsg('');

    const [resPatients, resRecords] = await Promise.all([
      supabase
        .from('patients')
        .select('*')
        .order('id', { ascending: false }),
      supabase
        .from('medical_records')
        .select('id, patient_id')
        .order('id', { ascending: false }),
    ]);

    if (resPatients.error) {
      setErrorMsg(`Gagal memuat data pasien: ${resPatients.error.message}`);
      setPatients([]);
      setLatestRecordMap({});
    } else {
      setPatients(Array.isArray(resPatients.data) ? resPatients.data : []);

      const mapTerbaru = {};
      (resRecords.data || []).forEach((rec) => {
        const pid = String(rec.patient_id || '');
        if (pid && !mapTerbaru[pid]) {
          mapTerbaru[pid] = rec.id;
        }
      });
      setLatestRecordMap(mapTerbaru);
    }

    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    ambilPasien();
  }, []);

  function bukaEdit(pasien) {
    setDetailPatient(null);
    setInfoMsg('');
    setErrorMsg('');
    setEditingPatient(pasien);
    setEditForm({
      nama: pasien.nama || '',
      nik: pasien.nik || '',
      jenis_kelamin: pasien.jenis_kelamin || pasien.jk || 'L',
      gol_darah: pasien.gol_darah || pasien.golongan_darah || '',
      alergi: pasien.alergi || '',
      no_hp: pasien.no_hp || pasien.telepon || '',
      alamat: pasien.alamat || '',
    });
  }

  function tutupEdit() {
    if (savingEdit) return;
    setEditingPatient(null);
  }

  async function simpanEdit(e) {
    e.preventDefault();
    if (!editingPatient) return;

    setSavingEdit(true);
    setErrorMsg('');

    const rawNik = String(editForm.nik || '').trim();
    const payload = {
      nama: editForm.nama.trim(),
      nik: rawNik === '' || rawNik === '-' ? null : rawNik,
      jenis_kelamin: editForm.jenis_kelamin,
      gol_darah: editForm.gol_darah.trim() || null,
      alergi: editForm.alergi.trim() || null,
      no_hp: editForm.no_hp.trim() || null,
      alamat: editForm.alamat.trim() || null,
    };

    const { error } = await supabase
      .from('patients')
      .update(payload)
      .eq('id', editingPatient.id);

    setSavingEdit(false);

    if (error) {
      setErrorMsg(`Gagal memperbarui data pasien: ${error.message}`);
      return;
    }

    setEditingPatient(null);
    setInfoMsg('Data pasien berhasil diperbarui.');
    await ambilPasien();
  }

  async function handleHapus(pasien) {
    const yakin = window.confirm(
      `Hapus data pasien "${pasien.nama}" (${pasien.no_rm || '-'}) beserta seluruh riwayat rekam medisnya? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!yakin) return;

    setDeletingId(pasien.id);
    setErrorMsg('');
    setInfoMsg('');

    const { error: errRekam } = await supabase
      .from('medical_records')
      .delete()
      .eq('patient_id', pasien.id);

    if (errRekam) {
      setDeletingId(null);
      setErrorMsg(`Gagal menghapus riwayat rekam medis pasien: ${errRekam.message}`);
      return;
    }

    const { error } = await supabase
      .from('patients')
      .delete()
      .eq('id', pasien.id);

    setDeletingId(null);

    if (error) {
      setErrorMsg(`Gagal menghapus pasien: ${error.message}`);
      return;
    }

    if (detailPatient?.id === pasien.id) {
      setDetailPatient(null);
    }

    setInfoMsg(`Pasien "${pasien.nama}" beserta riwayat rekam medisnya berhasil dihapus.`);
    setPatients((prev) => prev.filter((p) => p.id !== pasien.id));
  }

  function resetFilter() {
    setKeyword('');
    setTglDari('');
    setTglSampai('');
  }

  const adaFilterAktif = Boolean(keyword.trim() || tglDari || tglSampai);

  const filtered = patients.filter((p) => {
    const q = keyword.trim().toLowerCase();
    if (q) {
      const nama = String(p.nama || '').toLowerCase();
      const nik = String(p.nik || '').toLowerCase();
      const noRm = String(p.no_rm || '').toLowerCase();
      const cocokKeyword =
        nama.includes(q) || nik.includes(q) || noRm.includes(q);
      if (!cocokKeyword) return false;
    }

    if (tglDari || tglSampai) {
      const tglPasien = ambilKeyTanggal(p);
      if (!tglPasien) return false;
      if (tglDari && tglPasien < tglDari) return false;
      if (tglSampai && tglPasien > tglSampai) return false;
    }

    return true;
  });

  const tglLahirDetail = ambilTanggalLahir(detailPatient);
  const umurDetail = hitungUmur(tglLahirDetail);
  const latestRecordDetailId = detailPatient
    ? latestRecordMap[String(detailPatient.id)]
    : null;

  return (
    <main className="pasien-page">
      <header className="pasien-header">
        <div>
          <h1 className="pasien-title">Data &amp; Riwayat Pasien</h1>
          <p className="pasien-subtitle">
            Cari pasien lama berdasarkan No. RM, NIK, atau nama untuk pemeriksaan atau kelola data
          </p>
        </div>
        <div className="pasien-actions">
          <Link href="/pasien/baru" className="btn-outline">
            <i className="fa-solid fa-user-plus" aria-hidden="true"></i>
            <span>Tambah Pasien</span>
          </Link>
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

      <section className="search-box-card">
        <div className="search-filter-bar">
          <div className="search-input-wrap">
            <i className="fa-solid fa-magnifying-glass search-ico" aria-hidden="true"></i>
            <input
              type="text"
              className="search-input"
              placeholder="Ketik No. RM, NIK (16 digit), atau Nama Pasien..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            {keyword && (
              <button
                type="button"
                className="clear-btn"
                onClick={() => setKeyword('')}
                aria-label="Hapus pencarian"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            )}
          </div>

          <div className="date-filter-row">
            <div className="date-filter-group">
              <label htmlFor="filter-tgl-dari" className="date-filter-label">
                Dari Tanggal
              </label>
              <input
                id="filter-tgl-dari"
                type="date"
                className="date-filter-input"
                value={tglDari}
                onChange={(e) => setTglDari(e.target.value)}
              />
            </div>

            <div className="date-filter-group">
              <label htmlFor="filter-tgl-sampai" className="date-filter-label">
                Sampai Tanggal
              </label>
              <input
                id="filter-tgl-sampai"
                type="date"
                className="date-filter-input"
                value={tglSampai}
                onChange={(e) => setTglSampai(e.target.value)}
              />
            </div>

            {adaFilterAktif && (
              <button
                type="button"
                className="btn-reset-filter"
                onClick={resetFilter}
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
                <th>NO. RM</th>
                <th>NAMA PASIEN</th>
                <th>NIK</th>
                <th>L/P</th>
                <th>GOL. DARAH</th>
                <th>ALERGI</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="table-info">
                    Memuat data pasien...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-info">
                    {adaFilterAktif
                      ? 'Tidak ada data pasien yang sesuai dengan filter.'
                      : 'Belum ada data pasien.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const latestRecordId = latestRecordMap[String(p.id)];
                  return (
                    <tr key={p.id}>
                      <td className="mono-cell">{p.no_rm || '-'}</td>
                      <td className="name-cell">
                        <button
                          type="button"
                          onClick={() => setDetailPatient(p)}
                          className="btn-link-nama"
                          title="Lihat biodata lengkap pasien"
                        >
                          {p.nama || '-'}
                        </button>
                      </td>
                      <td className="mono-cell">{p.nik || '-'}</td>
                      <td>{p.jenis_kelamin || p.jk || '-'}</td>
                      <td>{p.gol_darah || p.golongan_darah || '-'}</td>
                      <td>{p.alergi || 'Tidak ada'}</td>
                      <td className="aksi-cell">
                        <button
                          type="button"
                          onClick={() => setDetailPatient(p)}
                          className="btn-aksi-detail"
                        >
                          <i className="fa-solid fa-id-card" aria-hidden="true"></i>
                          <span>Biodata</span>
                        </button>
                        {latestRecordId ? (
                          <Link
                            href={`/rekam-medis/${latestRecordId}/riwayat`}
                            className="link-detail"
                            title="Lihat riwayat pemeriksaan pasien"
                          >
                            <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
                            <span>Riwayat</span>
                          </Link>
                        ) : (
                          <span
                            className="link-detail"
                            style={{ opacity: 0.45, pointerEvents: 'none' }}
                            title="Belum ada riwayat pemeriksaan"
                          >
                            <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
                            <span>Riwayat</span>
                          </span>
                        )}
                        <Link
                          href={`/rekam-medis/baru?patientId=${p.id}`}
                          className="link-periksa"
                        >
                          <i className="fa-solid fa-plus" aria-hidden="true"></i>
                          <span>Periksa</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => bukaEdit(p)}
                          className="btn-aksi-edit"
                        >
                          <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHapus(p)}
                          disabled={deletingId === p.id}
                          className="btn-aksi-hapus"
                        >
                          <i className="fa-solid fa-trash" aria-hidden="true"></i>
                          <span>{deletingId === p.id ? 'Menghapus...' : 'Hapus'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {detailPatient && (
        <div
          className="pasien-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-detail-title"
          onClick={() => setDetailPatient(null)}
        >
          <div
            className="pasien-modal-card pasien-detail-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pasien-detail-head">
              <div>
                <span className="pasien-detail-badge">{detailPatient.no_rm || '-'}</span>
                <h2 id="modal-detail-title" className="pasien-modal-title">
                  {detailPatient.nama || '-'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailPatient(null)}
                className="btn-tutup-modal"
                aria-label="Tutup biodata pasien"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>

            <div className="pasien-biodata-grid">
              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">No. Rekam Medis</span>
                <span className="pasien-biodata-value mono-cell">
                  {detailPatient.no_rm || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">NIK (16 Digit)</span>
                <span className="pasien-biodata-value mono-cell">
                  {detailPatient.nik || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">Tempat Lahir</span>
                <span className="pasien-biodata-value">
                  {detailPatient.tempat_lahir || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">Tanggal Lahir / Usia</span>
                <span className="pasien-biodata-value">
                  {formatTanggalLahir(tglLahirDetail)}
                  {umurDetail ? ` (${umurDetail})` : ''}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">Jenis Kelamin</span>
                <span className="pasien-biodata-value">
                  {(detailPatient.jenis_kelamin || detailPatient.jk) === 'P'
                    ? 'Perempuan (P)'
                    : (detailPatient.jenis_kelamin || detailPatient.jk) === 'L'
                    ? 'Laki-laki (L)'
                    : detailPatient.jenis_kelamin || detailPatient.jk || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">Golongan Darah</span>
                <span className="pasien-biodata-value">
                  {detailPatient.gol_darah || detailPatient.golongan_darah || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">No. HP / WhatsApp</span>
                <span className="pasien-biodata-value">
                  {detailPatient.no_hp || detailPatient.telepon || '-'}
                </span>
              </div>

              <div className="pasien-biodata-item">
                <span className="pasien-biodata-label">Riwayat Alergi</span>
                <span className="pasien-biodata-value">
                  {detailPatient.alergi || 'Tidak ada'}
                </span>
              </div>

              <div className="pasien-biodata-item pasien-biodata-full">
                <span className="pasien-biodata-label">Alamat Domisili</span>
                <span className="pasien-biodata-value">
                  {detailPatient.alamat || '-'}
                </span>
              </div>
            </div>

            <div className="pasien-modal-footer">
              {latestRecordDetailId && (
                <Link
                  href={`/rekam-medis/${latestRecordDetailId}/riwayat`}
                  className="btn-outline"
                  onClick={() => setDetailPatient(null)}
                >
                  <i className="fa-regular fa-folder-open" aria-hidden="true"></i>
                  <span>Riwayat Kunjungan</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => bukaEdit(detailPatient)}
                className="btn-outline"
              >
                <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                <span>Edit Biodata</span>
              </button>
              <Link
                href={`/rekam-medis/baru?patientId=${detailPatient.id}`}
                className="btn-solid"
                onClick={() => setDetailPatient(null)}
              >
                <i className="fa-solid fa-stethoscope" aria-hidden="true"></i>
                <span>Periksa Pasien</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {editingPatient && (
        <div
          className="pasien-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-edit-title"
        >
          <div className="pasien-modal-card">
            <h2 id="modal-edit-title" className="pasien-modal-title">
              Edit Data Pasien
            </h2>

            <form onSubmit={simpanEdit}>
              <div className="pasien-modal-grid">
                <div className="pasien-modal-field">
                  <label htmlFor="edit-nama">Nama Pasien *</label>
                  <input
                    id="edit-nama"
                    type="text"
                    required
                    value={editForm.nama}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, nama: e.target.value }))}
                  />
                </div>

                <div className="pasien-modal-field">
                  <label htmlFor="edit-nik">NIK</label>
                  <input
                    id="edit-nik"
                    type="text"
                    placeholder="Kosongkan jika tidak ada"
                    value={editForm.nik}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, nik: e.target.value }))}
                  />
                </div>

                <div className="pasien-modal-row-2">
                  <div className="pasien-modal-field">
                    <label htmlFor="edit-jk">Jenis Kelamin</label>
                    <select
                      id="edit-jk"
                      value={editForm.jenis_kelamin}
                      onChange={(e) =>
                        setEditForm((prev) => ({ ...prev, jenis_kelamin: e.target.value }))
                      }
                    >
                      <option value="L">L</option>
                      <option value="P">P</option>
                    </select>
                  </div>

                  <div className="pasien-modal-field">
                    <label htmlFor="edit-goldar">Golongan Darah</label>
                    <input
                      id="edit-goldar"
                      type="text"
                      placeholder="A / B / AB / O"
                      value={editForm.gol_darah}
                      onChange={(e) =>
                        setEditForm((prev) => ({ ...prev, gol_darah: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="pasien-modal-field">
                  <label htmlFor="edit-nohp">No. HP / WhatsApp</label>
                  <input
                    id="edit-nohp"
                    type="text"
                    placeholder="08xxxxxxxxxx"
                    value={editForm.no_hp}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, no_hp: e.target.value }))}
                  />
                </div>

                <div className="pasien-modal-field">
                  <label htmlFor="edit-alergi">Alergi</label>
                  <input
                    id="edit-alergi"
                    type="text"
                    placeholder="Kosongkan jika tidak ada"
                    value={editForm.alergi}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, alergi: e.target.value }))}
                  />
                </div>

                <div className="pasien-modal-field">
                  <label htmlFor="edit-alamat">Alamat Domisili</label>
                  <textarea
                    id="edit-alamat"
                    rows={2}
                    placeholder="Alamat lengkap pasien..."
                    value={editForm.alamat}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, alamat: e.target.value }))}
                  />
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