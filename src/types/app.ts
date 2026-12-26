export type ThemeMode = 'auto' | 'dark' | 'light';
export type AccentColorId = 'violet' | 'pink' | 'blue' | 'emerald' | 'amber';
export type AccentPresetId = AccentColorId;

export type BubbleEffect = 'none' | 'slam' | 'loud' | 'gentle' | 'invisible';
export type ScreenEffect = 'none' | 'confetti' | 'hearts' | 'fire' | 'stars' | 'pulse';
export type TextStyleType = 'normal' | 'bold' | 'editorial' | 'mono' | 'gradient';
export type VoiceEffectType =
  | 'normal'
  | 'deep'
  | 'chipmunk'
  | 'robot'
  | 'space'
  | 'radio'
  | 'studio'
  | 'alien'
  | 'megaphone'
  | 'underwater'
  | 'whisper'
  | 'crystal';

export type TapbackEmoji = '👍' | '❤️' | '😂' | '😮' | '😢' | '🙏' | '👎' | '‼️' | '❓';

export interface ThoughtBubble {
  text: string;
  emoji?: string;
  createdAt: number;
  expiresAt: number;
  durationLabel: string;
}

export interface ProfileLinkItem {
  id: string;
  title: string;
  url: string;
}

export type VerifiedPalette = 'aurora' | 'gold' | 'prism' | 'ocean';
export type AvatarFrameStyle = 'circle' | 'squircle' | 'ring-glow';
export type ProfileLayoutMode = 'grid-3' | 'grid-2' | 'list';

export interface UserProfile {
  id: string;
  appId: string; // Unique user identification code inside the app (e.g. USR-8492-K)
  name: string;
  handle: string;
  handleEditedCount?: number; // @handle can only be changed once (0 -> 1)
  bio: string;
  avatarUrl: string;
  avatarFrame?: AvatarFrameStyle;
  coverUrl?: string;
  coverPreset?: string;
  coverPositionY?: number; // 0..100 vertical focal point
  location?: string;
  links?: ProfileLinkItem[];
  gridAspect?: '1:1' | '4:5';
  profileLayout?: ProfileLayoutMode;
  postCategories?: Record<string, string>; // postId -> category label
  pinnedPostIds?: string[];
  postOrder?: string[];
  accentColor: string; // Personal color displayed in chat & profile
  isPrivate: boolean;
  isVerified?: boolean;
  verifiedPalette?: VerifiedPalette;
  followerCount?: number;
  joinedAt: number;
  quickStatus?: string;
  email?: string;
  phone?: string;
  status?: 'online' | 'away' | 'busy' | 'offline';
  thoughtBubble?: ThoughtBubble | null;
}

export interface PeerNode {
  peerId: string;
  userId: string;
  appId?: string;
  name: string;
  handle: string;
  avatarUrl: string;
  accentColor?: string;
  joinedAt: number;
  lastHeartbeat: number;
  latencyMs?: number;
  connectionScore?: number; // 0..100 computed connection health
  networkType?: string; // e.g. 4g, wifi, ethernet
  isHost: boolean;
  connectionType: 'host' | 'webrtc' | 'relay';
  deviceLabel: string;
}

export interface StickerItem {
  id: string;
  ownerId: string;
  name: string;
  dataUrl: string;
  createdAt: number;
}

export interface UnreadRoomInfo {
  count: number;
  lastSenderId: string;
  lastSenderName: string;
  lastSenderColor?: string;
  lastSenderAvatar?: string;
  lastMessageAt: number;
}

