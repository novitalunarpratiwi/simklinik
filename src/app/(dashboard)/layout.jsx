import Link from 'next/link';
import { requireAdminPage } from '@/lib/auth';

export default async function DashboardLayout({ children }) {
  await requireAdminPage();

  return (
    <div className="dashboard-layout">
      <header style={{ padding: '1rem', display: 'flex', gap: '1rem', alignItems: 'center', borderBottom: '1px solid #e5e7eb' }}>
        <strong>SIMKLINIK</strong>
        <nav style={{ display: 'flex', gap: '1rem' }}>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/pasien">Pasien</Link>
          <Link href="/rekam-medis">Rekam Medis</Link>
          <Link href="/laporan">Laporan</Link>
        </nav>
      </header>
      <main style={{ padding: '1.5rem' }}>{children}</main>
    </div>
  );
}