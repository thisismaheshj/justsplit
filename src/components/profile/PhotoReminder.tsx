import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { EditProfileDialog } from './EditProfileDialog';
import { ProfileAvatar } from './ProfileAvatar';
import { useAuthStore } from '@/store/useAuthStore';
import { isGoogleDefaultAvatar } from '@/lib/defaultAvatar';

// Once per launch, not once per screen: a module-level flag lives exactly as
// long as the open app, so it resets every time JustSplit is opened again.
let shownThisLaunch = false;

/**
 * Asks anyone without a real profile photo to add one: no picture at all, or
 * Google's letter stand-in, which friends see as a coloured initial instead of
 * a face. "Not now" closes it until the app is next opened; it keeps coming
 * back each launch until a photo is saved.
 */
export function PhotoReminder() {
  const avatarUrl = useAuthStore((s) => s.profile?.avatarUrl);
  const profileReady = useAuthStore((s) => s.profileStatus === 'ready');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!profileReady || shownThisLaunch) return;
    let cancelled = false;
    void (async () => {
      const needsPhoto = !avatarUrl || (await isGoogleDefaultAvatar(avatarUrl));
      if (cancelled || !needsPhoto || shownThisLaunch) return;
      shownThisLaunch = true;
      setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [avatarUrl, profileReady]);

  return (
    <>
      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <DialogHeader className="items-center text-center sm:items-center sm:text-center">
          <ProfileAvatar size="xl" className="mb-2" />
          <DialogTitle>Add your photo</DialogTitle>
          <DialogDescription>
            Your friends see a letter instead of your face. Add a photo so everyone knows who paid and who owes.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-5 flex-col gap-2 sm:flex-col">
          <Button
            className="w-full"
            onClick={() => {
              setOpen(false);
              // Let this sheet slide away before the profile editor slides
              // in, rather than stacking one on the other.
              window.setTimeout(() => setEditing(true), 300);
            }}
          >
            <Camera aria-hidden />
            Add photo
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setOpen(false)}>
            Not now
          </Button>
        </DialogFooter>
      </ResponsiveDialog>

      <EditProfileDialog open={editing} onOpenChange={setEditing} />
    </>
  );
}
