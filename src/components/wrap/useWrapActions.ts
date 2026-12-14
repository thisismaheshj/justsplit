import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/useAuthStore';
import { useWrapStore } from '@/store/useWrapStore';
import { buildWrapSlides } from '@/lib/wrap/slides';
import { colorFromString } from '@/lib/avatar';
import { errorMessage } from '@/lib/utils';

/** Share-image and PDF actions, usable from the story and from Settings. */
export function useWrapActions() {
  const [busy, setBusy] = useState<'share' | 'pdf' | null>(null);

  const prepare = useCallback(async () => {
    const stats = await useWrapStore.getState().load();
    if (!stats) throw new Error(useWrapStore.getState().error ?? 'Could not load your Wrap.');
    const { profile, user } = useAuthStore.getState();
    const owner = {
      name: profile?.name || 'You',
      photo: profile?.avatarUrl ?? null,
      color: colorFromString(profile?.id ?? user?.id ?? 'you'),
    };
    // The renderer pulls in jsPDF, so it only loads on demand.
    const render = await import('@/lib/wrap/render');
    return { stats, owner, slides: buildWrapSlides(stats), render };
  }, []);

  const share = useCallback(async () => {
    if (busy) return;
    setBusy('share');
    try {
      const { stats, owner, slides, render } = await prepare();
      const result = await render.shareWrapImage(slides[slides.length - 1], stats, owner);
      if (result === 'downloaded') toast.success('Image saved', { description: 'Post it to your story!' });
    } catch (error) {
      toast.error('Could not create your share image', { description: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }, [busy, prepare]);

  const exportPdf = useCallback(async () => {
    if (busy) return;
    setBusy('pdf');
    try {
      const { stats, owner, slides, render } = await prepare();
      await render.exportWrapPdf(slides, stats, owner);
      toast.success(`Your ${stats.year} Wrap is downloading`);
    } catch (error) {
      toast.error('Could not create the PDF', { description: errorMessage(error) });
    } finally {
      setBusy(null);
    }
  }, [busy, prepare]);

  /** Draws the share image in the background so Share opens instantly. */
  const prefetch = useCallback(() => {
    void prepare()
      .then(({ stats, owner, slides, render }) => render.renderShareImage(slides[slides.length - 1], stats, owner))
      .catch(() => {});
  }, [prepare]);

  return { share, exportPdf, prefetch, busy };
}
