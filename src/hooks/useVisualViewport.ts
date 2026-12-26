import { useEffect, useState } from 'react';
import {
  computeVisualViewportMetrics,
  isEditableElement,
} from '../utils/viewportLayout';

export interface VisualViewportState {
  viewportHeight: number;
  offsetTop: number;
  keyboardHeight: number;
  isKeyboardOpen: boolean;
}

/**
 * Tracks mobile virtual keyboard open/close state via `window.visualViewport`
 * and updates CSS variables (`--app-vh`, `--vv-top`, `--kb-height`, `--kb-offset`)
 * plus `html[data-keyboard]` so the app shell stays locked exactly above the
 * keyboard on both iOS Safari and Android Chrome without flicker or clipping.
 */
export function useVisualViewport(isMobileLayout: boolean): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>(() => ({
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
    offsetTop: 0,
    keyboardHeight: 0,
    isKeyboardOpen: false,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    let baselineWidth = window.innerWidth;
    let baselineHeight = Math.max(window.innerHeight, vv?.height || 0);
    let wasKeyboardOpen = false;
    let pendingTimers: number[] = [];

    const clearPendingTimers = () => {
      for (const id of pendingTimers) {
        window.clearTimeout(id);
      }
      pendingTimers = [];
    };

    const scheduleDelayedUpdates = (delays: number[]) => {
      clearPendingTimers();
      for (const delay of delays) {
        pendingTimers.push(window.setTimeout(update, delay));
      }
    };

    const update = () => {
      const liveVv = window.visualViewport || vv;
      const next = computeVisualViewportMetrics({
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        vvHeight: liveVv ? liveVv.height : window.innerHeight,
        vvOffsetTop: liveVv ? liveVv.offsetTop : 0,
        baselineWidth,
        baselineHeight,
        isMobileLayout,
        isTextInputFocused: isEditableElement(document.activeElement),
      });

      baselineWidth = next.baselineWidth;
      baselineHeight = next.baselineHeight;

      root.style.setProperty('--app-vh', `${next.viewportHeight}px`);
      root.style.setProperty('--vv-top', `${next.offsetTop}px`);
      root.style.setProperty('--kb-height', `${next.keyboardHeight}px`);
      root.style.setProperty('--kb-offset', `${next.offsetTop}px`);
      root.setAttribute('data-keyboard', next.isKeyboardOpen ? 'open' : 'closed');

      // Only normalize document scroll when the keyboard closes so we never fight
      // iOS Safari's visualViewport positioning while the user is actively typing.
      if (wasKeyboardOpen && !next.isKeyboardOpen && window.scrollY !== 0) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      wasKeyboardOpen = next.isKeyboardOpen;

      setState((prev) => {
        if (
          prev.viewportHeight === next.viewportHeight &&
          prev.offsetTop === next.offsetTop &&
          prev.keyboardHeight === next.keyboardHeight &&
          prev.isKeyboardOpen === next.isKeyboardOpen
        ) {
          return prev;
        }
        return {
          viewportHeight: next.viewportHeight,
          offsetTop: next.offsetTop,
          keyboardHeight: next.keyboardHeight,
          isKeyboardOpen: next.isKeyboardOpen,
        };
      });
    };

    const onOrientationChange = () => {
      clearPendingTimers();
      pendingTimers.push(
        window.setTimeout(() => {
          baselineWidth = window.innerWidth;
          baselineHeight = Math.max(window.innerHeight, vv?.height || 0);
          update();
        }, 260)
      );
    };

    const onFocusIn = () => {
      update();
      // iOS Safari & Android Chrome animate the keyboard slide over ~250-400ms
      scheduleDelayedUpdates([120, 280, 460]);
    };

    const onFocusOut = () => {
      clearPendingTimers();
      pendingTimers.push(
        window.setTimeout(() => {
          // Avoid flicker when jumping directly from one input to another
          if (isEditableElement(document.activeElement)) return;
          update();
          pendingTimers.push(window.setTimeout(update, 180));
        }, 140)
      );
    };

    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', onOrientationChange);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      clearPendingTimers();
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', onOrientationChange);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.removeAttribute('data-keyboard');
      root.style.removeProperty('--app-vh');
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--kb-height');
      root.style.removeProperty('--kb-offset');
    };
  }, [isMobileLayout]);

  return state;
}
