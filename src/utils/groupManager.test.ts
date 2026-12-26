import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GroupConfig, UserProfile } from '../types/app';
import {
  buildGroupInviteCard,
  canAddMembersToGroup,
  canEditGroupInfo,
  describeGroupChanges,
  filterGroupMembers,
  formatCompactGroupSubtitle,
  getActiveGroupMemberIds,
  getGroupAdminsList,
  getGroupCoverStyle,
  getGroupProtectionSummary,
  getSlowModeRemainingSec,
  isGroupAdmin,
  isGroupCreator,
  isSafeGroupImageUrl,
  sanitizeGroupCustomWallpaper,
  sanitizeGroupTags,
} from './groupManager';

const makeGroup = (overrides: Partial<GroupConfig> = {}): GroupConfig => ({
  roomCode: 'PLS-1234-AB',
  kind: 'group',
  name: 'Equipe Design',
  description: 'Grupo de criação',
  avatarUrl: '',
  coverUrl: '',
  coverPreset: 'emerald-aurora',
  creatorId: 'u-creator',
  adminIds: ['u-creator', 'u-admin'],
  memberIds: ['u-creator', 'u-admin', 'u-member'],
  hostPeerId: 'p1',
  accentColor: 'emerald',
  wallpaper: 'minimal',
  allowMedia: true,
  allowCalls: true,
  requireApproval: false,
  createdAt: 1000,
  ...overrides,
});

const profiles: Record<string, UserProfile> = {
  'u-creator': {
    id: 'u-creator',
    appId: 'A1',
    name: 'Jailson',
    handle: 'jailson',
    avatarUrl: '',
    bio: '',
    status: 'online',
    accentColor: '#10b981',
    isPrivate: false,
    joinedAt: 1,
  },
  'u-admin': {
    id: 'u-admin',
    appId: 'A2',
    name: 'Ana',
    handle: 'ana',
    avatarUrl: '',
    bio: '',
    status: 'online',
    accentColor: '#3b82f6',
    isPrivate: false,
    joinedAt: 1,
  },
  'u-member': {
    id: 'u-member',
    appId: 'A3',
    name: 'Bruno',
    handle: 'bruno',
    avatarUrl: '',
    bio: '',
    status: 'online',
    accentColor: '#f59e0b',
    isPrivate: false,
    joinedAt: 1,
  },
};

