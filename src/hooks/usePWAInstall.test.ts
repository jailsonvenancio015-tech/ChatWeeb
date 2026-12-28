import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandaloneInstallUrl,
  detectChromeOrChromium,
  detectEdgeUserAgent,
  detectIOSUserAgent,
  hasInstallQueryParam,
} from './usePWAInstall.ts';

test('buildStandaloneInstallUrl strips trailing slashes and appends ?install=pwa', () => {
  assert.equal(
    buildStandaloneInstallUrl('https://example.run.app/'),
    'https://example.run.app/?install=pwa'
  );
  assert.equal(
    buildStandaloneInstallUrl('http://localhost:3000///'),
    'http://localhost:3000/?install=pwa'
  );
});

test('detectEdgeUserAgent identifies Edge desktop, Android, and iOS user agents', () => {
  assert.equal(
    detectEdgeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'),
    true
  );
  assert.equal(detectEdgeUserAgent('Mozilla/5.0 EdgA/130.0.0.0 Mobile'), true);
  assert.equal(detectEdgeUserAgent('Mozilla/5.0 EdgiOS/130.0.0.0 Mobile'), true);
  assert.equal(detectEdgeUserAgent('Mozilla/5.0 Firefox/131.0'), false);
});

test('detectIOSUserAgent detects iPhone, iPad, and touch Macintosh', () => {
  assert.equal(detectIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5), true);
  assert.equal(detectIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(detectIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
});

test('detectChromeOrChromium matches Chrome/Edge/Chromium and rejects Firefox', () => {
  assert.equal(detectChromeOrChromium('Mozilla/5.0 Chrome/131.0 Safari/537.36'), true);
  assert.equal(detectChromeOrChromium('Mozilla/5.0 Edg/131.0'), true);
  assert.equal(detectChromeOrChromium('Mozilla/5.0 Firefox/131.0'), false);
});

test('hasInstallQueryParam detects ?install=pwa accurately', () => {
  assert.equal(hasInstallQueryParam('?install=pwa'), true);
  assert.equal(hasInstallQueryParam('?foo=bar&install=pwa'), true);
  assert.equal(hasInstallQueryParam('?install=other'), false);
  assert.equal(hasInstallQueryParam(''), false);
});
