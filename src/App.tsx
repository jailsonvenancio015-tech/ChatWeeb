import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Lock,
  MessageCircle,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  MoreVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  PhoneIncoming,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  AccentColorId,
  ActiveCallState,
  BubbleEffect,
  ChatAttachment,
  ChatChecklistPayload,
  ChatGamePayload,
  ChatGameSide,
  ChatLocationPayload,
  ChatLuckyDrawPayload,
  ChatMessage,
  ChatSharedContactPayload,
  ContactPreference,
  FollowRelation,
  GroupConfig,
  HighlightCollection,
  HostMigrationLogItem,
  NeuralCallQualityStats,
  NotificationItem,
  PeerNode,
  RemoteCallMediaState,
  ScreenEffect,
  SocialPost,
  StickerItem,
  StoryItem,
  TapbackEmoji,
  TextStyleType,
  ThoughtBubble,
  UnreadRoomInfo,
  UserProfile,
} from './types/app';
import { createInitialSnapshot, DEFAULT_ROOM_CODE } from './data/seedData';
import {
  clearLocalSnapshot,
  flushDeviceVaultNow,
  flushPappoVisualsNow,
  loadDeviceVault,
  loadPappoVisuals,
  saveDeviceVault,
  savePappoVisuals,
  type LocalAppSnapshot,
} from './utils/localStore';
import {
  MAX_ACCOUNTS_PER_DEVICE,
  applyChatEventToMessages,
  applyProfileUpdateToGroups,
  buildDmRoomCode,
  canCreateAccountOnDevice,
  canDeleteStory,
  canEditPost,
  clearRoomUnread,
  evictOtherProfileCache,
  filterVisibleContacts,
  formatAttachmentPreviewLabel,
  generateAppUserId,
  generateRoomCode,
  hasProfileChanged,
  isChatMessageMutationEventKind,
  isMessageActive,
  isPostActive,
  isStoryActive,
  isThoughtActive,
  isUserBlocked,
  isUserOnlineInMesh,
  leaveOrDeleteGroupFromState,
  mergeChatDeliveryOrRead,
  mergeGroupConfigForUser,
  mergeMessageHistory,
  mergeUniqueStickers,
  normalizeRoomCode,
  pruneDeletedMessages,
  recordUnreadMessage,
  removeFollowerRelation,
  removeSavedContact,
  resolveCallTargetUserIds,
  restoreSavedContact,
  shouldNotifyFromUser,
  toggleChecklistItem,
  toggleCommentLike,
  toggleOrCancelFollowRelation,
  togglePinCommentId,
} from './utils/meshProtocol';
import {
  planNeuralMeshTopology,
  planNeuralStorageOptimization,
} from './utils/neuralMeshEngine';
import { RealtimeMeshClient, type MeshEventPayload } from './services/realtimeClient';
import { useVisualViewport } from './hooks/useVisualViewport';
import {
  CodeChunkAssembler,
  dataUrlToCodePacket,
  decodeCodePacket,
} from './utils/fileCodeEngine';
import type { NetworkDiagnostics } from './utils/routeOptimizer';
import {
  mergeUniquePeerIds,
  shouldCloseWholeCall,
  type CallChatMessage,
  type CallReactionEvent,
} from './utils/callSignaling';
import { playUiChime } from './utils/voiceEffects';
import { AccessGate, type AuthRecoveredPayload } from './components/AccessGate';
import { Avatar } from './components/Avatar';
import { VerifiedBadge } from './components/VerifiedBadge';
import { ChatView } from './components/ChatView';
import { ProfileView } from './components/ProfileView';
import { UsersDirectoryView } from './components/UsersDirectoryView';
import { CallsView } from './components/CallsView';
import { NotificationsView } from './components/NotificationsView';
import { CallOverlay } from './components/CallOverlay';
import { GroupAdminModal, type GroupStudioTab } from './components/GroupAdminModal';
import { CreateGroupModal } from './components/CreateGroupModal';
import { describeGroupChanges } from './utils/groupManager';
import {
  PappoSettingsModal,
  type PappoSettingsTab,
  type PappoToolTab,
} from './components/PappoSettingsModal';
import { PappoProfileModal } from './components/PappoProfileModal';
import { UserSearchModal } from './components/UserSearchModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { LiquidGlassFilters } from './components/LiquidGlass';
import {
  showLocalDeviceNotification,
  syncExistingPushSubscription,
} from './services/pushClient';
import {
  buildPushNotificationPayload,
  resolveRoomCodeFromSearch,
  shouldRunHttpSaveFallback,
} from './utils/pushNotifications';
import {
  compactChatEventForWire,
  isKeepaliveSafe,
  pickAdaptiveSyncIntervalMs,
  shouldTriggerVersionGapSync,
} from './utils/fastWire';
import {
  PAPPO_BUBBLE_STYLES_KEY,
  PAPPO_DEFAULT_SETTINGS,
  PAPPO_DEFAULT_SNIPPETS,
  PAPPO_SCRATCH_NOTE_KEY,
  PAPPO_SETTINGS_KEY,
  PAPPO_SNIPPETS_KEY,
  PAPPO_WALLPAPERS_KEY,
  applyPappoSettingsToDom,
  cyclePappoTheme,
  loadPappoJson,
  resolveEffectiveLayoutMode,
  savePappoJson,
  type PappoBubbleStyleConfig,
  type PappoSnippet,
  type PappoUiSettings,
  type PappoWallpaperConfig,
} from './utils/pappoTools';

type ActiveSection = 'profile' | 'users' | 'calls' | 'chat' | 'notifications';
type ConversationFilter = 'all' | 'unread' | 'online' | 'pinned' | 'groups' | 'contacts';
type SwitcherTab = 'contacts' | 'create' | 'join';

function resolveStartSection(startView?: string): ActiveSection {
  if (startView === 'profile') return 'profile';
  if (startView === 'feed' || startView === 'explore' || startView === 'users') return 'users';
  return 'chat';
}

const ACCENT_PRESET_VARS: Record<AccentColorId, { acc: string; acc2: string }> = {
  violet: { acc: '#7c3aed', acc2: '#8b5cf6' },
  pink: { acc: '#e11d48', acc2: '#f43f5e' },
  blue: { acc: '#2563eb', acc2: '#3b82f6' },
  emerald: { acc: '#10b981', acc2: '#059669' },
  amber: { acc: '#d97706', acc2: '#f59e0b' },
};

