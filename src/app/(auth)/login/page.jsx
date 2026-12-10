'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import '@/styles/login.css';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const savedTheme = localStorage.getItem('simklinik_theme');
    if (savedTheme === 'dark') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  function toggleTheme() {
    const nextMode = !darkMode;
    setDarkMode(nextMode);
    if (nextMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('simklinik_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('simklinik_theme', 'light');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMsg(data?.error || 'Username atau password tidak sesuai.');
        setSubmitting(false);
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setErrorMsg('Gagal terhubung ke server. Periksa koneksi Anda.');
      setSubmitting(false);
    }
  }

  return (
    <main className="login-wrapper">
      <button
        type="button"
        onClick={toggleTheme}
        className="login-theme-toggle"
        aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
        title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
      >
        <i
          className={`fa-solid ${darkMode ? 'fa-sun' : 'fa-moon'}`}
          aria-hidden="true"
        />
      </button>

      <section className="login-shell">
        <aside className="login-brand-panel">
          <div className="login-brand-top">
            <div className="login-badge">
              <i className="fa-solid fa-heart-pulse" aria-hidden="true" />
              <span>SIMKLINIK v3.0</span>
            </div>

            <h1 className="login-brand-heading">
              Sistem Informasi Rekam Medis &amp; Administrasi Klinik
            </h1>
            <p className="login-brand-desc">
              Platform terintegrasi untuk pencatatan riwayat kunjungan pasien,
              resep obat, tindakan medis, dan rincian biaya pelayanan secara cepat
              dan akurat.
            </p>

            <ul className="login-feature-list">
              <li className="login-feature-item">
                <span className="login-feature-icon" aria-hidden="true">
                  <i className="fa-solid fa-notes-medical" />
                </span>
                <span>Rekam medis elektronik &amp; riwayat diagnosis terstruktur</span>
              </li>
              <li className="login-feature-item">
                <span className="login-feature-icon" aria-hidden="true">
                  <i className="fa-solid fa-pills" />
                </span>
                <span>Manajemen tarif tindakan dan master harga obat otomatis</span>
              </li>
              <li className="login-feature-item">
                <span className="login-feature-icon" aria-hidden="true">
                  <i className="fa-solid fa-file-invoice-dollar" />
                </span>
                <span>Perhitungan biaya kunjungan &amp; cetak ringkasan pelayanan</span>
              </li>
            </ul>
          </div>

          <footer className="login-brand-footer">
            <span>Panel Administrasi Internal</span>
            <span>Akses Terproteksi</span>
          </footer>
        </aside>

        <div className="login-form-panel">
          <div className="login-form-header">
            <div className="login-mobile-brand">
              <i className="fa-solid fa-hospital" aria-hidden="true" />
              <span>SIMKLINIK</span>
            </div>
            <h2 className="login-form-title">Selamat Datang</h2>
            <p className="login-form-subtitle">
              Silakan masuk menggunakan akun administrator untuk mengakses sistem.
            </p>
          </div>

          {errorMsg ? (
            <div className="login-alert" role="alert">
              <i className="fa-solid fa-circle-exclamation" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="login-form">
            <div className="login-field">
              <label htmlFor="username" className="login-label">
                Username
              </label>
              <div className="login-input-group">
                <i
                  className="fa-solid fa-user login-input-icon"
                  aria-hidden="true"
                />
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="Masukkan username admin"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="login-input"
                  required
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="password" className="login-label">
                Password
              </label>
              <div className="login-input-group">
                <i
                  className="fa-solid fa-lock login-input-icon"
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Masukkan password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="login-input has-toggle"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="login-eye-btn"
                  aria-label={
                    showPassword ? 'Sembunyikan password' : 'Lihat password'
                  }
                  title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  <i
                    className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="login-submit-btn"
            >
              <i
                className={`fa-solid ${
                  submitting ? 'fa-spinner fa-spin' : 'fa-right-to-bracket'
                }`}
                aria-hidden="true"
              />
              <span>{submitting ? 'Memverifikasi...' : 'Masuk ke Sistem'}</span>
            </button>
          </form>

          <div className="login-security-note">
            <i className="fa-solid fa-shield-halved" aria-hidden="true" />
            <span>Sesi login terenkripsi dan khusus untuk petugas berwenang.</span>
          </div>
        </div>
      </section>
    </main>
  );
}