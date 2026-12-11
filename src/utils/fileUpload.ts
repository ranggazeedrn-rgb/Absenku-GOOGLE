const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LEAVE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

export interface PreparedAttachment {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

function readFileAsDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.78
): Promise<{ dataUrl: string; mimeType: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas tidak tersedia untuk kompresi gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outputMime, quality);
        URL.revokeObjectURL(objectUrl);
        const base64Part = dataUrl.split(',')[1] ?? '';
        const sizeBytes = Math.ceil((base64Part.length * 3) / 4);
        resolve({ dataUrl, mimeType: outputMime, sizeBytes });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak dapat dibaca atau rusak.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Validates and compresses image files (or reads PDF for leave attachments) before uploading.
 */
export async function prepareAttachmentFile(
  file: File,
  options: { allowPdf?: boolean; maxMb?: number } = {}
): Promise<PreparedAttachment> {
  const maxMb = options.maxMb ?? 2;
  const maxBytes = maxMb * 1024 * 1024;
  const allowed = options.allowPdf ? ALLOWED_LEAVE_TYPES : ALLOWED_IMAGE_TYPES;

  if (!allowed.has(file.type)) {
    throw new Error(
      options.allowPdf
        ? 'Format file harus JPG, PNG, WebP, atau PDF.'
        : 'Format foto harus JPG, PNG, atau WebP.'
    );
  }

  if (file.type === 'application/pdf') {
    if (file.size > maxBytes) {
      throw new Error(
        `Ukuran PDF (${(file.size / (1024 * 1024)).toFixed(2)} MB) melebihi batas maksimal ${maxMb} MB.`
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    return {
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      dataUrl,
    };
  }

  // Compress images automatically so mobile photos fit neatly within limits
  const compressed = await compressImageToDataUrl(file, 1280, 0.78);
  if (compressed.sizeBytes > maxBytes) {
    throw new Error(
      `Ukuran gambar setelah kompresi masih melebihi batas ${maxMb} MB. Pilih gambar yang lebih kecil.`
    );
  }

  return {
    fileName: file.name,
    mimeType: compressed.mimeType,
    sizeBytes: compressed.sizeBytes,
    dataUrl: compressed.dataUrl,
  };
}
