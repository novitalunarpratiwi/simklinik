
import { NextResponse } from "next/server";

/**
 * ============================================================================
 * SIMKLINIK - PROXY
 * ============================================================================
 *
 * Fungsi:
 * - Menangani request sebelum halaman diproses Next.js.
 * - Menjadi titik awal pemeriksaan akses halaman Admin.
 *
 * CATATAN:
 * Pemeriksaan tanda tangan JWT dan validasi sesi akan diintegrasikan
 * setelah fungsi src/lib/session.js selesai dibuat.
 * ============================================================================
 */

export function proxy(request) {
    // Melanjutkan request ke halaman tujuan.
    // Pemeriksaan autentikasi belum diaktifkan pada tahap ini.
    return NextResponse.next();
}

/**
 * ============================================================================
 * KONFIGURASI ROUTE
 * ============================================================================
 *
 * Proxy hanya berjalan pada halaman aplikasi.
 * File statis, gambar, favicon, dan API tidak ikut dicocokkan.
 *
 * Proteksi API tetap dilakukan melalui requireAdmin() di setiap API Route.
 * ============================================================================
 */

export const config = {
    matcher: [
        "/dashboard/:path*",
        "/pasien/:path*",
        "/obat/:path*",
        "/tindakan/:path*",
        "/rekam-medis/:path*",
        "/laporan/:path*",
        "/pengaturan/:path*"
    ]
};
