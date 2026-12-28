import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBreadcrumbs,
  classifyFileCategory,
  collectDescendantFolderIds,
  computeStorageSummary,
  contrastTextForHex,
  DEFAULT_QUOTA_BYTES,
  detectDeviceLabel,
  filterAndSortItems,
  formatBytes,
  formatShareStyleLabel,
  formatTimeRemainingPtBr,
  isRecipientAllowed,
  isShareAccessible,
  normalizeRecipientList,
  validateStrongPassword,
} from './cloudUtils';
import type { CloudFile, CloudFolder, CloudShareRecord, ShareAccessLog } from '../types/cloud';

const sampleFolders: CloudFolder[] = [
  {
    id: 'f1',
    ownerId: 'u1',
    parentId: null,
    name: 'Projetos',
    color: '#2563EB',
    iconName: 'Briefcase',
    iconColor: '#FFFFFF',
    description: '',
    starred: false,
    trashedAt: null,
    createdAt: 100,
    updatedAt: 200,
  },
  {
    id: 'f2',
    ownerId: 'u1',
    parentId: 'f1',
    name: 'Clientes',
    color: '#059669',
    iconName: 'Users',
    iconColor: '#FFFFFF',
    description: '',
    starred: false,
    trashedAt: null,
    createdAt: 150,
    updatedAt: 250,
  },
];

test('builds nested breadcrumbs safely without loops', () => {
  const crumbs = buildBreadcrumbs(sampleFolders, 'f2');
  assert.deepEqual(crumbs, [
    { id: null, name: 'Meu Drive' },
    { id: 'f1', name: 'Projetos' },
    { id: 'f2', name: 'Clientes' },
  ]);
});

test('collects descendant folder ids recursively', () => {
  const ids = collectDescendantFolderIds(sampleFolders, 'f1');
  assert.equal(ids.has('f1'), true);
  assert.equal(ids.has('f2'), true);
  assert.equal(ids.size, 2);
});

test('classifies file categories accurately', () => {
  assert.equal(classifyFileCategory('image/webp', 'banner.webp'), 'image');
  assert.equal(classifyFileCategory('application/pdf', 'contrato.pdf'), 'pdf');
  assert.equal(classifyFileCategory('text/plain', 'script.ts'), 'code');
  assert.equal(classifyFileCategory('application/zip', 'backup.zip'), 'archive');
  assert.equal(classifyFileCategory('text/markdown', 'notas.md'), 'text');
});

test('filters and sorts items deterministically', () => {
  const list = [
    { name: 'Zebra', updatedAt: 100, size: 500 },
    { name: 'Alpha', updatedAt: 300, size: 100 },
    { name: 'Beta', updatedAt: 200, size: 900 },
  ];
  const byNameAsc = filterAndSortItems(list, {
    sortField: 'name',
    sortDirection: 'asc',
    getSize: (i) => i.size,
  });
  assert.deepEqual(
    byNameAsc.map((i) => i.name),
    ['Alpha', 'Beta', 'Zebra']
  );

  const bySizeDesc = filterAndSortItems(list, {
    search: 'a',
    sortField: 'sizeBytes',
    sortDirection: 'desc',
    getSize: (i) => i.size,
  });
  assert.deepEqual(
    bySizeDesc.map((i) => i.name),
    ['Beta', 'Zebra', 'Alpha']
  );
});

test('evaluates share accessibility rules accurately', () => {
  const now = 10000;
  assert.equal(
    isShareAccessible({ active: true, expiresAt: now + 5000, maxViews: 5, viewsCount: 2 }, now).ok,
    true
  );
  assert.equal(
    isShareAccessible({ active: false, expiresAt: null, maxViews: null, viewsCount: 0 }, now).ok,
    false
  );
  assert.equal(
    isShareAccessible({ active: true, expiresAt: now - 1, maxViews: null, viewsCount: 0 }, now).ok,
    false
  );
  assert.equal(
    isShareAccessible({ active: true, expiresAt: null, maxViews: 3, viewsCount: 3 }, now).ok,
    false
  );
});