export interface ChatAttachment {
  id: string;
  kind: 'image' | 'video' | 'file' | 'audio' | 'sticker';
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  durationSec?: number;
  voiceEffect?: VoiceEffectType;
  waveform?: number[];
  codeTransferId?: string;
  codeCodec?: 'b64' | 'gz64';
  codeChecksum?: string;
  codeLength?: number;
  codePacket?: string;
  codeRatio?: number;
  transferProgress?: number; // 0..100 while streaming code chunks
  transferError?: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface ChatPoll {
  question: string;
  options: PollOption[];
  allowMultiple: boolean;
}

export interface SharedPostPreview {
  postId: string;
  authorName: string;
  authorHandle: string;
  caption: string;
  imageUrl?: string;
  textCardBg?: string;
}

export interface ChatLocationPayload {
  label: string;
  lat: number;
  lng: number;
}

export interface ChatChecklistItem {
  id: string;
  text: string;
  checkedBy: string[];
}

export interface ChatChecklistPayload {
  title: string;
  items: ChatChecklistItem[];
}

export interface ChatSharedContactPayload {
  userId: string;
  name: string;
  handle: string;
  appId: string;
  avatarUrl?: string;
  accentColor?: string;
  bio?: string;
}

export type ChatGameType = 'tictactoe' | 'connect4' | 'rps' | 'memory';
export type ChatGameSide = 'alfa' | 'omega';

export interface ChatGamePayload {
  gameId: string;
  type: ChatGameType;
  mode: '1v1' | 'team';
  title: string;
  status: 'playing' | 'won' | 'draw';
  teamAlfa: { name: string; playerIds: string[] };
  teamOmega: { name: string; playerIds: string[] };
  openOpponent?: boolean;
  turnSide: ChatGameSide;
  winnerSide?: ChatGameSide | 'draw';
  scores: { alfa: number; omega: number };
  round: number;
  board?: (ChatGameSide | null)[];
  winningIndices?: number[];
  rpsChoices?: Record<string, 'rock' | 'paper' | 'scissors'>;
  rpsLastReveal?: {
    alfaPick: 'rock' | 'paper' | 'scissors';
    omegaPick: 'rock' | 'paper' | 'scissors';
    winnerSide: ChatGameSide | 'draw';
  };
  memoryCards?: string[];
  memoryMatched?: number[];
  memoryFlipped?: number[];
  memoryPairs?: { alfa: number; omega: number };
  lastMoveBy?: string;
  lastMoveName?: string;
  updatedAt: number;
}

export interface ChatLuckyDrawPayload {
  title: string;
  options: string[];
  winner: string;
  winnerIndex: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  roomCode: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  senderAvatar: string;
  senderColor?: string;
  text: string;
  timestamp: number;
  editedAt?: number;
  expiresAt?: number; // Self-destruct timestamp
  selfDestructSec?: number;
  onceView?: boolean;
  openedBy?: string[];
  starredBy?: string[];
  forwardedFrom?: string;
  location?: ChatLocationPayload;
  textStyle: TextStyleType;
  bubbleEffect: BubbleEffect;
  screenEffect: ScreenEffect;
  attachments: ChatAttachment[];
  replyTo?: {
    messageId: string;
    senderName: string;
    textPreview: string;
  };
  reactions: Record<string, string[]>;
  pinned?: boolean;
  poll?: ChatPoll;
  checklist?: ChatChecklistPayload;
  sharedContact?: ChatSharedContactPayload;
  sharedPost?: SharedPostPreview;
  highlightCard?: {
    title?: string;
    theme: 'aurora' | 'sunset' | 'emerald' | 'midnight' | 'ocean';
    emoji?: string;
  };
  countdown?: {
    title: string;
    targetTimestamp: number;
  };
  game?: ChatGamePayload;
  luckyDraw?: ChatLuckyDrawPayload;
  codeBlock?: {
    language: string;
    code: string;
    title?: string;
  };
  eventCard?: {
    title: string;
    dateTime: string;
    location?: string;
    description?: string;
    rsvp: {
      going: string[];
      maybe: string[];
      declined: string[];
    };
  };
  moodCheck?: {
    prompt: string;
    options: Array<{ id: string; emoji: string; label: string; voterIds: string[] }>;
  };
  note?: {
    title: string;
    body: string;
  };
  reminder?: {
    title: string;
    when: string;
  };
  callLog?: {
    mode: 'audio' | 'video';
    status: 'started' | 'ended' | 'missed' | 'rejected';
    durationSec?: number;
  };
  systemEvent?: boolean;
  deliveredTo: string[];
  readBy: string[];
}

export type GroupWallpaper =
  | 'minimal'
  | 'gradient'
  | 'grid'
  | 'midnight'
  | 'warm'
  | 'aurora-mesh'
  | 'cosmos'
  | 'ocean-depth'
  | 'botanical'
  | 'cyber-grid'
  | 'sunset-silk'
  | 'obsidian-glass'
  | 'sakura';

export interface GroupCustomWallpaper {
  type: 'preset' | 'color' | 'image';
  presetId?: string;
  color?: string;
  image?: string;
  pattern?: 'none' | 'dots' | 'grid' | 'diagonal';
  dim?: number;
  blur?: number;
  fit?: 'cover' | 'contain' | 'tile';
}

export interface GroupConfig {
  roomCode: string;
  kind: 'group' | 'dm';
  dmParticipantIds?: string[]; // Exactly 2 userIds for private 1-on-1 chats
  name: string;
  description: string;
  rules?: string;
  pinnedAnnouncement?: string;
  themeEmoji?: string;
  avatarUrl: string;
  coverUrl?: string;
  coverPreset?: string;
  creatorId: string;
  adminIds?: string[];
  memberIds?: string[];
  removedMemberIds?: string[];
  adminOnly?: boolean;
  onlyAdminsEditInfo?: boolean;
  onlyAdminsAddMembers?: boolean;
  inviteLocked?: boolean;
  slowModeSec?: number;
  maxMembers?: number;
  tags?: string[];
  disappearSec?: number;
  memberNicknames?: Record<string, string>;
  hostPeerId: string;
  accentColor: 'blue' | 'emerald' | 'indigo' | 'rose' | 'amber' | 'zinc';
  wallpaper: GroupWallpaper;
  customWallpaper?: GroupCustomWallpaper;
  bubbleStyle?: 'classic' | 'glass' | 'minimal';
  chatFontScale?: 'sm' | 'md' | 'lg';
  allowMedia: boolean;
  allowCalls: boolean;
  requireApproval: boolean;
  createdAt: number;
  updatedAt?: number;
}

export type ImageFilterId =
  | 'original'
  | 'noir'
  | 'sepia'
  | 'cinema'
  | 'vivid'
  | 'cool'
  | 'matte'
  | 'clarendon'
  | 'gingham'
  | 'lofi'
  | 'valencia'
  | 'warm';

export type TextureOverlayId = 'none' | 'grain' | 'vignette' | 'dust' | 'lightleak' | 'frame';

export interface PostComment {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  text: string;
  timestamp: number;
  likedBy?: string[];
  replyToCommentId?: string;
  replyToAuthorId?: string;
  replyToAuthorName?: string;
  stickerUrl?: string;
  stickerName?: string;
}

export interface SocialPost {
  id: string;
  authorId: string;
  kind: 'media' | 'text';
  mediaUrl?: string;
  mediaUrls?: string[];
  mediaType?: 'image' | 'video';
  aspectRatio?: number; // e.g. 1, 0.8 (4:5), 1.91
  isReel?: boolean;
  musicUrl?: string;
  poll?: ChatPoll;
  filterId: ImageFilterId;
  textureId?: TextureOverlayId;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  gridCropX?: number;
  gridCropY?: number;
  textCardBg?: string;
  textCardAlign?: 'left' | 'center';
  caption: string;
  category?: string;
  timestamp: number;
  editedAt?: number;
  expiresAt?: number; // Optional user-selected expiration time
  durationLabel?: string;
  likedBy: string[];
  savedBy: string[];
  repostedBy: string[]; // Users who reposted this publication
  comments: PostComment[];
  commentsDisabled?: boolean;
  pinnedCommentIds?: string[];
}

export interface StoryItem {
  id: string;
  authorId: string;
  kind: 'image' | 'video' | 'text';
  mediaUrl?: string;
  filterId: ImageFilterId;
  text?: string;
  bgGradient?: string;
  timestamp: number;
  expiresAt?: number;
  durationLabel?: string;
  viewedBy: string[];
  highlightTitle?: string;
}

export interface HighlightCollection {
  id: string;
  ownerId: string;
  title: string;
  coverUrl?: string;
  coverColor: string;
  storyIds: string[];
}

export type FollowStatus = 'none' | 'pending' | 'accepted';

export interface FollowRelation {
  fromUserId: string;
  toUserId: string;
  status: Exclude<FollowStatus, 'none'>;
  timestamp: number;
}

export type NotificationType =
  | 'follow'
  | 'follow_accept'
  | 'like'
  | 'comment'
  | 'repost'
  | 'post'
  | 'story'
  | 'mention';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  fromUserId: string;
  fromName: string;
  fromHandle: string;
  fromAvatar: string;
  postId?: string;
  text?: string;
  timestamp: number;
  read: boolean;
}

