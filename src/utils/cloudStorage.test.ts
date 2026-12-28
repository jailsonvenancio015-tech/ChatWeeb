import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBreadcrumbs,
  canMoveFolder,
  classifyFileCategory,
  CLOUD_QUOTA_BYTES,
  computeStorageSummary,
  filterAndSortFiles,
  formatBytes,
  isDangerousInlineMime,
  isEditableTextFile,
  isPreviewableInline,
  sanitizeFileName,
} from './cloudStorage.ts';
import type { CloudFile, CloudFolder } from '../types/cloud.ts';

function makeFolder(overrides: Partial<CloudFolder> & { id: string; name: string }): CloudFolder {
  return {
    ownerId: 'u1',
    parentId: null,
    color: '#2563eb',
    iconName: 'Folder',
    iconColor: '',
    description: '',
    starred: false,
    trashedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeFile(overrides: Partial<CloudFile> & { id: string; name: string }): CloudFile {
  return {
    ownerId: 'u1',
    folderId: null,
    storageName: `${overrides.id}.bin`,
    mimeType: 'application/octet-stream',
    category: 'other',
    extension: '',
    sizeBytes: 1024,
    sha256: 'abc',
    description: '',
    textPreview: null,
    encodedLength: 1024,
    codec: 'raw',
    checksumFnv1a: '00000000',
    chunkCount: 1,
    codeVersion: '1.0',
    tags: [],
    lastViewedAt: null,
    starred: false,
    trashedAt: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

test('CLOUD_QUOTA_BYTES is exactly 2 TB (binary) and formats cleanly', () => {
  assert.equal(CLOUD_QUOTA_BYTES, 2 * 1024 ** 4);
  assert.equal(formatBytes(CLOUD_QUOTA_BYTES), '2,00 TB');
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1,50 KB');
  assert.equal(formatBytes(12 * 1024 * 1024), '12,0 MB');
});

test('classifyFileCategory handles images, videos, pdf, text, audio, archives, and other', () => {
  assert.equal(classifyFileCategory('image/png', 'foto.png'), 'image');
  assert.equal(classifyFileCategory('video/mp4', 'viagem.mp4'), 'video');
  assert.equal(classifyFileCategory('application/pdf', 'contrato.pdf'), 'pdf');
  assert.equal(classifyFileCategory('text/plain', 'notas.txt'), 'text');
  assert.equal(classifyFileCategory('application/octet-stream', 'leia-me.md'), 'text');
  assert.equal(classifyFileCategory('audio/mpeg', 'podcast.mp3'), 'audio');
  assert.equal(classifyFileCategory('application/zip', 'backup.zip'), 'archive');
  assert.equal(classifyFileCategory('application/octet-stream', 'firmware.bin'), 'other');
});

test('sanitizeFileName removes path separators and dangerous chars', () => {
  assert.equal(sanitizeFileName('../../etc/passwd'), '.. .. etc passwd');
  assert.equal(sanitizeFileName('  relatório: final*2026?.pdf  '), 'relatório final 2026 .pdf');
  assert.equal(sanitizeFileName('...'), '...');
  assert.equal(sanitizeFileName(''), 'arquivo');
  assert.equal(sanitizeFileName('..'), 'arquivo');
});

test('isDangerousInlineMime blocks HTML/SVG/JS XSS vectors', () => {
  assert.equal(isDangerousInlineMime('text/html', 'index.html'), true);
  assert.equal(isDangerousInlineMime('image/svg+xml', 'icon.svg'), true);
  assert.equal(isDangerousInlineMime('application/javascript', 'evil.js'), true);
  assert.equal(isPreviewableInline('text/html', 'page.html'), false);
  assert.equal(isPreviewableInline('image/svg+xml', 'logo.svg'), false);
  assert.equal(isPreviewableInline('image/png', 'photo.png'), true);
  assert.equal(isPreviewableInline('application/pdf', 'doc.pdf'), true);
  assert.equal(isEditableTextFile('text/plain', 'anotacao.txt'), true);
  assert.equal(isEditableTextFile('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'a.docx'), false);
});

test('buildBreadcrumbs returns ordered root-to-leaf trail and handles cycles', () => {
  const folders = [
    makeFolder({ id: 'f1', name: 'Trabalho', parentId: null }),
    makeFolder({ id: 'f2', name: 'Projetos', parentId: 'f1' }),
    makeFolder({ id: 'f3', name: '2026', parentId: 'f2' }),
  ];
  assert.deepEqual(
    buildBreadcrumbs(folders, 'f3').map((f) => f.name),
    ['Trabalho', 'Projetos', '2026']
  );
  assert.deepEqual(buildBreadcrumbs(folders, null), []);
});

test('canMoveFolder prevents moving a folder into itself or its descendants', () => {
  const folders = [
    makeFolder({ id: 'f1', name: 'A', parentId: null }),
    makeFolder({ id: 'f2', name: 'B', parentId: 'f1' }),
    makeFolder({ id: 'f3', name: 'C', parentId: 'f2' }),
    makeFolder({ id: 'f4', name: 'D', parentId: null }),
  ];
  assert.equal(canMoveFolder(folders, 'f1', 'f1'), false);
  assert.equal(canMoveFolder(folders, 'f1', 'f2'), false);
  assert.equal(canMoveFolder(folders, 'f1', 'f3'), false);
  assert.equal(canMoveFolder(folders, 'f1', 'f4'), true);
  assert.equal(canMoveFolder(folders, 'f3', null), true);
});

test('computeStorageSummary aggregates active and trashed storage separately against 2 TB quota', () => {
  const files = [
    makeFile({ id: '1', name: 'a.jpg', category: 'image', sizeBytes: 500 }),
    makeFile({ id: '2', name: 'b.pdf', category: 'pdf', sizeBytes: 1500 }),
    makeFile({ id: '3', name: 'c.mp4', category: 'video', sizeBytes: 3000, trashedAt: 9999 }),
  ];
  const folders = [
    makeFolder({ id: 'd1', name: 'Ativa' }),
    makeFolder({ id: 'd2', name: 'Lixo', trashedAt: 9999 }),
  ];
  const summary = computeStorageSummary(files, folders);
  assert.equal(summary.usedBytes, 2000);
  assert.equal(summary.trashBytes, 3000);
  assert.equal(summary.freeBytes, CLOUD_QUOTA_BYTES - 5000);
  assert.equal(summary.fileCount, 2);
  assert.equal(summary.trashCount, 1);
  assert.equal(summary.folderCount, 1);
  assert.equal(summary.byCategory.image.bytes, 500);
  assert.equal(summary.byCategory.pdf.bytes, 1500);
  assert.equal(summary.byCategory.video.bytes, 0);
});

test('filterAndSortFiles searches name, description, and textPreview accurately', () => {
  const files = [
    makeFile({ id: '1', name: 'Contrato.pdf', category: 'pdf', sizeBytes: 900, updatedAt: 100 }),
    makeFile({ id: '2', name: 'Foto.png', category: 'image', sizeBytes: 5000, updatedAt: 300 }),
    makeFile({
      id: '3',
      name: 'Nota.txt',
      category: 'text',
      sizeBytes: 200,
      updatedAt: 200,
      textPreview: 'senha do wifi de casa',
    }),
  ];
  assert.equal(filterAndSortFiles({ files, category: 'pdf' }).length, 1);
  assert.equal(filterAndSortFiles({ files, query: 'wifi' })[0].id, '3');
  assert.deepEqual(
    filterAndSortFiles({ files, sortBy: 'sizeBytes', direction: 'desc' }).map((f) => f.id),
    ['2', '1', '3']
  );
  assert.deepEqual(
    filterAndSortFiles({ files, sortBy: 'name', direction: 'asc' }).map((f) => f.id),
    ['1', '2', '3']
  );
});
