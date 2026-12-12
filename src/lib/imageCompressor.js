// src/lib/imageCompressor.js

export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];

export const MAX_PHOTOS_PER_EXAM = 5;
export const MAX_ORIGINAL_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export function formatUkuranFile(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function validasiFileFoto(file) {
  if (!file) {
    return 'File foto tidak ditemukan.';
  }

  const mime = String(file.type || '').toLowerCase();
  const extMatch = /\.(jpe?g|png|webp)$/i.test(file.name || '');

  if (!ALLOWED_IMAGE_TYPES.includes(mime) && !extMatch) {
    return `Format file "${file.name}" tidak didukung. Gunakan JPG, JPEG, PNG, atau WEBP.`;
  }

  if (file.size > MAX_ORIGINAL_SIZE_BYTES) {
    return `Ukuran "${file.name}" (${formatUkuranFile(file.size)}) melebihi batas maksimal 10 MB.`;
  }

  return null;
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Gagal membaca gambar "${file.name}".`));
    };

    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Mengompres foto secara otomatis:
 * - Menjaga rasio aspek asli (tidak terpotong)
 * - Tidak memperbesar gambar yang dimensinya sudah kecil
 * - Menargetkan ukuran akhir sekitar 200 KB - 500 KB
 * - Output dalam format WebP / JPEG agar ringan dan tetap tajam terbaca
 */
export async function kompresFotoPemeriksaan(file) {
  const errValidasi = validasiFileFoto(file);
  if (errValidasi) {
    throw new Error(errValidasi);
  }

  const img = await loadImageElement(file);
  const origWidth = img.naturalWidth || img.width;
  const origHeight = img.naturalHeight || img.height;

  // Batas sisi terpanjang agar tulisan/detail klinis tetap terbaca jelas
  const MAX_DIMENSION = 1600;
  let targetWidth = origWidth;
  let targetHeight = origHeight;

  // Jangan memperbesar gambar jika ukurannya sudah kecil
  if (origWidth > MAX_DIMENSION || origHeight > MAX_DIMENSION) {
    if (origWidth >= origHeight) {
      targetWidth = MAX_DIMENSION;
      targetHeight = Math.round((origHeight * MAX_DIMENSION) / origWidth);
    } else {
      targetHeight = MAX_DIMENSION;
      targetWidth = Math.round((origWidth * MAX_DIMENSION) / origHeight);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  // Isi latar putih agar gambar PNG transparan tidak berubah menjadi hitam saat dikonversi
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const outputMime = 'image/webp';
  const TARGET_MAX_BYTES = 500 * 1024; // 500 KB
  const TARGET_MIN_BYTES = 200 * 1024; // 200 KB

  // Jika file asli sudah <= 350 KB dan dimensinya kecil, tetap optimalkan ringan tanpa degradasi berlebihan
  let quality = file.size <= 350 * 1024 ? 0.86 : 0.82;
  let bestBlob = await canvasToBlob(canvas, outputMime, quality);

  // Fallback ke JPEG jika browser tidak mendukung encoding WebP
  const finalMime =
    bestBlob && bestBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

  if (finalMime === 'image/jpeg') {
    bestBlob = await canvasToBlob(canvas, finalMime, quality);
  }

  // Turunkan kualitas bertahap jika ukuran masih > 500 KB (berhenti sebelum kualitas terlalu rendah)
  while (bestBlob && bestBlob.size > TARGET_MAX_BYTES && quality > 0.48) {
    quality = Number((quality - 0.08).toFixed(2));
    const candidate = await canvasToBlob(canvas, finalMime, quality);
    if (!candidate) break;
    bestBlob = candidate;
    if (bestBlob.size <= TARGET_MIN_BYTES) break;
  }

  // Jika setelah kompresi ternyata lebih besar dari file asli (untuk gambar sangat kecil), pertahankan file asli jika formatnya sudah ringan
  if (
    bestBlob &&
    bestBlob.size >= file.size &&
    file.size <= TARGET_MAX_BYTES &&
    ['image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)
  ) {
    return {
      file,
      namaFile: file.name,
      mimeType: file.type,
      ukuranAsli: file.size,
      ukuranKompres: file.size,
      previewUrl: URL.createObjectURL(file),
    };
  }

  const ext = finalMime === 'image/webp' ? 'webp' : 'jpg';
  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const compressedFileName = `${baseName}.${ext}`;

  const compressedFile = new File([bestBlob], compressedFileName, {
    type: finalMime,
    lastModified: Date.now(),
  });

  return {
    file: compressedFile,
    namaFile: compressedFileName,
    mimeType: finalMime,
    ukuranAsli: file.size,
    ukuranKompres: compressedFile.size,
    previewUrl: URL.createObjectURL(compressedFile),
  };
}