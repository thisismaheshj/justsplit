import { isIos } from '@/lib/installPrompt';

/**
 * The on-screen keyboard covers the page instead of shrinking it (index.html
 * sets interactive-widget=resizes-visual, and iOS has always worked that way),
 * so nothing reflows when it opens. Two things remain:
 *
 * 1. Bars pinned to the bottom of the screen (the tab bar, the Save bar).
 *    iOS Safari re-places fixed elements as the keyboard slides in and the
 *    page visibly jumps with them; on Android they end up under the keyboard
 *    anyway. While typing on a touch screen, <html> gets `keyboard-open` and
 *    elements marked `hide-while-typing` are taken out on phone layouts
 *    (index.css). They are fixed, so removing them moves nothing else.
 * 2. The keyboard can cover the field being typed in. Android Chrome does not
 *    always bring it back into view, so on Android this scrolls just enough.
 *    iOS Safari does it itself, and doing it twice made the page lurch.
 */

const MARGIN = 24;

function isTextField(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'hidden'].includes(el.type);
}

function revealFocusedField() {
  const viewport = window.visualViewport;
  const el = document.activeElement;
  if (!viewport || !isTextField(el)) return;

  // Both in layout-viewport coordinates: what is on screen right now.
  const rect = el.getBoundingClientRect();
  const visibleTop = viewport.offsetTop + MARGIN;
  const visibleBottom = viewport.offsetTop + viewport.height - MARGIN;

  let delta = 0;
  if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom;
  if (rect.top - delta < visibleTop) delta = rect.top - visibleTop;
  if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
}

export function keepFocusedFieldVisible() {
  const viewport = window.visualViewport;
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const ios = isIos();
  const root = document.documentElement;

  // Keyboard state, for hiding pinned bars. Set the moment you tap into a
  // field (before the keyboard animates in) or when the keyboard is seen
  // opening; cleared on blur, or when the keyboard closes while the field
  // keeps focus (Android's back button). A field focused on load, like
  // Amount, opens no keyboard, so focus alone does not count.
  let shrunk = false;
  let lastTouch = 0;
  const setTyping = (on: boolean) => root.classList.toggle('keyboard-open', on);

  if (touch) {
    document.addEventListener(
      'pointerdown',
      (event) => {
        lastTouch = Date.now();
        // Tapping the field that already has focus (Amount, focused on load)
        // opens the keyboard with no focus event: step the bars aside now.
        if (event.target === document.activeElement && isTextField(event.target as Element)) setTyping(true);
      },
      { capture: true, passive: true },
    );
    document.addEventListener('focusin', (event) => {
      if (isTextField(event.target as Element) && Date.now() - lastTouch < 1000) {
        shrunk = false;
        setTyping(true);
      }
    });
    document.addEventListener('focusout', () => {
      // Moving from one field to the next is not closing the keyboard.
      window.setTimeout(() => {
        if (!isTextField(document.activeElement)) setTyping(false);
      }, 50);
    });
  }

  if (!viewport) return;

  let frame = 0;
  viewport.addEventListener('resize', () => {
    if (touch) {
      const keyboardUp = viewport.height < window.innerHeight * 0.85;
      if (keyboardUp) {
        shrunk = true;
        // Tapping a field that already had focus opens the keyboard without
        // a focus event; this catches it.
        if (isTextField(document.activeElement)) setTyping(true);
      } else if (shrunk && isTextField(document.activeElement)) {
        setTyping(false);
      }
    }
    if (ios) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(revealFocusedField);
  });
  if (!ios) {
    // Moving between fields with the keyboard already up resizes nothing.
    document.addEventListener('focusin', () => window.setTimeout(() => requestAnimationFrame(revealFocusedField), 50));
  }
}
