import Link from 'next/link';
import '@/styles/not-found.css';

export default function NotFound() {
  return (
    <main className="not-found-page">
      <section className="not-found-card">
        <div className="not-found-icon" aria-hidden="true">
          <i className="fa-solid fa-circle-exclamation" />
        </div>
        <h1 className="not-found-code">404</h1>
        <h2 className="not-found-title">Halaman Tidak Ditemukan</h2>
        <p className="not-found-desc">
          Halaman yang Anda tuju tidak tersedia atau telah dipindahkan.
        </p>
        <Link href="/dashboard" className="not-found-link">
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          <span>Kembali ke Dashboard</span>
        </Link>
      </section>
    </main>
  );
}