function getOrCreatePeerId(): string {
  try {
    const key = 'pulso_device_peer_id';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const created = `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return `peer-${Date.now().toString(36)}`;
  }
}

function areChatMessagesEqual(a: ChatMessage[], b: ChatMessage[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (
      x.id !== y.id ||
      x.text !== y.text ||
      x.timestamp !== y.timestamp ||
      (x.editedAt || 0) !== (y.editedAt || 0) ||
      Boolean(x.pinned) !== Boolean(y.pinned) ||
      (x.starredBy?.length || 0) !== (y.starredBy?.length || 0) ||
      x.deliveredTo.length !== y.deliveredTo.length ||
      x.readBy.length !== y.readBy.length ||
      (x.openedBy?.length || 0) !== (y.openedBy?.length || 0) ||
      (x.game?.updatedAt || 0) !== (y.game?.updatedAt || 0) ||
      x.attachments.length !== y.attachments.length
    ) {
      return false;
    }
    if (x.codeBlock?.code !== y.codeBlock?.code || x.codeBlock?.language !== y.codeBlock?.language) {
      return false;
    }
    const rx = x.reactions || {};
    const ry = y.reactions || {};
    const rxKeys = Object.keys(rx);
    const ryKeys = Object.keys(ry);
    if (rxKeys.length !== ryKeys.length) return false;
    for (const k of rxKeys) {
      const ux = rx[k] || [];
      const uy = ry[k] || [];
      if (ux.length !== uy.length) return false;
      for (let j = 0; j < ux.length; j += 1) {
        if (ux[j] !== uy[j]) return false;
      }
    }
    if (x.poll || y.poll) {
      if (JSON.stringify(x.poll) !== JSON.stringify(y.poll)) return false;
    }
    if (x.checklist || y.checklist) {
      if (JSON.stringify(x.checklist) !== JSON.stringify(y.checklist)) return false;
    }
    for (let j = 0; j < x.attachments.length; j += 1) {
      if (x.attachments[j].dataUrl !== y.attachments[j].dataUrl) return false;
      if (x.attachments[j].transferProgress !== y.attachments[j].transferProgress) return false;
    }
  }
  return true;
}

/**
 * Safely upgrades any previously saved IndexedDB snapshot with Turn 2 & Turn 3 fields.
 */
function normalizeLoadedSnapshot(raw: LocalAppSnapshot): LocalAppSnapshot {
  const defaults = createInitialSnapshot();

  const fixedCurrentUser: UserProfile = {
    ...defaults.currentUser,
    ...raw.currentUser,
    appId: raw.currentUser.appId || defaults.currentUser.appId || generateAppUserId(),
    accentColor: raw.currentUser.accentColor || '#18181b',
    handleEditedCount: raw.currentUser.handleEditedCount ?? 0,
  };

  const fixedProfiles: Record<string, UserProfile> = {};
  for (const [id, prof] of Object.entries(raw.profiles || {})) {
    if (!prof || id === 'user-draft') continue;
    fixedProfiles[id] = {
      ...prof,
      appId: prof.appId || generateAppUserId(),
      accentColor: prof.accentColor || '#18181b',
      handleEditedCount: prof.handleEditedCount ?? 0,
    };
  }
  if (fixedCurrentUser.id && fixedCurrentUser.id !== 'user-draft') {
    fixedProfiles[fixedCurrentUser.id] = fixedCurrentUser;
  }

  const fixedGroups: Record<string, GroupConfig> = {};
  for (const [code, grp] of Object.entries(raw.groups || {})) {
    fixedGroups[code] = {
      ...grp,
      kind: grp.kind || 'group',
    };
  }

  const fixedPosts: SocialPost[] = (raw.posts || []).map((p) => ({
    ...p,
    repostedBy: Array.isArray(p.repostedBy) ? p.repostedBy : [],
  }));

  const nextActiveRoomCode =
    raw.activeRoomCode && fixedGroups[raw.activeRoomCode]
      ? raw.activeRoomCode
      : Object.keys(fixedGroups)[0] ?? null;

  return {
    ...defaults,
    ...raw,
    currentUser: fixedCurrentUser,
    profiles: fixedProfiles,
    groups: fixedGroups,
    activeRoomCode: nextActiveRoomCode,
    posts: fixedPosts,
    stories: Array.isArray(raw.stories) ? raw.stories : [],
    highlights: Array.isArray(raw.highlights) ? raw.highlights : [],
    followRelations: Array.isArray(raw.followRelations) ? raw.followRelations : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    stickers: Array.isArray(raw.stickers) ? raw.stickers : defaults.stickers,
    likedPostIds: Array.isArray(raw.likedPostIds) ? raw.likedPostIds : defaults.likedPostIds,
    unreadByRoom: raw.unreadByRoom || {},
    settings: {
      ...defaults.settings,
      ...(raw.settings || {}),
      accentPreset: raw.settings?.accentPreset || 'emerald',
      startView: raw.settings?.startView || 'profile',
      blockedUserIds: Array.isArray(raw.settings?.blockedUserIds)
        ? raw.settings.blockedUserIds
        : [],
      removedContactIds: Array.isArray(raw.settings?.removedContactIds)
        ? raw.settings.removedContactIds
        : [],
      mutedRoomCodes: Array.isArray(raw.settings?.mutedRoomCodes)
        ? raw.settings.mutedRoomCodes
        : [],
      pinnedRoomCodes: Array.isArray(raw.settings?.pinnedRoomCodes)
        ? raw.settings.pinnedRoomCodes
        : [],
      contactPrefs: raw.settings?.contactPrefs || {},
      neuralOptimizationMode: raw.settings?.neuralOptimizationMode || 'auto-neural',
    },
  };
}

export default function App() {
  const [vaultAccounts, setVaultAccounts] = useState<Record<string, LocalAppSnapshot>>({});
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [hasEnteredApp, setHasEnteredApp] = useState(false);
  const [hasSavedDeviceAccount, setHasSavedDeviceAccount] = useState(false);

  // In-memory only session token for authenticated account recovery & sync (never stored in Web Storage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  // Every session starts according to user preference (default Conversas)
  const [activeSection, setActiveSection] = useState<ActiveSection>('chat');
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);
  const viewedProfileIdRef = useRef<string | null>(null);
  useEffect(() => {
    viewedProfileIdRef.current = viewedProfileId;
  }, [viewedProfileId]);
  const [viewedProfileCache, setViewedProfileCache] = useState<Record<string, SocialPost[]>>({});
  const [loadingProfilePosts, setLoadingProfilePosts] = useState(false);

  const [conversationFilter, setConversationFilter] = useState<ConversationFilter>('all');
  const [sidebarSearch, setSidebarSearch] = useState('');
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);
  const [contactsCollapsed, setContactsCollapsed] = useState(false);
  const [desktopNavCollapsed, setDesktopNavCollapsed] = useState(false);
  const [desktopChatListCollapsed, setDesktopChatListCollapsed] = useState(false);
  const [mobileChatScreen, setMobileChatScreen] = useState<'list' | 'thread'>('list');
  const [peers, setPeers] = useState<PeerNode[]>([]);
  const [globalPeers, setGlobalPeers] = useState<PeerNode[]>([]);
  const [globalHostPeerId, setGlobalHostPeerId] = useState<string | null>(null);
  const [hostMigrationLog, setHostMigrationLog] = useState<HostMigrationLogItem[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<
    'connecting' | 'connected' | 'reconnecting'
  >('connecting');
  const [latencyMs, setLatencyMs] = useState<number | undefined>(undefined);
  const [networkDiagnostics, setNetworkDiagnostics] = useState<NetworkDiagnostics | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [typingByRoom, setTypingByRoom] = useState<Record<string, Record<string, string>>>({});
  const typingTimersRef = useRef<Record<string, number>>({});
  const pendingGroupSyncRef = useRef<string | null>(null);
  const lastChatSyncAtRef = useRef<number>(0);
  const roomVersionsRef = useRef<Record<string, number>>({});

  const [showGroupAdmin, setShowGroupAdmin] = useState(false);
  const [groupAdminInitialTab, setGroupAdminInitialTab] = useState<GroupStudioTab>('overview');
  const [showSettings, setShowSettings] = useState(false);
  const [pappoSettingsTab, setPappoSettingsTab] = useState<PappoSettingsTab>('appearance');
  const [pappoToolTab, setPappoToolTab] = useState<PappoToolTab>('snippets');
  const [showPappoProfileModal, setShowPappoProfileModal] = useState(false);
  const [uiSettings, setUiSettings] = useState<PappoUiSettings>(() => ({
    ...PAPPO_DEFAULT_SETTINGS,
    ...loadPappoJson<Partial<PappoUiSettings>>(PAPPO_SETTINGS_KEY, {}),
  }));
  const [pappoWallpapers, setPappoWallpapers] = useState<Record<string, PappoWallpaperConfig>>(() =>
    loadPappoJson<Record<string, PappoWallpaperConfig>>(PAPPO_WALLPAPERS_KEY, {})
  );
  const [pappoBubbleStyles, setPappoBubbleStyles] = useState<Record<string, PappoBubbleStyleConfig>>(() =>
    loadPappoJson<Record<string, PappoBubbleStyleConfig>>(PAPPO_BUBBLE_STYLES_KEY, {})
  );
  const pappoVisualsHydratedRef = useRef(false);
  const pappoVisualsDirtyRef = useRef(false);
  const [pappoSnippets, setPappoSnippets] = useState<PappoSnippet[]>(() =>
    loadPappoJson<PappoSnippet[]>(PAPPO_SNIPPETS_KEY, PAPPO_DEFAULT_SNIPPETS)
  );
  const [pappoScratchNote, setPappoScratchNote] = useState<string>(() =>
    loadPappoJson<string>(PAPPO_SCRATCH_NOTE_KEY, '')
  );
  const [draftText, setDraftText] = useState('');
  const [externalInsertText, setExternalInsertText] = useState<{ id: number; text: string } | null>(null);
  const [pappoToast, setPappoToast] = useState<string | null>(null);
  const pappoToastTimerRef = useRef<number | null>(null);
  const notifyPappo = useCallback((msg: string) => {
    setPappoToast(msg);
    if (pappoToastTimerRef.current !== null) {
      window.clearTimeout(pappoToastTimerRef.current);
    }
    pappoToastTimerRef.current = window.setTimeout(() => {
      setPappoToast(null);
      pappoToastTimerRef.current = null;
    }, 2800);
  }, []);
  const [showUserSearch, setShowUserSearch] = useState(false);
  const [showMobileHeaderMenu, setShowMobileHeaderMenu] = useState(false);
  const [showDesktopHeaderMenu, setShowDesktopHeaderMenu] = useState(false);
  const [showRoomSwitcher, setShowRoomSwitcher] = useState(false);
  const [switcherTab, setSwitcherTab] = useState<SwitcherTab>('contacts');
  const [inviteRoomCode, setInviteRoomCode] = useState<string>(DEFAULT_ROOM_CODE);
  const [confirmRemoveContactId, setConfirmRemoveContactId] = useState<string | null>(null);
  const [confirmRemoveGroupCode, setConfirmRemoveGroupCode] = useState<string | null>(null);
  const [newRoomCodeInput, setNewRoomCodeInput] = useState('');
  const [newGroupNameInput, setNewGroupNameInput] = useState('');
  const [newGroupCodeInput, setNewGroupCodeInput] = useState(() => generateRoomCode('PLS'));

  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [remoteCallStates, setRemoteCallStates] = useState<Record<string, RemoteCallMediaState>>({});
  const [incomingCall, setIncomingCall] = useState<{
    callId: string;
    mode: 'audio' | 'video';
    callerId: string;
    callerName: string;
    callerAvatar: string;
    callerPeerId?: string;
    roomCode?: string;
    groupName?: string;
  } | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [callStats, setCallStats] = useState<NeuralCallQualityStats | null>(null);
  const [callReactions, setCallReactions] = useState<CallReactionEvent[]>([]);
  const [callChatMessages, setCallChatMessages] = useState<CallChatMessage[]>([]);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const callNoticeTimerRef = useRef<number | null>(null);
  const showCallNotice = (msg: string) => {
    setCallNotice(msg);
    if (callNoticeTimerRef.current !== null) {
      window.clearTimeout(callNoticeTimerRef.current);
    }
    callNoticeTimerRef.current = window.setTimeout(() => {
      setCallNotice(null);
      callNoticeTimerRef.current = null;
    }, 3200);
  };
  const callReactionTimersRef = useRef<number[]>([]);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);
  const incomingCallRef = useRef<typeof incomingCall>(null);
  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);
  const callCodeListenersRef = useRef<
    Set<
      (data: {
        callId: string;
        roomCode?: string;
        fromPeerId: string;
        userId?: string;
        packet: string;
      }) => void
    >
  >(new Set());
  const subscribeCallCodeFrame = useCallback(
    (
      listener: (data: {
        callId: string;
        roomCode?: string;
        fromPeerId: string;
        userId?: string;
        packet: string;
      }) => void
    ) => {
      callCodeListenersRef.current.add(listener);
      return () => {
        callCodeListenersRef.current.delete(listener);
      };
    },
    []
  );
  const latencySamplesRef = useRef<Record<string, number[]>>({});

  const peerId = useMemo(() => getOrCreatePeerId(), []);
  const meshRef = useRef<RealtimeMeshClient | null>(null);

  const snapshot = activeAccountId ? vaultAccounts[activeAccountId] || null : null;
  const snapshotRef = useRef<LocalAppSnapshot | null>(null);
  const activeSectionRef = useRef<ActiveSection>('chat');
  const activeRoomCodeRef = useRef<string | null>(null);

  useEffect(() => {
    snapshotRef.current = snapshot;
    activeRoomCodeRef.current = snapshot?.activeRoomCode ?? null;
  }, [snapshot]);

  useEffect(() => {
    activeSectionRef.current = activeSection;
  }, [activeSection]);

  const activeAccountIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeAccountIdRef.current = activeAccountId;
  }, [activeAccountId]);

  const setSnapshot = useCallback(
    (
      updater:
        | LocalAppSnapshot
        | null
        | ((prev: LocalAppSnapshot | null) => LocalAppSnapshot | null)
    ) => {
      setVaultAccounts((prevVault) => {
        const currentId = activeAccountIdRef.current || Object.keys(prevVault)[0];
        if (!currentId) return prevVault;
        const prevSnap = prevVault[currentId] || null;
        const nextSnap = typeof updater === 'function' ? updater(prevSnap) : updater;
        if (!nextSnap) return prevVault;
        return {
          ...prevVault,
          [currentId]: {
            ...nextSnap,
            updatedAt: Date.now(),
          },
        };
      });
    },
    []
  );

  // Initial load from DeviceVault + URL query checks (?autostart=1 or ?code=...)
  useEffect(() => {
    let mounted = true;
    loadDeviceVault()
      .catch(() => null)
      .then((vault) => {
        if (!mounted) return;
        const normalizedAccounts: Record<string, LocalAppSnapshot> = {};

        if (vault && Object.keys(vault.accounts).length > 0) {
          for (const [id, snap] of Object.entries(vault.accounts)) {
            if (id === 'user-draft' || snap.currentUser?.id === 'user-draft') continue;
            normalizedAccounts[id] = normalizeLoadedSnapshot(snap);
          }
        }

        const realIds = Object.keys(normalizedAccounts);
        const params = new URLSearchParams(window.location.search);
        const urlCode = params.get('code');
        const autostart = params.get('autostart') === '1';

        if (urlCode) {
          setInviteRoomCode(normalizeRoomCode(urlCode) || DEFAULT_ROOM_CODE);
        }

        if (realIds.length > 0) {
          setHasSavedDeviceAccount(true);
          const chosenId =
            vault?.activeAccountId && normalizedAccounts[vault.activeAccountId]
              ? vault.activeAccountId
              : realIds[0];
          const active = normalizedAccounts[chosenId];

          if (urlCode) {
            const cleanCode = normalizeRoomCode(urlCode);
            if (cleanCode && !active.groups[cleanCode]) {
              active.groups[cleanCode] = {
                roomCode: cleanCode,
                kind: 'group',
                name: `Grupo ${cleanCode}`,
                description: 'Grupo conectado por código de acesso.',
                avatarUrl: '',
                creatorId: '',
                memberIds: [active.currentUser.id],
                hostPeerId: peerId,
                accentColor: 'emerald',
                wallpaper: 'minimal',
                allowMedia: true,
                allowCalls: true,
                requireApproval: false,
                createdAt: Date.now(),
              };
              active.messagesByRoom[cleanCode] = [];
            }
            if (cleanCode) active.activeRoomCode = cleanCode;
            setHasEnteredApp(true);
          } else if (autostart || Boolean(vault)) {
            setHasEnteredApp(true);
          }

          const restoredToken = active.authToken || null;
          authTokenRef.current = restoredToken;
          setAuthToken(restoredToken);
          setVaultAccounts(normalizedAccounts);
          setActiveAccountId(chosenId);
          setViewedProfileId(active.currentUser.id);
          setActiveSection(
            urlCode
              ? 'chat'
              : autostart
              ? 'chat'
              : resolveStartSection(active.settings.startView)
          );
          if (urlCode) setMobileChatScreen('thread');
        } else if (autostart) {
          const fresh = normalizeLoadedSnapshot(createInitialSnapshot());
          const demoId = `user-guest-${Date.now().toString(36)}`;
          const demoUser: UserProfile = {
            ...fresh.currentUser,
            id: demoId,
            name: 'Você no Pappo®',
            handle: 'pappo_user',
            quickStatus: 'Disponível',
          };
          const { [fresh.currentUser.id]: _droppedSeedSelf, ...otherProfiles } = fresh.profiles;
          const guestSnap: LocalAppSnapshot = {
            ...fresh,
            currentUser: demoUser,
            profiles: {
              ...otherProfiles,
              [demoId]: demoUser,
            },
          };
          setHasSavedDeviceAccount(false);
          setVaultAccounts({ [demoId]: guestSnap });
          setActiveAccountId(demoId);
          setViewedProfileId(demoId);
          setActiveSection('chat');
          setHasEnteredApp(true);
        } else {
          // Fresh device with zero real accounts yet: keep user on AccessGate
          setHasSavedDeviceAccount(false);
          const fresh = normalizeLoadedSnapshot(createInitialSnapshot());
          setVaultAccounts({ [fresh.currentUser.id]: fresh });
          setActiveAccountId(fresh.currentUser.id);
          setViewedProfileId(fresh.currentUser.id);
          setActiveSection('chat');
          setHasEnteredApp(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [peerId]);

  // Reactive viewport & touch detection for automatic PC / Mobile mode
  const [viewportInfo, setViewportInfo] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    coarse:
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : false,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    const update = () => {
      setViewportInfo({
        width: window.innerWidth,
        coarse: Boolean(mq?.matches),
      });
    };
    window.addEventListener('resize', update);
    mq?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);

  const effectiveLayoutMode = useMemo(
    () =>
      resolveEffectiveLayoutMode(
        uiSettings.layoutMode,
        viewportInfo.width,
        viewportInfo.coarse
      ),
    [uiSettings.layoutMode, viewportInfo.width, viewportInfo.coarse]
  );
  const isMobileLayout = effectiveLayoutMode === 'mobile';
  const { isKeyboardOpen } = useVisualViewport(isMobileLayout);
  const incomingCodeAssemblerRef = useRef(new CodeChunkAssembler());
  const fetchedMediaIdsRef = useRef<Set<string>>(new Set());

  // Apply Pappo® theme, accent, typography, motion, glass, and layout mode to <html>
  useEffect(() => {
    applyPappoSettingsToDom(uiSettings, effectiveLayoutMode, viewportInfo.coarse || isMobileLayout);
    savePappoJson(PAPPO_SETTINGS_KEY, uiSettings);
  }, [uiSettings, effectiveLayoutMode, viewportInfo.coarse, isMobileLayout]);

  // Hydrate wallpapers & bubble styles from IndexedDB on mount (full-resolution safe)
  useEffect(() => {
    let cancelled = false;
    loadPappoVisuals()
      .then((stored) => {
        if (cancelled) return;
        if (stored && !pappoVisualsDirtyRef.current) {
          setPappoWallpapers((prev) => ({ ...prev, ...stored.wallpapers }));
          setPappoBubbleStyles((prev) => ({ ...prev, ...stored.bubbleStyles }));
        }
        pappoVisualsHydratedRef.current = true;
      })
      .catch(() => {
        if (!cancelled) pappoVisualsHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!pappoVisualsHydratedRef.current) return;
    pappoVisualsDirtyRef.current = true;
    void savePappoVisuals(pappoWallpapers, pappoBubbleStyles);
    const flushVisuals = () => flushPappoVisualsNow(pappoWallpapers, pappoBubbleStyles);
    window.addEventListener('pagehide', flushVisuals);
    window.addEventListener('beforeunload', flushVisuals);
    return () => {
      window.removeEventListener('pagehide', flushVisuals);
      window.removeEventListener('beforeunload', flushVisuals);
    };
  }, [pappoWallpapers, pappoBubbleStyles]);

  useEffect(() => {
    savePappoJson(PAPPO_SNIPPETS_KEY, pappoSnippets);
  }, [pappoSnippets]);

  useEffect(() => {
    savePappoJson(PAPPO_SCRATCH_NOTE_KEY, pappoScratchNote);
  }, [pappoScratchNote]);

  // Global keyboard shortcuts: Ctrl+K search conversations, Escape closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveSection('chat');
        setMobileChatScreen('list');
        window.setTimeout(() => sidebarSearchRef.current?.focus(), 20);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveSection('chat');
          setMobileChatScreen('list');
        } else if (e.key === '2') {
          e.preventDefault();
          setActiveSection('users');
        } else if (e.key === '3') {
          e.preventDefault();
          setActiveSection('calls');
        } else if (e.key === '4') {
          e.preventDefault();
          setActiveSection('notifications');
        }
      } else if (e.key === 'Escape') {
        setShowSettings(false);
        setShowPappoProfileModal(false);
        setShowRoomSwitcher(false);
        setShowMobileHeaderMenu(false);
        setShowDesktopHeaderMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Fast DeviceVault persistence + immediate flush on pagehide/beforeunload
  useEffect(() => {
    if (!hasEnteredApp || !activeAccountId || activeAccountId === 'user-draft') return;
    const realAccounts: Record<string, LocalAppSnapshot> = {};
    for (const [id, snap] of Object.entries(vaultAccounts)) {
      if (id === 'user-draft' || snap.currentUser.id === 'user-draft') continue;
      realAccounts[id] = snap;
    }
    if (Object.keys(realAccounts).length === 0) return;
    const flushNow = () => {
      flushDeviceVaultNow({
        activeAccountId,
        accounts: realAccounts,
        updatedAt: Date.now(),
      });
    };
    const timer = window.setTimeout(() => {
      saveDeviceVault({
        activeAccountId,
        accounts: realAccounts,
        updatedAt: Date.now(),
      }).catch(() => {});
    }, 650);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
    };
  }, [vaultAccounts, activeAccountId, hasEnteredApp]);

  // Poll client RTT latency periodically
  useEffect(() => {
    const timer = window.setInterval(() => {
      const ms = meshRef.current?.getLatencyMs();
      if (typeof ms === 'number') setLatencyMs(ms);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const mergeDirectoryProfiles = useCallback(
    (incoming: UserProfile[]) => {
      if (!incoming || incoming.length === 0) return;
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextProfiles = { ...prev.profiles };
        let changed = false;
        const updatedOtherIds = new Set<string>();
        for (const prof of incoming) {
          if (!prof || !prof.id) continue;
          if (prof.id === prev.currentUser.id) {
            const nextSelf: UserProfile = {
              ...prev.currentUser,
              followerCount: prof.followerCount ?? prev.currentUser.followerCount,
              isVerified: prof.isVerified || prev.currentUser.isVerified,
              coverUrl: prof.coverUrl !== undefined ? prof.coverUrl : prev.currentUser.coverUrl,
              coverPreset: prof.coverPreset || prev.currentUser.coverPreset,
              coverPositionY: prof.coverPositionY ?? prev.currentUser.coverPositionY,
              quickStatus: prof.quickStatus !== undefined ? prof.quickStatus : prev.currentUser.quickStatus,
              status: prof.status || prev.currentUser.status,
              bio: prof.bio !== undefined ? prof.bio : prev.currentUser.bio,
              location: prof.location !== undefined ? prof.location : prev.currentUser.location,
              email: prof.email !== undefined ? prof.email : prev.currentUser.email,
              phone: prof.phone !== undefined ? prof.phone : prev.currentUser.phone,
              links: prof.links !== undefined ? prof.links : prev.currentUser.links,
              accentColor: prof.accentColor || prev.currentUser.accentColor,
              avatarFrame: prof.avatarFrame || prev.currentUser.avatarFrame,
            };
            if (hasProfileChanged(prev.profiles[prof.id] || prev.currentUser, nextSelf)) {
              changed = true;
            }
            nextProfiles[prof.id] = nextSelf;
            continue;
          }
          const existing = nextProfiles[prof.id];
          if (hasProfileChanged(existing, prof)) {
            nextProfiles[prof.id] = {
              ...existing,
              ...prof,
              accentColor: prof.accentColor || existing?.accentColor || '#3b82f6',
            };
            updatedOtherIds.add(prof.id);
            changed = true;
          }
        }
        if (!changed) return prev;
        let nextGroups = prev.groups;
        if (updatedOtherIds.size > 0) {
          let groupsChanged = false;
          const patchedGroups = { ...prev.groups };
          for (const [code, grp] of Object.entries(patchedGroups)) {
            if (grp.kind !== 'dm' || !grp.dmParticipantIds) continue;
            const partnerId = grp.dmParticipantIds.find((id) => id !== prev.currentUser.id);
            if (partnerId && updatedOtherIds.has(partnerId) && nextProfiles[partnerId]) {
              const partner = nextProfiles[partnerId];
              if (grp.name !== partner.name || grp.avatarUrl !== partner.avatarUrl) {
                patchedGroups[code] = {
                  ...grp,
                  name: partner.name,
                  avatarUrl: partner.avatarUrl,
                };
                groupsChanged = true;
              }
            }
          }
          if (groupsChanged) nextGroups = patchedGroups;
        }
        return {
          ...prev,
          currentUser: nextProfiles[prev.currentUser.id] || prev.currentUser,
          profiles: nextProfiles,
          groups: nextGroups,
        };
      });
    },
    [setSnapshot]
  );

  const applyMeshEvent = useCallback(
    (event: MeshEventPayload, roomGroup?: GroupConfig) => {
      setSnapshot((prev) => {
        if (!prev) return prev;

        const hydrateGroup = (
          groups: Record<string, GroupConfig>,
          profiles: Record<string, UserProfile>,
          code: string
        ): Record<string, GroupConfig> => {
          if (!roomGroup) return groups;
          const cleanCode = normalizeRoomCode(roomGroup.roomCode || code);
          if (!cleanCode) return groups;
          return {
            ...groups,
            [cleanCode]: mergeGroupConfigForUser(
              groups[cleanCode],
              { ...roomGroup, roomCode: cleanCode },
              prev.currentUser.id,
              profiles
            ),
          };
        };

        if (event.kind === 'chat:message') {
          const rawMsg = event.message as ChatMessage;
          const msgCode = normalizeRoomCode(rawMsg.roomCode) || rawMsg.roomCode;
          const msg: ChatMessage = {
            ...rawMsg,
            roomCode: msgCode,
            reactions: rawMsg.reactions || {},
            attachments: Array.isArray(rawMsg.attachments) ? rawMsg.attachments : [],
            deliveredTo: Array.isArray(rawMsg.deliveredTo) ? rawMsg.deliveredTo : [],
            readBy: Array.isArray(rawMsg.readBy) ? rawMsg.readBy : [],
          };
          const existingList = prev.messagesByRoom[msg.roomCode] || [];
          const merged = mergeMessageHistory(existingList, [msg]);
          const mutedRooms = prev.settings.mutedRoomCodes || [];
          const isMutedRoom = mutedRooms.includes(msg.roomCode);
          const isBlockedSender = isUserBlocked(msg.senderId, prev.settings.blockedUserIds);
          if (
            prev.settings.soundEnabled &&
            !prev.settings.dndMode &&
            !isMutedRoom &&
            !isBlockedSender &&
            msg.senderId !== prev.currentUser.id
          ) {
            playUiChime('receive');
          }
          const isViewingThisRoom =
            activeSectionRef.current === 'chat' &&
            activeRoomCodeRef.current === msg.roomCode;
          const nextUnread = !isBlockedSender
            ? recordUnreadMessage(
                prev.unreadByRoom || {},
                msg,
                prev.currentUser.id,
                activeRoomCodeRef.current,
                isViewingThisRoom
              )
            : prev.unreadByRoom || {};

          let nextProfiles = prev.profiles;
          if (
            msg.senderId !== 'system' &&
            msg.senderId !== prev.currentUser.id &&
            !nextProfiles[msg.senderId]
          ) {
            nextProfiles = {
              ...nextProfiles,
              [msg.senderId]: {
                id: msg.senderId,
                appId: generateAppUserId(),
                name: msg.senderName,
                handle: msg.senderHandle || 'usuario',
                bio: '',
                avatarUrl: msg.senderAvatar || '',
                accentColor: msg.senderColor || '#18181b',
                isPrivate: false,
                joinedAt: msg.timestamp,
              },
            };
          }

          let nextGroups = hydrateGroup(prev.groups, nextProfiles, msg.roomCode);
          if (
            msg.roomCode.startsWith('DM-') &&
            !nextGroups[msg.roomCode] &&
            msg.senderId !== 'system'
          ) {
            const partnerId =
              msg.senderId !== prev.currentUser.id ? msg.senderId : undefined;
            if (partnerId) {
              const partnerProf = nextProfiles[partnerId];
              nextGroups = {
                ...nextGroups,
                [msg.roomCode]: {
                  roomCode: msg.roomCode,
                  kind: 'dm',
                  dmParticipantIds: [prev.currentUser.id, partnerId],
                  memberIds: [prev.currentUser.id, partnerId],
                  name: partnerProf?.name || msg.senderName,
                  description: `Conversa privada 1-a-1 com @${partnerProf?.handle || msg.senderHandle || 'usuario'}`,
                  avatarUrl: partnerProf?.avatarUrl || msg.senderAvatar || '',
                  creatorId: partnerId,
                  hostPeerId: '',
                  accentColor: 'emerald',
                  wallpaper: 'minimal',
                  allowMedia: true,
                  allowCalls: true,
                  requireApproval: false,
                  createdAt: msg.timestamp,
                },
              };
            }
          }

          const finalMsgs =
            isViewingThisRoom && msg.senderId !== prev.currentUser.id && !msg.systemEvent
              ? mergeChatDeliveryOrRead(
                  merged,
                  [msg.id],
                  prev.currentUser.id,
                  prev.settings.showReadReceipts ? 'read' : 'delivery'
                )
              : merged;

          return {
            ...prev,
            groups: nextGroups,
            profiles: nextProfiles,
            messagesByRoom: {
              ...prev.messagesByRoom,
              [msg.roomCode]: finalMsgs,
            },
            unreadByRoom: nextUnread,
          };
        }

        if (isChatMessageMutationEventKind(event.kind)) {
          const roomCode =
            normalizeRoomCode(
              (event as { roomCode?: string }).roomCode || prev.activeRoomCode || DEFAULT_ROOM_CODE
            ) ||
            prev.activeRoomCode ||
            DEFAULT_ROOM_CODE;
          const nextGroups = hydrateGroup(prev.groups, prev.profiles, roomCode);
          const list = prev.messagesByRoom[roomCode] || [];
          return {
            ...prev,
            groups: nextGroups,
            messagesByRoom: {
              ...prev.messagesByRoom,
              [roomCode]: applyChatEventToMessages(
                list,
                event as Record<string, unknown>,
                roomCode
              ),
            },
          };
        }

        if (event.kind === 'group:config') {
          const cfg = event.config as GroupConfig;
          const cleanCode = normalizeRoomCode(cfg.roomCode) || cfg.roomCode;
          return {
            ...prev,
            groups: {
              ...prev.groups,
              [cleanCode]: mergeGroupConfigForUser(
                prev.groups[cleanCode],
                { ...cfg, roomCode: cleanCode },
                prev.currentUser.id,
                prev.profiles
              ),
            },
          };
        }

        if (event.kind === 'profile:update') {
          const incoming = {
            ...event.profile,
            appId:
              event.profile.appId ||
              prev.profiles[event.profile.id]?.appId ||
              generateAppUserId(),
            accentColor: event.profile.accentColor || '#3b82f6',
          };
          const nextGroups = applyProfileUpdateToGroups(prev.groups, incoming, prev.currentUser.id);
          const nextCurrentUser =
            incoming.id === prev.currentUser.id
              ? {
                  ...prev.currentUser,
                  ...incoming,
                  isVerified: incoming.isVerified || prev.currentUser.isVerified,
                }
              : prev.currentUser;
          return {
            ...prev,
            currentUser: nextCurrentUser,
            profiles: {
              ...prev.profiles,
              [incoming.id]: incoming.id === prev.currentUser.id ? nextCurrentUser : incoming,
            },
            groups: nextGroups,
          };
        }

        if (event.kind === 'profile:thought') {
          const target = prev.profiles[event.userId];
          const nextProfiles = target
            ? {
                ...prev.profiles,
                [event.userId]: {
                  ...target,
                  thoughtBubble: event.thoughtBubble,
                },
              }
            : prev.profiles;
          return {
            ...prev,
            currentUser:
              event.userId === prev.currentUser.id
                ? { ...prev.currentUser, thoughtBubble: event.thoughtBubble }
                : prev.currentUser,
            profiles: nextProfiles,
          };
        }

        if (event.kind === 'social:post') {
          const post = {
            ...(event.post as SocialPost),
            repostedBy: Array.isArray((event.post as SocialPost).repostedBy)
              ? (event.post as SocialPost).repostedBy
              : [],
          };
          const existingIdx = prev.posts.findIndex((p) => p.id === post.id);
          if (existingIdx >= 0) {
            return {
              ...prev,
              posts: prev.posts.map((p) => (p.id === post.id ? post : p)),
            };
          }
          return {
            ...prev,
            posts: [post, ...prev.posts],
          };
        }

        if (event.kind === 'social:post-edit') {
          return {
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === event.postId
                ? {
                    ...p,
                    ...(event.patch as Partial<SocialPost>),
                    editedAt: event.editedAt,
                  }
                : p
            ),
          };
        }

        if (event.kind === 'social:post-delete') {
          return {
            ...prev,
            posts: prev.posts.filter((p) => p.id !== event.postId),
          };
        }

        if (event.kind === 'social:post-like') {
          const isCurrentUserAction = event.userId === prev.currentUser.id;
          const authoritativeLikes = Array.isArray(event.likedBy) ? event.likedBy : null;
          const currentLikes = new Set(prev.likedPostIds || []);
          if (isCurrentUserAction) {
            if (authoritativeLikes) {
              if (authoritativeLikes.includes(prev.currentUser.id)) currentLikes.add(event.postId);
              else currentLikes.delete(event.postId);
            } else {
              if (currentLikes.has(event.postId)) currentLikes.delete(event.postId);
              else currentLikes.add(event.postId);
            }
          }
          return {
            ...prev,
            likedPostIds: isCurrentUserAction ? Array.from(currentLikes) : prev.likedPostIds,
            posts: prev.posts.map((p) => {
              if (p.id !== event.postId) return p;
              if (authoritativeLikes) {
                return { ...p, likedBy: authoritativeLikes };
              }
              const liked = p.likedBy.includes(event.userId);
              return {
                ...p,
                likedBy: liked
                  ? p.likedBy.filter((id) => id !== event.userId)
                  : [...p.likedBy, event.userId],
              };
            }),
          };
        }

        if (event.kind === 'social:repost') {
          const authoritativeReposts = Array.isArray(event.repostedBy) ? event.repostedBy : null;
          return {
            ...prev,
            posts: prev.posts.map((p) => {
              if (p.id !== event.postId) return p;
              if (authoritativeReposts) {
                return { ...p, repostedBy: authoritativeReposts };
              }
              const currentReposts = p.repostedBy || [];
              const already = currentReposts.includes(event.userId);
              return {
                ...p,
                repostedBy: already
                  ? currentReposts.filter((id) => id !== event.userId)
                  : [...currentReposts, event.userId],
              };
            }),
          };
        }

        if (event.kind === 'social:post-comment') {
          const cmt = event.comment as SocialPost['comments'][number];
          return {
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === event.postId && !p.comments.some((c) => c.id === cmt.id)
                ? { ...p, comments: [...p.comments, cmt] }
                : p
            ),
          };
        }

        if (event.kind === 'social:comment-like') {
          return {
            ...prev,
            posts: prev.posts.map((p) => {
              if (p.id !== event.postId) return p;
              return {
                ...p,
                comments: p.comments.map((c) =>
                  c.id === event.commentId
                    ? { ...c, likedBy: toggleCommentLike(c.likedBy, event.userId) }
                    : c
                ),
              };
            }),
          };
        }

        if (event.kind === 'social:comment-delete') {
          return {
            ...prev,
            posts: prev.posts.map((p) => {
              if (p.id !== event.postId) return p;
              return {
                ...p,
                comments: p.comments.filter((c) => c.id !== event.commentId),
                pinnedCommentIds: (p.pinnedCommentIds || []).filter(
                  (id) => id !== event.commentId
                ),
              };
            }),
          };
        }

        if (event.kind === 'social:comment-pin') {
          return {
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === event.postId
                ? { ...p, pinnedCommentIds: event.pinnedCommentIds }
                : p
            ),
          };
        }

        if (event.kind === 'social:post-settings') {
          return {
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === event.postId
                ? { ...p, commentsDisabled: event.commentsDisabled }
                : p
            ),
          };
        }

        if (event.kind === 'social:story') {
          const st = event.story as StoryItem;
          if (prev.stories.some((s) => s.id === st.id)) return prev;
          return {
            ...prev,
            stories: [st, ...prev.stories],
          };
        }

        if (event.kind === 'social:story-delete') {
          return {
            ...prev,
            stories: prev.stories.filter((s) => s.id !== event.storyId),
          };
        }

        if (event.kind === 'social:follow-request') {
          const rel = event.relation as FollowRelation;
          const filtered = prev.followRelations.filter(
            (r) => !(r.fromUserId === rel.fromUserId && r.toUserId === rel.toUserId)
          );
          return {
            ...prev,
            followRelations: [...filtered, rel],
          };
        }

        if (event.kind === 'social:follow-respond') {
          return {
            ...prev,
            followRelations:
              event.status === 'accepted'
                ? prev.followRelations.map((r) =>
                    r.fromUserId === event.fromUserId && r.toUserId === event.toUserId
                      ? { ...r, status: 'accepted' }
                      : r
                  )
                : prev.followRelations.filter(
                    (r) => !(r.fromUserId === event.fromUserId && r.toUserId === event.toUserId)
                  ),
            notifications:
              event.status === 'rejected'
                ? (prev.notifications || []).filter(
                    (n) =>
                      !(
                        n.type === 'follow' &&
                        n.fromUserId === event.fromUserId &&
                        event.toUserId === prev.currentUser.id &&
                        !n.read
                      )
                  )
                : prev.notifications,
          };
        }

        if (event.kind === 'social:notification') {
          const notif = event.notification as NotificationItem;
          if (!shouldNotifyFromUser(prev.settings.mutedNotificationUserIds, notif.fromUserId)) {
            return prev;
          }
          const current = prev.notifications || [];
          if (current.some((n) => n.id === notif.id)) return prev;
          return {
            ...prev,
            notifications: [notif, ...current].slice(0, 100),
          };
        }

        return prev;
      });

      if (
        event.kind === 'social:post' ||
        event.kind === 'social:post-edit' ||
        event.kind === 'social:post-delete' ||
        event.kind === 'social:post-like' ||
        event.kind === 'social:repost' ||
        event.kind === 'social:post-comment' ||
        event.kind === 'social:comment-like' ||
        event.kind === 'social:comment-delete' ||
        event.kind === 'social:comment-pin' ||
        event.kind === 'social:post-settings'
      ) {
        setViewedProfileCache((prev) => {
          if (Object.keys(prev).length === 0) return prev;
          const next: Record<string, SocialPost[]> = {};
          for (const [uid, list] of Object.entries(prev)) {
            if (event.kind === 'social:post') {
              const incoming = {
                ...(event.post as SocialPost),
                repostedBy: Array.isArray((event.post as SocialPost).repostedBy)
                  ? (event.post as SocialPost).repostedBy
                  : [],
              };
              if (incoming.authorId === uid) {
                const exists = list.some((p) => p.id === incoming.id);
                next[uid] = exists
                  ? list.map((p) => (p.id === incoming.id ? incoming : p))
                  : [incoming, ...list];
              } else {
                next[uid] = list;
              }
              continue;
            }
            if (event.kind === 'social:post-delete') {
              next[uid] = list.filter((p) => p.id !== event.postId);
              continue;
            }
            next[uid] = list.map((p) => {
              if (p.id !== event.postId) return p;
              if (event.kind === 'social:post-edit') {
                return { ...p, ...(event.patch as Partial<SocialPost>), editedAt: event.editedAt };
              }
              if (event.kind === 'social:post-like') {
                if (Array.isArray(event.likedBy)) {
                  return { ...p, likedBy: event.likedBy };
                }
                const liked = p.likedBy.includes(event.userId);
                return {
                  ...p,
                  likedBy: liked
                    ? p.likedBy.filter((id) => id !== event.userId)
                    : [...p.likedBy, event.userId],
                };
              }
              if (event.kind === 'social:repost') {
                if (Array.isArray(event.repostedBy)) {
                  return { ...p, repostedBy: event.repostedBy };
                }
                const cur = p.repostedBy || [];
                const already = cur.includes(event.userId);
                return {
                  ...p,
                  repostedBy: already
                    ? cur.filter((id) => id !== event.userId)
                    : [...cur, event.userId],
                };
              }
              if (event.kind === 'social:post-comment') {
                const cmt = event.comment as SocialPost['comments'][number];
                if (p.comments.some((c) => c.id === cmt.id)) return p;
                return { ...p, comments: [...p.comments, cmt] };
              }
              if (event.kind === 'social:comment-like') {
                return {
                  ...p,
                  comments: p.comments.map((c) =>
                    c.id === event.commentId
                      ? { ...c, likedBy: toggleCommentLike(c.likedBy, event.userId) }
                      : c
                  ),
                };
              }
              if (event.kind === 'social:comment-delete') {
                return {
                  ...p,
                  comments: p.comments.filter((c) => c.id !== event.commentId),
                  pinnedCommentIds: (p.pinnedCommentIds || []).filter(
                    (id) => id !== event.commentId
                  ),
                };
              }
              if (event.kind === 'social:comment-pin') {
                return { ...p, pinnedCommentIds: event.pinnedCommentIds };
              }
              if (event.kind === 'social:post-settings') {
                return { ...p, commentsDisabled: event.commentsDisabled };
              }
              return p;
            });
          }
          return next;
        });
      }
    },
    [setSnapshot]
  );

  const activeRoomCode = snapshot?.activeRoomCode ?? null;
  const currentUserId = snapshot?.currentUser.id ?? null;

  const syncAccountToServer = useCallback(
    async (payload: {
      profile?: Partial<UserProfile>;
      stickers?: StickerItem[];
      likedPostIds?: string[];
      settings?: Partial<LocalAppSnapshot['settings']>;
    }) => {
      const token = authTokenRef.current;
      if (!token) return;
      try {
        await fetch('/api/auth/account', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
      } catch {
        // Offline P2P fallback continues saving locally in DeviceVault
      }
    },
    []
  );

  // Sync notification/privacy preferences to server so background push respects DND/mute/block rules
  const pushPrefsKey = snapshot
    ? JSON.stringify({
        dndMode: Boolean(snapshot.settings.dndMode),
        mutedRoomCodes: snapshot.settings.mutedRoomCodes || [],
        mutedNotificationUserIds: snapshot.settings.mutedNotificationUserIds || [],
        blockedUserIds: snapshot.settings.blockedUserIds || [],
      })
    : '';
  const lastSyncedPushPrefsRef = useRef('');
  useEffect(() => {
    if (!hasEnteredApp || !authToken || !pushPrefsKey) return;
    if (lastSyncedPushPrefsRef.current === pushPrefsKey) return;
    const isInitial = !lastSyncedPushPrefsRef.current;
    lastSyncedPushPrefsRef.current = pushPrefsKey;
    if (isInitial) return;
    const timer = window.setTimeout(() => {
      try {
        const parsed = JSON.parse(pushPrefsKey) as Partial<LocalAppSnapshot['settings']>;
        void syncAccountToServer({ settings: parsed });
      } catch {
        // ignore
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [hasEnteredApp, authToken, pushPrefsKey, syncAccountToServer]);

  // Clear typing indicators & timers when switching rooms
  useEffect(() => {
    setTypingUsers({});
    for (const timer of Object.values(typingTimersRef.current)) {
      window.clearTimeout(timer);
    }
    typingTimersRef.current = {};
  }, [activeRoomCode]);

  // Clear unread counter and emit read/delivery receipts when viewing the active conversation in Chat
  useEffect(() => {
    if (activeSection !== 'chat' || !activeRoomCode) return;
    const snap = snapshotRef.current;
    if (!snap) return;

    const uid = snap.currentUser.id;
    const receiptKind: 'read' | 'delivery' = snap.settings.showReadReceipts ? 'read' : 'delivery';
    const roomMsgs = snap.messagesByRoom[activeRoomCode] || [];
    const ackIds = roomMsgs
      .filter(
        (m) =>
          m.senderId !== uid &&
          !m.systemEvent &&
          (receiptKind === 'read'
            ? !(m.readBy || []).includes(uid)
            : !(m.deliveredTo || []).includes(uid))
      )
      .map((m) => m.id);

    const hasUnread = Boolean(snap.unreadByRoom && activeRoomCode in snap.unreadByRoom);
    if (hasUnread || ackIds.length > 0) {
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextUnread =
          prev.unreadByRoom && activeRoomCode in prev.unreadByRoom
            ? clearRoomUnread(prev.unreadByRoom, activeRoomCode)
            : prev.unreadByRoom;
        const prevRoomMsgs = prev.messagesByRoom[activeRoomCode] || [];
        const nextRoomMsgs =
          ackIds.length > 0
            ? mergeChatDeliveryOrRead(prevRoomMsgs, ackIds, uid, receiptKind)
            : prevRoomMsgs;
        return {
          ...prev,
          unreadByRoom: nextUnread,
          messagesByRoom:
            nextRoomMsgs !== prevRoomMsgs
              ? { ...prev.messagesByRoom, [activeRoomCode]: nextRoomMsgs }
              : prev.messagesByRoom,
        };
      });
    }

    if (ackIds.length > 0) {
      const grp = snap.groups[activeRoomCode];
      const targetUserIds = grp
        ? Array.from(
            new Set([
              ...(grp.dmParticipantIds || []),
              ...(grp.memberIds || []),
              ...(grp.adminIds || []),
              ...(grp.creatorId ? [grp.creatorId] : []),
            ])
          ).filter((id) => id && id !== uid)
        : undefined;
      meshRef.current?.sendMeshEvent(
        {
          kind: receiptKind === 'read' ? 'chat:read' : 'chat:delivery',
          roomCode: activeRoomCode,
          messageIds: ackIds,
          userId: uid,
        },
        grp ? { targetUserIds, roomGroup: grp } : undefined
      );
    }
  }, [activeSection, activeRoomCode, snapshot?.messagesByRoom[activeRoomCode || '']?.length, setSnapshot]);

  // On-demand profile post loader & automatic viewer cache eviction on profile exit
  useEffect(() => {
    if (!hasEnteredApp || !currentUserId) return;
    const isViewingOtherProfile =
      activeSection === 'profile' && Boolean(viewedProfileId) && viewedProfileId !== currentUserId;

    if (!isViewingOtherProfile || !viewedProfileId) {
      setViewedProfileCache((prev) =>
        evictOtherProfileCache(prev, null, currentUserId)
      );
      setLoadingProfilePosts(false);
      return;
    }

    let cancelled = false;
    setLoadingProfilePosts(true);
    setViewedProfileCache((prev) =>
      evictOtherProfileCache(prev, viewedProfileId, currentUserId)
    );

    const headers = authTokenRef.current
      ? { Authorization: `Bearer ${authTokenRef.current}` }
      : undefined;

    fetch(`/api/posts?authorId=${encodeURIComponent(viewedProfileId)}`, { headers })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; posts?: SocialPost[] } | null) => {
        if (cancelled) return;
        const serverPosts = Array.isArray(data?.posts) ? data!.posts! : [];
        const peerPosts = (snapshotRef.current?.posts || []).filter(
          (p) => p.authorId === viewedProfileId
        );
        const byId = new Map<string, SocialPost>();
        for (const p of [...serverPosts, ...peerPosts]) {
          byId.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
        }
        setViewedProfileCache({
          [viewedProfileId]: Array.from(byId.values()).sort(
            (a, b) => a.timestamp - b.timestamp
          ),
        });
      })
      .catch(() => {
        if (cancelled) return;
        const peerPosts = (snapshotRef.current?.posts || []).filter(
          (p) => p.authorId === viewedProfileId
        );
        setViewedProfileCache({ [viewedProfileId]: peerPosts });
      })
      .finally(() => {
        if (!cancelled) setLoadingProfilePosts(false);
      });

    return () => {
      cancelled = true;
    };
  }, [hasEnteredApp, activeSection, viewedProfileId, currentUserId, snapshot?.followRelations.length]);

  const postChatEventToServer = useCallback(
    async (
      event: MeshEventPayload,
      meta?: { targetUserIds?: string[]; roomGroup?: GroupConfig; eventId?: string }
    ) => {
      try {
        const token = authTokenRef.current;
        if (!token) return;
        const compacted = compactChatEventForWire(
          event as unknown as { kind: string },
          meta?.roomGroup
        );
        const bodyJson = JSON.stringify({
          eventId: meta?.eventId,
          originPeerId: peerId,
          event: compacted.event,
          targetUserIds: meta?.targetUserIds,
          roomGroup: compacted.roomGroup,
        });
        const res = await fetch('/api/chat/events', {
          method: 'POST',
          keepalive: isKeepaliveSafe(bodyJson),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: bodyJson,
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            roomCode?: string;
            roomVersion?: number;
          } | null;
          if (data?.roomCode && typeof data.roomVersion === 'number' && Number.isFinite(data.roomVersion)) {
            const code = normalizeRoomCode(data.roomCode) || data.roomCode;
            const prev = roomVersionsRef.current[code] || 0;
            roomVersionsRef.current[code] = Math.max(prev, data.roomVersion);
          }
        }
      } catch {
        // Offline fallback continues locally via DeviceVault + WS reconnect
      }
    },
    [peerId]
  );

  const sendAndPersistChatEvent = useCallback(
    (
      event: MeshEventPayload,
      meta?: { targetUserIds?: string[]; roomGroup?: GroupConfig }
    ) => {
      const wsReady = Boolean(meshRef.current?.isConnected());
      const eventId = meshRef.current?.sendMeshEvent(event, meta);
      if (shouldRunHttpSaveFallback(wsReady, false) && !wsReady) {
        void postChatEventToServer(event, { ...meta, eventId });
        return;
      }
      // Lightweight envelopes ack in ~5-40ms over healthy sockets; if unacked within 350ms
      // (e.g. half-open mobile socket), persist via idempotent HTTP POST immediately.
      if (eventId && meshRef.current) {
        void meshRef.current.waitForEventAck(eventId, 350).then((res) => {
          if (res.acked && res.roomCode && typeof res.roomVersion === 'number') {
            const code = normalizeRoomCode(res.roomCode) || res.roomCode;
            const prev = roomVersionsRef.current[code] || 0;
            roomVersionsRef.current[code] = Math.max(prev, res.roomVersion);
          }
          if (shouldRunHttpSaveFallback(true, res.acked)) {
            void postChatEventToServer(event, { ...meta, eventId });
          }
        });
      }
    },
    [postChatEventToServer]
  );

  const syncServerFeed = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? authTokenRef.current;
      try {
        if (!token) {
          const [dirRes, postsRes, storiesRes] = await Promise.all([
            fetch('/api/directory'),
            fetch('/api/posts?limit=120'),
            fetch('/api/stories'),
          ]);
          const [dirData, postsData, storiesData] = await Promise.all([
            dirRes.ok ? (dirRes.json() as Promise<{ profiles?: UserProfile[] }>) : null,
            postsRes.ok ? (postsRes.json() as Promise<{ posts?: SocialPost[] }>) : null,
            storiesRes.ok ? (storiesRes.json() as Promise<{ stories?: StoryItem[] }>) : null,
          ]);
          if (Array.isArray(dirData?.profiles)) {
            mergeDirectoryProfiles(dirData.profiles);
          }
          setSnapshot((prev) => {
            if (!prev) return prev;
            const postMap = new Map<string, SocialPost>();
            for (const p of prev.posts) {
              postMap.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
            }
            for (const p of postsData?.posts || []) {
              postMap.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
            }
            const storyMap = new Map<string, StoryItem>();
            for (const s of [...prev.stories, ...(storiesData?.stories || [])]) {
              storyMap.set(s.id, s);
            }
            return {
              ...prev,
              posts: Array.from(postMap.values()).sort((a, b) => b.timestamp - a.timestamp),
              stories: Array.from(storyMap.values()).sort((a, b) => b.timestamp - a.timestamp),
            };
          });
          const targetViewedId = viewedProfileIdRef.current;
          if (
            targetViewedId &&
            snapshotRef.current &&
            targetViewedId !== snapshotRef.current.currentUser.id &&
            Array.isArray(postsData?.posts)
          ) {
            const authorPosts = postsData.posts
              .filter((p) => p.authorId === targetViewedId)
              .map((p) => ({ ...p, repostedBy: p.repostedBy || [] }));
            if (authorPosts.length > 0) {
              setViewedProfileCache((prev) => {
                const existing = prev[targetViewedId] || [];
                const byId = new Map<string, SocialPost>();
                for (const p of [...existing, ...authorPosts]) {
                  byId.set(p.id, p);
                }
                return {
                  ...prev,
                  [targetViewedId]: Array.from(byId.values()).sort(
                    (a, b) => a.timestamp - b.timestamp
                  ),
                };
              });
            }
          }
          return;
        }

        const res = await fetch('/api/feed', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          posts?: SocialPost[];
          stories?: StoryItem[];
          followRelations?: FollowRelation[];
          notifications?: NotificationItem[];
          profiles?: UserProfile[];
          groups?: Record<string, GroupConfig>;
          messagesByRoom?: Record<string, ChatMessage[]>;
        };
        if (!data?.ok) return;
        if (Array.isArray(data.profiles)) {
          mergeDirectoryProfiles(data.profiles);
        }
        setSnapshot((prev) => {
          if (!prev) return prev;
          const nextProfiles = { ...prev.profiles };
          for (const prof of data.profiles || []) {
            if (prof?.id && prof.id !== prev.currentUser.id) {
              nextProfiles[prof.id] = { ...nextProfiles[prof.id], ...prof };
            }
          }
          const postMap = new Map<string, SocialPost>();
          for (const p of prev.posts) {
            postMap.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
          }
          for (const p of data.posts || []) {
            postMap.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
          }
          const storyMap = new Map<string, StoryItem>();
          for (const s of [...prev.stories, ...(data.stories || [])]) {
            storyMap.set(s.id, s);
          }
          const relMap = new Map<string, FollowRelation>();
          for (const r of [...prev.followRelations, ...(data.followRelations || [])]) {
            relMap.set(`${r.fromUserId}:${r.toUserId}`, r);
          }
          const nextNotifications = Array.isArray(data.notifications)
            ? data.notifications
                .slice()
                .sort((a, b) => b.timestamp - a.timestamp)
                .slice(0, 100)
            : prev.notifications || [];

          const nextGroups = { ...prev.groups };
          if (data.groups) {
            for (const [rawCode, grp] of Object.entries(data.groups)) {
              const code = normalizeRoomCode(rawCode) || rawCode;
              if (!code || !grp) continue;
              nextGroups[code] = mergeGroupConfigForUser(
                nextGroups[code],
                { ...grp, roomCode: code },
                prev.currentUser.id,
                nextProfiles
              );
            }
          }

          const nextMessagesByRoom = { ...prev.messagesByRoom };
          if (data.messagesByRoom) {
            for (const [rawCode, msgs] of Object.entries(data.messagesByRoom)) {
              const code = normalizeRoomCode(rawCode) || rawCode;
              if (!code || !Array.isArray(msgs)) continue;
              nextMessagesByRoom[code] = mergeMessageHistory(nextMessagesByRoom[code] || [], msgs);
            }
          }

          return {
            ...prev,
            profiles: nextProfiles,
            groups: nextGroups,
            messagesByRoom: nextMessagesByRoom,
            posts: Array.from(postMap.values()).sort((a, b) => b.timestamp - a.timestamp),
            stories: Array.from(storyMap.values()).sort((a, b) => b.timestamp - a.timestamp),
            followRelations: Array.from(relMap.values()),
            notifications: nextNotifications,
          };
        });

        const targetViewedId = viewedProfileIdRef.current;
        if (
          targetViewedId &&
          snapshotRef.current &&
          targetViewedId !== snapshotRef.current.currentUser.id &&
          Array.isArray(data.posts)
        ) {
          const authorPosts = data.posts
            .filter((p) => p.authorId === targetViewedId)
            .map((p) => ({ ...p, repostedBy: p.repostedBy || [] }));
          if (authorPosts.length > 0) {
            setViewedProfileCache((prev) => {
              const existing = prev[targetViewedId] || [];
              const byId = new Map<string, SocialPost>();
              for (const p of [...existing, ...authorPosts]) {
                byId.set(p.id, p);
              }
              return {
                ...prev,
                [targetViewedId]: Array.from(byId.values()).sort(
                  (a, b) => a.timestamp - b.timestamp
                ),
              };
            });
          }
        }
      } catch {
        // Offline or unreachable server — continue using local cache
      }
    },
    [mergeDirectoryProfiles, setSnapshot]
  );

  const syncServerChatNow = useCallback(async (force = false) => {
    const token = authTokenRef.current;
    if (!token) return;
    const now = Date.now();
    if (!force && now - lastChatSyncAtRef.current < 900) return;
    lastChatSyncAtRef.current = now;
    try {
      const res = await fetch('/api/chat/sync', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        groups?: Record<string, GroupConfig>;
        messagesByRoom?: Record<string, ChatMessage[]>;
        deletedMessageIdsByRoom?: Record<string, string[]>;
        roomVersions?: Record<string, number>;
        profiles?: UserProfile[];
      } | null;
      if (!data?.ok) return;
      lastChatSyncAtRef.current = Date.now();
      if (data.roomVersions && typeof data.roomVersions === 'object') {
        for (const [rawCode, ver] of Object.entries(data.roomVersions)) {
          const code = normalizeRoomCode(rawCode) || rawCode;
          if (code && typeof ver === 'number' && Number.isFinite(ver)) {
            roomVersionsRef.current[code] = ver;
          }
        }
      }
      if (Array.isArray(data.profiles) && data.profiles.length > 0) {
        mergeDirectoryProfiles(data.profiles);
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        let changed = false;
        let nextProfiles = prev.profiles;
        for (const prof of data.profiles || []) {
          if (!prof?.id || prof.id === prev.currentUser.id) continue;
          const prevProf = nextProfiles[prof.id];
          const differs =
            !prevProf ||
            Object.entries(prof).some(
              ([k, v]) => (prevProf as unknown as Record<string, unknown>)[k] !== v
            );
          if (differs) {
            if (nextProfiles === prev.profiles) nextProfiles = { ...prev.profiles };
            nextProfiles[prof.id] = { ...prevProf, ...prof };
            changed = true;
          }
        }
        let nextGroups = prev.groups;
        for (const [rawCode, grp] of Object.entries(data.groups || {})) {
          const code = normalizeRoomCode(rawCode) || rawCode;
          if (!code || !grp) continue;
          const prevGrp = nextGroups[code];
          const mergedGrp = mergeGroupConfigForUser(
            prevGrp,
            { ...grp, roomCode: code },
            prev.currentUser.id,
            nextProfiles
          );
          if (!prevGrp || JSON.stringify(prevGrp) !== JSON.stringify(mergedGrp)) {
            if (nextGroups === prev.groups) nextGroups = { ...prev.groups };
            nextGroups[code] = mergedGrp;
            changed = true;
          }
        }
        let nextMessagesByRoom = prev.messagesByRoom;
        const deletedMap = data.deletedMessageIdsByRoom || {};
        const roomCodesToSync = new Set([
          ...Object.keys(data.messagesByRoom || {}),
          ...Object.keys(deletedMap),
        ]);
        for (const rawCode of roomCodesToSync) {
          const code = normalizeRoomCode(rawCode) || rawCode;
          if (!code) continue;
          const serverMsgs = data.messagesByRoom?.[rawCode] || data.messagesByRoom?.[code];
          const deletedIds = deletedMap[rawCode] || deletedMap[code];
          const base = nextMessagesByRoom[code] || [];
          const merged = Array.isArray(serverMsgs)
            ? mergeMessageHistory(base, serverMsgs, { authoritativeIncoming: true })
            : base;
          const pruned = deletedIds ? pruneDeletedMessages(merged, deletedIds) : merged;
          if (!areChatMessagesEqual(base, pruned)) {
            if (nextMessagesByRoom === prev.messagesByRoom) {
              nextMessagesByRoom = { ...prev.messagesByRoom };
            }
            nextMessagesByRoom[code] = pruned;
            changed = true;
          }
        }
        if (!changed) return prev;
        return {
          ...prev,
          profiles: nextProfiles,
          groups: nextGroups,
          messagesByRoom: nextMessagesByRoom,
        };
      });
    } catch {
      // ignore transient network failure; WS + next poll will catch up
    }
  }, [mergeDirectoryProfiles, setSnapshot]);

  useEffect(() => {
    if (!hasEnteredApp || !currentUserId || currentUserId === 'user-draft' || !snapshotRef.current) {
      return;
    }

    const client = new RealtimeMeshClient(peerId, {
      onPeersChange: (nextPeers, hostPeerId) => {
        for (const p of nextPeers) {
          if (typeof p.latencyMs === 'number' && Number.isFinite(p.latencyMs)) {
            const prevSamples = latencySamplesRef.current[p.peerId] || [];
            latencySamplesRef.current[p.peerId] = [...prevSamples.slice(-11), p.latencyMs];
          }
        }
        setPeers(nextPeers);
        setSnapshot((prev) => {
          if (!prev || !prev.activeRoomCode) return prev;
          const grp = prev.groups[prev.activeRoomCode];
          if (!grp) return prev;
          const updatedProfiles = { ...prev.profiles };
          for (const p of nextPeers) {
            if (!updatedProfiles[p.userId]) {
              updatedProfiles[p.userId] = {
                id: p.userId,
                appId: p.appId || generateAppUserId(),
                name: p.name,
                handle: p.handle,
                bio: 'Membro conectado via servidor compartilhado.',
                avatarUrl: p.avatarUrl,
                accentColor: p.accentColor || '#18181b',
                isPrivate: false,
                joinedAt: p.joinedAt,
              };
            }
          }
          return {
            ...prev,
            profiles: updatedProfiles,
            groups: {
              ...prev.groups,
              [grp.roomCode]: {
                ...grp,
                hostPeerId: hostPeerId || grp.hostPeerId,
              },
            },
          };
        });
      },
      onGlobalMeshChange: (nextGlobalPeers, nextGlobalHostId) => {
        for (const p of nextGlobalPeers) {
          if (typeof p.latencyMs === 'number' && Number.isFinite(p.latencyMs)) {
            const prevSamples = latencySamplesRef.current[p.peerId] || [];
            latencySamplesRef.current[p.peerId] = [...prevSamples.slice(-11), p.latencyMs];
          }
        }
        setGlobalPeers(nextGlobalPeers);
        setGlobalHostPeerId(nextGlobalHostId);
      },
      onGlobalHostMigrated: ({ newHostPeerId, newHostName, peers: nextGlobalPeers }) => {
        setGlobalPeers(nextGlobalPeers);
        setGlobalHostPeerId(newHostPeerId);
        const label =
          newHostPeerId === peerId ? 'este dispositivo (melhor conexão)' : newHostName;
        setHostMigrationLog((prev) =>
          [
            {
              id: `mig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              text: `Servidor migrado para ${label}`,
              timestamp: Date.now(),
            },
            ...prev,
          ].slice(0, 8)
        );
      },
      onDirectoryProfiles: (incoming) => {
        mergeDirectoryProfiles(incoming);
      },
      onHostMigrated: ({ newHostPeerId, newHostName, peers: nextPeers }) => {
        setPeers(nextPeers);
        setSnapshot((prev) => {
          if (!prev || !prev.activeRoomCode) return prev;
          const code = prev.activeRoomCode;
          const grp = prev.groups[code];
          const sysMsg: ChatMessage = {
            id: `sys-host-${Date.now()}`,
            roomCode: code,
            senderId: 'system',
            senderName: 'Sistema',
            senderHandle: 'sistema',
            senderAvatar: '',
            text: `Servidor da sala migrado automaticamente para ${
              newHostPeerId === peerId ? 'este dispositivo (Você)' : newHostName
            }.`,
            timestamp: Date.now(),
            textStyle: 'normal',
            bubbleEffect: 'none',
            screenEffect: 'none',
            attachments: [],
            reactions: {},
            systemEvent: true,
            deliveredTo: [],
            readBy: [],
          };
          return {
            ...prev,
            groups: grp
              ? {
                  ...prev.groups,
                  [code]: { ...grp, hostPeerId: newHostPeerId || grp.hostPeerId },
                }
              : prev.groups,
            messagesByRoom: {
              ...prev.messagesByRoom,
              [code]: mergeMessageHistory(prev.messagesByRoom[code] || [], [sysMsg]),
            },
          };
        });
      },
      onMeshEvent: (ev, _fromPeerId, roomGroup, roomVersion) => {
        applyMeshEvent(ev, roomGroup);
        if (typeof roomVersion === 'number' && Number.isFinite(roomVersion)) {
          const evRec = ev as unknown as Record<string, unknown>;
          const evMsg = evRec.message as ChatMessage | undefined;
          const rawCode =
            roomGroup?.roomCode ||
            (typeof evRec.roomCode === 'string' ? evRec.roomCode : '') ||
            evMsg?.roomCode ||
            '';
          const verCode = normalizeRoomCode(rawCode) || rawCode;
          if (verCode) {
            const prevVer = roomVersionsRef.current[verCode] || 0;
            if (shouldTriggerVersionGapSync(prevVer, roomVersion)) {
              void syncServerChatNow(true);
            }
            roomVersionsRef.current[verCode] = Math.max(prevVer, roomVersion);
          }
        }
        if (ev.kind === 'chat:message') {
          const msg = ev.message as ChatMessage;
          const snap = snapshotRef.current;
          if (snap && msg && msg.senderId !== snap.currentUser.id && !msg.systemEvent) {
            const msgCode = normalizeRoomCode(msg.roomCode) || msg.roomCode;
            const isViewing =
              activeSectionRef.current === 'chat' && activeRoomCodeRef.current === msgCode;
            const ackKind: 'chat:read' | 'chat:delivery' =
              isViewing && snap.settings.showReadReceipts ? 'chat:read' : 'chat:delivery';
            const grp = roomGroup || snap.groups[msgCode];
            const targetUserIds = grp
              ? Array.from(
                  new Set([
                    ...(grp.dmParticipantIds || []),
                    ...(grp.memberIds || []),
                    ...(grp.adminIds || []),
                    ...(grp.creatorId ? [grp.creatorId] : []),
                  ])
                ).filter((id) => id && id !== snap.currentUser.id)
              : [msg.senderId];
            client.sendMeshEvent(
              {
                kind: ackKind,
                roomCode: msgCode,
                messageIds: [msg.id],
                userId: snap.currentUser.id,
              },
              { targetUserIds }
            );

            // Instant OS notification fallback when tab is hidden or user is in another screen
            const isTabHidden = typeof document !== 'undefined' && document.hidden;
            const mutedRooms = snap.settings.mutedRoomCodes || [];
            const isMutedSender = !shouldNotifyFromUser(
              snap.settings.mutedNotificationUserIds,
              msg.senderId
            );
            const isBlocked = isUserBlocked(msg.senderId, snap.settings.blockedUserIds);
            if (
              (isTabHidden || !isViewing) &&
              !snap.settings.dndMode &&
              !mutedRooms.includes(msgCode) &&
              !isMutedSender &&
              !isBlocked &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              const senderProf = snap.profiles[msg.senderId];
              const imageAtt = msg.attachments?.find(
                (a) => a.kind === 'image' || a.mimeType?.startsWith('image/')
              );
              const payload = buildPushNotificationPayload({
                message: msg,
                roomCode: msgCode,
                senderId: msg.senderId,
                senderName: senderProf?.name || msg.senderName || 'Contato',
                group: grp,
                imagePreviewUrl:
                  imageAtt?.dataUrl && imageAtt.dataUrl.startsWith('/api/media/')
                    ? imageAtt.dataUrl
                    : undefined,
              });
              void showLocalDeviceNotification({
                title: payload.title,
                body: payload.body,
                icon: payload.icon,
                image: payload.image,
                tag: payload.tag,
                roomCode: msgCode,
                url: payload.url,
              });
            }
          }
        }
      },
      onChatSync: ({ groups, messagesByRoom, deletedMessageIdsByRoom, roomVersions, profiles }) => {
        lastChatSyncAtRef.current = Date.now();
        if (roomVersions && typeof roomVersions === 'object') {
          for (const [rawCode, ver] of Object.entries(roomVersions)) {
            const code = normalizeRoomCode(rawCode) || rawCode;
            if (code && typeof ver === 'number' && Number.isFinite(ver)) {
              roomVersionsRef.current[code] = ver;
            }
          }
        }
        if (Array.isArray(profiles) && profiles.length > 0) {
          mergeDirectoryProfiles(profiles);
        }
        setSnapshot((prev) => {
          if (!prev) return prev;
          const nextProfiles = { ...prev.profiles };
          for (const prof of profiles || []) {
            if (prof?.id && prof.id !== prev.currentUser.id) {
              nextProfiles[prof.id] = { ...nextProfiles[prof.id], ...prof };
            }
          }
          const nextGroups = { ...prev.groups };
          for (const [rawCode, grp] of Object.entries(groups || {})) {
            const code = normalizeRoomCode(rawCode) || rawCode;
            if (!code || !grp) continue;
            nextGroups[code] = mergeGroupConfigForUser(
              nextGroups[code],
              { ...grp, roomCode: code },
              prev.currentUser.id,
              nextProfiles
            );
          }
          const nextMessagesByRoom = { ...prev.messagesByRoom };
          const deletedMap = deletedMessageIdsByRoom || {};
          const roomCodesToSync = new Set([
            ...Object.keys(messagesByRoom || {}),
            ...Object.keys(deletedMap),
          ]);
          for (const rawCode of roomCodesToSync) {
            const code = normalizeRoomCode(rawCode) || rawCode;
            if (!code) continue;
            const serverMsgs = messagesByRoom?.[rawCode] || messagesByRoom?.[code];
            const deletedIds = deletedMap[rawCode] || deletedMap[code];
            const base = nextMessagesByRoom[code] || [];
            const merged = Array.isArray(serverMsgs)
              ? mergeMessageHistory(base, serverMsgs, { authoritativeIncoming: true })
              : base;
            nextMessagesByRoom[code] = deletedIds ? pruneDeletedMessages(merged, deletedIds) : merged;
          }
          return {
            ...prev,
            profiles: nextProfiles,
            groups: nextGroups,
            messagesByRoom: nextMessagesByRoom,
          };
        });
      },
      onSyncRequested: (requesterPeerId) => {
        const snap = snapshotRef.current;
        if (!snap || !snap.activeRoomCode) return;
        const code = snap.activeRoomCode;
        client.sendSyncSnapshot(requesterPeerId, {
          roomCode: code,
          group: snap.groups[code],
          messages: snap.messagesByRoom[code] || [],
          profiles: snap.profiles,
          posts: snap.posts,
          stories: snap.stories,
          highlights: snap.highlights,
          followRelations: snap.followRelations,
        });
      },
      onSyncSnapshot: (rawPayload) => {
        const payload = rawPayload as {
          roomCode?: string;
          group?: GroupConfig;
          messages?: ChatMessage[];
          profiles?: Record<string, UserProfile>;
          posts?: SocialPost[];
          stories?: StoryItem[];
          highlights?: HighlightCollection[];
          followRelations?: FollowRelation[];
        };
        if (!payload || !payload.roomCode) return;
        const code = normalizeRoomCode(payload.roomCode) || payload.roomCode;
        setSnapshot((prev) => {
          if (!prev) return prev;
          const localMsgs = prev.messagesByRoom[code] || [];
          const mergedMsgs = mergeMessageHistory(localMsgs, payload.messages || []);

          const mergedProfiles = {
            ...(payload.profiles || {}),
            ...prev.profiles,
            [prev.currentUser.id]: prev.currentUser,
          };

          const postIds = new Set(prev.posts.map((p) => p.id));
          const mergedPosts = [
            ...prev.posts,
            ...(payload.posts || [])
              .filter((p) => !postIds.has(p.id))
              .map((p) => ({ ...p, repostedBy: p.repostedBy || [] })),
          ];

          const storyIds = new Set(prev.stories.map((s) => s.id));
          const mergedStories = [
            ...prev.stories,
            ...(payload.stories || []).filter((s) => !storyIds.has(s.id)),
          ];

          return {
            ...prev,
            groups: payload.group
              ? {
                  ...prev.groups,
                  [code]: mergeGroupConfigForUser(
                    prev.groups[code],
                    { ...payload.group, roomCode: code },
                    prev.currentUser.id,
                    mergedProfiles
                  ),
                }
              : prev.groups,
            messagesByRoom: {
              ...prev.messagesByRoom,
              [code]: mergedMsgs,
            },
            profiles: mergedProfiles,
            posts: mergedPosts,
            stories: mergedStories,
          };
        });
      },
      onTyping: (userId, userName, isTyping, roomCode) => {
        const incomingRoom = roomCode ? normalizeRoomCode(roomCode) : '';
        const currentRoom = activeRoomCodeRef.current
          ? normalizeRoomCode(activeRoomCodeRef.current)
          : '';
        const timerKey = `${incomingRoom || 'global'}:${userId}`;

        if (typingTimersRef.current[timerKey]) {
          window.clearTimeout(typingTimersRef.current[timerKey]);
          delete typingTimersRef.current[timerKey];
        }

        if (incomingRoom) {
          setTypingByRoom((prev) => {
            const roomMap = { ...(prev[incomingRoom] || {}) };
            if (isTyping) roomMap[userId] = userName;
            else delete roomMap[userId];
            return { ...prev, [incomingRoom]: roomMap };
          });
        }

        const matchesCurrent = !incomingRoom || !currentRoom || incomingRoom === currentRoom;
        if (matchesCurrent) {
          setTypingUsers((prev) => {
            const next = { ...prev };
            if (isTyping) next[userId] = userName;
            else delete next[userId];
            return next;
          });
        }

        if (isTyping) {
          typingTimersRef.current[timerKey] = window.setTimeout(() => {
            delete typingTimersRef.current[timerKey];
            if (incomingRoom) {
              setTypingByRoom((prev) => {
                const roomMap = prev[incomingRoom];
                if (!roomMap || !(userId in roomMap)) return prev;
                const copy = { ...roomMap };
                delete copy[userId];
                return { ...prev, [incomingRoom]: copy };
              });
            }
            if (matchesCurrent) {
              setTypingUsers((prev) => {
                if (!(userId in prev)) return prev;
                const next = { ...prev };
                delete next[userId];
                return next;
              });
            }
          }, 4200);
        }
      },
      onCallInvite: (data) => {
        if (data.callerId === currentUserId) return;
        if (!snapshotRef.current?.settings.dndMode) {
          playUiChime('call');
          setIncomingCall(data);
        }
      },
      onCallAccept: (data) => {
        setIncomingCall((prev) => (prev?.callId === data.callId ? null : prev));
        setActiveCall((prev) => {
          if (!prev) return prev;
          const participants = data.userId
            ? Array.from(new Set([...prev.participants, data.userId]))
            : prev.participants;
          const peerIds = mergeUniquePeerIds(prev.peerIds, data.peerId ? [data.peerId] : []);
          return { ...prev, status: 'active', participants, peerIds };
        });
      },
      onCallReject: (data) => {
        const active = activeCallRef.current;
        if (active && (!data.callId || active.callId === data.callId)) {
          const snap = snapshotRef.current;
          const roomCode = active.roomCode;
          const grp = snap?.groups[roomCode];
          const remainingParticipants = data.userId
            ? active.participants.filter((id) => id !== data.userId)
            : active.participants;
          const closeWhole = shouldCloseWholeCall({
            isDmRoom: !grp || grp.kind === 'dm',
            remainingParticipantIds: remainingParticipants,
            localUserId: snap?.currentUser.id || currentUserId,
            remoteUserId: data.userId,
          });
          if (!closeWhole) {
            if (data.peerId) {
              client.removeCallPeer(data.peerId);
            }
            setActiveCall((prev) =>
              prev
                ? {
                    ...prev,
                    participants: data.userId
                      ? prev.participants.filter((id) => id !== data.userId)
                      : prev.participants,
                    peerIds: data.peerId
                      ? (prev.peerIds || []).filter((id) => id !== data.peerId)
                      : prev.peerIds,
                  }
                : prev
            );
            const rejectedName =
              (data.userId && snap?.profiles[data.userId]?.name) || 'Um participante';
            showCallNotice(`${rejectedName} recusou o convite da chamada.`);
            return;
          }
          if (snap && roomCode) {
            const now = Date.now();
            const callMsg: ChatMessage = {
              id: `msg-call-${now}-${Math.random().toString(36).slice(2, 6)}`,
              roomCode,
              senderId: snap.currentUser.id,
              senderName: snap.currentUser.name,
              senderHandle: snap.currentUser.handle,
              senderAvatar: snap.currentUser.avatarUrl,
              senderColor: snap.currentUser.accentColor || '#18181b',
              text: `${active.mode === 'video' ? 'Chamada de vídeo' : 'Chamada de áudio'} recusada`,
              timestamp: now,
              textStyle: 'normal',
              bubbleEffect: 'none',
              screenEffect: 'none',
              attachments: [],
              reactions: {},
              deliveredTo: [snap.currentUser.id],
              readBy: [snap.currentUser.id],
              callLog: { mode: active.mode, status: 'rejected' },
            };
            applyMeshEvent({ kind: 'chat:message', message: callMsg });
            const targetUserIds = resolveCallTargetUserIds(grp, [], [], snap.currentUser.id);
            sendAndPersistChatEvent(
              { kind: 'chat:message', message: callMsg },
              grp ? { targetUserIds, roomGroup: grp } : undefined
            );
          }
          client.clearCallTracks();
          callReactionTimersRef.current.forEach((t) => window.clearTimeout(t));
          callReactionTimersRef.current = [];
          setActiveCall(null);
          setCallMinimized(false);
          setRemoteStreams({});
          setRemoteCallStates({});
          setCallStats(null);
          setCallReactions([]);
          setCallChatMessages([]);
        }
      },
      onCallState: ({ peerId: remotePeerId, state }) => {
        setRemoteCallStates((prev) => ({ ...prev, [remotePeerId]: state }));
      },
      onCallReaction: (reaction) => {
        const active = activeCallRef.current;
        if (!active || (reaction.callId && active.callId !== reaction.callId)) return;
        setCallReactions((prev) => [...prev.slice(-18), reaction]);
        const timer = window.setTimeout(() => {
          setCallReactions((prev) => prev.filter((item) => item.id !== reaction.id));
        }, 3400);
        callReactionTimersRef.current.push(timer);
      },
      onCallChat: (chatMsg) => {
        const active = activeCallRef.current;
        if (!active || (chatMsg.callId && active.callId !== chatMsg.callId)) return;
        setCallChatMessages((prev) =>
          prev.some((m) => m.id === chatMsg.id) ? prev : [...prev.slice(-80), chatMsg]
        );
      },
      onCallEnd: (data) => {
        const active = activeCallRef.current;
        const incoming = incomingCallRef.current;
        if (incoming && (!data.callId || incoming.callId === data.callId)) {
          setIncomingCall(null);
        }
        if (active && (!data.callId || active.callId === data.callId)) {
          const snap = snapshotRef.current;
          const grp = snap?.groups[active.roomCode];
          const remainingParticipants = data.userId
            ? active.participants.filter((id) => id !== data.userId)
            : [];
          const closeWhole = shouldCloseWholeCall({
            isDmRoom: !grp || grp.kind === 'dm',
            remainingParticipantIds: remainingParticipants,
            localUserId: snap?.currentUser.id || currentUserId,
            remoteUserId: data.userId,
          });
          if (!closeWhole) {
            if (data.peerId) {
              client.removeCallPeer(data.peerId);
            }
            setActiveCall((prev) =>
              prev
                ? {
                    ...prev,
                    participants: data.userId
                      ? prev.participants.filter((id) => id !== data.userId)
                      : prev.participants,
                    peerIds: data.peerId
                      ? (prev.peerIds || []).filter((id) => id !== data.peerId)
                      : prev.peerIds,
                  }
                : prev
            );
            const leftName = (data.userId && snap?.profiles[data.userId]?.name) || 'Um participante';
            showCallNotice(`${leftName} saiu da chamada.`);
            return;
          }
          client.clearCallTracks();
          callReactionTimersRef.current.forEach((t) => window.clearTimeout(t));
          callReactionTimersRef.current = [];
          setActiveCall(null);
          setCallMinimized(false);
          setRemoteStreams({});
          setRemoteCallStates({});
          setCallStats(null);
          setCallReactions([]);
          setCallChatMessages([]);
        }
      },
      onCallStats: (stats) => {
        setCallStats(stats);
      },
      onCallCodeFrame: (data) => {
        callCodeListenersRef.current.forEach((listener) => {
          try {
            listener(data);
          } catch {
            // keep other listeners alive
          }
        });
      },
      onRemoteStream: (remotePeerId, stream) => {
        setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
        setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: stream }));
      },
      onPeerStreamRemoved: (remotePeerId) => {
        setRemoteStreams((prev) => {
          const copy = { ...prev };
          delete copy[remotePeerId];
          return copy;
        });
        setRemoteCallStates((prev) => {
          const copy = { ...prev };
          delete copy[remotePeerId];
          return copy;
        });
      },
      onConnectionStatus: (status) => {
        setConnectionStatus(status);
        if (status === 'connected') {
          const pendingCode = pendingGroupSyncRef.current;
          if (pendingCode) {
            const grp = snapshotRef.current?.groups[pendingCode];
            if (grp) {
              client.sendMeshEvent({ kind: 'group:config', config: grp }, { roomGroup: grp });
            }
            pendingGroupSyncRef.current = null;
          }
        }
      },
      onConnected: () => {
        void syncServerChatNow(false);
        void syncServerFeed();
      },
      onFileCodeChunk: (chunk) => {
        const res = incomingCodeAssemblerRef.current.addChunk({
          transferId: chunk.transferId,
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunk.totalChunks,
          data: chunk.data,
        });
        const targetRoom = chunk.roomCode || activeRoomCodeRef.current;
        if (!res.complete) {
          if (targetRoom) {
            setSnapshot((prev) => {
              if (!prev) return prev;
              const list = prev.messagesByRoom[targetRoom];
              if (!list) return prev;
              let changed = false;
              const nextList = list.map((m) => {
                if (m.id !== chunk.messageId) return m;
                const nextAtts = m.attachments.map((att) => {
                  if (att.id !== chunk.attachmentId) return att;
                  if (att.dataUrl && att.transferProgress === 100) return att;
                  changed = true;
                  return {
                    ...att,
                    codeTransferId: chunk.transferId,
                    transferProgress: Math.max(att.transferProgress ?? 0, res.progress),
                  };
                });
                return changed ? { ...m, attachments: nextAtts } : m;
              });
              return changed
                ? { ...prev, messagesByRoom: { ...prev.messagesByRoom, [targetRoom]: nextList } }
                : prev;
            });
          }
          return;
        }
        if (res.code) {
          const rawCode = res.code;
          void decodeCodePacket(rawCode)
            .then((decoded) => {
              setSnapshot((prev) => {
                if (!prev) return prev;
                const roomKey = targetRoom || Object.keys(prev.messagesByRoom).find((k) =>
                  prev.messagesByRoom[k]?.some((m) => m.id === chunk.messageId)
                );
                if (!roomKey) return prev;
                const list = prev.messagesByRoom[roomKey];
                if (!list) return prev;
                let changed = false;
                const nextList = list.map((m) => {
                  if (m.id !== chunk.messageId) return m;
                  const nextAtts = m.attachments.map((att) => {
                    if (att.id !== chunk.attachmentId) return att;
                    changed = true;
                    return {
                      ...att,
                      dataUrl: decoded.dataUrl,
                      mimeType: decoded.safeInline ? decoded.mimeType : 'application/octet-stream',
                      size: decoded.originalSize,
                      codeTransferId: chunk.transferId,
                      codeCodec: decoded.codec,
                      codeChecksum: decoded.checksum,
                      codeLength: decoded.encodedLength,
                      codeRatio: decoded.compressionRatio,
                      codePacket: rawCode,
                      transferProgress: 100,
                      transferError: undefined,
                    };
                  });
                  return changed ? { ...m, attachments: nextAtts } : m;
                });
                return changed
                  ? { ...prev, messagesByRoom: { ...prev.messagesByRoom, [roomKey]: nextList } }
                  : prev;
              });
            })
            .catch((err) => {
              const message = err instanceof Error ? err.message : 'Erro ao decodificar arquivo.';
              if (!targetRoom) return;
              setSnapshot((prev) => {
                if (!prev) return prev;
                const list = prev.messagesByRoom[targetRoom];
                if (!list) return prev;
                return {
                  ...prev,
                  messagesByRoom: {
                    ...prev.messagesByRoom,
                    [targetRoom]: list.map((m) =>
                      m.id !== chunk.messageId
                        ? m
                        : {
                            ...m,
                            attachments: m.attachments.map((att) =>
                              att.id !== chunk.attachmentId
                                ? att
                                : { ...att, transferError: message }
                            ),
                          }
                    ),
                  },
                };
              });
            });
        }
      },
    });

    meshRef.current = client;
    client.connect(activeRoomCodeRef.current, snapshotRef.current.currentUser, authTokenRef.current);

    return () => {
      client.disconnect();
      meshRef.current = null;
    };
  }, [
    hasEnteredApp,
    currentUserId,
    peerId,
    applyMeshEvent,
    mergeDirectoryProfiles,
    sendAndPersistChatEvent,
    setSnapshot,
    syncServerFeed,
    syncServerChatNow,
  ]);

  // Sync existing granted Web Push subscription and handle notification deep links (?room=...)
  useEffect(() => {
    if (!hasEnteredApp || !currentUserId) return;
    void syncExistingPushSubscription(authTokenRef.current);

    const openTargetRoom = (rawRoomCode: string | null) => {
      if (!rawRoomCode) return;
      const normalized = normalizeRoomCode(rawRoomCode);
      if (!normalized) return;
      setSnapshot((prev) => {
        if (!prev) return prev;
        return { ...prev, activeRoomCode: normalized };
      });
      setActiveSection('chat');
      setMobileChatScreen('thread');
    };

    const urlRoom = resolveRoomCodeFromSearch(window.location.search);
    if (urlRoom) {
      openTargetRoom(urlRoom);
      try {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      } catch {
        // ignore
      }
    }

    const onWindowOpenRoom = (e: Event) => {
      const detail = (e as CustomEvent<{ roomCode?: string }>).detail;
      if (detail?.roomCode) openTargetRoom(detail.roomCode);
    };
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; roomCode?: string } | null;
      if (data?.type === 'pappo:open-room' && data.roomCode) {
        openTargetRoom(data.roomCode);
      }
    };

    window.addEventListener('pappo:open-room', onWindowOpenRoom);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('pappo:open-room', onWindowOpenRoom);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [hasEnteredApp, currentUserId, setSnapshot]);

  // Recover code-encoded attachments from server archive after reload or history sync
  useEffect(() => {
    if (!hasEnteredApp || !snapshot?.activeRoomCode) return;
    const roomCode = snapshot.activeRoomCode;
    const list = snapshot.messagesByRoom[roomCode];
    if (!list || list.length === 0) return;
    const timers: number[] = [];
    for (const msg of list) {
      for (const att of msg.attachments || []) {
        const tid = att.codeTransferId;
        if (!tid || att.dataUrl || att.transferError) continue;
        if (fetchedMediaIdsRef.current.has(tid)) continue;
        const ageMs = Date.now() - (msg.timestamp || 0);
        const delayMs = ageMs < 1200 ? 150 : 0;
        const runFetch = () => {
          if (fetchedMediaIdsRef.current.has(tid)) return;
          const latestMsg = snapshotRef.current?.messagesByRoom[roomCode]?.find((m) => m.id === msg.id);
          const latestAtt = latestMsg?.attachments?.find((a) => a.id === att.id);
          if (latestAtt?.dataUrl) return;
          fetchedMediaIdsRef.current.add(tid);
          void fetch(`/api/media-code/${encodeURIComponent(tid)}`)
            .then(async (r) => {
              if (!r.ok) {
                window.setTimeout(() => fetchedMediaIdsRef.current.delete(tid), 5000);
                return;
              }
              const data = (await r.json()) as { ok?: boolean; code?: string };
              if (!data.ok || !data.code) return;
              const decoded = await decodeCodePacket(data.code);
              setSnapshot((prev) => {
                if (!prev) return prev;
                const curList = prev.messagesByRoom[roomCode];
                if (!curList) return prev;
                let changed = false;
                const nextList = curList.map((m) => {
                  if (m.id !== msg.id) return m;
                  const nextAtts = m.attachments.map((a) => {
                    if (a.id !== att.id || a.dataUrl) return a;
                    changed = true;
                    return {
                      ...a,
                      dataUrl: decoded.dataUrl,
                      mimeType: decoded.safeInline ? decoded.mimeType : 'application/octet-stream',
                      size: decoded.originalSize,
                      codeCodec: decoded.codec,
                      codeChecksum: decoded.checksum,
                      codeLength: decoded.encodedLength,
                      codeRatio: decoded.compressionRatio,
                      codePacket: data.code,
                      transferProgress: 100,
                      transferError: undefined,
                    };
                  });
                  return changed ? { ...m, attachments: nextAtts } : m;
                });
                return changed
                  ? { ...prev, messagesByRoom: { ...prev.messagesByRoom, [roomCode]: nextList } }
                  : prev;
              });
            })
            .catch(() => {
              window.setTimeout(() => fetchedMediaIdsRef.current.delete(tid), 5000);
            });
        };
        if (delayMs > 0) {
          timers.push(window.setTimeout(runFetch, delayMs));
        } else {
          runFetch();
        }
      }
    }
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [hasEnteredApp, snapshot?.activeRoomCode, snapshot?.messagesByRoom, setSnapshot]);

  useEffect(() => {
    setTypingUsers(
      activeRoomCode ? typingByRoom[normalizeRoomCode(activeRoomCode) || activeRoomCode] || {} : {}
    );
  }, [activeRoomCode, typingByRoom]);

  useEffect(() => {
    if (!hasEnteredApp || !snapshotRef.current || !meshRef.current) return;
    meshRef.current.connect(activeRoomCode, snapshotRef.current.currentUser, authToken);
  }, [hasEnteredApp, activeRoomCode, authToken]);

  useEffect(() => {
    if (!hasEnteredApp || !authToken || !snapshotRef.current) return;
    meshRef.current?.updateUserProfile(snapshotRef.current.currentUser, authToken);
    void syncServerFeed(authToken);
    void syncServerChatNow();
  }, [hasEnteredApp, authToken, syncServerFeed, syncServerChatNow]);

  // Immediate WS health recovery & lightweight chat refresh on tab wake, focus, or reconnect
  useEffect(() => {
    if (!hasEnteredApp) return;
    const handleRecover = () => {
      meshRef.current?.ensureConnected({ skipSync: true });
      void syncServerChatNow(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleRecover();
      }
    };
    window.addEventListener('focus', handleRecover);
    window.addEventListener('pageshow', handleRecover);
    window.addEventListener('online', handleRecover);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleRecover);
      window.removeEventListener('pageshow', handleRecover);
      window.removeEventListener('online', handleRecover);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [hasEnteredApp, syncServerChatNow]);

  // Adaptive safety-net sync: calm when WS is connected, fast only while disconnected
  useEffect(() => {
    if (!hasEnteredApp || !authToken) return;
    const intervalMs = pickAdaptiveSyncIntervalMs(
      connectionStatus === 'connected',
      activeSection === 'chat'
    );
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void syncServerChatNow(false);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasEnteredApp, activeSection, authToken, connectionStatus, syncServerChatNow]);

  const neuralTopologyPlan = useMemo(
    () =>
      planNeuralMeshTopology(
        globalPeers,
        globalHostPeerId,
        snapshot?.settings.neuralOptimizationMode || 'auto-neural',
        latencySamplesRef.current
      ),
    [globalPeers, globalHostPeerId, snapshot?.settings.neuralOptimizationMode, latencyMs]
  );

  useEffect(() => {
    const mode = uiSettings.networkMode || 'auto';
    const interval =
      mode === 'low-latency'
        ? 1800
        : mode === 'stability'
        ? 4500
        : neuralTopologyPlan.heartbeatIntervalMs;
    meshRef.current?.setPingIntervalMs(interval);
    meshRef.current?.setPreferWifiP2P(Boolean(uiSettings.preferWifiP2P ?? true));
  }, [neuralTopologyPlan.heartbeatIntervalMs, uiSettings.networkMode, uiSettings.preferWifiP2P]);

  const refreshNetworkDiagnostics = useCallback(async () => {
    const client = meshRef.current;
    if (!client) return null;
    try {
      const diag = await client.getNetworkDiagnostics();
      setNetworkDiagnostics(diag);
      return diag;
    } catch {
      return null;
    }
  }, []);

  const handleOptimizeNetwork = useCallback(async () => {
    const client = meshRef.current;
    if (!client) return null;
    try {
      const diag = await client.optimizeAndProbeRoute();
      setNetworkDiagnostics(diag);
      notifyPappo(
        `Conexão otimizada · ${diag.wsLatencyMs != null ? `${diag.wsLatencyMs} ms` : 'rota verificada'}`
      );
      return diag;
    } catch {
      return null;
    }
  }, [notifyPappo]);

  useEffect(() => {
    if (!showSettings || !hasEnteredApp) return;
    if (pappoSettingsTab === 'connection') {
      void refreshNetworkDiagnostics();
    }
  }, [showSettings, pappoSettingsTab, hasEnteredApp, refreshNetworkDiagnostics]);

  useEffect(() => {
    if (!activeCall?.callId) return;
    const preset: 'hd' | 'fluid' =
      neuralTopologyPlan.recommendedVideoBitrateKbps <= 800 ? 'fluid' : 'hd';
    void meshRef.current?.setVideoQualityPreset(preset);
  }, [activeCall?.callId, neuralTopologyPlan.recommendedVideoBitrateKbps]);

  const neuralStoragePlan = useMemo(() => {
    if (!snapshot) return null;
    return planNeuralStorageOptimization(
      snapshot.posts,
      snapshot.stories,
      snapshot.messagesByRoom
    );
  }, [snapshot?.posts, snapshot?.stories, snapshot?.messagesByRoom]);

  const handleRunNeuralOptimization = useCallback(() => {
    const now = Date.now();
    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextMessagesByRoom: Record<string, ChatMessage[]> = {};
      for (const [code, list] of Object.entries(prev.messagesByRoom)) {
        nextMessagesByRoom[code] = list.filter((m) => isMessageActive(m, now));
      }
      return {
        ...prev,
        posts: prev.posts.filter((p) => isPostActive(p, now)),
        stories: prev.stories.filter((s) => isStoryActive(s, now)),
        messagesByRoom: nextMessagesByRoom,
      };
    });
    if (neuralStoragePlan?.prefetchMediaUrls?.length) {
      for (const url of neuralStoragePlan.prefetchMediaUrls.slice(0, 6)) {
        if (url.startsWith('/api/media/')) {
          fetch(url, { cache: 'force-cache' }).catch(() => {});
        }
      }
    }
  }, [neuralStoragePlan, setSnapshot]);

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex items-center justify-center text-sm">
        Carregando armazenamento local...
      </div>
    );
  }

  const currentGroup: GroupConfig | null = snapshot.activeRoomCode
    ? snapshot.groups[snapshot.activeRoomCode] || null
    : null;

  const vaultProfilesList: UserProfile[] = Object.values(vaultAccounts)
    .filter((v) => v.currentUser.id !== 'user-draft')
    .map((v) => v.currentUser);

  const handleSelectDeviceAccount = (targetAccountId: string) => {
    const targetSnap = vaultAccounts[targetAccountId];
    if (!targetSnap) return;
    const restoredToken = targetSnap.authToken || null;
    authTokenRef.current = restoredToken;
    setAuthToken(restoredToken);
    setActiveAccountId(targetAccountId);
    setViewedProfileId(targetSnap.currentUser.id);
    setActiveSection(resolveStartSection(targetSnap.settings.startView));
    setHasEnteredApp(true);
  };

  const handleImportBackupJson = (parsed: unknown) => {
    if (!parsed || typeof parsed !== 'object') return;
    const raw = parsed as Partial<LocalAppSnapshot>;
    if (!raw.currentUser || !raw.currentUser.id || raw.currentUser.id === 'user-draft') return;
    const normalized = normalizeLoadedSnapshot(raw as LocalAppSnapshot);
    const restoredToken = normalized.authToken || null;
    authTokenRef.current = restoredToken;
    setAuthToken(restoredToken);
    setVaultAccounts((prev) => {
      const cleaned = { ...prev };
      delete cleaned['user-draft'];
      cleaned[normalized.currentUser.id] = normalized;
      return cleaned;
    });
    setHasSavedDeviceAccount(true);
    setActiveAccountId(normalized.currentUser.id);
    setViewedProfileId(normalized.currentUser.id);
    setActiveSection(resolveStartSection(normalized.settings.startView));
    setHasEnteredApp(true);
  };

  const handleAuthSuccess = (payload: AuthRecoveredPayload) => {
    authTokenRef.current = payload.token;
    setAuthToken(payload.token);
    const base = normalizeLoadedSnapshot(createInitialSnapshot());
    const cleanCode = normalizeRoomCode(payload.roomCode);

    const existingAcc = vaultAccounts[payload.profile.id];
    const sharedProfiles: Record<string, UserProfile> = {};
    for (const [pid, prof] of Object.entries({
      ...(snapshot?.profiles || {}),
      ...(existingAcc?.profiles || {}),
    })) {
      if (pid === 'user-draft' || prof.id === 'user-draft') continue;
      sharedProfiles[pid] = prof;
    }
    for (const prof of payload.profiles || []) {
      if (!prof?.id || prof.id === 'user-draft') continue;
      sharedProfiles[prof.id] = { ...sharedProfiles[prof.id], ...prof };
    }
    sharedProfiles[payload.profile.id] = payload.profile;

    const existingGroups: Record<string, GroupConfig> = {
      ...(existingAcc?.groups || {}),
    };
    if (payload.groups) {
      for (const [rawCode, grp] of Object.entries(payload.groups)) {
        const code = normalizeRoomCode(rawCode) || rawCode;
        if (!code || !grp) continue;
        existingGroups[code] = mergeGroupConfigForUser(
          existingGroups[code],
          { ...grp, roomCode: code },
          payload.profile.id,
          sharedProfiles
        );
      }
    }
    if (cleanCode && !existingGroups[cleanCode]) {
      const isCreate = Boolean(payload.createGroupName);
      existingGroups[cleanCode] = {
        roomCode: cleanCode,
        kind: 'group',
        name: payload.createGroupName || `Grupo ${cleanCode}`,
        description: isCreate
          ? 'Grupo criado e hospedado por este dispositivo.'
          : 'Sala conectada via código de acesso.',
        avatarUrl: '',
        creatorId: isCreate ? payload.profile.id : '',
        adminIds: isCreate ? [payload.profile.id] : undefined,
        memberIds: [payload.profile.id],
        hostPeerId: peerId,
        accentColor: 'emerald',
        wallpaper: 'minimal',
        allowMedia: true,
        allowCalls: true,
        requireApproval: false,
        createdAt: Date.now(),
      };
      if (isCreate) {
        pendingGroupSyncRef.current = cleanCode;
      }
    }

    const existingMessagesByRoom: Record<string, ChatMessage[]> = {
      ...(existingAcc?.messagesByRoom || {}),
    };
    if (payload.messagesByRoom) {
      for (const [rawCode, msgs] of Object.entries(payload.messagesByRoom)) {
        const code = normalizeRoomCode(rawCode) || rawCode;
        if (!code || !Array.isArray(msgs)) continue;
        existingMessagesByRoom[code] = mergeMessageHistory(
          existingMessagesByRoom[code] || [],
          msgs
        );
      }
    }
    if (cleanCode && !existingMessagesByRoom[cleanCode]) {
      existingMessagesByRoom[cleanCode] = payload.createGroupName
        ? [
            {
              id: `sys-create-${Date.now()}`,
              roomCode: cleanCode,
              senderId: 'system',
              senderName: 'Sistema',
              senderHandle: 'sistema',
              senderAvatar: '',
              text: `Grupo "${payload.createGroupName}" iniciado. Código de acesso: ${cleanCode}.`,
              timestamp: Date.now(),
              textStyle: 'normal',
              bubbleEffect: 'none',
              screenEffect: 'none',
              attachments: [],
              reactions: {},
              systemEvent: true,
              deliveredTo: [],
              readBy: [],
            },
          ]
        : [];
    }

    const ownServerPosts = Array.isArray(payload.posts) ? payload.posts : [];
    const mergedPostsById = new Map<string, SocialPost>();
    for (const p of [...ownServerPosts, ...(existingAcc?.posts || [])]) {
      mergedPostsById.set(p.id, { ...p, repostedBy: p.repostedBy || [] });
    }

    const ownServerStories = Array.isArray(payload.stories) ? payload.stories : [];
    const mergedStoriesById = new Map<string, StoryItem>();
    for (const s of [...ownServerStories, ...(existingAcc?.stories || [])]) {
      mergedStoriesById.set(s.id, s);
    }

    const relMap = new Map<string, FollowRelation>();
    for (const r of [...(existingAcc?.followRelations || []), ...(payload.followRelations || [])]) {
      relMap.set(`${r.fromUserId}:${r.toUserId}`, r);
    }

    const authoritativeNotifications = Array.isArray(payload.notifications)
      ? payload.notifications
          .slice()
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 100)
      : (existingAcc?.notifications || []);

    const nextActiveRoom = cleanCode || existingAcc?.activeRoomCode || Object.keys(existingGroups)[0] || null;
    const mergedSettings = {
      ...base.settings,
      ...(existingAcc?.settings || {}),
      ...(payload.settings || {}),
    };

    const nextSnap: LocalAppSnapshot = {
      ...base,
      ...(existingAcc || {}),
      authToken: payload.token,
      currentUser: payload.profile,
      profiles: sharedProfiles,
      groups: existingGroups,
      messagesByRoom: existingMessagesByRoom,
      activeRoomCode: nextActiveRoom,
      stickers:
        payload.stickers.length > 0
          ? payload.stickers
          : existingAcc?.stickers || [],
      likedPostIds: Array.from(
        new Set([...(payload.likedPostIds || []), ...(existingAcc?.likedPostIds || [])])
      ),
      posts: Array.from(mergedPostsById.values()),
      stories: Array.from(mergedStoriesById.values()),
      followRelations: Array.from(relMap.values()),
      notifications: authoritativeNotifications,
      settings: mergedSettings,
      unreadByRoom: existingAcc?.unreadByRoom || {},
      updatedAt: Date.now(),
    };

    setVaultAccounts((prev) => {
      const cleaned = { ...prev };
      delete cleaned['user-draft'];
      cleaned[payload.profile.id] = nextSnap;
      return cleaned;
    });
    setHasSavedDeviceAccount(true);
    setActiveAccountId(payload.profile.id);
    setViewedProfileId(payload.profile.id);
    setActiveSection(cleanCode ? 'chat' : resolveStartSection(mergedSettings.startView));
    if (cleanCode) setMobileChatScreen('thread');
    setHasEnteredApp(true);

    // Sync directory + follower feed & notifications immediately
    fetch('/api/directory')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { profiles?: UserProfile[] } | null) => {
        if (Array.isArray(data?.profiles)) {
          mergeDirectoryProfiles(data!.profiles);
        }
      })
      .catch(() => {});

    void syncServerFeed(payload.token);
  };

  if (!hasEnteredApp) {
    return (
      <AccessGate
        defaultCode={inviteRoomCode}
        userName={snapshot.currentUser.name}
        userHandle={snapshot.currentUser.handle}
        userAppId={snapshot.currentUser.appId}
        currentUserId={snapshot.currentUser.id}
        profiles={snapshot.profiles}
        hasSavedDeviceAccount={hasSavedDeviceAccount}
        vaultProfiles={vaultProfilesList}
        maxAccounts={MAX_ACCOUNTS_PER_DEVICE}
        isMobileLayout={isMobileLayout}
        onAuthSuccess={handleAuthSuccess}
        onSelectDeviceAccount={handleSelectDeviceAccount}
        onImportBackupJson={handleImportBackupJson}
      />
    );
  }

  const roomMessages = currentGroup ? snapshot.messagesByRoom[currentGroup.roomCode] || [] : [];
  const isCurrentUserAdmin = currentGroup
    ? currentGroup.creatorId === snapshot.currentUser.id ||
      Boolean(currentGroup.adminIds?.includes(snapshot.currentUser.id))
    : false;
  const activeProfile =
    snapshot.profiles[viewedProfileId || snapshot.currentUser.id] || snapshot.currentUser;
  const blockedUserIds = snapshot.settings.blockedUserIds || [];
  const removedContactIds = snapshot.settings.removedContactIds || [];
  const mutedRoomCodes = snapshot.settings.mutedRoomCodes || [];
  const pinnedRoomCodes = snapshot.settings.pinnedRoomCodes || [];
  const contactPrefs = snapshot.settings.contactPrefs || {};
  const unreadByRoom: Record<string, UnreadRoomInfo> = snapshot.unreadByRoom || {};
  const totalUnreadCount = Object.values(unreadByRoom).reduce(
    (sum, item) => sum + item.count,
    0
  );
  const canDeleteRoom = Boolean(currentGroup);

  const blockedUsersList: UserProfile[] = blockedUserIds
    .map((id) => snapshot.profiles[id])
    .filter((p): p is UserProfile => Boolean(p));

  const profileViewPosts =
    activeProfile.id === snapshot.currentUser.id
      ? snapshot.posts
      : viewedProfileCache[activeProfile.id] || [];

  const getRoomSendMeta = (targetRoomCode?: string | null) => {
    if (!targetRoomCode) return undefined;
    const cleanCode = normalizeRoomCode(targetRoomCode) || targetRoomCode;
    const grp = snapshot.groups[cleanCode] || snapshot.groups[targetRoomCode];
    if (!grp) return undefined;
    const targetUserIds = Array.from(
      new Set([
        ...(grp.dmParticipantIds || []),
        ...(grp.memberIds || []),
        ...(grp.adminIds || []),
        ...(grp.creatorId ? [grp.creatorId] : []),
      ])
    ).filter((id) => id && id !== snapshot.currentUser.id);
    return { targetUserIds, roomGroup: grp };
  };

  const handleExitActiveRoom = () => {
    setSnapshot((prev) => (prev ? { ...prev, activeRoomCode: null } : prev));
    setMobileChatScreen('list');
  };

  const openOrCreatePrivateChat = (targetUserId: string) => {
    if (targetUserId === snapshot.currentUser.id) return;
    const targetUser = snapshot.profiles[targetUserId];
    if (!targetUser) return;
    const dmCode = buildDmRoomCode(snapshot.currentUser.id, targetUserId);
    const existing = snapshot.groups[dmCode];
    const dmGroup: GroupConfig = existing
      ? {
          ...existing,
          kind: 'dm',
          dmParticipantIds: Array.from(
            new Set([
              ...(existing.dmParticipantIds || []),
              snapshot.currentUser.id,
              targetUserId,
            ])
          ),
          memberIds: Array.from(
            new Set([
              ...(existing.memberIds || []),
              snapshot.currentUser.id,
              targetUserId,
            ])
          ),
        }
      : {
          roomCode: dmCode,
          kind: 'dm',
          dmParticipantIds: [snapshot.currentUser.id, targetUserId],
          memberIds: [snapshot.currentUser.id, targetUserId],
          name: targetUser.name,
          description: `Conversa privada 1-a-1 com @${targetUser.handle}`,
          avatarUrl: targetUser.avatarUrl,
          creatorId: snapshot.currentUser.id,
          hostPeerId: peerId,
          accentColor: 'emerald',
          wallpaper: 'minimal',
          allowMedia: true,
          allowCalls: true,
          requireApproval: false,
          createdAt: Date.now(),
        };

    const nextRemoved = restoreSavedContact(removedContactIds, targetUserId);
    const nextSettings =
      nextRemoved !== removedContactIds
        ? { ...snapshot.settings, removedContactIds: nextRemoved }
        : snapshot.settings;

    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            activeRoomCode: dmCode,
            settings: nextSettings,
            groups: { ...prev.groups, [dmCode]: dmGroup },
            unreadByRoom: clearRoomUnread(prev.unreadByRoom || {}, dmCode),
            messagesByRoom: {
              ...prev.messagesByRoom,
              [dmCode]: prev.messagesByRoom[dmCode] || [
                {
                  id: `sys-dm-${Date.now()}`,
                  roomCode: dmCode,
                  senderId: 'system',
                  senderName: 'Sistema',
                  senderHandle: 'sistema',
                  senderAvatar: '',
                  text: `PV iniciado · ${prev.currentUser.name} é o anfitrião da conversa.`,
                  timestamp: Date.now(),
                  textStyle: 'normal',
                  bubbleEffect: 'none',
                  screenEffect: 'none',
                  attachments: [],
                  reactions: {},
                  systemEvent: true,
                  deliveredTo: [],
                  readBy: [],
                },
              ],
            },
          }
        : prev
    );
    sendAndPersistChatEvent(
      { kind: 'group:config', config: dmGroup },
      { targetUserIds: [targetUserId], roomGroup: dmGroup }
    );
    if (authTokenRef.current) {
      fetch(`/api/chat/rooms/${encodeURIComponent(dmCode)}/messages`, {
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; group?: GroupConfig | null; messages?: ChatMessage[] } | null) => {
          if (!data?.ok) return;
          setSnapshot((prev) => {
            if (!prev) return prev;
            const nextMsgs = Array.isArray(data.messages)
              ? mergeMessageHistory(prev.messagesByRoom[dmCode] || [], data.messages)
              : prev.messagesByRoom[dmCode] || [];
            return {
              ...prev,
              groups: data.group
                ? {
                    ...prev.groups,
                    [dmCode]: mergeGroupConfigForUser(
                      prev.groups[dmCode],
                      { ...data.group, roomCode: dmCode },
                      prev.currentUser.id,
                      prev.profiles
                    ),
                  }
                : prev.groups,
              messagesByRoom: {
                ...prev.messagesByRoom,
                [dmCode]: nextMsgs,
              },
            };
          });
        })
        .catch(() => {});
    }
    if (nextRemoved !== removedContactIds) {
      void syncAccountToServer({ settings: nextSettings });
    }
    setShowRoomSwitcher(false);
    setMobileChatScreen('thread');
    setActiveSection('chat');
  };

  const handleSendMessage = (payload: {
    text: string;
    textStyle: TextStyleType;
    bubbleEffect: BubbleEffect;
    screenEffect: ScreenEffect;
    attachments: ChatAttachment[];
    replyTo?: ChatMessage['replyTo'];
    poll?: ChatMessage['poll'];
    checklist?: ChatChecklistPayload;
    sharedContact?: ChatSharedContactPayload;
    location?: ChatLocationPayload;
    highlightCard?: ChatMessage['highlightCard'];
    countdown?: ChatMessage['countdown'];
    game?: ChatGamePayload;
    luckyDraw?: ChatLuckyDrawPayload;
    codeBlock?: ChatMessage['codeBlock'];
    eventCard?: ChatMessage['eventCard'];
    moodCheck?: ChatMessage['moodCheck'];
    note?: ChatMessage['note'];
    reminder?: ChatMessage['reminder'];
    onceView?: boolean;
    selfDestructSec?: number;
  }) => {
    if (!currentGroup) return;
    const now = Date.now();
    const selfDestructSec =
      payload.selfDestructSec && payload.selfDestructSec > 0
        ? payload.selfDestructSec
        : undefined;

    const preparedAttachments: ChatAttachment[] = payload.attachments.map((att) => {
      if (att.codePacket && !att.codeTransferId) {
        return {
          ...att,
          codeTransferId: `tr-${now}-${Math.random().toString(36).slice(2, 8)}`,
          transferProgress: 100,
        };
      }
      return att;
    });

    const msg: ChatMessage = {
      id: `msg-${now}-${Math.random().toString(36).slice(2, 6)}`,
      roomCode: currentGroup.roomCode,
      senderId: snapshot.currentUser.id,
      senderName: snapshot.currentUser.name,
      senderHandle: snapshot.currentUser.handle,
      senderAvatar: snapshot.currentUser.avatarUrl,
      senderColor: snapshot.currentUser.accentColor || '#18181b',
      text: payload.text,
      timestamp: now,
      selfDestructSec,
      expiresAt: selfDestructSec ? now + selfDestructSec * 1000 : undefined,
      onceView: payload.onceView,
      openedBy: payload.onceView ? [] : undefined,
      location: payload.location,
      highlightCard: payload.highlightCard,
      countdown: payload.countdown,
      game: payload.game,
      luckyDraw: payload.luckyDraw,
      codeBlock: payload.codeBlock,
      eventCard: payload.eventCard,
      moodCheck: payload.moodCheck,
      note: payload.note,
      reminder: payload.reminder,
      textStyle: payload.textStyle,
      bubbleEffect: payload.bubbleEffect,
      screenEffect: payload.screenEffect,
      attachments: preparedAttachments,
      replyTo: payload.replyTo,
      poll: payload.poll,
      checklist: payload.checklist,
      sharedContact: payload.sharedContact,
      reactions: {},
      deliveredTo: [snapshot.currentUser.id],
      readBy: uiSettings.readReceipts ? [snapshot.currentUser.id] : [],
    };

    if (snapshot.settings.soundEnabled && !snapshot.settings.dndMode) {
      playUiChime('send');
    }

    // Optimistic local render keeps full quality dataUrl + codePacket instantly
    applyMeshEvent({ kind: 'chat:message', message: msg });

    const roomMeta = getRoomSendMeta(currentGroup.roomCode);
    const hasCodePackets = preparedAttachments.some((a) => Boolean(a.codePacket));
    const hasUnencodedBinary = preparedAttachments.some(
      (a) => !a.codePacket && Boolean(a.dataUrl) && a.dataUrl.length > 64_000
    );

    const transmitPrepared = (finalAttachments: ChatAttachment[]) => {
      const wireAttachments: ChatAttachment[] = finalAttachments.map((att) => {
        if (att.codePacket && att.codeTransferId) {
          // Send lightweight metadata first so chat delivers in ~2ms; full data travels as PAPPO-CODE-V1 chunks
          return {
            ...att,
            dataUrl: '',
            codePacket: undefined,
            transferProgress: 0,
          };
        }
        return att;
      });

      const wireMsg: ChatMessage = {
        ...msg,
        attachments: wireAttachments,
      };
      sendAndPersistChatEvent({ kind: 'chat:message', message: wireMsg }, roomMeta);

      for (const att of finalAttachments) {
        if (att.codePacket && att.codeTransferId) {
          const transferId = att.codeTransferId;
          const attachmentId = att.id;
          void meshRef.current?.sendFileCodeChunks({
            roomCode: currentGroup.roomCode,
            messageId: msg.id,
            attachmentId,
            transferId,
            code: att.codePacket,
            targetUserIds: roomMeta?.targetUserIds,
          });
        }
      }
    };

    if (hasUnencodedBinary) {
      void (async () => {
        const enriched = await Promise.all(
          preparedAttachments.map(async (att) => {
            if (!att.codePacket && att.dataUrl && att.dataUrl.startsWith('data:')) {
              try {
                const { code, summary } = await dataUrlToCodePacket(
                  att.dataUrl,
                  att.name,
                  att.mimeType
                );
                return {
                  ...att,
                  codeTransferId: `tr-${now}-${Math.random().toString(36).slice(2, 8)}`,
                  codeCodec: summary.codec,
                  codeChecksum: summary.checksum,
                  codeLength: summary.encodedLength,
                  codeRatio: summary.compressionRatio,
                  codePacket: code,
                  transferProgress: 100,
                };
              } catch {
                return att;
              }
            }
            return att;
          })
        );
        transmitPrepared(enriched);
      })();
    } else if (hasCodePackets) {
      transmitPrepared(preparedAttachments);
    } else {
      sendAndPersistChatEvent({ kind: 'chat:message', message: msg }, roomMeta);
    }
  };

  const handleChatGameAction = (
    messageId: string,
    action: {
      action: 'move' | 'join-team' | 'rematch';
      cellIndex?: number;
      column?: number;
      rpsPick?: 'rock' | 'paper' | 'scissors';
      side?: ChatGameSide;
    }
  ) => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:game-move',
      roomCode: currentGroup.roomCode,
      messageId,
      action: action.action,
      userId: snapshot.currentUser.id,
      userName: snapshot.currentUser.name,
      cellIndex: action.cellIndex,
      column: action.column,
      rpsPick: action.rpsPick,
      side: action.side,
      now: Date.now(),
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleToggleChecklistItem = (messageId: string, itemId: string) => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:checklist-toggle',
      roomCode: currentGroup.roomCode,
      messageId,
      itemId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleEventRsvp = (messageId: string, status: 'going' | 'maybe' | 'declined') => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:event-rsvp',
      roomCode: currentGroup.roomCode,
      messageId,
      userId: snapshot.currentUser.id,
      status,
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleMoodVote = (messageId: string, optionId: string) => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:mood-vote',
      roomCode: currentGroup.roomCode,
      messageId,
      optionId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleUpdateGroup = (updated: GroupConfig) => {
    const prevGroup = snapshot.groups[updated.roomCode];
    const stamped: GroupConfig = { ...updated, updatedAt: Date.now() };
    const prevWpJson = JSON.stringify(prevGroup?.customWallpaper || null);
    const nextWpJson = JSON.stringify(stamped.customWallpaper || null);
    if (prevWpJson !== nextWpJson && stamped.kind === 'group') {
      setPappoWallpapers((prev) => {
        if (!prev[stamped.roomCode]) return prev;
        const copy = { ...prev };
        delete copy[stamped.roomCode];
        return copy;
      });
    }
    const ev: MeshEventPayload = { kind: 'group:config', config: stamped };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, {
      ...(getRoomSendMeta(stamped.roomCode) || {}),
      roomGroup: stamped,
      targetUserIds: Array.from(
        new Set([
          ...(prevGroup?.memberIds || []),
          ...(stamped.memberIds || []),
          ...(stamped.removedMemberIds || []),
        ])
      ).filter(Boolean),
    });

    if (prevGroup && stamped.kind === 'group') {
      const summaries = describeGroupChanges(prevGroup, stamped, snapshot.currentUser.name);
      if (summaries.length > 0) {
        const sysMsg: ChatMessage = {
          id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          roomCode: stamped.roomCode,
          senderId: snapshot.currentUser.id,
          senderName: snapshot.currentUser.name,
          senderHandle: snapshot.currentUser.handle,
          senderAvatar: snapshot.currentUser.avatarUrl,
          text: summaries.slice(0, 3).join(' · '),
          textStyle: 'normal',
          bubbleEffect: 'none',
          screenEffect: 'none',
          timestamp: Date.now(),
          attachments: [],
          reactions: {},
          systemEvent: true,
          deliveredTo: [snapshot.currentUser.id],
          readBy: [snapshot.currentUser.id],
        };
        const msgEv: MeshEventPayload = { kind: 'chat:message', message: sysMsg };
        applyMeshEvent(msgEv);
        sendAndPersistChatEvent(msgEv, {
          ...(getRoomSendMeta(stamped.roomCode) || {}),
          roomGroup: stamped,
        });
      }
    }
  };

  const handleMarkOnceOpened = (roomCode: string, messageId: string) => {
    const ev: MeshEventPayload = {
      kind: 'chat:once-opened',
      roomCode,
      messageId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(roomCode));
  };

  const handleToggleStarMessage = (messageId: string) => {
    if (!currentGroup) return;
    const code = currentGroup.roomCode;
    setSnapshot((prev) => {
      if (!prev) return prev;
      const list = prev.messagesByRoom[code] || [];
      return {
        ...prev,
        messagesByRoom: {
          ...prev.messagesByRoom,
          [code]: list.map((m) => {
            if (m.id !== messageId) return m;
            const current = m.starredBy || [];
            const has = current.includes(prev.currentUser.id);
            return {
              ...m,
              starredBy: has
                ? current.filter((id) => id !== prev.currentUser.id)
                : [...current, prev.currentUser.id],
            };
          }),
        },
      };
    });
  };

  const handleForwardMessage = (targetRoomCode: string, origMsg: ChatMessage) => {
    const now = Date.now();
    const forwarded: ChatMessage = {
      id: `msg-fwd-${now}-${Math.random().toString(36).slice(2, 6)}`,
      roomCode: targetRoomCode,
      senderId: snapshot.currentUser.id,
      senderName: snapshot.currentUser.name,
      senderHandle: snapshot.currentUser.handle,
      senderAvatar: snapshot.currentUser.avatarUrl,
      senderColor: snapshot.currentUser.accentColor || '#18181b',
      text: origMsg.text,
      timestamp: now,
      forwardedFrom: origMsg.senderName,
      location: origMsg.location,
      highlightCard: origMsg.highlightCard,
      countdown: origMsg.countdown,
      luckyDraw: origMsg.luckyDraw,
      codeBlock: origMsg.codeBlock,
      note: origMsg.note,
      reminder: origMsg.reminder,
      poll: origMsg.poll,
      checklist: origMsg.checklist,
      eventCard: origMsg.eventCard,
      moodCheck: origMsg.moodCheck,
      textStyle: origMsg.textStyle,
      bubbleEffect: 'none',
      screenEffect: 'none',
      attachments: origMsg.attachments,
      reactions: {},
      deliveredTo: [snapshot.currentUser.id],
      readBy: uiSettings.readReceipts ? [snapshot.currentUser.id] : [],
    };
    applyMeshEvent({ kind: 'chat:message', message: forwarded });
    sendAndPersistChatEvent(
      { kind: 'chat:message', message: forwarded },
      getRoomSendMeta(targetRoomCode)
    );
  };

  const handleUpdateCodeBlock = (
    messageId: string,
    newCode: string,
    language: string,
    title?: string
  ) => {
    if (!currentGroup) return;
    const code = currentGroup.roomCode;
    const ev: MeshEventPayload = {
      kind: 'chat:code-update',
      roomCode: code,
      messageId,
      newCode,
      language,
      title,
      editedAt: Date.now(),
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(code));
    notifyPappo('Código atualizado para todos.');
  };

  const handleTogglePinnedRoom = (roomCode: string) => {
    const list = snapshot.settings.pinnedRoomCodes || [];
    const exists = list.includes(roomCode);
    const nextPinned = exists ? list.filter((c) => c !== roomCode) : [...list, roomCode];
    const nextSettings = { ...snapshot.settings, pinnedRoomCodes: nextPinned };
    setSnapshot((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    void syncAccountToServer({ settings: nextSettings });
  };

  const handleEditMessage = (messageId: string, newText: string) => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:edit',
      roomCode: currentGroup.roomCode,
      messageId,
      newText,
      editedAt: Date.now(),
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!currentGroup) return;
    const ev: MeshEventPayload = {
      kind: 'chat:delete',
      roomCode: currentGroup.roomCode,
      messageId,
    };
    applyMeshEvent(ev);
    sendAndPersistChatEvent(ev, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleClearConversation = (roomCode: string) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messagesByRoom: {
          ...prev.messagesByRoom,
          [roomCode]: [
            {
              id: `sys-clear-${Date.now()}`,
              roomCode,
              senderId: 'system',
              senderName: 'Sistema',
              senderHandle: 'sistema',
              senderAvatar: '',
              text: 'Histórico da conversa limpo neste dispositivo.',
              timestamp: Date.now(),
              textStyle: 'normal',
              bubbleEffect: 'none',
              screenEffect: 'none',
              attachments: [],
              reactions: {},
              systemEvent: true,
              deliveredTo: [],
              readBy: [],
            },
          ],
        },
      };
    });
  };

  const handleDeleteConversation = (roomCode: string) => {
    meshRef.current?.notifyLeaveGroup(roomCode);
    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextState = leaveOrDeleteGroupFromState(
        prev.groups,
        prev.messagesByRoom,
        prev.unreadByRoom || {},
        prev.activeRoomCode,
        roomCode
      );
      return {
        ...prev,
        ...nextState,
      };
    });
    if (currentGroup?.roomCode === roomCode) {
      setShowGroupAdmin(false);
    }
    setConfirmRemoveGroupCode(null);
  };

  const handleLeaveGroup = (roomCode: string) => {
    handleDeleteConversation(roomCode);
  };

  const handleRemoveContact = (targetUserId: string) => {
    if (!targetUserId || targetUserId === snapshot.currentUser.id) return;
    const dmCode = buildDmRoomCode(snapshot.currentUser.id, targetUserId);
    const nextRemoved = removeSavedContact(
      snapshot.settings.removedContactIds,
      targetUserId,
      snapshot.currentUser.id
    );
    const nextSettings = {
      ...snapshot.settings,
      removedContactIds: nextRemoved,
    };

    setSnapshot((prev) => {
      if (!prev) return prev;
      const nextState = leaveOrDeleteGroupFromState(
        prev.groups,
        prev.messagesByRoom,
        prev.unreadByRoom || {},
        prev.activeRoomCode,
        dmCode
      );
      return {
        ...prev,
        ...nextState,
        settings: nextSettings,
      };
    });
    setConfirmRemoveContactId(null);
    void syncAccountToServer({ settings: nextSettings });
  };

  const handleToggleMuteRoom = (roomCode: string) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      const list = prev.settings.mutedRoomCodes || [];
      const exists = list.includes(roomCode);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          mutedRoomCodes: exists ? list.filter((c) => c !== roomCode) : [...list, roomCode],
        },
      };
    });
  };

  const handleToggleBlockUser = (targetUserId: string) => {
    if (targetUserId === snapshot.currentUser.id) return;
    setSnapshot((prev) => {
      if (!prev) return prev;
      const list = prev.settings.blockedUserIds || [];
      const exists = list.includes(targetUserId);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          blockedUserIds: exists
            ? list.filter((id) => id !== targetUserId)
            : [...list, targetUserId],
        },
      };
    });
  };

  const handleUpdateContactPref = (targetUserId: string, pref: ContactPreference) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          contactPrefs: {
            ...(prev.settings.contactPrefs || {}),
            [targetUserId]: pref,
          },
        },
      };
    });
  };

  const handleUpdateAvatar = (croppedDataUrl: string) => {
    const updatedProfile: UserProfile = {
      ...snapshot.currentUser,
      avatarUrl: croppedDataUrl,
    };
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            currentUser: updatedProfile,
            profiles: { ...prev.profiles, [updatedProfile.id]: updatedProfile },
            groups: applyProfileUpdateToGroups(prev.groups, updatedProfile, prev.currentUser.id),
          }
        : prev
    );
    meshRef.current?.updateUserProfile(updatedProfile, authTokenRef.current);
    meshRef.current?.sendMeshEvent({ kind: 'profile:update', profile: updatedProfile });
    void syncAccountToServer({ profile: updatedProfile });
  };

  const handleCreateSticker = (sticker: StickerItem) => {
    let computedStickers: StickerItem[] = [];
    setSnapshot((prev) => {
      if (!prev) return prev;
      computedStickers = mergeUniqueStickers(prev.stickers, sticker);
      return { ...prev, stickers: computedStickers };
    });
    if (computedStickers.length > 0) {
      void syncAccountToServer({ stickers: computedStickers });
    } else {
      const nextStickers = mergeUniqueStickers(snapshot.stickers, sticker);
      void syncAccountToServer({ stickers: nextStickers });
    }
  };

  const handleDeleteSticker = (stickerId: string) => {
    const nextStickers = (snapshot.stickers || []).filter((s) => s.id !== stickerId);
    setSnapshot((prev) => (prev ? { ...prev, stickers: nextStickers } : prev));
    void syncAccountToServer({ stickers: nextStickers });
  };

  const handleToggleLikePost = (postId: string) => {
    const ev: MeshEventPayload = {
      kind: 'social:post-like',
      postId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    if (!authTokenRef.current) {
      meshRef.current?.sendMeshEvent(ev);
      return;
    }
    fetch(`/api/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authTokenRef.current}`,
      },
      body: JSON.stringify({ userId: snapshot.currentUser.id }),
    }).catch(() => {});
  };

  const handleEditPost = (postId: string, patch: Partial<SocialPost>) => {
    const target = snapshot.posts.find((p) => p.id === postId);
    if (!target || !canEditPost(target, snapshot.currentUser.id)) return;
    const ev: MeshEventPayload = {
      kind: 'social:post-edit',
      postId,
      patch: patch as Record<string, unknown>,
      editedAt: Date.now(),
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    fetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
      },
      body: JSON.stringify({ authorId: snapshot.currentUser.id, patch }),
    }).catch(() => {});
  };

  const handleDeletePost = (postId: string) => {
    const target = snapshot.posts.find((p) => p.id === postId);
    if (!target || target.authorId !== snapshot.currentUser.id) return;
    const ev: MeshEventPayload = { kind: 'social:post-delete', postId };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    fetch(
      `/api/posts/${encodeURIComponent(postId)}?authorId=${encodeURIComponent(
        snapshot.currentUser.id
      )}`,
      {
        method: 'DELETE',
        headers: authTokenRef.current
          ? { Authorization: `Bearer ${authTokenRef.current}` }
          : undefined,
      }
    ).catch(() => {});
  };

  const handleDeleteStory = (storyId: string) => {
    const target = snapshot.stories.find((s) => s.id === storyId);
    if (!target || !canDeleteStory(target, snapshot.currentUser.id)) return;
    const ev: MeshEventPayload = { kind: 'social:story-delete', storyId };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    fetch(
      `/api/stories/${encodeURIComponent(storyId)}?authorId=${encodeURIComponent(
        snapshot.currentUser.id
      )}`,
      {
        method: 'DELETE',
        headers: authTokenRef.current
          ? { Authorization: `Bearer ${authTokenRef.current}` }
          : undefined,
      }
    ).catch(() => {});
  };

  const handleToggleReaction = (messageId: string, emoji: TapbackEmoji) => {
    if (!currentGroup) return;
    const event: MeshEventPayload = {
      kind: 'chat:reaction',
      roomCode: currentGroup.roomCode,
      messageId,
      emoji,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(event);
    sendAndPersistChatEvent(event, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleTogglePin = (messageId: string) => {
    if (!currentGroup) return;
    const target = roomMessages.find((m) => m.id === messageId);
    const event: MeshEventPayload = {
      kind: 'chat:pin',
      roomCode: currentGroup.roomCode,
      messageId,
      pinned: !target?.pinned,
    };
    applyMeshEvent(event);
    sendAndPersistChatEvent(event, getRoomSendMeta(currentGroup.roomCode));
  };

  const handleVotePoll = (messageId: string, optionId: string) => {
    if (!currentGroup) return;
    const event: MeshEventPayload = {
      kind: 'chat:poll-vote',
      roomCode: currentGroup.roomCode,
      messageId,
      optionId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(event);
    sendAndPersistChatEvent(event, getRoomSendMeta(currentGroup.roomCode));
  };

  const emitCallLog = (
    roomCode: string,
    mode: 'audio' | 'video',
    status: 'started' | 'ended' | 'missed' | 'rejected',
    durationSec?: number
  ) => {
    if (!roomCode) return;
    const now = Date.now();
    const label = mode === 'video' ? 'Chamada de vídeo' : 'Chamada de áudio';
    const text =
      status === 'rejected'
        ? `${label} recusada`
        : status === 'missed'
        ? `${label} não atendida`
        : label;
    const callMsg: ChatMessage = {
      id: `msg-call-${now}-${Math.random().toString(36).slice(2, 6)}`,
      roomCode,
      senderId: snapshot.currentUser.id,
      senderName: snapshot.currentUser.name,
      senderHandle: snapshot.currentUser.handle,
      senderAvatar: snapshot.currentUser.avatarUrl,
      senderColor: snapshot.currentUser.accentColor || '#18181b',
      text,
      timestamp: now,
      textStyle: 'normal',
      bubbleEffect: 'none',
      screenEffect: 'none',
      attachments: [],
      reactions: {},
      deliveredTo: [snapshot.currentUser.id],
      readBy: snapshot.settings.showReadReceipts ? [snapshot.currentUser.id] : [],
      callLog: { mode, status, durationSec },
    };
    applyMeshEvent({ kind: 'chat:message', message: callMsg });
    sendAndPersistChatEvent(
      { kind: 'chat:message', message: callMsg },
      getRoomSendMeta(roomCode)
    );
  };

  const startCallInTargetGroup = (targetGroup: GroupConfig, mode: 'audio' | 'video') => {
    const callId = `call-${Date.now()}`;
    const targetUserIds = resolveCallTargetUserIds(
      targetGroup,
      peers.map((p) => p.userId),
      [],
      snapshot.currentUser.id
    );
    const dmPartnerId =
      targetGroup.kind === 'dm'
        ? targetGroup.dmParticipantIds?.find((id) => id !== snapshot.currentUser.id)
        : undefined;
    const callTitle =
      (dmPartnerId && (contactPrefs[dmPartnerId]?.alias || snapshot.profiles[dmPartnerId]?.name)) ||
      targetGroup.name;

    callReactionTimersRef.current.forEach((t) => window.clearTimeout(t));
    callReactionTimersRef.current = [];
    setCallMinimized(false);
    setRemoteCallStates({});
    setCallReactions([]);
    setCallChatMessages([]);
    setActiveCall({
      callId,
      roomCode: targetGroup.roomCode,
      groupName: callTitle,
      mode,
      initiatorId: snapshot.currentUser.id,
      startedAt: Date.now(),
      participants: [snapshot.currentUser.id],
      peerIds: [],
      status: 'ringing',
    });
    meshRef.current?.sendCallInvite(callId, mode, {
      roomCode: targetGroup.roomCode,
      groupName: callTitle,
      targetUserIds,
    });
  };

  const handleStartCall = (mode: 'audio' | 'video') => {
    if (!currentGroup) return;
    startCallInTargetGroup(currentGroup, mode);
  };

  const handleStartCallInRoom = (roomCode: string, mode: 'audio' | 'video') => {
    const targetGroup = snapshot.groups[roomCode];
    if (!targetGroup) return;
    startCallInTargetGroup(targetGroup, mode);
  };

  const handleStartCallWithUser = (targetUserId: string, mode: 'audio' | 'video') => {
    if (targetUserId === snapshot.currentUser.id) return;
    const targetUser = snapshot.profiles[targetUserId];
    if (!targetUser) return;
    const dmCode = buildDmRoomCode(snapshot.currentUser.id, targetUserId);
    const existing = snapshot.groups[dmCode];
    const dmGroup: GroupConfig = existing
      ? {
          ...existing,
          kind: 'dm',
          dmParticipantIds: Array.from(
            new Set([...(existing.dmParticipantIds || []), snapshot.currentUser.id, targetUserId])
          ),
          memberIds: Array.from(
            new Set([...(existing.memberIds || []), snapshot.currentUser.id, targetUserId])
          ),
        }
      : {
          roomCode: dmCode,
          kind: 'dm',
          dmParticipantIds: [snapshot.currentUser.id, targetUserId],
          memberIds: [snapshot.currentUser.id, targetUserId],
          name: targetUser.name,
          description: `Conversa privada 1-a-1 com @${targetUser.handle}`,
          avatarUrl: targetUser.avatarUrl,
          creatorId: snapshot.currentUser.id,
          hostPeerId: peerId,
          accentColor: 'emerald',
          wallpaper: 'minimal',
          allowMedia: true,
          allowCalls: true,
          requireApproval: false,
          createdAt: Date.now(),
        };

    if (!existing) {
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              groups: { ...prev.groups, [dmCode]: dmGroup },
              messagesByRoom: {
                ...prev.messagesByRoom,
                [dmCode]: prev.messagesByRoom[dmCode] || [],
              },
            }
          : prev
      );
      sendAndPersistChatEvent(
        { kind: 'group:config', config: dmGroup },
        { targetUserIds: [targetUserId], roomGroup: dmGroup }
      );
    }

    startCallInTargetGroup(dmGroup, mode);
  };

  const handleSharePostToChat = (post: SocialPost) => {
    if (!currentGroup) {
      setSwitcherTab('create');
      setShowRoomSwitcher(true);
      return;
    }
    const author = snapshot.profiles[post.authorId];
    const msg: ChatMessage = {
      id: `msg-post-${Date.now()}`,
      roomCode: currentGroup.roomCode,
      senderId: snapshot.currentUser.id,
      senderName: snapshot.currentUser.name,
      senderHandle: snapshot.currentUser.handle,
      senderAvatar: snapshot.currentUser.avatarUrl,
      senderColor: snapshot.currentUser.accentColor || '#3b82f6',
      text: `Compartilhou uma publicação de @${author?.handle ?? 'usuario'}`,
      timestamp: Date.now(),
      textStyle: 'normal',
      bubbleEffect: 'gentle',
      screenEffect: 'none',
      attachments: [],
      reactions: {},
      sharedPost: {
        postId: post.id,
        authorName: author?.name ?? 'Membro',
        authorHandle: author?.handle ?? 'usuario',
        caption: post.caption,
        imageUrl: post.mediaUrl,
        textCardBg: post.textCardBg,
      },
      deliveredTo: [snapshot.currentUser.id],
      readBy: [snapshot.currentUser.id],
    };
    applyMeshEvent({ kind: 'chat:message', message: msg });
    sendAndPersistChatEvent(
      { kind: 'chat:message', message: msg },
      getRoomSendMeta(currentGroup.roomCode)
    );
    setMobileChatScreen('thread');
    setActiveSection('chat');
  };

  const handleToggleRepost = (postId: string) => {
    const ev: MeshEventPayload = {
      kind: 'social:repost',
      postId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    if (!authTokenRef.current) {
      meshRef.current?.sendMeshEvent(ev);
      return;
    }
    fetch(`/api/posts/${encodeURIComponent(postId)}/repost`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authTokenRef.current}`,
      },
      body: JSON.stringify({ userId: snapshot.currentUser.id }),
    }).catch(() => {});
  };

  const handleToggleSavePost = (postId: string) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        posts: prev.posts.map((p) => {
          if (p.id !== postId) return p;
          const saved = p.savedBy.includes(prev.currentUser.id);
          return {
            ...p,
            savedBy: saved
              ? p.savedBy.filter((id) => id !== prev.currentUser.id)
              : [...p.savedBy, prev.currentUser.id],
          };
        }),
      };
    });
    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
      }).catch(() => {});
    }
  };

  const handleAddComment = (
    postId: string,
    text: string,
    options?: {
      gifUrl?: string;
      stickerUrl?: string;
      stickerName?: string;
      stickerLabel?: string;
      replyToCommentId?: string;
      replyToAuthorId?: string;
      replyToAuthorName?: string;
    }
  ) => {
    const clean = text.trim();
    if (!clean && !options?.stickerUrl) return;
    const targetPost =
      snapshot.posts.find((p) => p.id === postId) ||
      Object.values(viewedProfileCache)
        .flat()
        .find((p) => p.id === postId);
    if (targetPost?.commentsDisabled) return;

    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/comment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify({
          text: clean,
          replyToCommentId: options?.replyToCommentId,
          replyToAuthorId: options?.replyToAuthorId,
          replyToAuthorName: options?.replyToAuthorName,
          stickerUrl: options?.stickerUrl,
          stickerName: options?.stickerName,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; comment?: SocialPost['comments'][number] } | null) => {
          if (data?.ok && data.comment) {
            const ev: MeshEventPayload = {
              kind: 'social:post-comment',
              postId,
              comment: data.comment,
            };
            applyMeshEvent(ev);
            meshRef.current?.sendMeshEvent(ev);
          }
        })
        .catch(() => {});
      return;
    }
    const comment: SocialPost['comments'][number] = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: snapshot.currentUser.id,
      authorName: snapshot.currentUser.name,
      authorHandle: snapshot.currentUser.handle,
      authorAvatar: snapshot.currentUser.avatarUrl,
      text: clean,
      timestamp: Date.now(),
      likedBy: [],
      replyToCommentId: options?.replyToCommentId,
      replyToAuthorId: options?.replyToAuthorId,
      replyToAuthorName: options?.replyToAuthorName,
      stickerUrl: options?.stickerUrl,
      stickerName: options?.stickerName,
    };
    const ev: MeshEventPayload = { kind: 'social:post-comment', postId, comment };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
  };

  const handleToggleCommentLike = (postId: string, commentId: string) => {
    const ev: MeshEventPayload = {
      kind: 'social:comment-like',
      postId,
      commentId,
      userId: snapshot.currentUser.id,
    };
    applyMeshEvent(ev);
    if (!authTokenRef.current) {
      meshRef.current?.sendMeshEvent(ev);
      return;
    }
    fetch(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authTokenRef.current}` },
    }).catch(() => {});
  };

  const handleDeleteComment = (postId: string, commentId: string) => {
    const ev: MeshEventPayload = {
      kind: 'social:comment-delete',
      postId,
      commentId,
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      }).catch(() => {});
    }
  };

  const handleTogglePinComment = (postId: string, commentId: string) => {
    const targetPost =
      snapshot.posts.find((p) => p.id === postId) ||
      Object.values(viewedProfileCache)
        .flat()
        .find((p) => p.id === postId);
    if (!targetPost || targetPost.authorId !== snapshot.currentUser.id) return;
    const result = togglePinCommentId(targetPost.pinnedCommentIds, commentId);
    if (result.limitReached) return;
    const ev: MeshEventPayload = {
      kind: 'social:comment-pin',
      postId,
      pinnedCommentIds: result.pinnedIds,
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/pin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      }).catch(() => {});
    }
  };

  const handleToggleCommentsDisabled = (postId: string, disabled: boolean) => {
    const targetPost =
      snapshot.posts.find((p) => p.id === postId) ||
      Object.values(viewedProfileCache)
        .flat()
        .find((p) => p.id === postId);
    if (!targetPost || targetPost.authorId !== snapshot.currentUser.id) return;
    const ev: MeshEventPayload = {
      kind: 'social:post-settings',
      postId,
      commentsDisabled: disabled,
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/comments-settings`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify({ commentsDisabled: disabled }),
      }).catch(() => {});
    }
  };

  const handleVotePostPoll = (postId: string, optionId: string) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        posts: prev.posts.map((p) => {
          if (p.id !== postId || !p.poll) return p;
          const allowMultiple = p.poll.allowMultiple;
          return {
            ...p,
            poll: {
              ...p.poll,
              options: p.poll.options.map((opt) => {
                const voted = opt.voterIds.includes(prev.currentUser.id);
                if (opt.id === optionId) {
                  return {
                    ...opt,
                    voterIds: voted
                      ? opt.voterIds.filter((v) => v !== prev.currentUser.id)
                      : [...opt.voterIds, prev.currentUser.id],
                  };
                }
                return allowMultiple
                  ? opt
                  : { ...opt, voterIds: opt.voterIds.filter((v) => v !== prev.currentUser.id) };
              }),
            },
          };
        }),
      };
    });
    if (authTokenRef.current) {
      fetch(`/api/posts/${encodeURIComponent(postId)}/poll-vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify({ optionId }),
      }).catch(() => {});
    }
  };

  const handlePublishPost = (post: SocialPost) => {
    const cleanPost: SocialPost = {
      ...post,
      repostedBy: post.repostedBy || [],
      likedBy: post.likedBy || [],
      savedBy: post.savedBy || [],
      comments: post.comments || [],
    };
    applyMeshEvent({ kind: 'social:post', post: cleanPost });
    meshRef.current?.sendMeshEvent({ kind: 'social:post', post: cleanPost });
    fetch('/api/posts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
      },
      body: JSON.stringify({ post: cleanPost }),
    }).catch(() => {});
  };

  const handlePublishStory = (story: StoryItem) => {
    applyMeshEvent({ kind: 'social:story', story });
    meshRef.current?.sendMeshEvent({ kind: 'social:story', story });
    fetch('/api/stories', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
      },
      body: JSON.stringify({ story }),
    }).catch(() => {});
  };

  const handleFollowRequest = (targetUserId: string) => {
    const target = snapshot.profiles[targetUserId];
    const existingIdx = snapshot.followRelations.findIndex(
      (r) => r.fromUserId === snapshot.currentUser.id && r.toUserId === targetUserId
    );
    if (authTokenRef.current) {
      fetch('/api/follows', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify({ toUserId: targetUserId, action: existingIdx >= 0 ? 'unfollow' : 'follow' }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { ok?: boolean; relation?: FollowRelation; status?: string } | null) => {
          if (!data?.ok) return;
          if (data.status === 'none') {
            applyMeshEvent({
              kind: 'social:follow-respond',
              fromUserId: snapshot.currentUser.id,
              toUserId: targetUserId,
              status: 'rejected',
            });
            void syncServerFeed();
            return;
          }
          if (data.relation) {
            setSnapshot((prev) => {
              if (!prev) return prev;
              const filtered = prev.followRelations.filter(
                (r) => !(r.fromUserId === snapshot.currentUser.id && r.toUserId === targetUserId)
              );
              return { ...prev, followRelations: [...filtered, data.relation!] };
            });
            void syncServerFeed();
          }
        })
        .catch(() => {});
      return;
    }

    if (!target) return;
    const offlineResult = toggleOrCancelFollowRelation(
      snapshot.followRelations,
      snapshot.currentUser.id,
      target
    );
    if (offlineResult.nextStatus === 'none') {
      const cancelEv: MeshEventPayload = {
        kind: 'social:follow-respond',
        fromUserId: snapshot.currentUser.id,
        toUserId: targetUserId,
        status: 'rejected',
      };
      applyMeshEvent(cancelEv);
      meshRef.current?.sendMeshEvent(cancelEv);
      return;
    }

    const rel = offlineResult.relations.find(
      (r) => r.fromUserId === snapshot.currentUser.id && r.toUserId === targetUserId
    );
    if (!rel) return;
    const ev: MeshEventPayload = { kind: 'social:follow-request', relation: rel };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
  };

  const handleRespondFollow = (fromUserId: string, status: 'accepted' | 'rejected') => {
    const ev: MeshEventPayload = {
      kind: 'social:follow-respond',
      fromUserId,
      toUserId: snapshot.currentUser.id,
      status,
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    if (authTokenRef.current) {
      fetch('/api/follows/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authTokenRef.current}`,
        },
        body: JSON.stringify({ fromUserId, status }),
      }).catch(() => {});
    }
  };

  const handleRemoveFollower = (followerUserId: string) => {
    if (!followerUserId || followerUserId === snapshot.currentUser.id) return;
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            followRelations: removeFollowerRelation(
              prev.followRelations,
              prev.currentUser.id,
              followerUserId
            ),
          }
        : prev
    );
    const ev: MeshEventPayload = {
      kind: 'social:follow-respond',
      fromUserId: followerUserId,
      toUserId: snapshot.currentUser.id,
      status: 'rejected',
    };
    meshRef.current?.sendMeshEvent(ev);
    if (authTokenRef.current) {
      fetch(`/api/follows/follower/${encodeURIComponent(followerUserId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      }).catch(() => {});
    }
  };

  const handleMarkAllNotificationsRead = () => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        notifications: (prev.notifications || []).map((n) => ({ ...n, read: true })),
      };
    });
    if (authTokenRef.current) {
      fetch('/api/notifications/read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      }).catch(() => {});
    }
  };

  const handleClearNotifications = () => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        notifications: [],
      };
    });
    if (authTokenRef.current) {
      fetch('/api/notifications', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authTokenRef.current}` },
      }).catch(() => {});
    }
  };

  const handleUpdateProfile = (updatedProfile: UserProfile) => {
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            currentUser: updatedProfile,
            profiles: { ...prev.profiles, [updatedProfile.id]: updatedProfile },
            groups: applyProfileUpdateToGroups(prev.groups, updatedProfile, prev.currentUser.id),
          }
        : prev
    );
    meshRef.current?.updateUserProfile(updatedProfile, authTokenRef.current);
    meshRef.current?.sendMeshEvent({ kind: 'profile:update', profile: updatedProfile });
    void syncAccountToServer({ profile: updatedProfile });
  };

  const handleToggleNotifyUser = (targetUserId: string) => {
    if (!targetUserId || targetUserId === snapshot.currentUser.id) return;
    const currentMuted = snapshot.settings.mutedNotificationUserIds || [];
    const isMuted = currentMuted.includes(targetUserId);
    const nextMuted = isMuted
      ? currentMuted.filter((id) => id !== targetUserId)
      : [...currentMuted, targetUserId];
    const nextSettings = {
      ...snapshot.settings,
      mutedNotificationUserIds: nextMuted,
    };
    setSnapshot((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    void syncAccountToServer({ settings: nextSettings });
  };

  const handleMarkStoryViewed = (storyId: string) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      const already = prev.stories
        .find((s) => s.id === storyId)
        ?.viewedBy.includes(prev.currentUser.id);
      if (already) return prev;
      return {
        ...prev,
        stories: prev.stories.map((s) =>
          s.id === storyId ? { ...s, viewedBy: [...s.viewedBy, prev.currentUser.id] } : s
        ),
      };
    });
  };

  const handlePinStoryToHighlight = (storyId: string, highlightTitle: string) => {
    const story = snapshot.stories.find((s) => s.id === storyId);
    if (!story) return;
    setSnapshot((prev) => {
      if (!prev) return prev;
      const existing = prev.highlights.find(
        (h) =>
          h.ownerId === prev.currentUser.id &&
          h.title.toLowerCase() === highlightTitle.toLowerCase()
      );
      if (existing) {
        return {
          ...prev,
          highlights: prev.highlights.map((h) =>
            h.id === existing.id
              ? { ...h, storyIds: Array.from(new Set([...h.storyIds, storyId])) }
              : h
          ),
        };
      }
      const created: HighlightCollection = {
        id: `hl-${Date.now()}`,
        ownerId: prev.currentUser.id,
        title: highlightTitle,
        coverUrl: story.mediaUrl,
        coverColor: '#18181b',
        storyIds: [storyId],
      };
      return {
        ...prev,
        highlights: [...prev.highlights, created],
      };
    });
  };

  const handleReplyToStory = (authorId: string, replyText: string, story: StoryItem) => {
    const clean = replyText.trim();
    if (!clean || authorId === snapshot.currentUser.id) return;
    const targetUser = snapshot.profiles[authorId];
    if (!targetUser) return;
    const dmCode = buildDmRoomCode(snapshot.currentUser.id, authorId);
    const existing = snapshot.groups[dmCode];
    const dmGroup: GroupConfig = existing || {
      roomCode: dmCode,
      kind: 'dm',
      dmParticipantIds: [snapshot.currentUser.id, authorId],
      memberIds: [snapshot.currentUser.id, authorId],
      name: targetUser.name,
      description: `Conversa privada 1-a-1 com @${targetUser.handle}`,
      avatarUrl: targetUser.avatarUrl,
      creatorId: snapshot.currentUser.id,
      hostPeerId: peerId,
      accentColor: 'emerald',
      wallpaper: 'minimal',
      allowMedia: true,
      allowCalls: true,
      requireApproval: false,
      createdAt: Date.now(),
    };
    const msg: ChatMessage = {
      id: `msg-story-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomCode: dmCode,
      senderId: snapshot.currentUser.id,
      senderName: snapshot.currentUser.name,
      senderHandle: snapshot.currentUser.handle,
      senderAvatar: snapshot.currentUser.avatarUrl,
      senderColor: snapshot.currentUser.accentColor || '#18181b',
      text: `Respondeu ao story${story.text ? ` ("${story.text.slice(0, 42)}")` : ''}: ${clean}`,
      timestamp: Date.now(),
      textStyle: 'normal',
      bubbleEffect: 'gentle',
      screenEffect: 'none',
      attachments: [],
      reactions: {},
      deliveredTo: [snapshot.currentUser.id],
      readBy: [snapshot.currentUser.id],
    };

    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            groups: { ...prev.groups, [dmCode]: dmGroup },
            messagesByRoom: {
              ...prev.messagesByRoom,
              [dmCode]: mergeMessageHistory(prev.messagesByRoom[dmCode] || [], [msg]),
            },
          }
        : prev
    );
    sendAndPersistChatEvent(
      { kind: 'chat:message', message: msg },
      { targetUserIds: [authorId], roomGroup: dmGroup }
    );
  };

  const handleCreateHighlight = (hl: Omit<HighlightCollection, 'id'>) => {
    const created: HighlightCollection = {
      ...hl,
      id: `hl-${Date.now().toString(36)}`,
    };
    setSnapshot((prev) =>
      prev ? { ...prev, highlights: [...prev.highlights, created] } : prev
    );
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const token = authTokenRef.current;
    if (!token) {
      return { ok: false, error: 'Sessão não autenticada no servidor. Entre com usuário e senha primeiro.' };
    }
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      return { ok: Boolean(res.ok && data.ok), error: data.error };
    } catch {
      return { ok: false, error: 'Erro de conexão com o servidor.' };
    }
  };

  const handleDeleteServerAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    const token = authTokenRef.current;
    if (token) {
      try {
        const res = await fetch('/api/auth/account', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          return { ok: false, error: data.error || 'Falha ao excluir conta no servidor.' };
        }
      } catch {
        return { ok: false, error: 'Erro de conexão ao excluir conta.' };
      }
    }
    await handleDeleteAccount(snapshot.currentUser.id);
    return { ok: true };
  };

  const handleUpdateThoughtBubble = (thoughtBubble: ThoughtBubble | null) => {
    const ev: MeshEventPayload = {
      kind: 'profile:thought',
      userId: snapshot.currentUser.id,
      thoughtBubble,
    };
    applyMeshEvent(ev);
    meshRef.current?.sendMeshEvent(ev);
    void syncAccountToServer({ profile: { thoughtBubble } });
  };

  const handleSwitchAccount = (targetAccountId: string) => {
    const targetSnap = vaultAccounts[targetAccountId];
    if (!targetSnap) return;
    const restoredToken = targetSnap.authToken || null;
    authTokenRef.current = restoredToken;
    setAuthToken(restoredToken);
    setActiveAccountId(targetAccountId);
    setViewedProfileId(targetSnap.currentUser.id);
    setActiveSection('profile');
  };

  const handleCreateAccount = (cleanName: string, cleanHandle: string) => {
    if (!canCreateAccountOnDevice(Object.keys(vaultAccounts).length)) return;
    const base = normalizeLoadedSnapshot(createInitialSnapshot());
    const newId = `user-${Date.now().toString(36)}`;
    const newProfile: UserProfile = {
      id: newId,
      appId: generateAppUserId(),
      name: cleanName,
      handle: cleanHandle,
      handleEditedCount: 0,
      bio: 'Perfil individual conectado em tempo real no Pappo®.',
      avatarUrl: '',
      accentColor: '#18181b',
      isPrivate: false,
      joinedAt: Date.now(),
    };

    const sharedProfiles: Record<string, UserProfile> = {
      ...base.profiles,
      ...snapshot.profiles,
    };
    for (const acc of Object.values(vaultAccounts)) {
      sharedProfiles[acc.currentUser.id] = acc.currentUser;
    }
    sharedProfiles[newId] = newProfile;

    const newSnapshot: LocalAppSnapshot = {
      ...base,
      currentUser: newProfile,
      profiles: sharedProfiles,
      updatedAt: Date.now(),
    };

    setVaultAccounts((prev) => ({
      ...prev,
      [newId]: newSnapshot,
    }));
    setActiveAccountId(newId);
    setViewedProfileId(newId);
    setActiveSection('profile');
  };

  const handleDeleteAccount = async (targetUserId: string) => {
    const remainingIds = Object.keys(vaultAccounts).filter(
      (id) => id !== targetUserId && id !== 'user-draft'
    );
    if (remainingIds.length === 0) {
      await clearLocalSnapshot();
      const fresh = normalizeLoadedSnapshot(createInitialSnapshot());
      authTokenRef.current = null;
      setAuthToken(null);
      setHasSavedDeviceAccount(false);
      setVaultAccounts({ [fresh.currentUser.id]: fresh });
      setActiveAccountId(fresh.currentUser.id);
      setViewedProfileId(fresh.currentUser.id);
      setActiveSection('profile');
      setShowSettings(false);
      setHasEnteredApp(false);
      return;
    }

    const nextVault = { ...vaultAccounts };
    delete nextVault[targetUserId];
    const nextActiveId =
      activeAccountId === targetUserId ? remainingIds[0] : activeAccountId || remainingIds[0];

    const restoredToken = nextVault[nextActiveId]?.authToken || null;
    authTokenRef.current = restoredToken;
    setAuthToken(restoredToken);
    setVaultAccounts(nextVault);
    setActiveAccountId(nextActiveId);
    setViewedProfileId(nextVault[nextActiveId].currentUser.id);
    setActiveSection('profile');
  };

  const pendingFollowCount = snapshot.followRelations.filter(
    (r) => r.toUserId === snapshot.currentUser.id && r.status === 'pending'
  ).length;

  const unreadNotifCount = (snapshot.notifications || []).filter((n) => !n.read).length;
  const totalNotificationsBadge = unreadNotifCount + pendingFollowCount;

  const mutedNotificationUserIds = snapshot.settings.mutedNotificationUserIds || [];

  const filteredConversations = Object.values(snapshot.groups)
    .filter((grp) => {
      if (conversationFilter === 'groups' && grp.kind !== 'group') return false;
      if (conversationFilter === 'unread' && !(unreadByRoom[grp.roomCode]?.count > 0)) return false;
      if (conversationFilter === 'pinned' && !pinnedRoomCodes.includes(grp.roomCode)) return false;
      if (conversationFilter === 'online') {
        if (grp.kind !== 'dm') return false;
        const pid = grp.dmParticipantIds?.find((id) => id !== snapshot.currentUser.id);
        if (!pid || !isUserOnlineInMesh(pid, globalPeers, peers)) return false;
      }
      const q = sidebarSearch.trim().toLowerCase();
      if (!q) return true;
      const dmPartnerId =
        grp.kind === 'dm'
          ? grp.dmParticipantIds?.find((id) => id !== snapshot.currentUser.id)
          : undefined;
      const dmPartner = dmPartnerId ? snapshot.profiles[dmPartnerId] : undefined;
      return (
        grp.name.toLowerCase().includes(q) ||
        grp.roomCode.toLowerCase().includes(q) ||
        (dmPartner?.name || '').toLowerCase().includes(q) ||
        (dmPartner?.handle || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aPin = pinnedRoomCodes.includes(a.roomCode) ? 1 : 0;
      const bPin = pinnedRoomCodes.includes(b.roomCode) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      if (uiSettings.chatSort === 'unread') {
        const aUn = unreadByRoom[a.roomCode]?.count || 0;
        const bUn = unreadByRoom[b.roomCode]?.count || 0;
        if (aUn !== bUn) return bUn - aUn;
      } else if (uiSettings.chatSort === 'az') {
        return a.name.localeCompare(b.name, 'pt-BR');
      }
      const aMsgs = snapshot.messagesByRoom[a.roomCode] || [];
      const bMsgs = snapshot.messagesByRoom[b.roomCode] || [];
      const aTime = aMsgs[aMsgs.length - 1]?.timestamp || a.createdAt;
      const bTime = bMsgs[bMsgs.length - 1]?.timestamp || b.createdAt;
      return bTime - aTime;
    });

  const totalMessagesCount = Object.values(snapshot.messagesByRoom || {}).reduce(
    (sum, list) => sum + (list?.length || 0),
    0
  );

  const handleMarkAllRoomsRead = () => {
    setSnapshot((prev) => (prev ? { ...prev, unreadByRoom: {} } : prev));
    notifyPappo('Todas as conversas marcadas como lidas.');
  };

  const handleOpenPappoSettings = (tab: PappoSettingsTab = 'appearance', toolTab?: PappoToolTab) => {
    setPappoSettingsTab(tab);
    if (toolTab) setPappoToolTab(toolTab);
    setShowSettings(true);
  };

  const otherUsers = filterVisibleContacts(
    snapshot.profiles,
    snapshot.currentUser.id,
    removedContactIds,
    blockedUserIds
  );

  const handleSignOutToAuthGate = () => {
    authTokenRef.current = null;
    setAuthToken(null);
    setSnapshot((prev) => (prev ? { ...prev, authToken: undefined } : prev));
    setViewedProfileCache({});
    setShowSettings(false);
    setHasEnteredApp(false);
  };

  const handleRemoveDeviceAccount = (targetUserId: string) => {
    const remaining: Record<string, LocalAppSnapshot> = {};
    for (const [id, snap] of Object.entries(vaultAccounts)) {
      if (id === 'user-draft' || snap.currentUser.id === 'user-draft') continue;
      if (id === targetUserId || snap.currentUser.id === targetUserId) continue;
      remaining[id] = snap;
    }
    const remainingIds = Object.keys(remaining);
    if (remainingIds.length === 0) {
      void clearLocalSnapshot();
      const fresh = normalizeLoadedSnapshot(createInitialSnapshot());
      authTokenRef.current = null;
      setAuthToken(null);
      setHasSavedDeviceAccount(false);
      setVaultAccounts({ [fresh.currentUser.id]: fresh });
      setActiveAccountId(fresh.currentUser.id);
      setViewedProfileId(fresh.currentUser.id);
      setViewedProfileCache({});
      setShowSettings(false);
      setHasEnteredApp(false);
      notifyPappo('Conta desconectada deste dispositivo.');
      return;
    }

    const nextActiveId: string =
      activeAccountId && activeAccountId !== targetUserId && remaining[activeAccountId]
        ? activeAccountId
        : remainingIds[0];
    const nextActiveSnap = remaining[nextActiveId];
    flushDeviceVaultNow({
      activeAccountId: nextActiveId,
      accounts: remaining,
      updatedAt: Date.now(),
    });
    setVaultAccounts(remaining);
    if (activeAccountId === targetUserId && nextActiveSnap) {
      const nextToken = nextActiveSnap.authToken || null;
      authTokenRef.current = nextToken;
      setAuthToken(nextToken);
      setActiveAccountId(nextActiveId);
      setViewedProfileId(nextActiveSnap.currentUser.id);
      setViewedProfileCache({});
      setActiveSection(resolveStartSection(nextActiveSnap.settings.startView));
    }
    notifyPappo('Conta desconectada e removida deste dispositivo.');
  };

  const isMobileChatThread =
    isMobileLayout && activeSection === 'chat' && Boolean(currentGroup) && mobileChatScreen === 'thread';
  const showSidebarPanel = !isMobileLayout || (activeSection === 'chat' && !isMobileChatThread);
  const showMainPanel = !isMobileLayout || activeSection !== 'chat' || isMobileChatThread;
  const showMobileBottomNav = isMobileLayout && !isMobileChatThread;

  const unreadRoomsCount = Object.values(unreadByRoom || {}).filter((u) => (u?.count || 0) > 0).length;
  const onlinePeersCount = globalPeers.length;
  const customWallpapersCount = Object.keys(pappoWallpapers || {}).length;

  const formatSidebarTime = (ts?: number) => {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: uiSettings.timeFormat === '12h',
    });
  };

  return (
    <div className="pappo-app-shell h-[100dvh] w-full flex flex-col overflow-hidden bg-background text-foreground relative">
      <LiquidGlassFilters />

      {/* Subtle Floating Toast */}
      {pappoToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed z-[80] px-4 py-2.5 rounded-2xl floating-pill text-xs font-semibold text-foreground shadow-xl pointer-events-none flex items-center gap-2 ${
            isMobileLayout
              ? isKeyboardOpen
                ? 'top-[calc(3.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 max-w-[90vw]'
                : 'bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 max-w-[90vw]'
              : 'top-5 right-5'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="truncate">{pappoToast}</span>
        </div>
      )}

      <div className="flex-1 min-h-0 w-full flex overflow-hidden relative">
      {/* Pappo® Minimalist Left Sidebar */}
      <aside
        aria-label="Conversas e navegação"
        className={`${showSidebarPanel ? 'flex' : 'hidden'} shrink-0 flex-col bg-card/95 backdrop-blur-xl z-20 ${
          isMobileLayout
            ? 'w-full h-full'
            : `border-r border-border ${
                uiSettings.compactSidebar ? 'w-[276px]' : 'w-[316px] lg:w-[344px] xl:w-[368px]'
              }`
        }`}
      >
        {/* Brand Header */}
        <div className={`px-4 pb-3 flex items-center justify-between gap-2 ${isMobileLayout ? 'pappo-mobile-safe-top' : 'pt-4'}`}>
          <button
            type="button"
            onClick={() => {
              setActiveSection('chat');
              setMobileChatScreen('list');
            }}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
          >
            <div className="h-9 w-9 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0">
              <MessageCircle className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold tracking-tight leading-tight flex items-center gap-1">
                <span>Pappo</span>
                <span className="text-[11px] font-normal text-muted-foreground">®</span>
              </div>
              <p className="text-[11px] text-muted-foreground truncate leading-tight">
                {onlinePeersCount > 0 ? `${onlinePeersCount} online agora` : 'Mensagens'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0 p-1 rounded-full floating-pill">
            <button
              type="button"
              onClick={() => {
                setSwitcherTab('contacts');
                setShowRoomSwitcher(true);
              }}
              aria-label="Nova conversa ou grupo"
              title="Nova conversa ou grupo"
              className={`${isMobileLayout ? 'h-9 w-9' : 'h-8 w-8'} rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer`}
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleOpenPappoSettings('appearance')}
              aria-label="Configurações"
              title="Configurações"
              className={`${isMobileLayout ? 'h-9 w-9' : 'h-8 w-8'} rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                setUiSettings((prev) => ({
                  ...prev,
                  theme: cyclePappoTheme(prev.theme),
                }))
              }
              aria-label="Alternar tema"
              title={`Tema: ${uiSettings.theme}`}
              className={`${isMobileLayout ? 'h-9 w-9' : 'h-8 w-8'} rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer`}
            >
              {uiSettings.theme === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop Section Switcher Pills (Mobile uses the floating Bottom Nav Bar instead) */}
        {!isMobileLayout && (
        <div className="px-3 pb-2.5">
          <nav
            aria-label="Seções principais"
            className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-secondary/70 border border-border/60"
          >
            {(
              [
                {
                  id: 'chat',
                  label: 'Chats',
                  icon: MessageSquare,
                  badge: totalUnreadCount,
                  onClick: () => {
                    setActiveSection('chat');
                    setMobileChatScreen('list');
                  },
                },
                {
                  id: 'users',
                  label: 'Pessoas',
                  icon: Users,
                  badge: 0,
                  onClick: () => setActiveSection('users'),
                },
                {
                  id: 'calls',
                  label: 'Calls',
                  icon: Phone,
                  badge: 0,
                  onClick: () => setActiveSection('calls'),
                },
                {
                  id: 'notifications',
                  label: 'Avisos',
                  icon: Bell,
                  badge: totalNotificationsBadge,
                  onClick: () => setActiveSection('notifications'),
                },
              ] as const
            ).map((item) => {
              const IconComp = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  aria-label={item.label}
                  className={`relative h-8 px-1.5 rounded-xl flex items-center justify-center gap-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-card text-foreground shadow-sm border border-border/70'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.badge > 0 && (
                    <span className="absolute -top-1 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
        )}

        {/* Search Input */}
        <div className="px-3 pb-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={sidebarSearchRef}
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Buscar conversas (Ctrl+K)"
              className="w-full h-9 pl-9 pr-8 rounded-full bg-secondary/70 border border-border/70 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 transition-all"
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch('')}
                aria-label="Limpar busca"
                className="w-6 h-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-3 pb-2.5 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Todas', count: 0 },
              { id: 'unread', label: 'Não lidas', count: unreadRoomsCount },
              { id: 'online', label: 'Online', count: 0 },
              { id: 'pinned', label: 'Fixadas', count: 0 },
              { id: 'groups', label: 'Grupos', count: 0 },
              { id: 'contacts', label: 'Contatos', count: 0 },
            ] as const
          ).map((tab) => {
            const active = conversationFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setConversationFilter(tab.id)}
                className={`h-6.5 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 transition-all cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-secondary/70 text-muted-foreground hover:text-foreground hover:bg-accent'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`text-[10px] font-bold px-1 rounded-full ${
                      active ? 'bg-primary-foreground/20' : 'bg-card text-foreground'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Conversations & Contacts List */}
        <div className={`flex-1 overflow-y-auto px-2.5 space-y-1 custom-scroll ${isMobileLayout ? 'pb-24' : 'pb-3'}`}>
          {conversationFilter !== 'contacts' && (
            <>
              {filteredConversations.length === 0 ? (
                <div className="px-4 py-10 text-center space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Nenhuma conversa encontrada nesta aba.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherTab('create');
                      setShowRoomSwitcher(true);
                    }}
                    className="h-8 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                  >
                    Criar grupo
                  </button>
                </div>
              ) : (
                filteredConversations.map((grp) => {
                  const isSelected = Boolean(currentGroup && grp.roomCode === currentGroup.roomCode);
                  const roomMsgs = snapshot.messagesByRoom[grp.roomCode] || [];
                  const lastMsg = roomMsgs[roomMsgs.length - 1];
                  const unread = unreadByRoom[grp.roomCode];
                  const isDm = grp.kind === 'dm';
                  const isPinned = pinnedRoomCodes.includes(grp.roomCode);
                  const isMuted = mutedRoomCodes.includes(grp.roomCode);
                  const dmPartnerId = isDm
                    ? grp.dmParticipantIds?.find((id) => id !== snapshot.currentUser.id)
                    : undefined;
                  const dmPartner = dmPartnerId ? snapshot.profiles[dmPartnerId] : undefined;
                  const dmPref = dmPartnerId ? contactPrefs[dmPartnerId] : undefined;
                  const displayName = dmPref?.alias || dmPartner?.name || grp.name;
                  const dmOnline = Boolean(
                    isDm && dmPartnerId && isUserOnlineInMesh(dmPartnerId, globalPeers, peers)
                  );
                  const roomTypingNames = Object.values(typingByRoom[grp.roomCode] || {}).filter(Boolean);
                  const lastFromMe = lastMsg?.senderId === snapshot.currentUser.id;
                  const lastRemoteRead = Boolean(
                    lastFromMe && (lastMsg?.readBy || []).some((id) => id !== snapshot.currentUser.id)
                  );
                  const lastRemoteDelivered = Boolean(
                    lastFromMe && (lastMsg?.deliveredTo || []).some((id) => id !== snapshot.currentUser.id)
                  );

                  return (
                    <div
                      key={grp.roomCode}
                      className={`group/row w-full flex items-center gap-1.5 px-2 py-2 rounded-2xl transition-all ${
                        isSelected
                          ? 'bg-secondary border border-border/80 shadow-sm'
                          : 'border border-transparent hover:bg-accent/55'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSnapshot((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  activeRoomCode: grp.roomCode,
                                  unreadByRoom: clearRoomUnread(prev.unreadByRoom || {}, grp.roomCode),
                                }
                              : prev
                          );
                          setMobileChatScreen('thread');
                          setActiveSection('chat');
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {uiSettings.showSidebarAvatars && (
                          <div className="relative shrink-0">
                            <Avatar
                              src={dmPartner?.avatarUrl || grp.avatarUrl}
                              name={displayName}
                              size="md"
                              frameStyle={dmPartner?.avatarFrame}
                            />
                            {dmOnline && (
                              <span
                                title="Online agora"
                                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-card"
                              />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="text-[13.5px] font-semibold truncate flex items-center gap-1 text-foreground">
                              {isDm && <Lock className="w-3 h-3 shrink-0 text-muted-foreground" />}
                              <span className="truncate">
                                {grp.themeEmoji ? `${grp.themeEmoji} ` : ''}
                                {displayName}
                              </span>
                              {dmPartner && <VerifiedBadge profile={dmPartner} size="xs" />}
                            </p>
                            <span
                              className={`text-[10.5px] shrink-0 tabular-nums ${
                                unread && unread.count > 0
                                  ? 'text-foreground font-bold'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {lastMsg ? formatSidebarTime(lastMsg.timestamp) : isDm ? '1:1' : grp.roomCode.slice(0, 6)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 mt-0.5">
                            {uiSettings.showTypingInSidebar && roomTypingNames.length > 0 ? (
                              <p className="text-[12px] truncate font-medium text-emerald-500">
                                {roomTypingNames.length === 1
                                  ? 'digitando...'
                                  : `${roomTypingNames[0]} digitando...`}
                              </p>
                            ) : unread && unread.count > 0 ? (
                              <p
                                className={`text-[12px] truncate font-medium text-foreground ${
                                  uiSettings.blurPreviews ? 'blur-[4px] hover:blur-none transition-all' : ''
                                }`}
                              >
                                {unread.lastSenderName}: {unread.count} nova{unread.count > 1 ? 's' : ''}
                              </p>
                            ) : (
                              <p
                                className={`text-[12px] truncate text-muted-foreground flex items-center gap-1 ${
                                  uiSettings.blurPreviews ? 'blur-[4px] hover:blur-none transition-all' : ''
                                }`}
                              >
                                {lastFromMe &&
                                  (lastRemoteRead ? (
                                    <CheckCheck className="w-3.5 h-3.5 shrink-0 text-sky-500" />
                                  ) : lastRemoteDelivered ? (
                                    <CheckCheck className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                                  ) : (
                                    <Check className="w-3 h-3 shrink-0 text-muted-foreground" />
                                  ))}
                                <span className="truncate">
                                  {lastMsg ? formatAttachmentPreviewLabel(lastMsg) : 'Sem mensagens ainda'}
                                </span>
                              </p>
                            )}

                            <div className="flex items-center gap-1 shrink-0">
                              {isMuted && <BellOff className="w-3 h-3 text-muted-foreground" />}
                              {unread && unread.count > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center tabular-nums">
                                  {unread.count > 99 ? '99+' : unread.count}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePinnedRoom(grp.roomCode)}
                        aria-label={isPinned ? 'Desafixar conversa' : 'Fixar conversa'}
                        title={isPinned ? 'Desafixar' : 'Fixar'}
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-opacity ${
                          isPinned
                            ? 'text-foreground opacity-100'
                            : 'text-muted-foreground hover:text-foreground opacity-0 group-hover/row:opacity-100 focus:opacity-100'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </>
          )}

          {/* Contacts quick section */}
          <div
            className={
              conversationFilter === 'contacts'
                ? 'space-y-1'
                : 'pt-3 mt-3 border-t border-border/70 space-y-1'
            }
          >
            <div className="px-2 pb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Contatos ({otherUsers.length})
              </span>
              {conversationFilter !== 'contacts' && (
                <button
                  type="button"
                  onClick={() => setContactsCollapsed((c) => !c)}
                  aria-expanded={!contactsCollapsed}
                  className="text-[11px] font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>{contactsCollapsed ? 'Mostrar' : 'Ocultar'}</span>
                  {contactsCollapsed ? (
                    <ChevronRight className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>

            {(conversationFilter === 'contacts' || !contactsCollapsed) &&
              (otherUsers.length === 0 ? (
                <p className="px-2 py-2 text-[11px] text-muted-foreground">
                  Nenhum contato salvo ainda. Use a aba Pessoas para encontrar usuários.
                </p>
              ) : (
                otherUsers
                  .filter((prof) => {
                    const q = sidebarSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      prof.name.toLowerCase().includes(q) ||
                      prof.handle.toLowerCase().includes(q)
                    );
                  })
                  .map((prof) => {
                    const pref = contactPrefs[prof.id];
                    const displayName = pref?.alias || prof.name;
                    const blocked = isUserBlocked(prof.id, blockedUserIds);
                    const confirmingRemove = confirmRemoveContactId === prof.id;
                    const online = isUserOnlineInMesh(prof.id, globalPeers, peers);
                    return (
                      <div
                        key={prof.id}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded-2xl hover:bg-accent/55 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => openOrCreatePrivateChat(prof.id)}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="relative shrink-0">
                            <Avatar
                              src={prof.avatarUrl}
                              name={displayName}
                              size="sm"
                              frameStyle={prof.avatarFrame}
                            />
                            {online && (
                              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium truncate flex items-center gap-1 text-foreground">
                              <span className={blocked ? 'line-through opacity-50 truncate' : 'truncate'}>
                                {displayName}
                              </span>
                              <VerifiedBadge profile={prof} size="xs" />
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              @{prof.handle}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setViewedProfileId(prof.id);
                            setActiveSection('profile');
                          }}
                          aria-label={`Ver perfil de ${displayName}`}
                          title="Ver perfil"
                          className="w-7 h-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                        >
                          <User className="w-3.5 h-3.5" />
                        </button>
                        {confirmingRemove ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveContact(prof.id)}
                            aria-label={`Confirmar remoção de ${displayName}`}
                            className="w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveContactId(prof.id)}
                            aria-label={`Excluir contato ${displayName}`}
                            className="w-7 h-7 rounded-full hover:bg-rose-500/15 flex items-center justify-center text-muted-foreground hover:text-rose-500 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
              ))}
          </div>
        </div>

        {/* Sidebar Footer: Profile Pill & Mark Read (Desktop only — mobile has bottom nav) */}
        {!isMobileLayout && (
        <div className="px-3 py-2.5 border-t border-border/80 flex items-center justify-between gap-2 bg-card/80">
          <button
            type="button"
            onClick={() => {
              setViewedProfileId(snapshot.currentUser.id);
              setActiveSection('profile');
            }}
            title="Abrir meu perfil"
            className="flex items-center gap-2.5 min-w-0 flex-1 p-1.5 rounded-2xl hover:bg-accent/60 transition-colors cursor-pointer text-left"
          >
            <div className="relative shrink-0">
              <Avatar
                src={snapshot.currentUser.avatarUrl}
                name={snapshot.currentUser.name}
                size="sm"
                frameStyle={snapshot.currentUser.avatarFrame}
              />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-card ${
                  snapshot.currentUser.status === 'away'
                    ? 'bg-amber-400'
                    : snapshot.currentUser.status === 'busy'
                    ? 'bg-rose-500'
                    : snapshot.currentUser.status === 'offline'
                    ? 'bg-slate-400'
                    : 'bg-emerald-500'
                }`}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold truncate text-foreground">
                {snapshot.currentUser.name}
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                @{snapshot.currentUser.handle}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {totalUnreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRoomsRead}
                title="Marcar todas como lidas"
                aria-label="Marcar todas como lidas"
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
            )}
            <PWAInstallButton compact />
          </div>
        </div>
        )}
      </aside>

      {/* Main Content Workspace */}
      <main
        className={`relative flex-1 min-w-0 min-h-0 flex-col bg-background ${
          showMainPanel ? 'flex' : 'hidden'
        }`}
      >
        {/* Mobile Top Bar for non-chat tabs (Pessoas, Chamadas, Avisos, Perfil) */}
        {isMobileLayout && activeSection !== 'chat' && (
          <header className="shrink-0 px-3.5 pb-2.5 pappo-mobile-safe-top flex items-center justify-between gap-2 border-b border-border/70 bg-card/90 backdrop-blur-xl z-10">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </div>
              <h1 className="text-[15px] font-bold tracking-tight text-foreground truncate">
                {activeSection === 'users'
                  ? 'Buscar Pessoas'
                  : activeSection === 'calls'
                  ? 'Chamadas'
                  : activeSection === 'notifications'
                  ? 'Avisos'
                  : viewedProfileId && viewedProfileId !== snapshot.currentUser.id
                  ? 'Perfil'
                  : 'Meu Perfil'}
              </h1>
            </div>
            <div className="flex items-center gap-1 shrink-0 p-1 rounded-full floating-pill">
              <button
                type="button"
                onClick={() => handleOpenPappoSettings('appearance')}
                aria-label="Configurações"
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setUiSettings((prev) => ({
                    ...prev,
                    theme: cyclePappoTheme(prev.theme),
                  }))
                }
                aria-label="Alternar tema"
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {uiSettings.theme === 'light' ? (
                  <Moon className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </button>
            </div>
          </header>
        )}

        {activeSection === 'profile' && (
          <div className={`flex-1 overflow-y-auto custom-scroll ${isMobileLayout ? 'pb-24' : ''}`}>
            <ProfileView
              profile={activeProfile}
              currentUser={snapshot.currentUser}
              profiles={snapshot.profiles}
              posts={profileViewPosts}
              stories={snapshot.stories}
              highlights={snapshot.highlights}
              followRelations={snapshot.followRelations}
              isBlocked={isUserBlocked(activeProfile.id, blockedUserIds)}
              likedPostIds={snapshot.likedPostIds || []}
              isLoadingProfilePosts={loadingProfilePosts}
              mutedNotificationUserIds={mutedNotificationUserIds}
              onToggleNotifyUser={handleToggleNotifyUser}
              onRemoveFollower={handleRemoveFollower}
              onRequestFollow={handleFollowRequest}
              onRespondFollow={(fromUserId, accept) =>
                handleRespondFollow(fromUserId, accept ? 'accepted' : 'rejected')
              }
              onOpenSettings={() => setShowPappoProfileModal(true)}
              onOpenSearch={() => setActiveSection('users')}
              onUpdateAvatar={handleUpdateAvatar}
              onUpdateProfile={handleUpdateProfile}
              onCreateHighlight={handleCreateHighlight}
              onOpenViewer={() => {}}
              onOpenComposer={() => {}}
              onVotePoll={handleVotePostPoll}
              onToggleSavePost={handleToggleSavePost}
              onAddComment={handleAddComment}
              onToggleLikePost={handleToggleLikePost}
              onToggleRepost={handleToggleRepost}
              onEditPost={handleEditPost}
              onDeletePost={handleDeletePost}
              onDeleteStory={handleDeleteStory}
              onMarkStoryViewed={handleMarkStoryViewed}
              onPinStoryToHighlight={handlePinStoryToHighlight}
              onReplyToStory={handleReplyToStory}
              onUpdateThoughtBubble={handleUpdateThoughtBubble}
              onStartPrivateChat={openOrCreatePrivateChat}
              onToggleBlockUser={handleToggleBlockUser}
              onOpenProfile={(userId) => {
                setViewedProfileId(userId);
                setActiveSection('profile');
              }}
            />
          </div>
        )}

        {activeSection === 'chat' && currentGroup && (
          <div
            className={`${
              !isMobileLayout || mobileChatScreen === 'thread' ? 'flex' : 'hidden'
            } flex-1 min-w-0 min-h-0 flex-col`}
          >
            <ChatView
              group={currentGroup}
              allGroups={Object.values(snapshot.groups)}
              messagesByRoom={snapshot.messagesByRoom}
              pinnedRoomCodes={pinnedRoomCodes}
              globalPeers={globalPeers}
              globalHostPeerId={globalHostPeerId}
              connectionStatus={connectionStatus}
              latencyMs={latencyMs}
              currentUser={snapshot.currentUser}
              profiles={snapshot.profiles}
              messages={roomMessages}
              peers={peers}
              typingUsers={typingUsers}
              quickReplies={snapshot.settings.quickReplies}
              stickers={snapshot.stickers || []}
              unreadTotalCount={totalUnreadCount}
              unreadByRoom={unreadByRoom}
              compactMessages={uiSettings.density === 'compact'}
              autoRevealInvisibleInk={snapshot.settings.autoRevealInvisibleInk}
              isCurrentUserAdmin={isCurrentUserAdmin}
              blockedUserIds={blockedUserIds}
              removedContactIds={removedContactIds}
              mutedRoomCodes={mutedRoomCodes}
              contactPrefs={contactPrefs}
              canDeleteRoom={canDeleteRoom}
              uiSettings={uiSettings}
              effectiveLayoutMode={effectiveLayoutMode}
              isKeyboardOpen={isKeyboardOpen}
              wallpapers={pappoWallpapers}
              bubbleStyles={pappoBubbleStyles}
              onUpdateWallpaper={(roomCode, wp) =>
                setPappoWallpapers((prev) => ({ ...prev, [roomCode]: wp }))
              }
              onUpdateBubbleStyle={(roomCode, bs) =>
                setPappoBubbleStyles((prev) => ({ ...prev, [roomCode]: bs }))
              }
              onApplyVisualToAll={(wp, bs) => {
                const nextWp: Record<string, PappoWallpaperConfig> = {};
                const nextBs: Record<string, PappoBubbleStyleConfig> = {};
                for (const code of Object.keys(snapshot.groups)) {
                  nextWp[code] = wp;
                  nextBs[code] = bs;
                }
                setPappoWallpapers(nextWp);
                setPappoBubbleStyles(nextBs);
                notifyPappo('Visual aplicado a todas as conversas.');
              }}
              onResetRoomVisual={(roomCode) => {
                setPappoWallpapers((prev) => {
                  const n = { ...prev };
                  delete n[roomCode];
                  return n;
                });
                setPappoBubbleStyles((prev) => {
                  const n = { ...prev };
                  delete n[roomCode];
                  return n;
                });
                notifyPappo('Visual da conversa restaurado.');
              }}
              onOpenTools={(toolTab) => handleOpenPappoSettings('tools', toolTab || 'snippets')}
              onDraftChange={setDraftText}
              externalInsertText={externalInsertText}
              onNotify={notifyPappo}
              onExitConversation={handleExitActiveRoom}
              onSelectRoom={(roomCode) => {
                setSnapshot((prev) =>
                  prev
                    ? {
                        ...prev,
                        activeRoomCode: roomCode,
                        unreadByRoom: clearRoomUnread(prev.unreadByRoom || {}, roomCode),
                      }
                    : prev
                );
                setMobileChatScreen('thread');
              }}
              onTogglePinRoom={handleTogglePinnedRoom}
              onUpdateGroup={handleUpdateGroup}
              onSendMessage={handleSendMessage}
              onGameAction={handleChatGameAction}
              onToggleChecklistItem={handleToggleChecklistItem}
              onEventRsvp={handleEventRsvp}
              onMoodVote={handleMoodVote}
              onMarkOnceOpened={handleMarkOnceOpened}
              onToggleStarMessage={handleToggleStarMessage}
              onForwardMessage={handleForwardMessage}
              onCreateSticker={handleCreateSticker}
              onOpenStickerSettings={() => handleOpenPappoSettings('messaging')}
              onEditMessage={handleEditMessage}
              onUpdateCodeBlock={handleUpdateCodeBlock}
              onDeleteMessage={handleDeleteMessage}
              onToggleReaction={handleToggleReaction}
              onTogglePin={handleTogglePin}
              onVotePoll={handleVotePoll}
              onTypingChange={(typing) => {
                if (uiSettings.typingIndicators) {
                  meshRef.current?.sendTyping(typing, currentGroup.roomCode);
                }
              }}
              onStartCall={handleStartCall}
              onOpenGroupAdmin={(initialTab?: GroupStudioTab) => {
                setGroupAdminInitialTab(initialTab || 'overview');
                setShowGroupAdmin(true);
              }}
              onOpenConversationsModal={() => {
                setSwitcherTab('contacts');
                setShowRoomSwitcher(true);
              }}
              onStartPrivateChat={openOrCreatePrivateChat}
              onClearConversation={handleClearConversation}
              onDeleteConversation={handleDeleteConversation}
              onLeaveGroup={handleLeaveGroup}
              onRemoveContact={handleRemoveContact}
              onToggleMuteRoom={handleToggleMuteRoom}
              onToggleBlockUser={handleToggleBlockUser}
              onUpdateContactPref={handleUpdateContactPref}
              onOpenProfile={(userId) => {
                setViewedProfileId(userId);
                setActiveSection('profile');
              }}
            />
          </div>
        )}

        {activeSection === 'chat' && !currentGroup && !isMobileLayout && (
          <div className="flex flex-1 items-center justify-center p-8 chat-pattern-dots">
            <div className="max-w-md w-full rounded-3xl floating-pill p-8 text-center space-y-5 shadow-lg">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
                <MessageCircle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  Bem-vindo ao Pappo<span className="text-muted-foreground font-normal">®</span>
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Conversas privadas e grupos em tempo real, chamadas de voz e vídeo, arquivos e ferramentas em um espaço limpo.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherTab('create');
                    setShowRoomSwitcher(true);
                  }}
                  className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                >
                  Criar grupo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherTab('join');
                    setShowRoomSwitcher(true);
                  }}
                  className="h-9 px-4 rounded-full bg-secondary text-foreground border border-border text-xs font-semibold cursor-pointer hover:bg-accent"
                >
                  Entrar por código
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('users')}
                  className="h-9 px-4 rounded-full bg-secondary text-foreground border border-border text-xs font-semibold cursor-pointer hover:bg-accent"
                >
                  Buscar pessoas
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/70">
                <div className="rounded-2xl bg-secondary/50 py-2.5 px-2">
                  <p className="text-base font-bold tabular-nums leading-none">
                    {Object.values(snapshot.groups).filter((g) => g.kind === 'group').length}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground mt-1">Grupos</p>
                </div>
                <div className="rounded-2xl bg-secondary/50 py-2.5 px-2">
                  <p className="text-base font-bold tabular-nums leading-none">
                    {otherUsers.length}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground mt-1">Contatos</p>
                </div>
                <div className="rounded-2xl bg-secondary/50 py-2.5 px-2">
                  <p className="text-base font-bold tabular-nums text-emerald-500 leading-none">
                    {onlinePeersCount}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground mt-1">Online</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[10.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-secondary border border-border font-mono text-[10px] text-foreground">
                    Ctrl+K
                  </kbd>
                  <span>Buscar</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-secondary border border-border font-mono text-[10px] text-foreground">
                    Alt+1–4
                  </kbd>
                  <span>Abas</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded bg-secondary border border-border font-mono text-[10px] text-foreground">
                    Esc
                  </kbd>
                  <span>Fechar</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {activeSection === 'users' && (
          <div className={`flex-1 overflow-y-auto custom-scroll ${isMobileLayout ? 'pb-24' : ''}`}>
            <UsersDirectoryView
              currentUser={snapshot.currentUser}
              profiles={snapshot.profiles}
              globalPeers={globalPeers}
              roomPeers={peers}
              followRelations={snapshot.followRelations}
              blockedUserIds={blockedUserIds}
              contactPrefs={contactPrefs}
              onMergeDirectoryProfiles={mergeDirectoryProfiles}
              onOpenProfile={(userId) => {
                setViewedProfileId(userId);
                setActiveSection('profile');
              }}
              onStartPrivateChat={openOrCreatePrivateChat}
              onStartCallWithUser={handleStartCallWithUser}
              onRequestFollow={handleFollowRequest}
              onToggleBlockUser={handleToggleBlockUser}
            />
          </div>
        )}

        {activeSection === 'calls' && (
          <div className={`flex-1 overflow-y-auto custom-scroll ${isMobileLayout ? 'pb-24' : ''}`}>
            <CallsView
              currentUser={snapshot.currentUser}
              groups={snapshot.groups}
              messagesByRoom={snapshot.messagesByRoom}
              profiles={snapshot.profiles}
              contacts={otherUsers}
              contactPrefs={contactPrefs}
              globalPeers={globalPeers}
              roomPeers={peers}
              onStartCallWithUser={handleStartCallWithUser}
              onStartCallInRoom={handleStartCallInRoom}
              onOpenProfile={(userId) => {
                setViewedProfileId(userId);
                setActiveSection('profile');
              }}
            />
          </div>
        )}

        {activeSection === 'notifications' && (
          <div className={`flex-1 overflow-y-auto custom-scroll ${isMobileLayout ? 'pb-24' : ''}`}>
            <NotificationsView
              currentUser={snapshot.currentUser}
              profiles={snapshot.profiles}
              followRelations={snapshot.followRelations}
              notifications={snapshot.notifications || []}
              posts={[]}
              onRespondFollow={handleRespondFollow}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onClearNotifications={handleClearNotifications}
              onOpenProfile={(userId) => {
                setViewedProfileId(userId);
                setActiveSection('profile');
              }}
              onOpenViewer={() => {}}
              authToken={authTokenRef.current}
            />
          </div>
        )}
      </main>
      </div>

      {/* Floating Bottom Navigation Bar for Mobile Mode */}
      {showMobileBottomNav && (
        <nav
          aria-label="Navegação inferior mobile"
          className="absolute bottom-0 inset-x-0 z-30 px-3 pappo-mobile-safe-bottom pointer-events-none"
        >
          <div className="floating-pill rounded-[26px] p-1.5 grid grid-cols-5 gap-1 pointer-events-auto shadow-xl">
            {(
              [
                {
                  id: 'chat',
                  label: 'Chats',
                  icon: MessageSquare,
                  badge: totalUnreadCount,
                  active: activeSection === 'chat',
                  onClick: () => {
                    setActiveSection('chat');
                    setMobileChatScreen('list');
                  },
                },
                {
                  id: 'users',
                  label: 'Pessoas',
                  icon: Users,
                  badge: 0,
                  active: activeSection === 'users',
                  onClick: () => setActiveSection('users'),
                },
                {
                  id: 'calls',
                  label: 'Calls',
                  icon: Phone,
                  badge: 0,
                  active: activeSection === 'calls',
                  onClick: () => setActiveSection('calls'),
                },
                {
                  id: 'notifications',
                  label: 'Avisos',
                  icon: Bell,
                  badge: totalNotificationsBadge,
                  active: activeSection === 'notifications',
                  onClick: () => setActiveSection('notifications'),
                },
                {
                  id: 'profile',
                  label: 'Perfil',
                  icon: User,
                  badge: 0,
                  active: activeSection === 'profile',
                  onClick: () => {
                    setViewedProfileId(snapshot.currentUser.id);
                    setActiveSection('profile');
                  },
                },
              ] as const
            ).map((item) => {
              const IconComp = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  aria-label={item.label}
                  className={`relative min-h-[48px] rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all cursor-pointer ${
                    item.active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent/60'
                  }`}
                >
                  <IconComp className="w-[18px] h-[18px] shrink-0" strokeWidth={item.active ? 2.2 : 1.9} />
                  <span className="truncate max-w-full px-0.5">{item.label}</span>
                  {item.badge > 0 && (
                    <span
                      className={`absolute top-1 right-2 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums ${
                        item.active
                          ? 'bg-primary-foreground text-primary'
                          : 'bg-primary text-primary-foreground'
                      }`}
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <OfflineIndicator />

      {callNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full ios27-glass text-xs font-semibold text-[var(--ink)] shadow-xl pointer-events-none"
        >
          {callNotice}
        </div>
      )}

      {/* Incoming Call Toast */}
      {incomingCall && !activeCall && (
        <div
          role="dialog"
          aria-label="Chamada recebida"
          className="fixed top-4 right-4 max-sm:left-3 max-sm:right-3 max-sm:w-auto sm:w-84 z-50 rounded-[24px] bg-[#111b21]/95 backdrop-blur-2xl text-white border border-white/15 shadow-2xl p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <span className="absolute -inset-1 rounded-full border-2 border-emerald-500 animate-ping opacity-60" />
              <Avatar src={incomingCall.callerAvatar} name={incomingCall.callerName} size="md" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{incomingCall.callerName}</p>
              <p className="text-xs text-emerald-300 truncate">
                Chamada de {incomingCall.mode === 'video' ? 'vídeo' : 'áudio'}
                {incomingCall.groupName && incomingCall.groupName !== incomingCall.callerName
                  ? ` · ${incomingCall.groupName}`
                  : '...'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                meshRef.current?.sendCallReject(
                  incomingCall.callId,
                  incomingCall.roomCode,
                  incomingCall.callerId ? [incomingCall.callerId] : undefined
                );
                setIncomingCall(null);
              }}
              className="px-3 py-1.5 rounded-full bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              Recusar
            </button>
            <button
              type="button"
              onClick={() => {
                const targetRoomCode =
                  incomingCall.roomCode ||
                  currentGroup?.roomCode ||
                  buildDmRoomCode(snapshot.currentUser.id, incomingCall.callerId);
                const callerId = incomingCall.callerId;
                const callTitle = incomingCall.groupName || incomingCall.callerName;

                setSnapshot((prev) => {
                  if (!prev) return prev;
                  const existingGrp = prev.groups[targetRoomCode];
                  const nextGroups = existingGrp
                    ? prev.groups
                    : {
                        ...prev.groups,
                        [targetRoomCode]: {
                          roomCode: targetRoomCode,
                          name: callTitle,
                          description: '',
                          avatarUrl: incomingCall.callerAvatar || '',
                          accentColor: 'emerald',
                          wallpaper: 'minimal',
                          creatorId: callerId || prev.currentUser.id,
                          hostPeerId: '',
                          createdAt: Date.now(),
                          kind: 'dm',
                          dmParticipantIds: [callerId, prev.currentUser.id].filter(Boolean),
                          memberIds: [callerId, prev.currentUser.id].filter(Boolean),
                          allowCalls: true,
                          allowMedia: true,
                          requireApproval: false,
                        } satisfies GroupConfig,
                      };
                  return {
                    ...prev,
                    activeRoomCode: targetRoomCode,
                    groups: nextGroups,
                    unreadByRoom: clearRoomUnread(prev.unreadByRoom || {}, targetRoomCode),
                  };
                });
                setMobileChatScreen('thread');
                setActiveSection('chat');
                callReactionTimersRef.current.forEach((t) => window.clearTimeout(t));
                callReactionTimersRef.current = [];
                setCallMinimized(false);
                setRemoteCallStates({});
                setCallReactions([]);
                setCallChatMessages([]);
                meshRef.current?.sendCallAccept(
                  incomingCall.callId,
                  targetRoomCode,
                  callerId ? [callerId] : undefined
                );
                setActiveCall({
                  callId: incomingCall.callId,
                  roomCode: targetRoomCode,
                  groupName: callTitle,
                  mode: incomingCall.mode,
                  initiatorId: callerId || incomingCall.callerName,
                  callerPeerId: incomingCall.callerPeerId,
                  startedAt: Date.now(),
                  participants: [snapshot.currentUser.id, ...(callerId ? [callerId] : [])],
                  peerIds: incomingCall.callerPeerId ? [incomingCall.callerPeerId] : [],
                  status: 'active',
                });
                setIncomingCall(null);
              }}
              className="px-3.5 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shadow-sm"
            >
              <PhoneIncoming className="w-3.5 h-3.5" />
              <span>Atender</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Audio / Video Call Overlay */}
      {activeCall && (() => {
        const callGroup = snapshot.groups[activeCall.roomCode] || currentGroup;
        const callTargetIds = new Set(
          resolveCallTargetUserIds(callGroup, [], activeCall.participants, snapshot.currentUser.id)
        );
        const combinedPeersMap = new Map<string, PeerNode>();
        for (const p of [...peers, ...globalPeers]) {
          if (
            p.userId === snapshot.currentUser.id ||
            callTargetIds.has(p.userId) ||
            Boolean(remoteStreams[p.peerId])
          ) {
            combinedPeersMap.set(p.peerId, p);
          }
        }
        const callPeers = Array.from(combinedPeersMap.values());
        const callDisplayName = activeCall.groupName || callGroup?.name || 'Chamada';

        return (
          <CallOverlay
            callId={activeCall.callId}
            mode={activeCall.mode}
            roomCode={activeCall.roomCode}
            groupName={callDisplayName}
            callStatus={activeCall.status}
            minimized={callMinimized}
            currentUser={snapshot.currentUser}
            peers={callPeers}
            remoteStreams={remoteStreams}
            remoteCallStates={remoteCallStates}
            callStats={callStats}
            callReactions={callReactions}
            callChatMessages={callChatMessages}
            onQualityPresetChange={(preset) => {
              void meshRef.current?.setVideoQualityPreset(preset);
            }}
            onSendCodeFrame={(packet) => {
              meshRef.current?.sendCallCodeFrame({
                callId: activeCall.callId,
                roomCode: activeCall.roomCode,
                targetUserIds: Array.from(callTargetIds),
                packet,
              });
            }}
            subscribeCallCodeFrame={subscribeCallCodeFrame}
            onCallStateChange={(state) => {
              meshRef.current?.sendCallState(
                activeCall.callId,
                state,
                activeCall.roomCode,
                Array.from(callTargetIds)
              );
            }}
            onSendReaction={(emoji) => {
              const reaction: CallReactionEvent = {
                id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                callId: activeCall.callId,
                peerId,
                userId: snapshot.currentUser.id,
                userName: snapshot.currentUser.name,
                emoji,
                timestamp: Date.now(),
              };
              setCallReactions((prev) => [...prev.slice(-18), reaction]);
              const timer = window.setTimeout(() => {
                setCallReactions((prev) => prev.filter((item) => item.id !== reaction.id));
              }, 3400);
              callReactionTimersRef.current.push(timer);
              meshRef.current?.sendCallReaction(
                activeCall.callId,
                emoji,
                activeCall.roomCode,
                Array.from(callTargetIds)
              );
            }}
            onSendCallChat={(text) => {
              const msg: CallChatMessage = {
                id: `cchat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                callId: activeCall.callId,
                peerId,
                userId: snapshot.currentUser.id,
                userName: snapshot.currentUser.name,
                text,
                timestamp: Date.now(),
              };
              setCallChatMessages((prev) => [...prev.slice(-80), msg]);
              meshRef.current?.sendCallChat(
                activeCall.callId,
                text,
                activeCall.roomCode,
                Array.from(callTargetIds)
              );
            }}
            onReconnect={() => {
              void meshRef.current?.reconnectAllCallPeers();
              showCallNotice('Reconectando áudio e vídeo em tempo real...');
            }}
            onMinimize={() => setCallMinimized(true)}
            onRestore={() => setCallMinimized(false)}
            onClose={() => {
              const durationSec = Math.max(0, Math.round((Date.now() - activeCall.startedAt) / 1000));
              const hasConnectedPeer =
                activeCall.status === 'active' ||
                Object.keys(remoteStreams).length > 0 ||
                activeCall.participants.length > 1;
              if (activeCall.initiatorId === snapshot.currentUser.id) {
                emitCallLog(
                  activeCall.roomCode,
                  activeCall.mode,
                  hasConnectedPeer ? 'ended' : 'missed',
                  hasConnectedPeer ? durationSec : undefined
                );
              }
              meshRef.current?.sendCallEnd(
                activeCall.callId,
                activeCall.roomCode,
                Array.from(callTargetIds)
              );
              meshRef.current?.clearCallTracks();
              callReactionTimersRef.current.forEach((t) => window.clearTimeout(t));
              callReactionTimersRef.current = [];
              setActiveCall(null);
              setCallMinimized(false);
              setRemoteStreams({});
              setRemoteCallStates({});
              setCallStats(null);
              setCallReactions([]);
              setCallChatMessages([]);
            }}
            onAttachStream={async (stream) => {
              if (!meshRef.current) return;
              const mergedPeerIds = mergeUniquePeerIds(
                activeCall.peerIds,
                callPeers.filter((p) => p.userId !== snapshot.currentUser.id).map((p) => p.peerId)
              );
              await meshRef.current.attachLocalCallStream(stream, mergedPeerIds);
            }}
          />
        );
      })()}

      {/* Global User Directory Search Modal */}
      {showUserSearch && (
        <UserSearchModal
          currentUser={snapshot.currentUser}
          profiles={snapshot.profiles}
          peers={peers}
          followRelations={snapshot.followRelations}
          blockedUserIds={blockedUserIds}
          onClose={() => setShowUserSearch(false)}
          onMergeDirectoryProfiles={mergeDirectoryProfiles}
          onOpenProfile={(userId) => {
            setViewedProfileId(userId);
            setActiveSection('profile');
          }}
          onStartPrivateChat={openOrCreatePrivateChat}
          onRequestFollow={handleFollowRequest}
          onToggleBlockUser={handleToggleBlockUser}
        />
      )}

      {/* Group Admin & Server Modal */}
      {showGroupAdmin && currentGroup && (
        <GroupAdminModal
          group={currentGroup}
          peers={peers}
          globalPeers={globalPeers}
          globalHostPeerId={globalHostPeerId}
          profiles={snapshot.profiles}
          currentUserId={snapshot.currentUser.id}
          currentPeerId={peerId}
          isCurrentUserAdmin={isCurrentUserAdmin}
          connectionStatus={connectionStatus}
          initialTab={groupAdminInitialTab}
          onClose={() => setShowGroupAdmin(false)}
          onOpenRoomSwitcher={() => {
            setShowGroupAdmin(false);
            setSwitcherTab('contacts');
            setShowRoomSwitcher(true);
          }}
          onStartPrivateChat={(userId) => {
            setShowGroupAdmin(false);
            openOrCreatePrivateChat(userId);
          }}
          onOpenProfile={(userId) => {
            setShowGroupAdmin(false);
            setViewedProfileId(userId);
            setActiveSection('profile');
          }}
          onUpdateGroup={handleUpdateGroup}
          onTransferHost={(targetPeerId) => {
            meshRef.current?.transferHost(targetPeerId);
          }}
          onSwitchRoomCode={(newCode) => {
            const nextGroup: GroupConfig = {
              ...currentGroup,
              roomCode: newCode,
            };
            setSnapshot((prev) => {
              if (!prev) return prev;
              const oldMessages = prev.messagesByRoom[currentGroup.roomCode] || [];
              return {
                ...prev,
                activeRoomCode: newCode,
                groups: { ...prev.groups, [newCode]: nextGroup },
                messagesByRoom: { ...prev.messagesByRoom, [newCode]: oldMessages },
              };
            });
          }}
          onLeaveGroup={handleLeaveGroup}
          onDeleteGroup={handleDeleteConversation}
        />
      )}

      {/* Pappo® Settings & Tools Modal */}
      {showSettings && (
        <PappoSettingsModal
          uiSettings={uiSettings}
          snippets={pappoSnippets}
          scratchNote={pappoScratchNote}
          draftText={draftText}
          totalChats={Object.keys(snapshot.groups).length}
          totalMessages={totalMessagesCount}
          customWallpapersCount={customWallpapersCount}
          blockedUsers={blockedUsersList}
          stickers={snapshot.stickers || []}
          currentUser={snapshot.currentUser}
          vaultProfiles={vaultProfilesList}
          allProfiles={snapshot.profiles}
          networkDiagnostics={networkDiagnostics}
          initialTab={pappoSettingsTab}
          initialToolTab={pappoToolTab}
          effectiveLayoutMode={effectiveLayoutMode}
          authToken={authTokenRef.current}
          onClose={() => setShowSettings(false)}
          onUpdateUiSettings={(patch) => setUiSettings((prev) => ({ ...prev, ...patch }))}
          onResetAppearance={() => {
            setUiSettings({ ...PAPPO_DEFAULT_SETTINGS });
            notifyPappo('Aparência restaurada para o padrão Pappo®.');
          }}
          onUpdateSnippets={setPappoSnippets}
          onUpdateScratchNote={setPappoScratchNote}
          onInsertIntoComposer={(text) => {
            setExternalInsertText({ id: Date.now(), text });
            setActiveSection('chat');
            setMobileChatScreen('thread');
            notifyPappo('Texto inserido na conversa.');
          }}
          onSelectDeviceAccount={(accountId) => {
            handleSelectDeviceAccount(accountId);
            setShowSettings(false);
            notifyPappo('Conta alternada.');
          }}
          onRemoveDeviceAccount={handleRemoveDeviceAccount}
          onAddAccountSuccess={(payload) => {
            handleAuthSuccess(payload);
            setShowSettings(false);
            notifyPappo(`Conta conectada: ${payload.profile.name}`);
          }}
          onOpenProfileEditor={() => setShowPappoProfileModal(true)}
          onOptimizeNetwork={handleOptimizeNetwork}
          onRefreshNetworkDiagnostics={refreshNetworkDiagnostics}
          onToggleBlockUser={handleToggleBlockUser}
          onCreateSticker={handleCreateSticker}
          onDeleteSticker={handleDeleteSticker}
          onExportBackup={() => {
            const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
              type: 'application/json',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `pappo-backup-${currentGroup?.roomCode || 'conta'}.json`;
            a.click();
            URL.revokeObjectURL(url);
            notifyPappo('Backup exportado.');
          }}
          onImportBackup={handleImportBackupJson}
          onResetLocalData={async () => {
            await clearLocalSnapshot();
            const fresh = normalizeLoadedSnapshot(createInitialSnapshot());
            authTokenRef.current = null;
            setAuthToken(null);
            setHasSavedDeviceAccount(false);
            setVaultAccounts({ [fresh.currentUser.id]: fresh });
            setActiveAccountId(fresh.currentUser.id);
            setViewedProfileId(fresh.currentUser.id);
            setActiveSection('chat');
            setShowSettings(false);
            setHasEnteredApp(false);
          }}
          onSignOut={handleSignOutToAuthGate}
          onNotify={notifyPappo}
        />
      )}

      {/* Pappo® Profile Editor Modal */}
      {showPappoProfileModal && (
        <PappoProfileModal
          profile={snapshot.currentUser}
          allProfiles={snapshot.profiles}
          onClose={() => setShowPappoProfileModal(false)}
          onSave={(updated) => {
            handleUpdateProfile(updated);
            setShowPappoProfileModal(false);
            notifyPappo('Perfil atualizado.');
          }}
          onNotify={notifyPappo}
        />
      )}

      {/* OpenBSP Conversations, Contacts & Group Switcher Modal */}
      {showRoomSwitcher && (
        <div
          role="dialog"
          aria-label="Contatos, grupos e conversas"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            className={`w-full rounded-2xl bg-[var(--card)] border border-[var(--line)] shadow-2xl p-4 sm:p-6 space-y-4 transition-all ${
              switcherTab === 'create' ? 'max-w-2xl' : 'max-w-lg'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Conversas e Contatos</h3>
              <button
                type="button"
                onClick={() => setShowRoomSwitcher(false)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-lg bg-[var(--bg)] border border-[var(--line)] flex items-center justify-center cursor-pointer hover:bg-[var(--card2)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--bg)] border border-[var(--line)]">
              {([
                { id: 'contacts', label: 'Grupos e Contatos' },
                { id: 'create', label: 'Criar Grupo' },
                { id: 'join', label: 'Por Código' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSwitcherTab(tab.id)}
                  className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    switcherTab === tab.id
                      ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                      : 'text-[var(--mut)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {switcherTab === 'contacts' && (
              <div className="space-y-4 max-h-80 overflow-y-auto scrollbar-thin">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mut)]">
                    Grupos ({Object.values(snapshot.groups).filter((g) => g.kind === 'group').length})
                  </p>
                  {Object.values(snapshot.groups).filter((g) => g.kind === 'group').length === 0 ? (
                    <p className="text-xs text-[var(--mut)] py-2">
                      Nenhum grupo ativo. Crie um novo ou entre por código.
                    </p>
                  ) : (
                    Object.values(snapshot.groups)
                      .filter((g) => g.kind === 'group')
                      .map((grp) => {
                        const isActive = Boolean(currentGroup && grp.roomCode === currentGroup.roomCode);
                        const unread = unreadByRoom[grp.roomCode];
                        const isAdmin = grp.creatorId === snapshot.currentUser.id;
                        const confirmingGroup = confirmRemoveGroupCode === grp.roomCode;
                        return (
                          <div
                            key={grp.roomCode}
                            className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-lg border transition-colors ${
                              isActive
                                ? 'bg-primary text-primary-foreground border-transparent'
                                : 'bg-[var(--bg)] border-[var(--line)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSnapshot((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        activeRoomCode: grp.roomCode,
                                        unreadByRoom: clearRoomUnread(
                                          prev.unreadByRoom || {},
                                          grp.roomCode
                                        ),
                                      }
                                    : prev
                                );
                                setShowRoomSwitcher(false);
                                setMobileChatScreen('thread');
                                setActiveSection('chat');
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <Avatar src={grp.avatarUrl} name={grp.name} size="sm" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{grp.name}</p>
                                <p
                                  className={`text-[10px] font-mono truncate ${
                                    isActive ? 'text-white/80' : 'text-zinc-500'
                                  }`}
                                >
                                  {unread && unread.count > 0
                                    ? `${unread.count} nova(s) · ${unread.lastSenderName}`
                                    : grp.roomCode}
                                </p>
                              </div>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {unread && unread.count > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                                  {unread.count}
                                </span>
                              )}
                              {confirmingGroup ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteConversation(grp.roomCode)}
                                  className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  {isAdmin ? 'Confirmar exclusão' : 'Confirmar saída'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveGroupCode(grp.roomCode)}
                                  aria-label={isAdmin ? `Excluir grupo ${grp.name}` : `Sair do grupo ${grp.name}`}
                                  title={isAdmin ? 'Excluir grupo' : 'Sair do grupo'}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                                    isActive
                                      ? 'bg-white/20 hover:bg-rose-500 text-white'
                                      : 'bg-zinc-200/70 dark:bg-zinc-800 hover:bg-rose-500/15 hover:text-rose-500'
                                  }`}
                                >
                                  {isAdmin ? 'Excluir' : 'Sair'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>

                {Object.values(snapshot.groups).some((g) => g.kind === 'dm') && (
                  <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Conversas privadas ({Object.values(snapshot.groups).filter((g) => g.kind === 'dm').length})
                    </p>
                    {Object.values(snapshot.groups)
                      .filter((g) => g.kind === 'dm')
                      .map((grp) => {
                        const isActive = Boolean(currentGroup && grp.roomCode === currentGroup.roomCode);
                        const unread = unreadByRoom[grp.roomCode];
                        const partnerId = grp.dmParticipantIds?.find(
                          (id) => id !== snapshot.currentUser.id
                        );
                        const partner = partnerId ? snapshot.profiles[partnerId] : undefined;
                        const displayName = partner?.name || grp.name;
                        return (
                          <div
                            key={grp.roomCode}
                            className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-2xl border ${
                              isActive
                                ? 'bg-primary text-primary-foreground border-transparent'
                                : 'bg-zinc-50 dark:bg-[#202c33] border-black/[0.06] dark:border-white/[0.08]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSnapshot((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        activeRoomCode: grp.roomCode,
                                        unreadByRoom: clearRoomUnread(
                                          prev.unreadByRoom || {},
                                          grp.roomCode
                                        ),
                                      }
                                    : prev
                                );
                                setShowRoomSwitcher(false);
                                setMobileChatScreen('thread');
                                setActiveSection('chat');
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <Avatar
                                src={partner?.avatarUrl || grp.avatarUrl}
                                name={displayName}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: partner?.accentColor || '#18181b',
                                    }}
                                  />
                                  <span>{displayName}</span>
                                </p>
                                <p
                                  className={`text-[10px] truncate ${
                                    isActive ? 'text-white/80' : 'text-zinc-500'
                                  }`}
                                >
                                  {unread && unread.count > 0
                                    ? `${unread.count} nova(s) de ${unread.lastSenderName}`
                                    : 'Privada 1-a-1'}
                                </p>
                              </div>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {unread && unread.count > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                                  {unread.count}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteConversation(grp.roomCode)}
                                aria-label={`Excluir conversa com ${displayName}`}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                                  isActive
                                    ? 'bg-white/20 hover:bg-rose-500 text-white'
                                    : 'bg-zinc-200/70 dark:bg-zinc-800 hover:bg-rose-500/15 hover:text-rose-500'
                                }`}
                              >
                                Excluir
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                <div className="space-y-1.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Contatos salvos ({otherUsers.length})
                  </p>
                  {otherUsers.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4 text-center">
                      Nenhum outro perfil salvo no momento.
                    </p>
                  ) : (
                    otherUsers.map((prof) => {
                      const pref = contactPrefs[prof.id];
                      const displayName = pref?.alias || prof.name;
                      const confirmingContact = confirmRemoveContactId === prof.id;
                      return (
                        <div
                          key={prof.id}
                          className="w-full flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-black/[0.05] dark:border-white/[0.06]"
                        >
                          <button
                            type="button"
                            onClick={() => openOrCreatePrivateChat(prof.id)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <Avatar src={prof.avatarUrl} name={displayName} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      pref?.customColor || prof.accentColor || '#3b82f6',
                                  }}
                                />
                                <span>{displayName}</span>
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                @{prof.handle} · <span className="font-mono">{prof.appId}</span>
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openOrCreatePrivateChat(prof.id)}
                              className="px-3 py-1 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                            >
                              Conversar
                            </button>
                            {confirmingContact ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveContact(prof.id)}
                                className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveContactId(prof.id)}
                                aria-label={`Excluir contato ${displayName}`}
                                title="Excluir contato"
                                className="w-7 h-7 rounded-full bg-zinc-200/70 dark:bg-zinc-800 hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {switcherTab === 'create' && (
              <CreateGroupModal
                embedded
                currentUser={snapshot.currentUser}
                contacts={otherUsers}
                onlineUserIds={
                  new Set([
                    ...globalPeers.map((p) => p.userId).filter(Boolean),
                    ...peers.map((p) => p.userId).filter(Boolean),
                  ])
                }
                currentPeerId={peerId}
                initialCode={newGroupCodeInput}
                onCancel={() => setShowRoomSwitcher(false)}
                onNotify={notifyPappo}
                onCreate={(created) => {
                  const welcomeMsg: ChatMessage = {
                    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    roomCode: created.roomCode,
                    senderId: snapshot.currentUser.id,
                    senderName: snapshot.currentUser.name,
                    senderHandle: snapshot.currentUser.handle,
                    senderAvatar: snapshot.currentUser.avatarUrl,
                    text: `Grupo "${created.name}" criado por ${snapshot.currentUser.name}. Código: ${created.roomCode}.`,
                    textStyle: 'normal',
                    bubbleEffect: 'none',
                    screenEffect: 'none',
                    timestamp: Date.now(),
                    attachments: [],
                    reactions: {},
                    systemEvent: true,
                    deliveredTo: [snapshot.currentUser.id],
                    readBy: [snapshot.currentUser.id],
                  };
                  setSnapshot((prev) =>
                    prev
                      ? {
                          ...prev,
                          activeRoomCode: created.roomCode,
                          groups: { ...prev.groups, [created.roomCode]: created },
                          messagesByRoom: {
                            ...prev.messagesByRoom,
                            [created.roomCode]: [welcomeMsg],
                          },
                        }
                      : prev
                  );
                  sendAndPersistChatEvent(
                    { kind: 'group:config', config: created },
                    { roomGroup: created, targetUserIds: created.memberIds }
                  );
                  sendAndPersistChatEvent(
                    { kind: 'chat:message', message: welcomeMsg },
                    { roomGroup: created, targetUserIds: created.memberIds }
                  );
                  setNewGroupNameInput('');
                  setNewGroupCodeInput(generateRoomCode('PLS'));
                  setShowRoomSwitcher(false);
                  setMobileChatScreen('thread');
                  setActiveSection('chat');
                }}
              />
            )}

            {switcherTab === 'join' && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="switch-code"
                    className="block text-xs font-medium text-[var(--mut)] mb-1"
                  >
                    Código de acesso do grupo
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="switch-code"
                      type="text"
                      value={newRoomCodeInput}
                      onChange={(e) => setNewRoomCodeInput(e.target.value.toUpperCase())}
                      placeholder="PLS-XXXX-XX"
                      className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line)] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRoomSwitcher(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--card2)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const code = normalizeRoomCode(newRoomCodeInput);
                      if (!code) return;
                      const grp: GroupConfig = snapshot.groups[code]
                        ? {
                            ...snapshot.groups[code],
                            memberIds: Array.from(
                              new Set([
                                ...(snapshot.groups[code].memberIds || []),
                                snapshot.currentUser.id,
                              ])
                            ),
                          }
                        : {
                            roomCode: code,
                            kind: 'group',
                            name: `Grupo ${code}`,
                            description: 'Conectado por código.',
                            avatarUrl: '',
                            creatorId: '',
                            memberIds: [snapshot.currentUser.id],
                            hostPeerId: peerId,
                            accentColor: 'emerald',
                            wallpaper: 'minimal',
                            allowMedia: true,
                            allowCalls: true,
                            requireApproval: false,
                            createdAt: Date.now(),
                          };
                      setSnapshot({
                        ...snapshot,
                        activeRoomCode: code,
                        groups: { ...snapshot.groups, [code]: grp },
                        messagesByRoom: {
                          ...snapshot.messagesByRoom,
                          [code]: snapshot.messagesByRoom[code] || [],
                        },
                      });
                      sendAndPersistChatEvent(
                        { kind: 'group:config', config: grp },
                        { roomGroup: grp }
                      );
                      if (authTokenRef.current) {
                        fetch(`/api/chat/rooms/${encodeURIComponent(code)}/messages`, {
                          headers: { Authorization: `Bearer ${authTokenRef.current}` },
                        })
                          .then((res) => (res.ok ? res.json() : null))
                          .then(
                            (
                              data: {
                                ok?: boolean;
                                group?: GroupConfig | null;
                                messages?: ChatMessage[];
                              } | null
                            ) => {
                              if (!data?.ok) return;
                              setSnapshot((prev) => {
                                if (!prev) return prev;
                                const nextMsgs = Array.isArray(data.messages)
                                  ? mergeMessageHistory(
                                      prev.messagesByRoom[code] || [],
                                      data.messages
                                    )
                                  : prev.messagesByRoom[code] || [];
                                return {
                                  ...prev,
                                  groups: data.group
                                    ? {
                                        ...prev.groups,
                                        [code]: mergeGroupConfigForUser(
                                          prev.groups[code],
                                          { ...data.group, roomCode: code },
                                          prev.currentUser.id,
                                          prev.profiles
                                        ),
                                      }
                                    : prev.groups,
                                  messagesByRoom: {
                                    ...prev.messagesByRoom,
                                    [code]: nextMsgs,
                                  },
                                };
                              });
                            }
                          )
                          .catch(() => {});
                      }
                      setNewRoomCodeInput('');
                      setShowRoomSwitcher(false);
                      setMobileChatScreen('thread');
                      setActiveSection('chat');
                    }}
                    className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                  >
                    Entrar no grupo
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
