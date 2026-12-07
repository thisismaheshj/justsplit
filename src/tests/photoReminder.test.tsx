import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { topTwoColourShare } from '@/lib/defaultAvatar';
import { useAuthStore } from '@/store/useAuthStore';

/** A 96x96 RGBA image: one flat colour with a white block standing in for the letter. */
function letterPicture(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(96 * 96 * 4);
  for (let y = 0; y < 96; y += 1) {
    for (let x = 0; x < 96; x += 1) {
      const i = (y * 96 + x) * 4;
      const letter = x > 30 && x < 66 && y > 30 && y < 66;
      px.set(letter ? [255, 255, 255, 255] : [236, 64, 122, 255], i);
    }
  }
  return px;
}

/** A 96x96 RGBA image of smoothly varying colour, as a photo would be. */
function photo(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(96 * 96 * 4);
  for (let i = 0; i < 96 * 96; i += 1) px.set([(i * 7) % 256, (i * 13) % 256, (i * 29) % 256, 255], i * 4);
  return px;
}

describe('recognising Google’s letter stand-in', () => {
  it('a flat colour with a letter is almost entirely two colours', () => {
    expect(topTwoColourShare(letterPicture())).toBeGreaterThan(0.95);
  });

  it('a photo is spread over many colours', () => {
    expect(topTwoColourShare(photo())).toBeLessThan(0.5);
  });
});

describe('PhotoReminder', () => {
  const setProfile = (avatarUrl: string | null) =>
    useAuthStore.setState({
      status: 'authed',
      profileStatus: 'ready',
      profile: { id: 'u', name: 'Mahesh', email: null, avatarUrl },
    });

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock('@/lib/defaultAvatar');
  });

  async function load(isDefault: boolean) {
    vi.doMock('@/lib/defaultAvatar', () => ({ isGoogleDefaultAvatar: async () => isDefault }));
    const { PhotoReminder } = await import('@/components/profile/PhotoReminder');
    const { useAuthStore: store } = await import('@/store/useAuthStore');
    return { PhotoReminder, store };
  }

  it('asks someone with Google’s letter picture to add a photo, and can be dismissed', async () => {
    const { PhotoReminder, store } = await load(true);
    store.setState({ status: 'authed', profileStatus: 'ready', profile: { id: 'u', name: 'M', email: null, avatarUrl: 'https://lh3.googleusercontent.com/a/x=s96-c' } });
    render(<PhotoReminder />);
    expect(await screen.findByText('Add your photo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('Add your photo')).not.toBeInTheDocument();
  });

  it('shows once per launch, not on every screen', async () => {
    const { PhotoReminder, store } = await load(true);
    store.setState({ status: 'authed', profileStatus: 'ready', profile: { id: 'u', name: 'M', email: null, avatarUrl: 'https://lh3.googleusercontent.com/a/x=s96-c' } });
    const first = render(<PhotoReminder />);
    await screen.findByText('Add your photo');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    first.unmount();
    render(<PhotoReminder />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Add your photo')).not.toBeInTheDocument();
  });

  it('leaves someone with a real photo alone', async () => {
    const { PhotoReminder, store } = await load(false);
    store.setState({ status: 'authed', profileStatus: 'ready', profile: { id: 'u', name: 'M', email: null, avatarUrl: 'data:image/jpeg;base64,abc' } });
    render(<PhotoReminder />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Add your photo')).not.toBeInTheDocument();
  });

  it('asks someone with no picture at all', async () => {
    const { PhotoReminder, store } = await load(false);
    store.setState({ status: 'authed', profileStatus: 'ready', profile: { id: 'u', name: 'M', email: null, avatarUrl: null } });
    render(<PhotoReminder />);
    expect(await screen.findByText('Add your photo')).toBeInTheDocument();
  });

  // Keeps the shared store tidy for other files.
  afterEach(() => setProfile(null));
});
