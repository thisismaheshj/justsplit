/**
 * Avatar photos are stored inline as data URLs on their row, and every member
 * row is read whenever a group opens. Every upload is downscaled and
 * re-encoded to a small square JPEG (~6-10KB at 192px) before it is stored.
 */
const MAX_DIMENSION = 192;
const QUALITY = 0.82;

/** Account photos are shown larger (profile header, menus), so keep more pixels. */
export const PROFILE_PHOTO_DIMENSION = 320;

export async function fileToAvatarDataUrl(file: File, maxDimension = MAX_DIMENSION): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file');
  }

  const dataUrl = await readAsDataUrl(file);
  try {
    return await downscaleSquare(dataUrl, maxDimension);
  } catch {
    // Canvas unavailable (or a format the browser cannot decode) — only keep
    // the original if it is small enough to be safe.
    if (dataUrl.length > 200_000) throw new Error('That image is too large');
    return dataUrl;
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });
}

function downscaleSquare(dataUrl: string, maxDimension: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.width, image.height);
      const size = Math.min(maxDimension, side);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }
      // Centre-crop to a square before scaling.
      ctx.drawImage(
        image,
        (image.width - side) / 2,
        (image.height - side) / 2,
        side,
        side,
        0,
        0,
        size,
        size,
      );
      resolve(canvas.toDataURL('image/jpeg', QUALITY));
    };
    image.onerror = () => reject(new Error('Could not decode that image'));
    image.src = dataUrl;
  });
}

/**
 * For the crop step: read a picked file and decode it, so the crop dialog can
 * show it and later draw the chosen square from it.
 */
export async function loadImageFile(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/') && file.type !== '') {
    throw new Error('Please choose an image file');
  }
  const dataUrl = await readAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open that image. Try a JPEG or PNG.'));
    image.src = dataUrl;
  });
}

/**
 * For re-adjusting a photo that is already saved: a data URL, or a web
 * address such as a Google profile picture (fetched with CORS so the crop can
 * still be drawn to a canvas).
 */
export function loadImageUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (!src.startsWith('data:')) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open this photo. Choose it again to crop it.'));
    image.src = src;
  });
}

export interface CropState {
  /** Multiplier on top of the scale that just covers the frame; 1 = fit. */
  zoom: number;
  /** Image centre offset from the frame centre, in frame pixels. */
  x: number;
  y: number;
  /** Clockwise quarter turns, 0-3. */
  rotation: number;
}

/** The image's size as shown in a frame of `frame` px, after rotation and zoom. */
export function cropDisplaySize(image: { width: number; height: number }, crop: Pick<CropState, 'zoom' | 'rotation'>, frame: number) {
  const turned = crop.rotation % 2 === 1;
  const w = turned ? image.height : image.width;
  const h = turned ? image.width : image.height;
  const scale = (frame / Math.min(w, h)) * crop.zoom;
  return { width: w * scale, height: h * scale, scale };
}

/** Keep the image covering the whole frame: no empty corners. */
export function clampCrop(image: { width: number; height: number }, crop: CropState, frame: number): CropState {
  const { width, height } = cropDisplaySize(image, crop, frame);
  const maxX = Math.max(0, (width - frame) / 2);
  const maxY = Math.max(0, (height - frame) / 2);
  return {
    ...crop,
    x: Math.min(maxX, Math.max(-maxX, crop.x)),
    y: Math.min(maxY, Math.max(-maxY, crop.y)),
  };
}

/** Draw what the frame shows into a small square JPEG, the same format uploads always used. */
export function renderCrop(
  image: HTMLImageElement,
  crop: CropState,
  frame: number,
  maxDimension = MAX_DIMENSION,
): string {
  const { scale } = cropDisplaySize(image, crop, frame);
  // Never upscale past the source's own pixels.
  const size = Math.round(Math.min(maxDimension, frame / scale));
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not crop that image');
  const k = size / frame;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(size / 2 + crop.x * k, size / 2 + crop.y * k);
  ctx.rotate((crop.rotation * Math.PI) / 2);
  ctx.scale(scale * k, scale * k);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  return canvas.toDataURL('image/jpeg', QUALITY);
}
