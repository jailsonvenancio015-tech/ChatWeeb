import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeProfileCodePacket,
  encodeProfileToCodePacket,
  normalizeProfileLinks,
  resolveProfileCoverBackground,
} from './profileCode.ts';
import type { UserProfile } from '../types/app.ts';

const baseProfile: UserProfile = {
  id: 'usr-123',
  appId: 'USR-1234-A',
  name: 'Marina Duarte',
  handle: 'marina.duarte',
  bio: 'Design, código e boas conversas em tempo real.',
  avatarUrl: 'data:image/webp;base64,AAAA',
  avatarFrame: 'ring-glow',
  coverUrl: 'data:image/webp;base64,BBBB',
  coverPreset: 'ocean-deep',
  coverPositionY: 35,
  location: 'São Paulo, BR',
  links: [{ id: 'l1', title: 'Portfólio', url: 'https://example.com' }],
  accentColor: '#0284c7',
  isPrivate: false,
  joinedAt: 1700000000000,
  quickStatus: 'Trabalhando no Pappo',
  status: 'online',
  email: 'marina@example.com',
  phone: '+55 11 99999-0000',
};

test('encodeProfileToCodePacket and decodeProfileCodePacket round-trip with checksum verification', () => {
  const { code, checksum } = encodeProfileToCodePacket(baseProfile);
  assert.ok(code.startsWith(`PAPPO-PROF-V1|${checksum}|`));

  const decoded = decodeProfileCodePacket(code);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.checksum, checksum);
    assert.equal(decoded.payload.name, 'Marina Duarte');
    assert.equal(decoded.payload.handle, 'marina.duarte');
    assert.equal(decoded.payload.bio, baseProfile.bio);
    assert.equal(decoded.payload.coverPreset, 'ocean-deep');
    assert.equal(decoded.payload.coverPositionY, 35);
    assert.equal(decoded.payload.quickStatus, 'Trabalhando no Pappo');
    assert.equal(decoded.payload.status, 'online');
    assert.equal(decoded.payload.hasAvatar, true);
    assert.equal(decoded.payload.hasCover, true);
    assert.equal(decoded.payload.links?.length, 1);
  }
});

test('decodeProfileCodePacket rejects tampered or invalid codes', () => {
  const { code } = encodeProfileToCodePacket(baseProfile);
  const tampered = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  assert.equal(decodeProfileCodePacket(tampered).ok, false);
  assert.equal(decodeProfileCodePacket('INVALID|123|abc').ok, false);
});

test('normalizeProfileLinks sanitizes URLs and enforces safe protocols', () => {
  const links = normalizeProfileLinks([
    { id: '1', title: 'Site', url: 'example.com/me' },
    { id: '2', title: 'Bad', url: 'javascript:alert(1)' },
    { id: '3', title: 'Secure', url: 'https://pappo.app' },
    { id: '4', title: '', url: '   ' },
  ]);
  assert.equal(links.length, 2);
  assert.equal(links[0].url, 'https://example.com/me');
  assert.equal(links[1].url, 'https://pappo.app');
});

test('resolveProfileCoverBackground prioritizes safe image URL and falls back to preset gradient', () => {
  const withImg = resolveProfileCoverBackground(baseProfile);
  assert.equal(withImg.imageUrl, 'data:image/webp;base64,BBBB');
  assert.ok(withImg.gradientCss.includes('linear-gradient'));

  const withUnsafeImg = resolveProfileCoverBackground({
    coverUrl: 'javascript:alert(1)',
    coverPreset: 'emerald-aurora',
    accentColor: '#10b981',
  });
  assert.equal(withUnsafeImg.imageUrl, null);
  assert.ok(withUnsafeImg.gradientCss.includes('#10b981') || withUnsafeImg.gradientCss.includes('#059669'));
});
