/**
 * Draws Wrap slides onto a 1080x1920 canvas (Instagram story size). Used for
 * the share image and for every page of the PDF. Loaded only when someone taps
 * Share or Download, since it pulls in jsPDF.
 */
import { jsPDF } from 'jspdf';
import type { WrapSlide } from './slides';
import type { WrapStats } from './stats';
import { generateInitials, contrastText } from '@/lib/avatar';

export const W = 1080;
export const H = 1920;
const PAD = 90;
const SANS = 'Geist, ui-sans-serif, system-ui, -apple-system, sans-serif';
const SERIF = '"Geist Serif", ui-serif, Georgia, serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

export interface WrapOwner {
  name: string;
  photo?: string | null;
  color: string;
}

type Ctx = CanvasRenderingContext2D;

async function ensureFonts() {
  if (!('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load(`700 80px Geist`),
      document.fonts.load(`500 40px Geist`),
      document.fonts.load(`80px "Geist Serif"`),
    ]);
    await document.fonts.ready;
  } catch {
    // Fall back to system fonts.
  }
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Resolves null for anything that would fail or taint the canvas. */
function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    imageCache.set(src, p);
  }
  return p;
}

/** Small deterministic PRNG so a slide always gets the same emoji layout. */
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setSpacing(ctx: Ctx, px: number) {
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${px}px`;
}

function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Largest font size (down to min) at which text fits in maxLines lines. */
function fitFont(ctx: Ctx, text: string, family: string, weight: string, max: number, min: number, width: number, maxLines: number) {
  for (let size = max; size >= min; size -= 4) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrapLines(ctx, text, width);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= width)) return { size, lines };
  }
  ctx.font = `${weight} ${min}px ${family}`;
  return { size: min, lines: wrapLines(ctx, text, width).slice(0, maxLines) };
}

function drawBackground(ctx: Ctx, slide: WrapSlide) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, slide.theme.from);
  g.addColorStop(1, slide.theme.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const rand = seeded(slide.id + 'blob');
  for (let i = 0; i < 4; i += 1) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 260 + rand() * 360;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(255,255,255,0.16)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  // A big soft ring, a nod to the coin in the logo.
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 90;
  ctx.beginPath();
  ctx.arc(W * 0.92, H * 0.18, 330, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawEmojis(ctx: Ctx, slide: WrapSlide) {
  const rand = seeded(slide.id);
  const spots = [
    [0.1, 0.17],
    [0.6, 0.2],
    [0.05, 0.5],
    [0.95, 0.56],
    [0.85, 0.86],
    [0.16, 0.87],
    [0.5, 0.91],
  ];
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  spots.slice(0, Math.max(5, slide.emojis.length)).forEach(([fx, fy], i) => {
    const emoji = slide.emojis[i % slide.emojis.length];
    const size = 64 + rand() * 50;
    ctx.save();
    ctx.translate(fx * W + (rand() - 0.5) * 60, fy * H + (rand() - 0.5) * 60);
    ctx.rotate((rand() - 0.5) * 0.6);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#000000';
    ctx.font = `${size}px ${EMOJI}`;
    ctx.fillText(emoji, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

function drawLogo(ctx: Ctx, x: number, y: number, size: number, tile: string, coin: string) {
  ctx.save();
  ctx.fillStyle = tile;
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, size * 0.25);
  ctx.fill();
  const k = (size * 0.55) / 24;
  const ox = x + size * 0.225;
  const oy = y + size * 0.225;
  const r = 9 * k;
  const cx = ox + 12 * k;
  const cy = oy + 12 * k;
  const off = Math.asin(1 / 9);
  ctx.fillStyle = coin;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2 - off, Math.PI / 2 + off, true);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2 + off, Math.PI / 2 - off, false);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeader(ctx: Ctx, slide: WrapSlide, year: number) {
  const ink = slide.theme.ink;
  const dark = ink !== '#FFFFFF';
  drawLogo(ctx, PAD, 110, 76, dark ? ink : '#FFFFFF', dark ? '#FFFFFF' : '#0052FF');
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `700 44px ${SANS}`;
  setSpacing(ctx, -1);
  ctx.fillText('JustSplit', PAD + 96, 150);
  setSpacing(ctx, 6);
  ctx.textAlign = 'right';
  ctx.font = `700 30px ${SANS}`;
  ctx.fillText(`WRAPPED ${year}`, W - PAD, 150);
  setSpacing(ctx, 0);
}

function drawFooter(ctx: Ctx, slide: WrapSlide) {
  ctx.fillStyle = slide.theme.ink;
  ctx.globalAlpha = 0.7;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `500 30px ${SANS}`;
  ctx.fillText(`Split fair with JustSplit · ${siteAddress()}`, W / 2, H - 90);
  ctx.globalAlpha = 1;
}

async function drawCircleAvatar(ctx: Ctx, x: number, y: number, d: number, owner: { name: string; photo?: string | null; color?: string }) {
  const img = await loadImage(owner.photo);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    const s = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x, y, d, d);
  } else {
    const color = owner.color ?? '#4F46E5';
    ctx.fillStyle = color;
    ctx.fillRect(x, y, d, d);
    ctx.fillStyle = contrastText(color);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(d * 0.38)}px ${SANS}`;
    ctx.fillText(generateInitials(owner.name), x + d / 2, y + d / 2 + 2);
  }
  ctx.restore();
}

