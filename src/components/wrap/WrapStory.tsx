import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import { Download, Loader2, Pause, Play, RotateCcw, Share2, X } from 'lucide-react';

import { Avatar } from '@/components/ui/avatar';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { LogoMark } from '@/components/brand/Logo';
import { useWrapStore } from '@/store/useWrapStore';
import { buildWrapSlides, type WrapSlide } from '@/lib/wrap/slides';
import { cn } from '@/lib/utils';
import { useWrapActions } from './useWrapActions';

const DURATION = 6500;

/** Mounted once in the app shell; opens whenever useWrapStore.open is true. */
export function WrapStory() {
  const open = useWrapStore((s) => s.open);
  return <AnimatePresence>{open && <StoryOverlay key="wrap" />}</AnimatePresence>;
}

function StoryOverlay() {
  const hide = useWrapStore((s) => s.hide);
  const status = useWrapStore((s) => s.status);
  const stats = useWrapStore((s) => s.stats);
  const error = useWrapStore((s) => s.error);
  const load = useWrapStore((s) => s.load);
  const year = useWrapStore((s) => s.year);

  const slides = useMemo(() => (stats ? buildWrapSlides(stats) : []), [stats]);

  // No page scroll behind the story.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Your ${year} JustSplit Wrapped`}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="relative h-dvh w-full overflow-hidden bg-[#001A66] sm:h-[min(92dvh,880px)] sm:w-auto sm:aspect-[9/16] sm:rounded-2xl sm:shadow-lg"
        initial={{ scale: 0.92, y: 30 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.92, y: 30 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
      >
        {status === 'ready' && stats && slides.length > 0 ? (
          <StoryPlayer slides={slides} onClose={hide} />
        ) : status === 'error' ? (
          <Centered onClose={hide}>
            <p className="text-5xl" aria-hidden>
              😵‍💫
            </p>
            <p className="text-section font-semibold">We couldn't wrap up your year</p>
            <p className="text-body text-white/75">{error}</p>
            <button
              type="button"
              onClick={() => void load(true)}
              className="mt-2 rounded-full bg-white px-5 py-2.5 text-body font-semibold text-[#0052FF]"
            >
              Try again
            </button>
          </Centered>
        ) : (
          <Centered onClose={hide}>
            <FloatingEmojis emojis={['🎉', '💙', '✨', '🪙', '🥳']} seed="loading" />
            <motion.div
              animate={{ rotate: [0, 12, -12, 0], scale: [1, 1.08, 1] }}
              transition={{ duration: 1.4, repeat: Infinity }}
            >
              <LogoMark className="size-20 rounded-2xl bg-white text-[#0052FF]" />
            </motion.div>
            <p className="text-section font-semibold">Wrapping up your {year}…</p>
            <p className="text-body text-white/75">Counting every split, IOU and pizza.</p>
          </Centered>
        )}
      </motion.div>
    </motion.div>
  );
}

function Centered({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="relative flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0052FF] to-[#001A66] px-8 text-center text-white">
      <CloseButton onClose={onClose} className="absolute right-3 top-[calc(env(safe-area-inset-top)+12px)]" />
      {children}
    </div>
  );
}

function CloseButton({ onClose, className }: { onClose: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Close Wrapped"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      className={cn('z-20 flex size-10 items-center justify-center rounded-full text-white hover:bg-white/15', className)}
    >
      <X className="size-6" aria-hidden />
    </button>
  );
}

function StoryPlayer({ slides, onClose }: { slides: WrapSlide[]; onClose: () => void }) {
  const reduceMotion = useReducedMotion();
  const markSeen = useWrapStore((s) => s.markSeen);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const press = useRef<{ t: number; x: number; y: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const last = slides.length - 1;

  const next = useCallback(() => setIndex((i) => Math.min(last, i + 1)), [last]);
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (index === last) markSeen();
  }, [index, last, markSeen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') onClose();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  // Hold to pause, tap the left edge to go back, anywhere else to go on,
  // swipe down to close: the gestures people already know from stories.
  const onPointerDown = (e: React.PointerEvent) => {
    press.current = { t: Date.now(), x: e.clientX, y: e.clientY };
    setPaused(true);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    setPaused(false);
    if (!start) return;
    const dy = e.clientY - start.y;
    const dx = e.clientX - start.x;
    if (dy > 110 && Math.abs(dy) > Math.abs(dx)) return onClose();
    if (Math.abs(dx) > 60) return dx < 0 ? next() : prev();
    if (Date.now() - start.t > 300) return; // that was a hold
    const rect = frame.current?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left : e.clientX;
    const width = rect?.width ?? window.innerWidth;
    if (x < width * 0.3) prev();
    else next();
  };

  const slide = slides[index];
  const ink = slide.theme.ink;
  const autoplay = !reduceMotion && index < last;

  return (
    <div
      ref={frame}
      className="relative size-full touch-none select-none"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        press.current = null;
        setPaused(false);
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={slide.id}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.35 }}
        >
          <SlideView slide={slide} onRestart={() => setIndex(0)} />
        </motion.div>
      </AnimatePresence>

      {/* Progress bars */}
      <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-[calc(env(safe-area-inset-top)+10px)]">
        {slides.map((s, i) => (
          <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ background: `${ink}4D` }}>
            {i < index || (i === index && !autoplay) ? (
              <div className="size-full" style={{ background: ink }} />
            ) : i === index ? (
              <div
                key={`${s.id}-${index}`}
                className="size-full origin-left"
                style={{
                  background: ink,
                  animation: `wrap-progress ${DURATION}ms linear forwards`,
                  animationPlayState: paused ? 'paused' : 'running',
                }}
                onAnimationEnd={next}
              />
            ) : null}
          </div>
        ))}
      </div>

      <div
        className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+22px)] transition-colors"
        style={{ color: ink }}
      >
        <ProfileAvatar size="sm" className="ring-2 ring-white/70" />
        <span className="text-body font-semibold">JustSplit Wrapped</span>
        <span className="text-caption opacity-70">{slides[0]?.big}</span>
        <span className="flex-1" />
        {autoplay && (
          <button
            type="button"
            aria-label={paused ? 'Play' : 'Pause'}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={() => setPaused((p) => !p)}
            className="flex size-10 items-center justify-center rounded-full hover:bg-white/15"
          >
            {paused ? <Play className="size-5" aria-hidden /> : <Pause className="size-5" aria-hidden />}
          </button>
        )}
        <CloseButton onClose={onClose} className="text-current" />
      </div>

      <span className="sr-only" aria-live="polite">
        Slide {index + 1} of {slides.length}: {slide.kicker}. {slide.title} {slide.big} {slide.sub}
      </span>
    </div>
  );
}

