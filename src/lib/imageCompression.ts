/**
 * Resizes and compresses photos in the browser before upload:
 * max 1080px on the long side, WebP (or JPEG fallback), ~200 KB target.
 */
export async function compressImageForUpload(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPEG, PNG, or WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image format.'));
    el.src = dataUrl;
  });

  const maxSide = 1080;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas compression unavailable.');
  ctx.drawImage(img, 0, 0, width, height);

  let output = canvas.toDataURL('image/webp', 0.8);
  if (!output.startsWith('data:image/webp')) {
    output = canvas.toDataURL('image/jpeg', 0.82);
  }

  // Step down quality if still above ~240 KB base64 (~320k chars)
  let quality = 0.72;
  while (output.length > 320_000 && quality >= 0.4) {
    const mime = output.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    output = canvas.toDataURL(mime, quality);
    quality -= 0.12;
  }

  return output;
}
