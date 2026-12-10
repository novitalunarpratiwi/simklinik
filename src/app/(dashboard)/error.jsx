"use client";

export default function Error({ error, reset }) {
  return (
    <div style={{ padding: '2rem', textAlign: 'center' }}>
      <h2>Terjadi kesalahan</h2>
      <p>Halaman gagal dimuat. Silakan coba lagi.</p>
      <button onClick={() => reset()}>Coba lagi</button>
    </div>
  );
}