describe('groupManager', () => {
  it('identifies creator, admins, and members accurately', () => {
    const g = makeGroup();
    assert.equal(isGroupCreator(g, 'u-creator'), true);
    assert.equal(isGroupCreator(g, 'u-admin'), false);
    assert.equal(isGroupAdmin(g, 'u-creator'), true);
    assert.equal(isGroupAdmin(g, 'u-admin'), true);
    assert.equal(isGroupAdmin(g, 'u-member'), false);

    const admins = getGroupAdminsList(g, profiles);
    assert.equal(admins.length, 2);
    assert.equal(admins[0].userId, 'u-creator');
    assert.equal(admins[0].isCreator, true);
    assert.equal(admins[1].userId, 'u-admin');
    assert.equal(admins[1].isCreator, false);
  });

  it('enforces edit and member-add permissions', () => {
    const restricted = makeGroup({ onlyAdminsEditInfo: true, onlyAdminsAddMembers: true });
    assert.equal(canEditGroupInfo(restricted, 'u-admin'), true);
    assert.equal(canEditGroupInfo(restricted, 'u-member'), false);
    assert.equal(canAddMembersToGroup(restricted, 'u-admin'), true);
    assert.equal(canAddMembersToGroup(restricted, 'u-member'), false);

    const open = makeGroup({ onlyAdminsEditInfo: false, onlyAdminsAddMembers: false });
    assert.equal(canEditGroupInfo(open, 'u-member'), true);
    assert.equal(canAddMembersToGroup(open, 'u-member'), true);
  });

  it('excludes removed members while always preserving creator', () => {
    const g = makeGroup({
      removedMemberIds: ['u-member', 'u-creator'],
    });
    const active = getActiveGroupMemberIds(g);
    assert.equal(active.includes('u-member'), false);
    assert.equal(active.includes('u-creator'), true);
    assert.equal(active.includes('u-admin'), true);
  });

  it('blocks unsafe image URLs including SVG and traversal', () => {
    assert.equal(isSafeGroupImageUrl(''), true);
    assert.equal(isSafeGroupImageUrl('/api/media/group-123.jpg'), true);
    assert.equal(isSafeGroupImageUrl('/api/media/../secret.txt'), false);
    assert.equal(isSafeGroupImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isSafeGroupImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
    assert.equal(isSafeGroupImageUrl('javascript:alert(1)'), false);
    assert.equal(isSafeGroupImageUrl('https://example.com/cover.webp'), true);
  });

  it('sanitizes custom wallpaper and tags cleanly', () => {
    const badWp = sanitizeGroupCustomWallpaper({
      type: 'image',
      image: 'data:image/svg+xml;base64,PHN2Zz4=',
      dim: 200,
      blur: -10,
    });
    assert.equal(badWp?.type, 'preset');
    assert.equal(badWp?.image, undefined);

    const goodWp = sanitizeGroupCustomWallpaper({
      type: 'image',
      image: '/api/media/wp-1.jpg',
      pattern: 'dots',
      dim: 120,
      blur: 10,
      fit: 'tile',
    });
    assert.equal(goodWp?.type, 'image');
    assert.equal(goodWp?.dim, 75);
    assert.equal(goodWp?.blur, 10);
    assert.equal(goodWp?.pattern, 'dots');
    assert.equal(goodWp?.fit, 'tile');

    assert.deepEqual(
      sanitizeGroupTags(['Design', ' design ', 'Café', '', 'A', 'B', 'C', 'D', 'E']),
      ['Design', 'Café', 'A', 'B', 'C', 'D']
    );
  });

  it('computes slow-mode cooldown for non-admins only', () => {
    const g = makeGroup({ slowModeSec: 30 });
    assert.equal(getSlowModeRemainingSec(g, 'u-admin', 10_000, 15_000), 0);
    assert.equal(getSlowModeRemainingSec(g, 'u-member', 10_000, 15_000), 25);
    assert.equal(getSlowModeRemainingSec(g, 'u-member', 10_000, 45_000), 0);
  });

  it('describes group changes and builds invite card & cover style', () => {
    const prev = makeGroup();
    const next = makeGroup({
      name: 'Equipe Produto',
      coverUrl: '/api/media/cov-1.jpg',
      adminOnly: true,
      pinnedAnnouncement: 'Reunião às 14h!',
    });
    const changes = describeGroupChanges(prev, next, 'Jailson');
    assert.equal(changes.some((c) => c.includes('Equipe Produto')), true);
    assert.equal(changes.some((c) => c.includes('capa')), true);
    assert.equal(changes.some((c) => c.includes('Somente administradores')), true);
    assert.equal(changes.some((c) => c.includes('Reunião às 14h!')), true);

    const card = buildGroupInviteCard(next, 'https://pappo.app');
    assert.equal(card.includes('PLS-1234-AB'), true);
    assert.equal(card.includes('https://pappo.app/?code=PLS-1234-AB'), true);
    assert.equal(getGroupCoverStyle(prev).includes('linear-gradient'), true);
  });

  it('filters members by role, online state, and nickname search', () => {
    const g = makeGroup();
    const online = new Set(['u-creator', 'u-member']);
    const nicks = { 'u-member': 'Brunão' };

    const adminsOnly = filterGroupMembers({
      memberIds: g.memberIds || [],
      creatorId: g.creatorId,
      adminIds: g.adminIds || [],
      profiles,
      onlineUserIds: online,
      filter: 'admins',
    });
    assert.deepEqual(
      adminsOnly.map((m) => m.id),
      ['u-creator', 'u-admin']
    );

    const onlineOnly = filterGroupMembers({
      memberIds: g.memberIds || [],
      creatorId: g.creatorId,
      adminIds: g.adminIds || [],
      profiles,
      onlineUserIds: online,
      filter: 'online',
    });
    assert.deepEqual(
      onlineOnly.map((m) => m.id),
      ['u-creator', 'u-member']
    );

    const byNick = filterGroupMembers({
      memberIds: g.memberIds || [],
      creatorId: g.creatorId,
      adminIds: g.adminIds || [],
      profiles,
      onlineUserIds: online,
      memberNicknames: nicks,
      query: 'brunão',
    });
    assert.deepEqual(
      byNick.map((m) => m.id),
      ['u-member']
    );
  });

  it('summarizes active protections and formats responsive group subtitle', () => {
    const g = makeGroup({
      adminOnly: true,
      inviteLocked: true,
      slowModeSec: 15,
      maxMembers: 50,
      disappearSec: 86400,
    });
    const badges = getGroupProtectionSummary(g);
    assert.equal(badges.includes('Somente admins enviam'), true);
    assert.equal(badges.includes('Convite trancado'), true);
    assert.equal(badges.includes('Modo lento 15s'), true);
    assert.equal(badges.includes('Limite 50'), true);
    assert.equal(badges.includes('Temp. 24h'), true);

    assert.equal(
      formatCompactGroupSubtitle({
        memberCount: 3,
        creatorName: 'Jailson',
        roomCode: 'PLS-1',
        isMobile: true,
      }),
      '3 membros · Jailson'
    );
    assert.equal(
      formatCompactGroupSubtitle({
        memberCount: 3,
        creatorName: 'Jailson',
        roomCode: 'PLS-1',
        isMobile: false,
        onlineCount: 2,
      }),
      '3 membros · Admin: Jailson · 2 online'
    );
  });
});
