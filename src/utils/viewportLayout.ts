export interface VisualViewportInput {
  innerWidth: number;
  innerHeight: number;
  vvHeight: number;
  vvOffsetTop: number;
  baselineWidth: number;
  baselineHeight: number;
  isMobileLayout: boolean;
  isTextInputFocused: boolean;
  thresholdPx?: number;
}

export interface VisualViewportMetrics {
  baselineWidth: number;
  baselineHeight: number;
  viewportHeight: number;
  offsetTop: number;
  keyboardHeight: number;
  isKeyboardOpen: boolean;
}

/**
 * Pure calculation for mobile virtual keyboard state across iOS Safari (which pans
 * `visualViewport.offsetTop` instead of shrinking `innerHeight`) and Android Chrome
 * (which shrinks both `innerHeight` and `visualViewport.height`).
 */
export function computeVisualViewportMetrics(
  input: VisualViewportInput
): VisualViewportMetrics {
  const threshold = input.thresholdPx ?? 110;
  const safeInnerW = Math.max(0, Math.round(input.innerWidth || 0));
  const safeInnerH = Math.max(0, Math.round(input.innerHeight || 0));
  const safeVvH = Math.max(0, input.vvHeight || safeInnerH);
  const safeOffsetTop = Math.max(0, input.vvOffsetTop || 0);

  let baselineWidth = input.baselineWidth || safeInnerW;
  let baselineHeight = input.baselineHeight || Math.max(safeInnerH, safeVvH);

  // Reset baseline on orientation change or meaningful width resize
  if (Math.abs(safeInnerW - baselineWidth) > 80) {
    baselineWidth = safeInnerW;
    baselineHeight = Math.max(safeInnerH, safeVvH);
  } else if (safeVvH > baselineHeight || safeInnerH > baselineHeight) {
    // Allow baseline to grow when browser address bar retracts
    baselineHeight = Math.max(safeInnerH, safeVvH);
  }

  // Real keyboard height is baselineHeight - visible height (DO NOT subtract offsetTop,
  // because iOS Safari scrolls the layout viewport up by offsetTop when focusing an input!)
  const rawKeyboardHeight = Math.max(0, baselineHeight - safeVvH);
  const shrunkMeaningfully = rawKeyboardHeight > threshold;
  const pannedSignificantly = safeOffsetTop > 40 && rawKeyboardHeight > 60;
  const isKeyboardOpen =
    Boolean(input.isMobileLayout) &&
    (shrunkMeaningfully || pannedSignificantly) &&
    (Boolean(input.isTextInputFocused) || rawKeyboardHeight > threshold + 25);

  const keyboardHeight = isKeyboardOpen ? Math.round(rawKeyboardHeight) : 0;
  const clampedOffsetTop = isKeyboardOpen ? Math.round(safeOffsetTop) : 0;

  return {
    baselineWidth,
    baselineHeight,
    viewportHeight: Math.round(safeVvH > 0 ? safeVvH : safeInnerH),
    offsetTop: clampedOffsetTop,
    keyboardHeight,
    isKeyboardOpen,
  };
}

export function isEditableElement(el: unknown): boolean {
  if (!el || typeof el !== 'object') return false;
  const node = el as {
    tagName?: string;
    type?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (node.isContentEditable) return true;
  const ceAttr = node.getAttribute?.('contenteditable');
  if (ceAttr === '' || ceAttr === 'true') return true;
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = (node.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset', 'color', 'hidden'].includes(
      inputType
    );
  }
  return false;
}

export interface MobileComposerVisibility {
  showMicButton: boolean;
  showOnceViewButton: boolean;
  maxTextareaHeightPx: number;
}

/**
 * Frees up horizontal typing space on narrow mobile viewports while a user is typing
 * and limits textarea height when the virtual keyboard is open so the conversation stays readable.
 */
export function resolveMobileComposerVisibility(params: {
  isMobile: boolean;
  isKeyboardOpen: boolean;
  hasDraft: boolean;
  onceViewEnabled: boolean;
}): MobileComposerVisibility {
  if (!params.isMobile) {
    return {
      showMicButton: true,
      showOnceViewButton: true,
      maxTextareaHeightPx: 136,
    };
  }
  const typingActive = params.hasDraft;
  return {
    showMicButton: !typingActive,
    showOnceViewButton: params.onceViewEnabled || !(typingActive && params.isKeyboardOpen),
    maxTextareaHeightPx: params.isKeyboardOpen ? 104 : 124,
  };
}