type Block = { h: number; draw: (y: number) => void | Promise<void> };

/** Draws one story slide. The summary slide gets the share-card layout. */
export async function drawSlide(ctx: Ctx, slide: WrapSlide, stats: WrapStats, owner: WrapOwner) {
  await ensureFonts();
  ctx.clearRect(0, 0, W, H);
  drawBackground(ctx, slide);
  drawEmojis(ctx, slide);
  drawHeader(ctx, slide, stats.year);

  const ink = slide.theme.ink;
  const width = W - PAD * 2;
  const blocks: Block[] = [];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  if (slide.kind === 'summary') {
    blocks.push({
      h: 300,
      draw: async (y) => {
        const d = 240;
        ctx.save();
        ctx.fillStyle = slide.theme.accent;
        ctx.beginPath();
        ctx.arc(W / 2, y + d / 2, d / 2 + 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        await drawCircleAvatar(ctx, W / 2 - d / 2, y, d, owner);
        ctx.fillStyle = '#000000';
        ctx.font = `120px ${EMOJI}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(slide.big ?? '', W / 2 + d / 2 + 10, y + d - 20);
      },
    });
  }

  // Kicker
  ctx.font = `700 34px ${SANS}`;
  const kickerLines = wrapLines(ctx, slide.kicker.toUpperCase(), width);
  blocks.push({
    h: kickerLines.length * 46 + 26,
    draw: (y) => {
      ctx.fillStyle = slide.theme.accent;
      ctx.font = `700 34px ${SANS}`;
      setSpacing(ctx, 4);
      ctx.textAlign = slide.kind === 'summary' ? 'center' : 'left';
      kickerLines.forEach((l, i) => ctx.fillText(l, slide.kind === 'summary' ? W / 2 : PAD, y + i * 46));
      setSpacing(ctx, 0);
    },
  });

  const isPersona = slide.kind === 'persona';
  const isSummary = slide.kind === 'summary';

  if (isPersona) {
    blocks.push({
      h: 300,
      draw: (y) => {
        ctx.fillStyle = '#000000';
        ctx.font = `240px ${EMOJI}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(slide.big ?? '', PAD - 10, y);
      },
    });
  }

  // Title
  const titleFit = isPersona || isSummary
    ? fitFont(ctx, slide.title, SERIF, '400', 130, 64, width, 3)
    : fitFont(ctx, slide.title, SANS, '600', 64, 44, width, 3);
  blocks.push({
    h: titleFit.lines.length * titleFit.size * 1.12 + 30,
    draw: (y) => {
      ctx.fillStyle = isPersona ? slide.theme.accent : ink;
      ctx.font = isPersona || isSummary ? `400 ${titleFit.size}px ${SERIF}` : `600 ${titleFit.size}px ${SANS}`;
      ctx.textAlign = isSummary ? 'center' : 'left';
      ctx.textBaseline = 'top';
      titleFit.lines.forEach((l, i) => ctx.fillText(l, isSummary ? W / 2 : PAD, y + i * titleFit.size * 1.12));
    },
  });

  // Big number
  if (slide.big && !isPersona && !isSummary) {
    const bigFit = fitFont(ctx, slide.big, SERIF, '400', 220, 90, width, 2);
    blocks.push({
      h: bigFit.lines.length * bigFit.size * 1.05 + 40,
      draw: (y) => {
        ctx.fillStyle = slide.theme.accent;
        ctx.font = `400 ${bigFit.size}px ${SERIF}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        setSpacing(ctx, -2);
        bigFit.lines.forEach((l, i) => ctx.fillText(l, PAD, y + i * bigFit.size * 1.05));
        setSpacing(ctx, 0);
      },
    });
  }

  // Sub
  if (slide.sub) {
    ctx.font = `500 40px ${SANS}`;
    const lines = wrapLines(ctx, slide.sub, width);
    blocks.push({
      h: lines.length * 56 + 40,
      draw: (y) => {
        ctx.fillStyle = ink;
        ctx.globalAlpha = 0.88;
        ctx.font = `500 40px ${SANS}`;
        ctx.textAlign = isSummary ? 'center' : 'left';
        ctx.textBaseline = 'top';
        lines.forEach((l, i) => ctx.fillText(l, isSummary ? W / 2 : PAD, y + i * 56));
        ctx.globalAlpha = 1;
      },
    });
  }

  // Bars
  if (slide.bars) {
    const bars = slide.bars;
    const max = Math.max(1, ...bars);
    blocks.push({
      h: 300,
      draw: (y) => {
        const gap = 14;
        const bw = (width - gap * 11) / 12;
        bars.forEach((v, i) => {
          const bh = Math.max(10, (v / max) * 220);
          ctx.fillStyle = i === slide.highlightBar ? slide.theme.accent : 'rgba(255,255,255,0.28)';
          ctx.beginPath();
          ctx.roundRect(PAD + i * (bw + gap), y + 220 - bh, bw, bh, 10);
          ctx.fill();
          ctx.fillStyle = ink;
          ctx.globalAlpha = 0.75;
          ctx.font = `600 24px ${SANS}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText('JFMAMJJASOND'[i], PAD + i * (bw + gap) + bw / 2, y + 236);
          ctx.globalAlpha = 1;
        });
      },
    });
  }

  // List / summary grid
  if (slide.list?.length) {
    const list = slide.list;
    if (isSummary) {
      const cols = 2;
      const gap = 24;
      const tw = (width - gap) / cols;
      const th = 190;
      const rows = Math.ceil(list.length / cols);
      blocks.push({
        h: rows * (th + gap),
        draw: (y) => {
          list.forEach((item, i) => {
            const x = PAD + (i % cols) * (tw + gap);
            const ty = y + Math.floor(i / cols) * (th + gap);
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            ctx.beginPath();
            ctx.roundRect(x, ty, tw, th, 28);
            ctx.fill();
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#000000';
            ctx.font = `48px ${EMOJI}`;
            ctx.fillText(item.emoji ?? '', x + 30, ty + 26);
            ctx.fillStyle = ink;
            ctx.globalAlpha = 0.75;
            ctx.font = `600 28px ${SANS}`;
            ctx.fillText(item.label.toUpperCase(), x + 96, ty + 36);
            ctx.globalAlpha = 1;
            ctx.fillStyle = slide.theme.accent;
            const vf = fitFont(ctx, item.value, SANS, '700', 60, 32, tw - 60, 1);
            ctx.font = `700 ${vf.size}px ${SANS}`;
            ctx.fillText(vf.lines[0] ?? '', x + 30, ty + 100);
          });
        },
      });
    } else {
      const rowH = 120;
      blocks.push({
        h: list.length * (rowH + 18),
        draw: async (y) => {
          for (const [i, item] of list.entries()) {
            const ry = y + i * (rowH + 18);
            ctx.fillStyle = ink === '#FFFFFF' ? 'rgba(255,255,255,0.16)' : 'rgba(11,16,32,0.1)';
            ctx.beginPath();
            ctx.roundRect(PAD, ry, width, rowH, 28);
            ctx.fill();
            let tx = PAD + 32;
            if (item.photo !== undefined || item.color) {
              await drawCircleAvatar(ctx, PAD + 22, ry + 18, 84, { name: item.label, photo: item.photo, color: item.color });
              tx = PAD + 130;
            } else if (item.emoji) {
              ctx.fillStyle = '#000000';
              ctx.font = `56px ${EMOJI}`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillText(item.emoji, PAD + 30, ry + rowH / 2);
              tx = PAD + 120;
            }
            ctx.fillStyle = ink;
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            ctx.font = `700 40px ${SANS}`;
            const valueW = ctx.measureText(item.value).width;
            const label = fitFont(ctx, item.label, SANS, '600', 40, 28, width - (tx - PAD) - valueW - 60, 1);
            ctx.font = `600 ${label.size}px ${SANS}`;
            ctx.fillText(label.lines[0] ?? '', tx, ry + rowH / 2);
            ctx.textAlign = 'right';
            ctx.font = `700 40px ${SANS}`;
            ctx.fillText(item.value, PAD + width - 34, ry + rowH / 2);
          }
        },
      });
    }
  }

  const total = blocks.reduce((sum, b) => sum + b.h, 0);
  let y = Math.max(300, Math.min(isPersona ? 520 : 560, (H - total) / 2));
  if (isSummary || slide.list) y = Math.max(280, (H - 120 - total) / 2 + 40);
  for (const block of blocks) {
    await block.draw(y);
    y += block.h;
  }

  drawFooter(ctx, slide);
}

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot draw images.');
  return { canvas, ctx };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), type, quality),
  );
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

