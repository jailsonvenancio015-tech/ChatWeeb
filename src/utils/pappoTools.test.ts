import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeTextContent,
  contrastTextFor,
  convertUnitValue,
  cyclePappoTheme,
  detectCodeLanguage,
  extractFirstUrl,
  formatBytesCompact,
  generateSecureToken,
  isTextPreviewableFilename,
  parseInlineMarkdownTokens,
  resolveEffectiveLayoutMode,
  safeEvaluateExpression,
} from './pappoTools.ts';

test('contrastTextFor returns dark text for light backgrounds and white for dark', () => {
  assert.equal(contrastTextFor('#ffffff'), '#0f172a');
  assert.equal(contrastTextFor('#f8fafc'), '#0f172a');
  assert.equal(contrastTextFor('#0f172a'), '#ffffff');
  assert.equal(contrastTextFor('#2563eb'), '#ffffff');
  assert.equal(contrastTextFor('invalid'), '#ffffff');
});

test('cyclePappoTheme cycles through all 5 themes', () => {
  assert.equal(cyclePappoTheme('light'), 'dark');
  assert.equal(cyclePappoTheme('dark'), 'oled');
  assert.equal(cyclePappoTheme('oled'), 'midnight');
  assert.equal(cyclePappoTheme('midnight'), 'charcoal');
  assert.equal(cyclePappoTheme('charcoal'), 'light');
});

test('safeEvaluateExpression handles arithmetic safely and rejects invalid input', () => {
  assert.equal(safeEvaluateExpression('(1250 * 0.15) + 40'), 227.5);
  assert.equal(safeEvaluateExpression('-5 + 12 / 4'), -2);
  assert.equal(safeEvaluateExpression('10,5 * 2'), 21);
  assert.equal(safeEvaluateExpression('10 / 0'), null);
  assert.equal(safeEvaluateExpression('alert(1)'), null);
  assert.equal(safeEvaluateExpression('(2 + 3'), null);
  assert.equal(safeEvaluateExpression(''), null);
});

test('convertUnitValue converts CSS, temperature, and byte units', () => {
  assert.equal(convertUnitValue(16, 'pxrem'), '1 rem');
  assert.equal(convertUnitValue(1.5, 'rempx'), '24 px');
  assert.equal(convertUnitValue(0, 'cf'), '32 °F');
  assert.equal(convertUnitValue(212, 'fc'), '100 °C');
  assert.equal(convertUnitValue(2, 'mbkb'), '2048 KB');
  assert.equal(convertUnitValue(3, 'gbmb'), '3072 MB');
});

test('analyzeTextContent computes stats and validates JSON', () => {
  const stats = analyzeTextContent('function oi() {\n  return "https://pappo.app";\n}', 'javascript');
  assert.equal(stats.lines, 3);
  assert.equal(stats.nonEmpty, 3);
  assert.equal(stats.funcs, 1);
  assert.equal(stats.urls, 1);
  assert.equal(stats.jsonInfo, null);

  const okJson = analyzeTextContent('{"app":"Pappo","ok":true}', 'json');
  assert.deepEqual(okJson.jsonInfo, { valid: true, keys: 2, kind: 'object' });

  const badJson = analyzeTextContent('{oops', 'json');
  assert.equal(badJson.jsonInfo?.valid, false);
});

test('parseInlineMarkdownTokens formats bold, italic, strike, code, pre, and links safely', () => {
  const tokens = parseInlineMarkdownTokens(
    'Oi *Pappo®* _novo_ ~velho~ `x=1` veja https://pappo.app!'
  );
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Oi ' },
    { type: 'bold', value: 'Pappo®' },
    { type: 'text', value: ' ' },
    { type: 'italic', value: 'novo' },
    { type: 'text', value: ' ' },
    { type: 'strike', value: 'velho' },
    { type: 'text', value: ' ' },
    { type: 'code', value: 'x=1' },
    { type: 'text', value: ' veja ' },
    { type: 'link', value: 'https://pappo.app', href: 'https://pappo.app' },
    { type: 'text', value: '!' },
  ]);

  assert.equal(extractFirstUrl('Confira www.example.com/docs.'), 'https://www.example.com/docs');
  assert.equal(extractFirstUrl('Sem links aqui'), null);
});

test('language detection, previewability, bytes formatting, and token generator', () => {
  assert.equal(detectCodeLanguage('demo.ts'), 'typescript');
  assert.equal(detectCodeLanguage('page.html'), 'html');
  assert.equal(isTextPreviewableFilename('notes.md'), true);
  assert.equal(isTextPreviewableFilename('photo.png'), false);
  assert.equal(formatBytesCompact(0), '0 B');
  assert.equal(formatBytesCompact(2048), '2.0 KB');

  const uuid = generateSecureToken('uuid');
  assert.match(uuid, /^[0-9a-f-]{36}$/i);
  assert.equal(generateSecureToken('password').length, 16);
  assert.match(generateSecureToken('pin'), /^\d{6}$/);
});

test('resolveEffectiveLayoutMode respects manual overrides and auto viewport/touch detection', () => {
  assert.equal(resolveEffectiveLayoutMode('mobile', 1440, false), 'mobile');
  assert.equal(resolveEffectiveLayoutMode('desktop', 390, true), 'desktop');
  assert.equal(resolveEffectiveLayoutMode('auto', 390, false), 'mobile');
  assert.equal(resolveEffectiveLayoutMode('auto', 767, false), 'mobile');
  assert.equal(resolveEffectiveLayoutMode('auto', 820, true), 'mobile');
  assert.equal(resolveEffectiveLayoutMode('auto', 820, false), 'desktop');
  assert.equal(resolveEffectiveLayoutMode('auto', 1440, false), 'desktop');
  assert.equal(resolveEffectiveLayoutMode(undefined, 360, true), 'mobile');
  assert.equal(resolveEffectiveLayoutMode(undefined, 1280, false), 'desktop');
});

test('savePappoJson returns false safely without localStorage and compressWallpaperDataUrl preserves non-raster inputs', async () => {
  const { savePappoJson, compressWallpaperDataUrl } = await import('./pappoTools.ts');
  assert.equal(savePappoJson('test-key', { ok: true }), false);
  const svgUrl = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
  assert.equal(await compressWallpaperDataUrl(svgUrl), svgUrl);
  const gifUrl = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  assert.equal(await compressWallpaperDataUrl(gifUrl), gifUrl);
  assert.equal(await compressWallpaperDataUrl('https://example.com/bg.jpg'), 'https://example.com/bg.jpg');
});
