import '@fortawesome/fontawesome-free/css/all.min.css';
import '@/styles/globals.css';

export const metadata = {
  title: 'SIMKLINIK',
  description: 'Sistem Informasi Rekam Medis & Administrasi Biaya Web',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}