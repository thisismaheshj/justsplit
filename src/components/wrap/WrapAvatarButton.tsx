import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import type { AvatarProps } from '@/components/ui/avatar';
import { hasSeenWrap, useWrapStore } from '@/store/useWrapStore';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/lib/utils';

/**
 * Your photo with a story ring around it, like a new Instagram story. The ring
 * spins in colour until you have watched this year's Wrap, then turns quiet
 * grey. The "Wrap" tag stays either way, and tapping always opens the Wrap.
 */
export function WrapAvatarButton({ size = 'lg', className }: { size?: AvatarProps['size']; className?: string }) {
  const show = useWrapStore((s) => s.show);
  const year = useWrapStore((s) => s.year);
  useWrapStore((s) => s.seenTick); // re-render once watched
  const userId = useAuthStore((s) => s.user?.id);
  const seen = hasSeenWrap(userId, year);

  return (
    <button
      type="button"
      onClick={show}
      aria-label={`Watch your ${year} JustSplit Wrapped${seen ? '' : ' (new)'}`}
      className={cn(
        'group relative inline-flex shrink-0 self-start rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
    >
      {/* The spinning gradient is oversized and clipped so it stays a ring. */}
      <span className="relative block overflow-hidden rounded-full p-[3px]">
        <span
          className={cn('absolute -inset-1/2', seen ? 'bg-border-strong' : 'wrap-ring')}
          aria-hidden
        />
        <span className="relative block rounded-full bg-background p-[2px] transition-transform group-active:scale-95">
          <ProfileAvatar size={size} />
        </span>
      </span>
      {/* The tag stays after watching, so the Wrap is always easy to find. */}
      <span
        className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-primary-foreground ring-2 ring-background"
        aria-hidden
      >
        Wrap {String(year).slice(2)}
      </span>
    </button>
  );
}