export interface QuickReplySnippet {
  id: string;
  shortcut: string;
  label: string;
  text: string;
}

export interface ContactPreference {
  alias?: string;
  customColor?: string;
  muted?: boolean;
}

export type NeuralOptimizationMode = 'auto-neural' | 'max-speed' | 'eco-battery';

export interface NeuralCallQualityStats {
  rttMs: number | null;
  bitrateKbps: number;
  packetLossPct: number;
  qualityLabel: 'Excelente' | 'Estável' | 'Adaptativa';
  activePeers?: number;
  recommendedPreset?: 'hd' | 'fluid';
}

export interface AccountSettings {
  theme: ThemeMode;
  accentPreset?: AccentColorId;
  startView?: 'profile' | 'feed' | 'chat';
  fontScale: 'compact' | 'standard' | 'comfortable';
  glassIntensity: 'subtle' | 'liquid';
  soundEnabled: boolean;
  compactMessages: boolean;
  dndMode: boolean;
  showTypingStatus: boolean;
  showReadReceipts: boolean;
  allowPrivateMessagesFrom: 'everyone' | 'followers';
  autoRevealInvisibleInk: boolean;
  quickReplies: QuickReplySnippet[];
  blockedUserIds: string[];
  removedContactIds?: string[];
  mutedRoomCodes: string[];
  pinnedRoomCodes?: string[];
  mutedNotificationUserIds?: string[];
  hideExploreSuggestions?: boolean;
  neuralOptimizationMode?: NeuralOptimizationMode;
  contactPrefs: Record<string, ContactPreference>;
}

export interface HostMigrationLogItem {
  id: string;
  text: string;
  timestamp: number;
}

export interface RemoteCallMediaState {
  micMuted?: boolean;
  camOff?: boolean;
  screenSharing?: boolean;
  speaking?: boolean;
  handRaised?: boolean;
}

export interface ActiveCallState {
  callId: string;
  roomCode: string;
  groupName?: string;
  mode: 'audio' | 'video';
  initiatorId: string;
  callerPeerId?: string;
  peerIds?: string[];
  startedAt: number;
  participants: string[];
  status: 'ringing' | 'active';
}

