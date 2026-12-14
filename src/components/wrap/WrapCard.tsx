import { Download, Loader2, Play, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LogoMark } from '@/components/brand/Logo';
import { useWrapStore } from '@/store/useWrapStore';
import { useWrapActions } from './useWrapActions';

/** The "Your 2026 Wrap" entry in Settings: watch, share or save it as a PDF. */
export function WrapCard() {
  const year = useWrapStore((s) => s.year);
  const show = useWrapStore((s) => s.show);
  const { share, exportPdf, busy } = useWrapActions();

  return (
    <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[#0052FF] via-[#4A1FFF] to-[#FF3D6E] p-5 text-white">
      <span className="pointer-events-none absolute -right-2 -top-3 text-6xl opacity-90" aria-hidden>
        🎉
      </span>
      <span className="pointer-events-none absolute bottom-3 right-4 text-3xl opacity-80" aria-hidden>
        💸
      </span>
      <div className="relative flex items-center gap-3">
        <LogoMark className="size-11 shrink-0 rounded-lg bg-white text-[#0052FF]" />
        <div className="min-w-0">
          <p className="text-caption font-bold uppercase tracking-[0.18em] text-[#C6FF3D]">JustSplit Wrapped</p>
          <p className="font-display text-page">Your {year} Wrap</p>
        </div>
      </div>
      <p className="relative mt-2 max-w-sm text-body text-white/85">
        Your year of splits as a story: top categories, your split buddy, your biggest bill and your split
        personality.
      </p>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <Button onClick={show} className="bg-white text-[#0052FF] hover:bg-white/90">
          <Play aria-hidden />
          Watch
        </Button>
        <Button
          variant="ghost"
          onClick={() => void exportPdf()}
          disabled={busy !== null}
          className="bg-white/15 text-white hover:bg-white/25 hover:text-white"
        >
          {busy === 'pdf' ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          Download PDF
        </Button>
        <Button
          variant="ghost"
          onClick={() => void share()}
          disabled={busy !== null}
          className="bg-white/15 text-white hover:bg-white/25 hover:text-white"
        >
          {busy === 'share' ? <Loader2 className="animate-spin" aria-hidden /> : <Share2 aria-hidden />}
          Share image
        </Button>
      </div>
    </Card>
  );
}
