import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFallbackLinkPreview,
  extractMetaFromHtml,
  extractUrlsFromText,
  isPrivateOrLoopbackHost,
  normalizeExternalUrl,
  parseRichTextSegments,
} from './richLinks.ts';

test('normalizeExternalUrl accepts http/https/www and rejects dangerous schemes', () => {
  assert.equal(normalizeExternalUrl('https://example.com/a?x=1'), 'https://example.com/a?x=1');
  assert.equal(normalizeExternalUrl('www.pulso.app/guia'), 'https://www.pulso.app/guia');
  assert.equal(normalizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(normalizeExternalUrl('data:text/html,hi'), null);
  assert.equal(normalizeExternalUrl('file:///etc/passwd'), null);
  assert.equal(normalizeExternalUrl('ftp://files.example.com'), null);
});

test('extractUrlsFromText extracts deduplicated clean URLs without trailing punctuation', () => {
  const urls = extractUrlsFromText(
    'Veja https://example.com/guia-pulso, e também www.openai.com/docs! Repetindo: https://example.com/guia-pulso.'
  );
  assert.deepEqual(urls, [
    'https://example.com/guia-pulso',
    'https://www.openai.com/docs',
  ]);
});

test('parseRichTextSegments separates text, mentions, hashtags, and clickable URLs', () => {
  const segs = parseRichTextSegments('Oi @ana veja https://example.com/demo #pulso!');
  assert.deepEqual(segs, [
    { type: 'text', value: 'Oi ' },
    { type: 'mention', value: '@ana' },
    { type: 'text', value: ' veja ' },
    {
      type: 'url',
      value: 'https://example.com/demo',
      href: 'https://example.com/demo',
    },
    { type: 'text', value: ' ' },
    { type: 'hashtag', value: '#pulso' },
    { type: 'text', value: '!' },
  ]);
});

test('isPrivateOrLoopbackHost blocks loopback, private ranges, metadata IPs, and allows public IPs', () => {
  assert.equal(isPrivateOrLoopbackHost('localhost'), true);
  assert.equal(isPrivateOrLoopbackHost('127.0.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('::1'), true);
  assert.equal(isPrivateOrLoopbackHost('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrLoopbackHost('10.0.0.5'), true);
  assert.equal(isPrivateOrLoopbackHost('172.16.12.1'), true);
  assert.equal(isPrivateOrLoopbackHost('192.168.1.50'), true);
  assert.equal(isPrivateOrLoopbackHost('169.254.169.254'), true);
  assert.equal(isPrivateOrLoopbackHost('fe80::1'), true);
  assert.equal(isPrivateOrLoopbackHost('93.184.216.34'), false);
  assert.equal(isPrivateOrLoopbackHost('example.com'), false);
});

test('extractMetaFromHtml strips HTML tags safely and resolves relative og:image', () => {
  const html = `
    <html>
      <head>
        <title>Guia &amp; Manual &lt;script&gt;alert(1)&lt;/script&gt;</title>
        <meta property="og:title" content="Pulso <b>Live</b>" />
        <meta name="description" content="Comunicação rápida &quot;em tempo real&quot;" />
        <meta property="og:image" content="/assets/cover.png" />
      </head>
    </html>
  `;
  const preview = extractMetaFromHtml(html, 'https://example.com/guia');
  assert.equal(preview.ok, true);
  assert.equal(preview.title, 'Pulso Live');
  assert.equal(preview.description, 'Comunicação rápida "em tempo real"');
  assert.equal(preview.image, 'https://example.com/assets/cover.png');
  assert.equal(preview.fallback, false);
});

test('buildFallbackLinkPreview gracefully produces clean card metadata offline', () => {
  const fb = buildFallbackLinkPreview('https://www.example.com/artigo/pulso');
  assert.equal(fb.ok, true);
  assert.equal(fb.hostname, 'example.com');
  assert.equal(fb.title, 'example.com');
  assert.equal(fb.fallback, true);
});