function SlideView({ slide, onRestart }: { slide: WrapSlide; onRestart: () => void }) {
  const dark = slide.theme.ink !== '#FFFFFF';
  const style = {
    backgroundImage: `linear-gradient(150deg, ${slide.theme.from}, ${slide.theme.to})`,
    color: slide.theme.ink,
  };

  return (
    <div className="relative size-full overflow-hidden" style={style}>
      <Blobs />
      <FloatingEmojis emojis={slide.emojis} seed={slide.id} />

      <div className="relative z-10 flex size-full flex-col px-7 pb-[calc(env(safe-area-inset-bottom)+28px)] pt-[calc(env(safe-area-inset-top)+80px)]">
        {slide.kind === 'summary' ? (
          <SummaryContent slide={slide} onRestart={onRestart} />
        ) : (
          <div className="my-auto flex flex-col gap-4">
            <Rise delay={0.1}>
              <p className="text-caption font-bold uppercase tracking-[0.2em]" style={{ color: slide.theme.accent }}>
                {slide.kicker}
              </p>
            </Rise>

            {slide.kind === 'persona' && (
              <motion.p
                className="text-[96px] leading-none"
                initial={{ scale: 0, rotate: -30 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 12, delay: 0.25 }}
                aria-hidden
              >
                {slide.big}
              </motion.p>
            )}

            <Rise delay={0.25}>
              <h2
                className={cn(
                  slide.kind === 'persona'
                    ? 'font-display text-5xl leading-[1.05]'
                    : 'text-2xl font-semibold leading-tight',
                )}
                style={slide.kind === 'persona' ? { color: slide.theme.accent } : undefined}
              >
                {slide.title}
              </h2>
            </Rise>

            {slide.big && slide.kind !== 'persona' && (
              <motion.p
                className={cn(
                  'font-display leading-[0.95] tracking-tight break-words',
                  slide.big.length > 16 ? 'text-5xl' : slide.big.length > 10 ? 'text-6xl' : 'text-7xl',
                )}
                style={{ color: slide.theme.accent }}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 180, damping: 14, delay: 0.45 }}
              >
                {slide.countTo !== undefined && slide.countFormat ? (
                  <CountUp to={slide.countTo} format={slide.countFormat} />
                ) : (
                  slide.big
                )}
              </motion.p>
            )}

            {slide.sub && (
              <Rise delay={0.8}>
                <p className={cn('text-label leading-snug', dark ? 'opacity-80' : 'opacity-90')}>{slide.sub}</p>
              </Rise>
            )}

            {slide.bars && <Bars slide={slide} />}

            {slide.list && (
              <div className="mt-1 flex flex-col gap-2">
                {slide.list.map((item, i) => (
                  <motion.div
                    key={item.label}
                    className={cn(
                      'flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2',
                      dark ? 'bg-black/10' : 'bg-white/15',
                    )}
                    initial={{ opacity: 0, x: -24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 1 + i * 0.12 }}
                  >
                    {item.color ? (
                      <Avatar
                        person={{ name: item.label, avatarColor: item.color, avatarPhoto: item.photo }}
                        size="sm"
                      />
                    ) : (
                      <span className="text-2xl" aria-hidden>
                        {item.emoji}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-body font-semibold">{item.label}</span>
                    <span className="text-body font-bold">{item.value}</span>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryContent({ slide, onRestart }: { slide: WrapSlide; onRestart: () => void }) {
  const { share, exportPdf, prefetch, busy } = useWrapActions();

  useEffect(() => {
    prefetch();
  }, [prefetch]);

  const stop = {
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onPointerUp: (e: React.PointerEvent) => e.stopPropagation(),
  };

  return (
    <div className="my-auto flex flex-col items-center gap-4 text-center">
      <motion.div
        className="relative"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 14, delay: 0.1 }}
      >
        <span className="absolute -inset-1.5 rounded-full" style={{ background: slide.theme.accent }} aria-hidden />
        <ProfileAvatar size="2xl" className="relative" />
        <span className="absolute -bottom-1 -right-3 text-5xl" aria-hidden>
          {slide.big}
        </span>
      </motion.div>

      <Rise delay={0.25}>
        <p className="text-caption font-bold uppercase tracking-[0.2em]" style={{ color: slide.theme.accent }}>
          {slide.kicker}
        </p>
        <h2 className="mt-1 font-display text-4xl leading-tight">{slide.title}</h2>
      </Rise>

      <div className="grid w-full grid-cols-2 gap-2">
        {slide.list?.map((item, i) => (
          <motion.div
            key={item.label}
            className="flex flex-col items-start gap-0.5 rounded-2xl bg-white/15 px-3 py-2.5 text-left"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 + i * 0.08 }}
          >
            <span className="text-caption font-semibold uppercase tracking-wide text-white/75">
              <span aria-hidden>{item.emoji} </span>
              {item.label}
            </span>
            <span className="w-full truncate text-section font-bold" style={{ color: slide.theme.accent }}>
              {item.value}
            </span>
          </motion.div>
        ))}
      </div>

      <Rise delay={1}>
        <div className="flex w-full flex-col gap-2 pt-1">
          <button
            type="button"
            {...stop}
            onClick={() => void share()}
            disabled={busy !== null}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#C6FF3D] px-6 text-label font-bold text-[#0B1020] shadow-md transition-transform active:scale-95 disabled:opacity-70"
          >
            {busy === 'share' ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Share2 className="size-5" aria-hidden />}
            Share your Wrap
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              {...stop}
              onClick={() => void exportPdf()}
              disabled={busy !== null}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 text-body font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-70"
            >
              {busy === 'pdf' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
              Export PDF
            </button>
            <button
              type="button"
              {...stop}
              onClick={onRestart}
              className="flex h-11 items-center justify-center gap-2 rounded-full bg-white/15 px-4 text-body font-semibold text-white transition-colors hover:bg-white/25"
            >
              <RotateCcw className="size-4" aria-hidden />
              Replay
            </button>
          </div>
        </div>
      </Rise>
    </div>
  );
}

function Rise({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay }}
    >
      {children}
    </motion.div>
  );
}

function CountUp({ to, format }: { to: number; format: (n: number) => string }) {
  const reduceMotion = useReducedMotion();
  const [value, setValue] = useState(reduceMotion ? to : 0);
  useEffect(() => {
    if (reduceMotion) return;
    const controls = animate(0, to, {
      duration: 1.4,
      delay: 0.45,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setValue(Math.round(v)),
    });
    return () => controls.stop();
  }, [to, reduceMotion]);
  return <>{format(value)}</>;
}

function Bars({ slide }: { slide: WrapSlide }) {
  const bars = slide.bars ?? [];
  const max = Math.max(1, ...bars);
  return (
    <div className="mt-2 flex h-28 items-end gap-1.5" aria-hidden>
      {bars.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <motion.div
            className="w-full rounded-md"
            style={{ background: i === slide.highlightBar ? slide.theme.accent : 'rgba(255,255,255,0.3)' }}
            initial={{ height: 0 }}
            animate={{ height: `${Math.max(6, (v / max) * 88)}px` }}
            transition={{ delay: 0.9 + i * 0.05, type: 'spring', stiffness: 160, damping: 18 }}
          />
          <span className="text-[10px] font-semibold opacity-75">{'JFMAMJJASOND'[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Blobs() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <motion.div
        className="absolute -left-24 top-1/4 size-72 rounded-full bg-white/15 blur-3xl"
        animate={{ x: [0, 40, 0], y: [0, -30, 0] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -right-20 bottom-10 size-80 rounded-full bg-white/10 blur-3xl"
        animate={{ x: [0, -30, 0], y: [0, 40, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="absolute -right-24 -top-24 size-72 rounded-full border-[40px] border-white/10" />
    </div>
  );
}

/** Seeded so each slide's emoji land in the same places every time. */
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}

function FloatingEmojis({ emojis, seed }: { emojis: string[]; seed: string }) {
  const reduceMotion = useReducedMotion();
  const items = useMemo(() => {
    const rand = seededRandom(seed);
    const count = 9;
    return Array.from({ length: count }, (_, i) => {
      // Text sits in the middle of the slide, so emoji float above and below
      // it, and only hug the very edges alongside it.
      const band = i % 3;
      const top = band === 0 ? 10 + rand() * 18 : band === 1 ? 72 + rand() * 18 : 34 + rand() * 30;
      const left = band === 2 ? (i % 2 ? -2 + rand() * 4 : 88 + rand() * 4) : 4 + rand() * 84;
      return {
      emoji: emojis[i % emojis.length],
      left,
      top,
      size: band === 2 ? 20 + rand() * 10 : 24 + rand() * 22,
      duration: 4 + rand() * 4,
      delay: rand() * 1.2,
      drift: 10 + rand() * 24,
      };
    });
  }, [emojis, seed]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {items.map((item, i) => (
        <motion.span
          key={i}
          className="absolute"
          style={{ left: `${item.left}%`, top: `${item.top}%`, fontSize: item.size }}
          initial={{ opacity: 0, scale: 0 }}
          animate={
            reduceMotion
              ? { opacity: 0.9, scale: 1 }
              : {
                  opacity: 0.9,
                  scale: 1,
                  y: [0, -item.drift, 0],
                  rotate: [-8, 8, -8],
                }
          }
          transition={{
            opacity: { delay: item.delay, duration: 0.4 },
            scale: { delay: item.delay, type: 'spring', stiffness: 260, damping: 12 },
            y: { duration: item.duration, repeat: Infinity, ease: 'easeInOut', delay: item.delay },
            rotate: { duration: item.duration * 1.3, repeat: Infinity, ease: 'easeInOut' },
          }}
        >
          {item.emoji}
        </motion.span>
      ))}
    </div>
  );
}