let shareCache: { stats: WrapStats; photo: string | null | undefined; blob: Promise<Blob> } | null = null;

/**
 * The single share image: the summary slide. Cached, so the story can draw it
 * ahead of time: a phone only opens its share sheet straight after a tap, and
 * drawing first could use up that moment.
 */
export function renderShareImage(slide: WrapSlide, stats: WrapStats, owner: WrapOwner): Promise<Blob> {
  if (shareCache && shareCache.stats === stats && shareCache.photo === owner.photo) return shareCache.blob;
  const blob = (async () => {
    const { canvas, ctx } = makeCanvas();
    await drawSlide(ctx, slide, stats, owner);
    return toBlob(canvas, 'image/png');
  })();
  shareCache = { stats, photo: owner.photo, blob };
  blob.catch(() => {
    shareCache = null;
  });
  return blob;
}

/**
 * Opens the phone's share sheet with the image (Instagram, WhatsApp...), or
 * downloads it where the browser cannot share files.
 */
export async function shareWrapImage(
  slide: WrapSlide,
  stats: WrapStats,
  owner: WrapOwner,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await renderShareImage(slide, stats, owner);
  const fileName = `justsplit-wrapped-${stats.year}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  const data: ShareData = {
    files: [file],
    title: `My ${stats.year} JustSplit Wrapped`,
    text: `My ${stats.year} on JustSplit: ${stats.persona.title} ${stats.persona.emoji}`,
  };
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled';
      // Fall through to a download.
    }
  }
  download(blob, fileName);
  return 'downloaded';
}

/** Every slide, one per page, as a story-shaped PDF. */
export async function exportWrapPdf(slides: WrapSlide[], stats: WrapStats, owner: WrapOwner): Promise<void> {
  const { canvas, ctx } = makeCanvas();
  const pw = 405;
  const ph = 720;
  const doc = new jsPDF({ unit: 'pt', format: [pw, ph], orientation: 'portrait' });
  doc.setProperties({ title: `${owner.name}'s JustSplit Wrapped ${stats.year}`, creator: 'JustSplit' });
  for (const [i, slide] of slides.entries()) {
    await drawSlide(ctx, slide, stats, owner);
    if (i > 0) doc.addPage([pw, ph], 'portrait');
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
  }
  const slug = owner.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my';
  doc.save(`justsplit-wrapped-${stats.year}-${slug}.pdf`);
}

function siteAddress(): string {
  return `${window.location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '');
}
