import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVisualViewportMetrics,
  isEditableElement,
  resolveMobileComposerVisibility,
} from './viewportLayout.ts';

test('computeVisualViewportMetrics detects iOS Safari keyboard even when offsetTop equals keyboard height', () => {
  const res = computeVisualViewportMetrics({
    innerWidth: 390,
    innerHeight: 844,
    vvHeight: 508,
    vvOffsetTop: 336,
    baselineWidth: 390,
    baselineHeight: 844,
    isMobileLayout: true,
    isTextInputFocused: true,
  });
  assert.equal(res.isKeyboardOpen, true);
  assert.equal(res.keyboardHeight, 336);
  assert.equal(res.viewportHeight, 508);
  assert.equal(res.offsetTop, 336);
});

test('computeVisualViewportMetrics detects Android Chrome resizes-content keyboard', () => {
  const res = computeVisualViewportMetrics({
    innerWidth: 360,
    innerHeight: 460,
    vvHeight: 460,
    vvOffsetTop: 0,
    baselineWidth: 360,
    baselineHeight: 780,
    isMobileLayout: true,
    isTextInputFocused: true,
  });
  assert.equal(res.isKeyboardOpen, true);
  assert.equal(res.keyboardHeight, 320);
  assert.equal(res.viewportHeight, 460);
  assert.equal(res.offsetTop, 0);
});

test('computeVisualViewportMetrics ignores small browser URL bar changes', () => {
  const res = computeVisualViewportMetrics({
    innerWidth: 390,
    innerHeight: 784,
    vvHeight: 784,
    vvOffsetTop: 0,
    baselineWidth: 390,
    baselineHeight: 844,
    isMobileLayout: true,
    isTextInputFocused: true,
  });
  assert.equal(res.isKeyboardOpen, false);
  assert.equal(res.keyboardHeight, 0);
  assert.equal(res.offsetTop, 0);
});

test('computeVisualViewportMetrics resets baseline on orientation change', () => {
  const res = computeVisualViewportMetrics({
    innerWidth: 844,
    innerHeight: 390,
    vvHeight: 390,
    vvOffsetTop: 0,
    baselineWidth: 390,
    baselineHeight: 844,
    isMobileLayout: true,
    isTextInputFocused: false,
  });
  assert.equal(res.isKeyboardOpen, false);
  assert.equal(res.baselineWidth, 844);
  assert.equal(res.baselineHeight, 390);
});

test('computeVisualViewportMetrics never opens keyboard state in desktop layout', () => {
  const res = computeVisualViewportMetrics({
    innerWidth: 1280,
    innerHeight: 500,
    vvHeight: 500,
    vvOffsetTop: 0,
    baselineWidth: 1280,
    baselineHeight: 820,
    isMobileLayout: false,
    isTextInputFocused: true,
  });
  assert.equal(res.isKeyboardOpen, false);
  assert.equal(res.keyboardHeight, 0);
});

test('isEditableElement recognizes textarea, text inputs, and contentEditable', () => {
  assert.equal(isEditableElement({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'file' }), false);
  assert.equal(isEditableElement({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableElement({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableElement(null), false);
});

test('resolveMobileComposerVisibility frees width while typing on mobile and preserves active 1x indicator', () => {
  const desktop = resolveMobileComposerVisibility({
    isMobile: false,
    isKeyboardOpen: false,
    hasDraft: true,
    onceViewEnabled: false,
  });
  assert.equal(desktop.showMicButton, true);
  assert.equal(desktop.showOnceViewButton, true);
  assert.equal(desktop.maxTextareaHeightPx, 136);

  const mobileTypingKbOpen = resolveMobileComposerVisibility({
    isMobile: true,
    isKeyboardOpen: true,
    hasDraft: true,
    onceViewEnabled: false,
  });
  assert.equal(mobileTypingKbOpen.showMicButton, false);
  assert.equal(mobileTypingKbOpen.showOnceViewButton, false);
  assert.equal(mobileTypingKbOpen.maxTextareaHeightPx, 104);

  const mobileTypingOnceActive = resolveMobileComposerVisibility({
    isMobile: true,
    isKeyboardOpen: true,
    hasDraft: true,
    onceViewEnabled: true,
  });
  assert.equal(mobileTypingOnceActive.showMicButton, false);
  assert.equal(mobileTypingOnceActive.showOnceViewButton, true);
});