test('computes storage summary and views/downloads correctly', () => {
  const files: CloudFile[] = [
    {
      id: 'a',
      ownerId: 'u1',
      folderId: null,
      name: 'a.jpg',
      mimeType: 'image/jpeg',
      category: 'image',
      extension: 'jpg',
      sizeBytes: 1024,
      encodedLength: 1368,
      codec: 'b64',
      checksumFnv1a: 'abcd1234',
      sha256: 'hash',
      chunkCount: 1,
      codeVersion: 'PAPPO-CODE-V1',
      description: '',
      tags: [],
      textPreview: null,
      starred: false,
      trashedAt: null,
      lastViewedAt: null,
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'b',
      ownerId: 'u1',
      folderId: null,
      name: 'b.txt',
      mimeType: 'text/plain',
      category: 'text',
      extension: 'txt',
      sizeBytes: 512,
      encodedLength: 320,
      codec: 'gz64',
      checksumFnv1a: 'efgh5678',
      sha256: 'hash2',
      chunkCount: 1,
      codeVersion: 'PAPPO-CODE-V1',
      description: '',
      tags: [],
      textPreview: 'oi',
      starred: false,
      trashedAt: 99,
      lastViewedAt: null,
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  const shares: CloudShareRecord[] = [];
  const logs: ShareAccessLog[] = [
    {
      id: 'l1',
      shareId: 's1',
      fileId: 'a',
      fileName: 'a.jpg',
      ownerId: 'u1',
      viewerName: 'Lucas',
      viewerEmail: '',
      action: 'view',
      deviceLabel: 'Chrome',
      accessedAt: 500,
    },
    {
      id: 'l2',
      shareId: 's1',
      fileId: 'a',
      fileName: 'a.jpg',
      ownerId: 'u1',
      viewerName: 'Lucas',
      viewerEmail: '',
      action: 'download',
      deviceLabel: 'Chrome',
      accessedAt: 520,
    },
  ];

  const summary = computeStorageSummary(files, sampleFolders, shares, logs, 10000);
  assert.equal(summary.usedBytes, 1024);
  assert.equal(summary.trashBytes, 512);
  assert.equal(summary.fileCount, 1);
  assert.equal(summary.folderCount, 2);
  assert.equal(summary.totalViews, 1);
  assert.equal(summary.totalDownloads, 1);
});

test('formats bytes, device label, password strength, and contrast', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1,00 KB');
  assert.equal(contrastTextForHex('#FFFFFF'), '#0F172A');
  assert.equal(contrastTextForHex('#0F172A'), '#FFFFFF');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1').includes('iPhone'), true);
  assert.equal(validateStrongPassword('123').ok, false);
  assert.equal(validateStrongPassword('abc123').ok, true);
});

test('formats share expiration countdown and style labels', () => {
  const now = new Date('2026-12-27T12:00:00Z').getTime();
  assert.equal(formatTimeRemainingPtBr(null, now), 'Sem expiração');
  assert.equal(formatTimeRemainingPtBr(now - 1000, now), 'Expirado');
  assert.equal(formatTimeRemainingPtBr(now + 15 * 60_000, now), 'Expira em 15 min');
  assert.equal(formatTimeRemainingPtBr(now + 2 * 3_600_000, now), 'Expira em 2h');
  assert.equal(
    formatTimeRemainingPtBr(now + 2 * 3_600_000 + 25 * 60_000, now),
    'Expira em 2h 25m'
  );
  assert.equal(formatTimeRemainingPtBr(now + 3 * 86_400_000, now), 'Expira em 3d');
  assert.equal(
    formatTimeRemainingPtBr(now + 3 * 86_400_000 + 5 * 3_600_000, now),
    'Expira em 3d 5h'
  );
  assert.equal(formatTimeRemainingPtBr(now + 90 * 86_400_000, now).startsWith('Válido até '), true);

  assert.equal(formatShareStyleLabel('minimal'), 'Minimalista');
  assert.equal(formatShareStyleLabel('card'), 'Cartão');
  assert.equal(formatShareStyleLabel('immersive'), 'Editorial escuro');
  assert.equal(formatShareStyleLabel(undefined), 'Cartão');
});

test('configures 2 TB default cloud quota and formats cleanly', () => {
  const twoTb = 2 * 1024 * 1024 * 1024 * 1024;
  assert.equal(DEFAULT_QUOTA_BYTES, twoTb);
  assert.equal(formatBytes(DEFAULT_QUOTA_BYTES), '2 TB');
  assert.equal(formatBytes(1024 * 1024 * 1024), '1 GB');
});

test('normalizes and enforces allowed share recipients', () => {
  const list = normalizeRecipientList([' @MariaClara ', 'ana@exemplo.com', 'ANA@EXEMPLO.COM', '']);
  assert.deepEqual(list, ['mariaclara', 'ana@exemplo.com']);
  assert.equal(isRecipientAllowed([], ['qualquer@pessoa.com']), true);
  assert.equal(isRecipientAllowed(list, ['@mariaclara']), true);
  assert.equal(isRecipientAllowed(list, ['Ana@Exemplo.com']), true);
  assert.equal(isRecipientAllowed(list, ['estranho@exemplo.com']), false);
  assert.equal(isRecipientAllowed(list, ['']), false);
});

