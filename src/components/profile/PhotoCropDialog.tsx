import { useEffect, useRef, useState } from 'react';
import { RotateCw, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { clampCrop, cropDisplaySize, renderCrop, type CropState } from '@/lib/image';

/** The crop frame's size on screen, in CSS pixels. Fits a 320px-wide phone. */
const FRAME = 260;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const START: CropState = { zoom: 1, x: 0, y: 0, rotation: 0 };

interface PhotoCropDialogProps {
  /** The picked image; null closes the dialog. */
  image: HTMLImageElement | null;
  /** Pixel size of the saved square. */
  outputSize: number;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
}

/**
 * Shown right after a photo is picked: drag to move it, pinch / scroll / the
 * slider to zoom, and turn it a quarter at a time. The circle shows exactly
 * what the avatar will look like; the saved file is the square around it.
 */
export function PhotoCropDialog({ image, outputSize, onCancel, onConfirm }: PhotoCropDialogProps) {
  const [crop, setCrop] = useState<CropState>(START);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => {
    if (image) setCrop(START);
  }, [image]);

  if (!image) return null;
  const img = image;

  const update = (next: Partial<CropState>) => setCrop((prev) => clampCrop(img, { ...prev, ...next }, FRAME));

  const setZoom = (zoom: number) => {
    setCrop((prev) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
      // Zoom about the frame centre: keep the same point in the middle.
      const ratio = z / prev.zoom;
      return clampCrop(img, { ...prev, zoom: z, x: prev.x * ratio, y: prev.y * ratio }, FRAME);
    });
  };

  const { width, height } = cropDisplaySize(img, crop, FRAME);
  // The <img> is drawn unrotated, so swap its box back for odd turns.
  const turned = crop.rotation % 2 === 1;
  const boxW = turned ? height : width;
  const boxH = turned ? width : height;

  function onPointerDown(event: React.PointerEvent) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: crop.zoom };
    }
  }

  function onPointerMove(event: React.PointerEvent) {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);

    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      setZoom(pinch.current.zoom * (distance / pinch.current.distance));
      return;
    }
    if (pointers.current.size === 1) {
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      setCrop((prev) => clampCrop(img, { ...prev, x: prev.x + dx, y: prev.y + dy }, FRAME));
    }
  }

  function onPointerUp(event: React.PointerEvent) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 20 : 5;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      update({ x: crop.x + move[0], y: crop.y + move[1] });
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      setZoom(crop.zoom + 0.1);
    } else if (event.key === '-') {
      event.preventDefault();
      setZoom(crop.zoom - 0.1);
    }
  }

  function confirm() {
    try {
      onConfirm(renderCrop(img, crop, FRAME, outputSize));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not crop that image');
    }
  }

  return (
    <ResponsiveDialog open onOpenChange={(open) => !open && onCancel()}>
      <div className="flex flex-col gap-5">
        <DialogHeader>
          <DialogTitle>Crop and adjust</DialogTitle>
          <DialogDescription>Drag to move, pinch or use the slider to zoom.</DialogDescription>
        </DialogHeader>

        <div
          role="application"
          aria-label="Photo crop area. Arrow keys move the photo, plus and minus zoom."
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={(event) => setZoom(crop.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={onKeyDown}
          className="relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
          style={{ width: FRAME, height: FRAME }}
        >
          <img
            src={img.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{
              width: boxW,
              height: boxH,
              transform: `translate(-50%, -50%) translate(${crop.x}px, ${crop.y}px) rotate(${crop.rotation * 90}deg)`,
            }}
          />
          {/* Dim everything outside the circle the avatar will show. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.5)' }}
          />
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/80" />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom(crop.zoom - 0.25)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <ZoomOut className="size-4" aria-hidden />
          </button>
          <Slider
            aria-label="Zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={[crop.zoom]}
            onValueChange={([z]) => setZoom(z)}
          />
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom(crop.zoom + 0.25)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <ZoomIn className="size-4" aria-hidden />
          </button>
        </div>

        <div className="flex justify-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => update({ rotation: (crop.rotation + 1) % 4 })}>
            <RotateCw aria-hidden />
            Rotate
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCrop(START)}>
            <Undo2 aria-hidden />
            Reset
          </Button>
        </div>

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" onClick={confirm}>
            Use photo
          </Button>
        </DialogFooter>
      </div>
    </ResponsiveDialog>
  );
}
