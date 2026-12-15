'use client';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode media.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read media blob.'));
    reader.readAsDataURL(blob);
  });
}

export function compressImageForFreeTier(
  file: File | Blob,
  maxWidth = 720,
  quality = 0.68
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const webpDataUrl = canvas.toDataURL('image/webp', quality);
        const targetMime = webpDataUrl.startsWith('data:image/webp')
          ? 'image/webp'
          : 'image/jpeg';
        const dataUrl =
          targetMime === 'image/webp' ? webpDataUrl : canvas.toDataURL('image/jpeg', quality);

        canvas.toBlob(
          (blob) => {
            if (blob) resolve({ blob, dataUrl });
            else reject(new Error('Image compression failed'));
          },
          targetMime,
          quality
        );
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file'));
    };
    img.src = objectUrl;
  });
}

export async function uploadMediaToExternalStorage(
  fileOrBlob: File | Blob,
  folder: string
): Promise<string> {
  const isImage = fileOrBlob.type.startsWith('image/');
  let payloadBlob: Blob = fileOrBlob;
  let fallbackDataUrl: string | null = null;

  if (isImage) {
    const compressed = await compressImageForFreeTier(fileOrBlob, 720, 0.68);
    payloadBlob = compressed.blob;
    fallbackDataUrl = compressed.dataUrl;
  }

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (cloudName && uploadPreset) {
    try {
      const formData = new FormData();
      formData.append('file', payloadBlob);
      formData.append('upload_preset', uploadPreset);
      formData.append('folder', folder);

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
        method: 'POST',
        body: formData,
      });
      if (res.ok) {
        const json = (await res.json()) as { secure_url?: string };
        if (json.secure_url) return json.secure_url;
      }
    } catch {
      // Fall back to compressed data URL
    }
  }

  return fallbackDataUrl ?? (await blobToDataUrl(payloadBlob));
}
