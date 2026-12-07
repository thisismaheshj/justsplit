/**
 * Google gives everyone without a profile photo a stand-in: one letter on a
 * flat colour. Its URL looks exactly like a real photo's, so the app copied it
 * in as "your photo" and never asked for a real one. The image itself gives it
 * away: a flat colour and a letter is almost entirely two colours, a photo is
 * hundreds.
 *
 * Measured on the six Google pictures in the live data: the four stand-ins
 * had 98% of their pixels in two colours (about 20 colours in all), the two
 * photos 14% and 35% (218 and 418 colours). 85% splits them with room to spare.
 */

const GOOGLE_PHOTO = /^https:\/\/lh3\.googleusercontent\.com\//;
const TWO_COLOUR_SHARE = 0.85;
const CACHE_KEY = 'justsplit-default-avatar:';

/** Share of pixels in the two most common colours, with channels bucketed to 16 levels. */
export function topTwoColourShare(rgba: Uint8ClampedArray): number {
  const counts = new Map<number, number>();
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue; // transparent corners of a round crop
    const key = ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    total += 1;
  }
  if (total === 0) return 0;
  const [first = 0, second = 0] = [...counts.values()].sort((a, b) => b - a);
  return (first + second) / total;
}

function readCache(url: string): boolean | undefined {
  try {
    const hit = localStorage.getItem(CACHE_KEY + url);
    return hit === null ? undefined : hit === '1';
  } catch {
    return undefined;
  }
}

function writeCache(url: string, value: boolean) {
  try {
    localStorage.setItem(CACHE_KEY + url, value ? '1' : '0');
  } catch {
    // Private mode: it is just checked again next time.
  }
}

/**
 * True when the picture is Google's letter stand-in. Anything that is not a
 * Google photo, or cannot be loaded and read, counts as a real photo: better
 * to miss a reminder than to nag someone who has one.
 */
export async function isGoogleDefaultAvatar(url: string | null | undefined): Promise<boolean> {
  if (!url || !GOOGLE_PHOTO.test(url)) return false;
  const cached = readCache(url);
  if (cached !== undefined) return cached;

  // null: could not be read this time. Not cached, so it is tried again
  // next launch rather than wrongly settling as "has a photo" for good.
  const result = await new Promise<boolean | null>((resolve) => {
    const img = new Image();
    // Google serves these with Access-Control-Allow-Origin: *, so the canvas
    // stays readable.
    img.crossOrigin = 'anonymous';
    // Without this Google answers 429 Too Many Requests for many sites.
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        // The size the figures above were measured at (Google's =s96 crop).
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(topTwoColourShare(ctx.getImageData(0, 0, size, size).data) >= TWO_COLOUR_SHARE);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  if (result === null) return false;
  writeCache(url, result);
  return result;
}
