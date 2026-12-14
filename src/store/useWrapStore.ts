import { create } from 'zustand';
import { listGroups, loadGroup } from '@/lib/groupsApi';
import { computeWrapStats, wrapYear, type WrapStats } from '@/lib/wrap/stats';
import { useAuthStore } from '@/store/useAuthStore';
import { errorMessage } from '@/lib/utils';

type Status = 'idle' | 'loading' | 'ready' | 'error';

interface WrapStore {
  year: number;
  open: boolean;
  status: Status;
  stats: WrapStats | null;
  error: string | null;
  /** Account the loaded stats belong to, so a sign-in as someone else reloads. */
  loadedFor: string | null;
  /** Bumped when the story is watched, so rings re-render as seen. */
  seenTick: number;

  show: () => void;
  hide: () => void;
  /** Loads (once per account) and resolves with the stats. */
  load: (force?: boolean) => Promise<WrapStats | null>;
  markSeen: () => void;
}

const seenKey = (userId: string, year: number) => `justsplit:wrap-seen:${userId}:${year}`;

export function hasSeenWrap(userId: string | undefined, year: number): boolean {
  if (!userId) return false;
  try {
    return localStorage.getItem(seenKey(userId, year)) === '1';
  } catch {
    return false;
  }
}

let inflight: Promise<WrapStats | null> | null = null;

export const useWrapStore = create<WrapStore>((set, get) => ({
  year: wrapYear(),
  open: false,
  status: 'idle',
  stats: null,
  error: null,
  loadedFor: null,
  seenTick: 0,

  show: () => {
    set({ open: true });
    void get().load();
  },
  hide: () => set({ open: false }),

  load: async (force = false) => {
    const { user, profile } = useAuthStore.getState();
    if (!user) return null;
    const state = get();
    if (!force && state.status === 'ready' && state.loadedFor === user.id) return state.stats;
    if (inflight) return inflight;

    set({ status: 'loading', error: null });
    inflight = (async () => {
      try {
        const summaries = await listGroups();
        const groups = await Promise.all(summaries.map((g) => loadGroup(g.id)));
        const stats = computeWrapStats({
          groups,
          userId: user.id,
          name: profile?.name ?? '',
          joinedAt: user.created_at ?? null,
          year: get().year,
        });
        set({ status: 'ready', stats, loadedFor: user.id });
        return stats;
      } catch (error) {
        set({ status: 'error', error: errorMessage(error) });
        return null;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  },

  markSeen: () => {
    const userId = useAuthStore.getState().user?.id;
    if (!userId) return;
    try {
      localStorage.setItem(seenKey(userId, get().year), '1');
    } catch {
      // Private mode: the ring just stays lit.
    }
    set((s) => ({ seenTick: s.seenTick + 1 }));
  },
}));
