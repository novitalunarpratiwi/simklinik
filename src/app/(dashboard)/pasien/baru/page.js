'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import '../../../../styles/form.css';

function generateNoRM() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `RM-${y}${m}${d}-${rand}`;
}

export default function TambahPasienPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [formData, setFormData] = useState({
    no_rm: generateNoRM(),
    nik: '',
    nama: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    jenis_kelamin: 'L',
    alamat: '',
    no_hp: '',
    gol_darah: '-',
    alergi: '',
  });

  function handleChange(e) {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (!formData.no_rm.trim() || !formData.nama.trim()) {
      setErrorMsg('No. Rekam Medis dan Nama Lengkap wajib diisi.');
      return;
    }

    const rawNik = String(formData.nik || '').trim();
    const isNikKosong = rawNik === '' || rawNik === '-';

    if (!isNikKosong && !/^\d{16}$/.test(rawNik)) {
      setErrorMsg('NIK harus terdiri dari 16 digit angka (atau kosongkan jika tidak ada).');
      return;
    }

    setSaving(true);

    const payload = {
  no_rm: formData.no_rm.trim().toUpperCase(),
  nik: isNikKosong ? null : rawNik,
  nama: formData.nama.trim(),
  tempat_lahir: formData.tempat_lahir?.trim() || null,
  tgl_lahir: formData.tanggal_lahir || null, // sesuaikan jika nama kolomnya tgl_lahir
  jenis_kelamin: formData.jenis_kelamin,
  gol_darah: formData.gol_darah || null,
  alergi: formData.alergi?.trim() || null,
  no_hp: formData.no_hp?.trim() || null,
  alamat: formData.alamat?.trim() || null,
};

    const { error } = await supabase
      .from('patients')
      .insert([payload]);

    setSaving(false);

    if (error) {
      if (error.code === '23505') {
        setErrorMsg('Nomor Rekam Medis sudah terdaftar. Silakan buat nomor baru.');
      } else {
        setErrorMsg(`Gagal menyimpan data pasien: ${error.message}`);
      }
      return;
    }

    router.push('/pasien');
    router.refresh();
  }

  return (
    <main className="form-page">
      <div className="form-top-bar">
        <Link href="/pasien" className="back-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
          <span>Kembali ke Daftar Pasien</span>
        </Link>
      </div>

      <section className="form-card">
        <header className="form-card-header">
          <h1 className="form-title">Registrasi Pasien Baru</h1>
          <p className="form-subtitle">
            Lengkapi biodata induk pasien untuk pencatatan rekam medis
          </p>
        </header>

        {errorMsg && (
          <div className="alert-error" role="alert">
            <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="patient-form">
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="no_rm">No. Rekam Medis *</label>
              <div className="input-with-btn">
                <input
                  id="no_rm"
                  name="no_rm"
                  type="text"
                  value={formData.no_rm}
                  onChange={handleChange}
                  required
                />
                <button
                  type="button"
                  className="btn-gen"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, no_rm: generateNoRM() }))
                  }
                  title="Generate No. RM Baru"
                >
                  <i className="fa-solid fa-rotate" aria-hidden="true"></i>
                </button>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="nik">NIK (16 Digit)</label>
              <input
                id="nik"
                name="nik"
                type="text"
                maxLength={16}
                placeholder="Kosongkan jika tidak ada"
                value={formData.nik}
                onChange={handleChange}
              />
            </div>

            <div className="form-group full-col">
              <label htmlFor="nama">Nama Lengkap Pasien *</label>
              <input
                id="nama"
                name="nama"
                type="text"
                placeholder="Nama lengkap sesuai identitas"
                value={formData.nama}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tempat_lahir">Tempat Lahir</label>
              <input
                id="tempat_lahir"
                name="tempat_lahir"
                type="text"
                placeholder="Contoh: Kebumen"
                value={formData.tempat_lahir}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label htmlFor="tanggal_lahir">Tanggal Lahir</label>
              <input
                id="tanggal_lahir"
                name="tanggal_lahir"
                type="date"
                value={formData.tanggal_lahir}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label htmlFor="jenis_kelamin">Jenis Kelamin *</label>
              <select
                id="jenis_kelamin"
                name="jenis_kelamin"
                value={formData.jenis_kelamin}
                onChange={handleChange}
                required
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="gol_darah">Golongan Darah</label>
              <select
                id="gol_darah"
                name="gol_darah"
                value={formData.gol_darah}
                onChange={handleChange}
              >
                <option value="-">Belum Diketahui (-)</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="AB">AB</option>
                <option value="O">O</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="no_hp">No. HP / WhatsApp</label>
              <input
                id="no_hp"
                name="no_hp"
                type="tel"
                placeholder="08xxxxxxxxxx"
                value={formData.no_hp}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label htmlFor="alergi">Riwayat Alergi Obat / Makanan</label>
              <input
                id="alergi"
                name="alergi"
                type="text"
                placeholder="Contoh: Amoxicillin, Seafood (kosongkan jika tidak ada)"
                value={formData.alergi}
                onChange={handleChange}
              />
            </div>

            <div className="form-group full-col">
              <label htmlFor="alamat">Alamat Domisili</label>
              <textarea
                id="alamat"
                name="alamat"
                rows={3}
                placeholder="Alamat lengkap pasien..."
                value={formData.alamat}
                onChange={handleChange}
              />
            </div>
          </div>

          <div className="form-footer">
            <Link href="/pasien" className="btn-cancel">
              Batal
            </Link>
            <button type="submit" className="btn-submit" disabled={saving}>
              <i className="fa-solid fa-floppy-disk" aria-hidden="true"></i>
              <span>{saving ? 'Menyimpan...' : 'Simpan Data Pasien'}</span>
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}