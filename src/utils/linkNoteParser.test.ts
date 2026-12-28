import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSavedLinkMarkdown,
  buildSuggestedLinkTitle,
  extractDomain,
  normalizeSafeUrl,
  parseSavedLinkMarkdown,
  parseTagList,
} from './linkNoteParser';

test('normalizeSafeUrl prepends https and blocks unsafe schemes', () => {
  assert.equal(normalizeSafeUrl('github.com/openai'), 'https://github.com/openai');
  assert.equal(normalizeSafeUrl('http://example.org/docs'), 'http://example.org/docs');
  assert.equal(normalizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSafeUrl('data:text/html,<h1>x</h1>'), null);
  assert.equal(normalizeSafeUrl('not a url'), null);
  assert.equal(normalizeSafeUrl(''), null);
});

test('extractDomain and buildSuggestedLinkTitle strip www cleanly', () => {
  assert.equal(extractDomain('https://www.youtube.com/watch?v=123'), 'youtube.com');
  assert.equal(buildSuggestedLinkTitle('https://www.notion.so/page'), 'Notion');
});

test('parseTagList trims, deduplicates, strips #, and caps at 12', () => {
  assert.deepEqual(parseTagList('#react, Docs, react , , design'), ['react', 'Docs', 'design']);
});

test('buildSavedLinkMarkdown and parseSavedLinkMarkdown round-trip cleanly', () => {
  const md = buildSavedLinkMarkdown({
    title: 'Documentação React',
    url: 'react.dev/learn',
    category: 'Estudo',
    color: '#0891B2',
    tags: ['react', 'frontend'],
    notes: 'Revisar hooks e useDeferredValue.\nÓtimo guia prático.',
    savedAt: '2026-12-27T18:00:00.000Z',
  });

  const parsed = parseSavedLinkMarkdown(md);
  assert.ok(parsed);
  assert.equal(parsed.isLinkNote, true);
  assert.equal(parsed.title, 'Documentação React');
  assert.equal(parsed.url, 'https://react.dev/learn');
  assert.equal(parsed.domain, 'react.dev');
  assert.equal(parsed.category, 'Estudo');
  assert.equal(parsed.color, '#0891B2');
  assert.deepEqual(parsed.tags, ['react', 'frontend']);
  assert.equal(parsed.notes, 'Revisar hooks e useDeferredValue.\nÓtimo guia prático.');
});

test('parseSavedLinkMarkdown returns null for regular markdown notes', () => {
  assert.equal(parseSavedLinkMarkdown('# Título comum\n\nTexto livre.'), null);
  assert.equal(
    parseSavedLinkMarkdown('---\ntipo: link\nurl: javascript:alert(1)\n---\n'),
    null
  );
});
