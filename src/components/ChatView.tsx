import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  ArrowUp,
  BarChart2,
  Bell,
  BellOff,
  Bold,
  Braces,
  CalendarPlus,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code,
  Code2,
  Copy,
  Crown,
  Dices,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Forward,
  Gamepad2,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Italic,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  Megaphone,
  Mic,
  Paintbrush,
  Palette,
  PanelRight,
  Pause,
  Pencil,
  Phone,
  PhoneMissed,
  Pin,
  Play,
  Plus,
  Reply,
  Search,
  SendHorizontal,
  Settings2,
  ShieldCheck,
  Smile,
  SmilePlus,
  Sparkles,
  Star,
  Sticker,
  StickyNote,
  Strikethrough,
  Timer,
  Users,
  Trash2,
  Type,
  UserPlus,
  Video,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  BubbleEffect,
  ChatAttachment,
  ChatChecklistPayload,
  ChatGamePayload,
  ChatGameSide,
  ChatGameType,
  ChatLocationPayload,
  ChatLuckyDrawPayload,
  ChatMessage,
  ChatSharedContactPayload,
  ContactPreference,
  GroupConfig,
  PeerNode,
  QuickReplySnippet,
  ScreenEffect,
  StickerItem,
  TapbackEmoji,
  TextStyleType,
  UnreadRoomInfo,
  UserProfile,
  VoiceEffectType,
} from '../types/app';
import { Avatar } from './Avatar';
import { ChatGameCard } from './ChatGameCard';
import { LinkPreviewCard } from './LinkPreviewCard';
import { ResilientVideo } from './ResilientVideo';
import { SketchPadModal } from './SketchPadModal';
import { StickerMakerModal } from './StickerMakerModal';
import { UniversalPreviewModal, type UniversalPreviewState } from './UniversalPreviewModal';
import type { GroupStudioTab } from './GroupAdminModal';
import {
  formatCompactGroupSubtitle,
  getActiveGroupMemberIds,
  getGroupAdminsList,
  getGroupCoverStyle,
  getGroupProtectionSummary,
  getSlowModeRemainingSec,
  isGroupAdmin,
  isGroupCreator,
} from '../utils/groupManager';
import {
  CHAT_GAME_LABELS,
  createInitialGameState,
  type RpsChoice,
} from '../utils/chatGames';
import {
  EMOJI_CATEGORIES,
  loadRecentEmojis,
  recordRecentEmoji,
  type EmojiCategoryId,
} from '../utils/emojiCatalog';
import {
  formatAttachmentPreviewLabel,
  inferAttachmentKind,
  isMessageActive,
  isSafeMediaUrl,
  isUserOnlineInMesh,
  resolveMessageSenderName,
} from '../utils/meshProtocol';
import { resolveMobileComposerVisibility } from '../utils/viewportLayout';
import {
  PAPPO_DEFAULT_BUBBLE_STYLE,
  PAPPO_DEFAULT_SETTINGS,
  PAPPO_DEFAULT_WALLPAPER,
  PAPPO_QUICK_REPLIES,
  PAPPO_SOLID_SWATCHES,
  PAPPO_WALLPAPERS,
  compressWallpaperDataUrl,
  contrastTextFor,
  extractFirstUrl,
  formatBytesCompact,
  isTextPreviewableFilename,
  parseInlineMarkdownTokens,
  type PappoBubbleStyleConfig,
  type PappoUiSettings,
  type PappoWallpaperConfig,
} from '../utils/pappoTools';
import {
  VOICE_EFFECTS,
  computeWaveformFromDataUrl,
  defaultWaveform,
  mimeToAudioExt,
  pickSupportedAudioMimeType,
  playAudioWithVoiceEffect,
} from '../utils/voiceEffects';
import {
  dataUrlToCodePacket,
  decodeCodePacket,
  fileToCodePacket,
  formatCodePreviewSnippet,
  isPappoCodePacket,
  summarizeCodePacket,
  type CodePacketSummary,
} from '../utils/fileCodeEngine';

const QUICK_REACTIONS: TapbackEmoji[] = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function fmtDateGroup(ts: number): string {
  const today = startOfDay(Date.now());
  const day = startOfDay(ts);
  if (day === today) return 'Hoje';
  if (day === today - 86400000) return 'Ontem';
  return new Date(ts).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function fmtMsgTime(ts: number, fmt: '24h' | '12h'): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: fmt === '12h',
  });
}

function formatMessageTextPlain(text: string): string {
  return String(text || '').replace(/[*_~`]/g, '');
}

const SELF_DESTRUCT_OPTIONS: { sec: number; label: string; short: string }[] = [
  { sec: 0, label: 'Desativado', short: '' },
  { sec: 10, label: '10 segundos', short: '10s' },
  { sec: 60, label: '1 minuto', short: '1m' },
  { sec: 300, label: '5 minutos', short: '5m' },
  { sec: 3600, label: '1 hora', short: '1h' },
  { sec: 86400, label: '24 horas', short: '24h' },
];

function fmtSelfDestructLabel(sec?: number): string {
  if (!sec || sec <= 0) return '';
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h`;
  return `${Math.round(sec / 86400)}d`;
}

function getOnceViewContentLabel(msg: ChatMessage): string {
  if (msg.attachments?.some((a) => a.kind === 'image')) return 'Foto';
  if (msg.attachments?.some((a) => a.kind === 'video')) return 'Vídeo';
  if (msg.attachments?.some((a) => a.kind === 'audio')) return 'Áudio';
  if (msg.attachments?.length) return 'Arquivo';
  if (msg.location) return 'Localização';
  return 'Mensagem';
}

const SpoilerChip: React.FC<{ isOwn?: boolean; children: React.ReactNode }> = ({
  isOwn,
  children,
}) => {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed((v) => !v);
      }}
      title={revealed ? 'Toque para ocultar' : 'Spoiler — toque para revelar'}
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 mx-0.5 text-left transition-all cursor-pointer select-none ${
        revealed
          ? isOwn
            ? 'bg-white/15 text-inherit'
            : 'bg-muted/80 text-inherit'
          : isOwn
          ? 'bg-white/25 hover:bg-white/35 text-transparent border border-white/15'
          : 'bg-foreground/15 hover:bg-foreground/25 text-transparent border border-border/60'
      }`}
    >
      <span className={revealed ? 'opacity-100' : 'blur-[5px] opacity-0 select-none'}>
        {children}
      </span>
    </button>
  );
};

const FormattedText: React.FC<{
  text: string;
  enableMarkdown: boolean;
  highlightQuery?: string;
  isOwn?: boolean;
}> = ({ text, enableMarkdown, highlightQuery, isOwn }) => {
  const tokens = useMemo(
    () => parseInlineMarkdownTokens(text, enableMarkdown),
    [text, enableMarkdown]
  );

  const renderWithHighlight = (value: string, keyPrefix: string) => {
    const q = (highlightQuery || '').trim();
    if (!q) return value;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = value.split(new RegExp(`(${escaped})`, 'ig'));
    return parts.map((part, idx) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark key={`${keyPrefix}-${idx}`} className="bg-amber-300/85 text-slate-900 rounded px-0.5">
          {part}
        </mark>
      ) : (
        <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>
      )
    );
  };

  return (
    <div className="whitespace-pre-wrap break-words leading-relaxed">
      {tokens.map((tok, i) => {
        if (tok.type === 'bold') {
          return <strong key={i}>{renderWithHighlight(tok.value, `b${i}`)}</strong>;
        }
        if (tok.type === 'italic') {
          return <em key={i}>{renderWithHighlight(tok.value, `i${i}`)}</em>;
        }
        if (tok.type === 'strike') {
          return <del key={i}>{renderWithHighlight(tok.value, `s${i}`)}</del>;
        }
        if (tok.type === 'spoiler') {
          return (
            <SpoilerChip key={i} isOwn={isOwn}>
              {renderWithHighlight(tok.value, `sp${i}`)}
            </SpoilerChip>
          );
        }
        if (tok.type === 'code') {
          return (
            <code key={i} className="msg-code">
              {tok.value}
            </code>
          );
        }
        if (tok.type === 'pre') {
          return (
            <pre key={i} className="msg-pre">
              {tok.value}
            </pre>
          );
        }
        if (tok.type === 'link') {
          return (
            <a
              key={i}
              href={tok.href}
              target="_blank"
              rel="noopener noreferrer"
              className="msg-link"
              onClick={(e) => e.stopPropagation()}
            >
              {tok.value}
            </a>
          );
        }
        return <React.Fragment key={i}>{renderWithHighlight(tok.value, `t${i}`)}</React.Fragment>;
      })}
    </div>
  );
};

const AudioBubblePlayer: React.FC<{
  attachment: ChatAttachment;
  isOwn: boolean;
}> = ({ attachment, isOwn }) => {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [activeEffect, setActiveEffect] = useState<VoiceEffectType>(
    attachment.voiceEffect ?? 'normal'
  );
  const [showEffectList, setShowEffectList] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setActiveEffect(attachment.voiceEffect ?? 'normal');
  }, [attachment.voiceEffect, attachment.id]);

  useEffect(() => () => stopRef.current?.(), []);

  const startPlaybackWith = async (effectToPlay: VoiceEffectType, speedToPlay: 1 | 1.5 | 2) => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(true);
    setProgress(0);
    try {
      const handle = await playAudioWithVoiceEffect(
        attachment.dataUrl,
        effectToPlay,
        speedToPlay,
        () => {
          setPlaying(false);
          setProgress(0);
          stopRef.current = null;
        },
        (p) => setProgress(p)
      );
      stopRef.current = handle.stop;
    } catch {
      setPlaying(false);
      setProgress(0);
    }
  };

  const toggle = async () => {
    if (playing) {
      stopRef.current?.();
      stopRef.current = null;
      setPlaying(false);
      setProgress(0);
      return;
    }
    await startPlaybackWith(activeEffect, speed);
  };

  const activeEffectMeta = VOICE_EFFECTS.find((ef) => ef.id === activeEffect);
  const bars =
    attachment.waveform && attachment.waveform.length > 0
      ? attachment.waveform
      : defaultWaveform(20);
  const durSec = Math.max(1, Math.round(attachment.durationSec || 4));
  const durStr = `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-1.5 min-w-[215px] max-w-[290px]">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pausar áudio' : 'Ouvir áudio'}
          className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
            isOwn ? 'bg-white/20 text-current' : 'bg-primary text-primary-foreground'
          }`}
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>
        <div className="flex-1 flex items-center gap-[3px] h-6 overflow-hidden">
          {bars.slice(0, 20).map((amp, idx) => {
            const active = progress > 0 && idx / 20 <= progress;
            const h = Math.max(6, Math.min(22, Math.round(amp * 22)));
            return (
              <span
                key={idx}
                style={{ height: `${h}px` }}
                className={`w-[3px] rounded-full transition-colors ${
                  active
                    ? isOwn
                      ? 'bg-current'
                      : 'bg-primary'
                    : isOwn
                    ? 'bg-current/35'
                    : 'bg-muted-foreground/35'
                }`}
              />
            );
          })}
        </div>
        <div className="flex flex-col items-end shrink-0 gap-0.5">
          <span className="text-[10.5px] font-mono opacity-80 tabular-nums">{durStr}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowEffectList((v) => !v)}
              aria-label="Modificar efeito de voz"
              title="Modificar voz na reprodução"
              className={`h-4 px-1 rounded-full inline-flex items-center gap-0.5 text-[9.5px] font-semibold cursor-pointer transition-opacity ${
                activeEffect !== 'normal'
                  ? isOwn
                    ? 'bg-white/25 text-current opacity-100'
                    : 'bg-primary/15 text-primary opacity-100'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Wand2 className="w-2.5 h-2.5" />
              {activeEffect !== 'normal' && (
                <span>{activeEffectMeta?.label ?? activeEffect}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextSpeed: 1 | 1.5 | 2 = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
                setSpeed(nextSpeed);
                if (playing) void startPlaybackWith(activeEffect, nextSpeed);
              }}
              className="text-[9.5px] font-mono opacity-75 hover:opacity-100 cursor-pointer"
            >
              {speed}×
            </button>
          </div>
        </div>
      </div>

      {showEffectList && (
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5 pt-0.5">
          {VOICE_EFFECTS.map((ef) => (
            <button
              key={ef.id}
              type="button"
              onClick={() => {
                setActiveEffect(ef.id);
                setShowEffectList(false);
                void startPlaybackWith(ef.id, speed);
              }}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeEffect === ef.id
                  ? isOwn
                    ? 'bg-white text-zinc-900'
                    : 'bg-primary text-primary-foreground'
                  : isOwn
                  ? 'bg-white/15 hover:bg-white/25 text-current'
                  : 'bg-secondary hover:bg-accent text-foreground'
              }`}
            >
              {ef.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface ChatViewProps {
  group: GroupConfig;
  allGroups?: GroupConfig[];
  messagesByRoom?: Record<string, ChatMessage[]>;
  pinnedRoomCodes?: string[];
  globalPeers?: PeerNode[];
  globalHostPeerId?: string | null;
  connectionStatus?: 'connecting' | 'connected' | 'reconnecting';
  latencyMs?: number;
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  messages: ChatMessage[];
  peers: PeerNode[];
  typingUsers: Record<string, string>;
  quickReplies: QuickReplySnippet[];
  stickers: StickerItem[];
  unreadTotalCount?: number;
  unreadByRoom?: Record<string, UnreadRoomInfo>;
  compactMessages: boolean;
  autoRevealInvisibleInk: boolean;
  isCurrentUserAdmin: boolean;
  blockedUserIds: string[];
  removedContactIds?: string[];
  mutedRoomCodes: string[];
  contactPrefs: Record<string, ContactPreference>;
  canDeleteRoom: boolean;
  uiSettings?: PappoUiSettings;
  effectiveLayoutMode?: 'desktop' | 'mobile';
  isKeyboardOpen?: boolean;
  wallpapers?: Record<string, PappoWallpaperConfig>;
  bubbleStyles?: Record<string, PappoBubbleStyleConfig>;
  onUpdateWallpaper?: (roomCode: string, wp: PappoWallpaperConfig) => void;
  onUpdateBubbleStyle?: (roomCode: string, bs: PappoBubbleStyleConfig) => void;
  onApplyVisualToAll?: (wp: PappoWallpaperConfig, bs: PappoBubbleStyleConfig) => void;
  onResetRoomVisual?: (roomCode: string) => void;
  onOpenTools?: (toolTab?: 'snippets' | 'calc' | 'analyzer' | 'gen' | 'conv' | 'notes') => void;
  onDraftChange?: (text: string) => void;
  externalInsertText?: { id: number; text: string } | null;
  onNotify?: (msg: string) => void;
  onExitConversation?: () => void;
  onSelectRoom?: (roomCode: string) => void;
  onTogglePinRoom?: (roomCode: string) => void;
  onUpdateGroup?: (updated: GroupConfig) => void;
  onSendMessage: (payload: {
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
  }) => void;
  onGameAction?: (
    messageId: string,
    action: {
      action: 'move' | 'join-team' | 'rematch';
      cellIndex?: number;
      column?: number;
      rpsPick?: RpsChoice;
      side?: ChatGameSide;
    }
  ) => void;
  onToggleChecklistItem?: (messageId: string, itemId: string) => void;
  onEventRsvp?: (messageId: string, status: 'going' | 'maybe' | 'declined') => void;
  onMoodVote?: (messageId: string, optionId: string) => void;
  onMarkOnceOpened?: (roomCode: string, messageId: string) => void;
  onToggleStarMessage?: (messageId: string) => void;
  onForwardMessage?: (targetRoomCode: string, msg: ChatMessage) => void;
  onCreateSticker: (sticker: StickerItem) => void;
  onOpenStickerSettings: () => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onUpdateCodeBlock?: (messageId: string, newCode: string, language: string, title?: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: TapbackEmoji) => void;
  onTogglePin: (messageId: string) => void;
  onVotePoll: (messageId: string, optionId: string) => void;
  onTypingChange: (isTyping: boolean) => void;
  onStartCall: (mode: 'audio' | 'video') => void;
  onOpenGroupAdmin: (initialTab?: GroupStudioTab) => void;
  onOpenConversationsModal: () => void;
  onStartPrivateChat: (userId: string) => void;
  onClearConversation: (roomCode: string) => void;
  onDeleteConversation: (roomCode: string) => void;
  onLeaveGroup: (roomCode: string) => void;
  onRemoveContact: (userId: string) => void;
  onToggleMuteRoom: (roomCode: string) => void;
  onToggleBlockUser: (userId: string) => void;
  onUpdateContactPref: (userId: string, pref: ContactPreference) => void;
  onOpenProfile: (userId: string) => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  group,
  allGroups = [],
  pinnedRoomCodes = [],
  globalPeers = [],
  connectionStatus = 'connected',
  currentUser,
  profiles,
  messages,
  peers,
  typingUsers,
  stickers,
  isCurrentUserAdmin,
  mutedRoomCodes,
  contactPrefs,
  canDeleteRoom,
  uiSettings = PAPPO_DEFAULT_SETTINGS,
  effectiveLayoutMode,
  isKeyboardOpen = false,
  wallpapers = {},
  bubbleStyles = {},
  onUpdateWallpaper,
  onUpdateBubbleStyle,
  onApplyVisualToAll,
  onResetRoomVisual,
  onOpenTools,
  onDraftChange,
  externalInsertText,
  onNotify,
  onExitConversation,
  onTogglePinRoom,
  onSendMessage,
  onGameAction,
  onToggleChecklistItem,
  onEventRsvp,
  onMoodVote,
  onMarkOnceOpened,
  onToggleStarMessage,
  onForwardMessage,
  onCreateSticker,
  onEditMessage,
  onUpdateCodeBlock,
  onDeleteMessage,
  onToggleReaction,
  onTogglePin,
  onVotePoll,
  onTypingChange,
  onStartCall,
  onOpenGroupAdmin,
  onClearConversation,
  onDeleteConversation,
  onLeaveGroup,
  onToggleMuteRoom,
  onOpenProfile,
}) => {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);

  // Popovers & Drawers
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiCategory, setEmojiCategory] = useState<EmojiCategoryId>('faces');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => loadRecentEmojis());
  const [showFormattingBar, setShowFormattingBar] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'info' | 'wallpaper' | 'media' | 'starred'>('info');
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [mobileActionMsg, setMobileActionMsg] = useState<ChatMessage | null>(null);
  const isMobile = effectiveLayoutMode
    ? effectiveLayoutMode === 'mobile'
    : typeof window !== 'undefined' && window.innerWidth < 768;

  const openMobileMsgActions = (msg: ChatMessage, e: React.MouseEvent | React.TouchEvent) => {
    if (!isMobile || selectMode) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, [role="button"], pre, code, audio, video, img')) {
      return;
    }
    setMobileActionMsg(msg);
  };

  // Search & Multi-select
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [highlightMsgId, setHighlightMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragCounterRef = useRef(0);
  const [copiedDrawerCode, setCopiedDrawerCode] = useState(false);

  // Modals
  const [previewState, setPreviewState] = useState<UniversalPreviewState | null>(null);
  const [msgInfoTarget, setMsgInfoTarget] = useState<ChatMessage | null>(null);
  const [forwardTargets, setForwardTargets] = useState<ChatMessage[] | null>(null);
  const [forwardSelectedRooms, setForwardSelectedRooms] = useState<Set<string>>(new Set());
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Ephemeral tools: View-Once (1x) & Self-Destruct Timer
  const [onceViewEnabled, setOnceViewEnabled] = useState(false);
  const [selfDestructSec, setSelfDestructSec] = useState(0);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const [viewingOnceMsg, setViewingOnceMsg] = useState<ChatMessage | null>(null);
  const [onceViewerBlurred, setOnceViewerBlurred] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);

  // Creation modals
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [codeTitle, setCodeTitle] = useState('');
  const [codeLang, setCodeLang] = useState('javascript');
  const [codeBody, setCodeBody] = useState('');

  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '', '']);

  const [showChecklistModal, setShowChecklistModal] = useState(false);
  const [chkTitle, setChkTitle] = useState('');
  const [chkItemsText, setChkItemsText] = useState('');

  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  const [showReminderModal, setShowReminderModal] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remWhen, setRemWhen] = useState('');

  const [showEventModal, setShowEventModal] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evWhen, setEvWhen] = useState('');
  const [evWhere, setEvWhere] = useState('');

  const [showMoodModal, setShowMoodModal] = useState(false);
  const [moodPrompt, setMoodPrompt] = useState('Como está o clima hoje?');

  const [showDrawModal, setShowDrawModal] = useState(false);
  const [drawTitle, setDrawTitle] = useState('Sorteio rápido');
  const [drawOptionsText, setDrawOptionsText] = useState('');

  const [showGamePicker, setShowGamePicker] = useState(false);
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showStickerMaker, setShowStickerMaker] = useState(false);
  const [showSketchPad, setShowSketchPad] = useState(false);

  // Code-Packet Inspector & Paste-Code Importer
  const [encodingFilesCount, setEncodingFilesCount] = useState(0);
  const [inspectedCode, setInspectedCode] = useState<{
    name: string;
    mimeType: string;
    code: string;
    summary: CodePacketSummary;
  } | null>(null);
  const [copiedCodePacket, setCopiedCodePacket] = useState(false);
  const [showPasteCodeModal, setShowPasteCodeModal] = useState(false);
  const [pasteCodeInput, setPasteCodeInput] = useState('');
  const [pasteCodeError, setPasteCodeError] = useState('');
  const [pasteCodePreview, setPasteCodePreview] = useState<{
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
    code: string;
    summary: CodePacketSummary;
    safeInline: boolean;
  } | null>(null);
  const [decodingPastedCode, setDecodingPastedCode] = useState(false);

  // Voice recording
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffectType>('normal');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const viewportWrapRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wpFileInputRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const composerVisibility = useMemo(
    () =>
      resolveMobileComposerVisibility({
        isMobile,
        isKeyboardOpen,
        hasDraft: draft.trim().length > 0,
        onceViewEnabled,
      }),
    [isMobile, isKeyboardOpen, draft, onceViewEnabled]
  );

  const [dismissedAnnouncement, setDismissedAnnouncement] = useState<string>('');
  const [slowModeTick, setSlowModeTick] = useState(0);

  const wp = useMemo<PappoWallpaperConfig>(() => {
    const localWp = wallpapers[group.roomCode];
    const sharedWp = group.customWallpaper;
    if (localWp) {
      return { ...PAPPO_DEFAULT_WALLPAPER, ...localWp };
    }
    if (sharedWp) {
      return {
        ...PAPPO_DEFAULT_WALLPAPER,
        type: sharedWp.type,
        presetId: sharedWp.presetId || 'default',
        color: sharedWp.color || '',
        image: sharedWp.image || '',
        pattern: sharedWp.pattern || 'none',
        dim: sharedWp.dim ?? 0,
        blur: sharedWp.blur ?? 0,
        fit: sharedWp.fit || 'cover',
      };
    }
    return { ...PAPPO_DEFAULT_WALLPAPER };
  }, [wallpapers, group.roomCode, group.customWallpaper]);

  const groupMemberIds = useMemo(() => getActiveGroupMemberIds(group), [group]);
  const groupAdminsList = useMemo(() => getGroupAdminsList(group, profiles), [group, profiles]);
  const groupOnlineCount = useMemo(() => {
    if (group.kind !== 'group') return 0;
    let count = 0;
    for (const uid of groupMemberIds) {
      if (uid === currentUser.id || isUserOnlineInMesh(uid, globalPeers, peers)) count += 1;
    }
    return count;
  }, [group.kind, groupMemberIds, currentUser.id, globalPeers, peers]);
  const groupProtectionBadges = useMemo(() => getGroupProtectionSummary(group), [group]);
  const isUserGroupAdmin = isGroupAdmin(group, currentUser.id);
  const canSendInCurrentRoom = group.kind !== 'group' || !group.adminOnly || isUserGroupAdmin;
  const lastMyMessageTs = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].senderId === currentUser.id && !messages[i].systemEvent) {
        return messages[i].timestamp;
      }
    }
    return 0;
  }, [messages, currentUser.id]);
  const slowModeRemaining = useMemo(
    () => getSlowModeRemainingSec(group, currentUser.id, lastMyMessageTs, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, currentUser.id, lastMyMessageTs, slowModeTick]
  );

  useEffect(() => {
    if (slowModeRemaining <= 0) return;
    const t = window.setTimeout(() => setSlowModeTick((n) => n + 1), 1000);
    return () => window.clearTimeout(t);
  }, [slowModeRemaining]);

  const bs = useMemo<PappoBubbleStyleConfig>(
    () => ({ ...PAPPO_DEFAULT_BUBBLE_STYLE, ...(bubbleStyles[group.roomCode] || {}) }),
    [bubbleStyles, group.roomCode]
  );

  const activeMessages = useMemo(
    () => messages.filter((m) => isMessageActive(m, Date.now())),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    const q = searchOpen ? searchQuery.trim().toLowerCase() : '';
    if (!q) return activeMessages;
    return activeMessages.filter((m) => {
      const preview = formatAttachmentPreviewLabel(m).toLowerCase();
      return (
        (m.text || '').toLowerCase().includes(q) ||
        preview.includes(q) ||
        (m.codeBlock?.code || '').toLowerCase().includes(q) ||
        (m.note?.title || '').toLowerCase().includes(q) ||
        (m.note?.body || '').toLowerCase().includes(q)
      );
    });
  }, [activeMessages, searchOpen, searchQuery]);

  const pinnedMsg = useMemo(
    () => [...activeMessages].reverse().find((m) => m.pinned) || null,
    [activeMessages]
  );

  const dmPartnerId =
    group.kind === 'dm'
      ? group.dmParticipantIds?.find((id) => id !== currentUser.id)
      : undefined;
  const dmPartner = dmPartnerId ? profiles[dmPartnerId] : undefined;
  const chatTitle =
    group.kind === 'dm'
      ? (dmPartnerId && contactPrefs[dmPartnerId]?.alias) || dmPartner?.name || group.name
      : group.name;
  const chatAvatar = group.kind === 'dm' ? dmPartner?.avatarUrl || group.avatarUrl : group.avatarUrl;
  const isPartnerOnline = dmPartnerId
    ? isUserOnlineInMesh(dmPartnerId, globalPeers, peers)
    : peers.length > 1;
  const typingNames = Object.entries(typingUsers)
    .filter(([uid]) => uid !== currentUser.id)
    .map(([, name]) => name);
  const isMuted = mutedRoomCodes.includes(group.roomCode);
  const isPinnedRoom = pinnedRoomCodes.includes(group.roomCode);

  useEffect(() => {
    setReplyTo(null);
    setEditingMsg(null);
    setSelectMode(false);
    setSelectedIds(new Set());
    setOpenReactionMsgId(null);
    setShowAttachMenu(false);
    setShowEmojiPicker(false);
    setShowStickerPicker(false);
    setShowTimerMenu(false);
    setOnceViewEnabled(false);
    setViewingOnceMsg(null);
    setMobileActionMsg(null);
    setSearchOpen(false);
    setSearchQuery('');
  }, [group.roomCode]);

  // Privacy blur for View-Once viewer when switching tabs or losing focus
  useEffect(() => {
    if (!viewingOnceMsg) {
      setOnceViewerBlurred(false);
      return;
    }
    const handleVisibility = () => setOnceViewerBlurred(document.hidden);
    const handleBlur = () => setOnceViewerBlurred(true);
    const handleFocus = () => setOnceViewerBlurred(false);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [viewingOnceMsg]);

  useEffect(() => {
    if (!externalInsertText?.text) return;
    setDraft((prev) => (prev ? `${prev}${prev.endsWith(' ') ? '' : ' '}${externalInsertText.text}` : externalInsertText.text));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [externalInsertText]);

  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);

  useEffect(() => {
    if (!uiSettings.autoScroll) return;
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    });
  }, [activeMessages.length, group.roomCode, uiSettings.autoScroll]);

  // Keep conversation anchored above the virtual keyboard and growing composer on mobile
  useEffect(() => {
    if (!isMobile) return;
    const scrollToEnd = () => {
      const el = listRef.current;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (isNearBottomRef.current || isKeyboardOpen) {
          requestAnimationFrame(scrollToEnd);
        }
      });
      if (viewportWrapRef.current) ro.observe(viewportWrapRef.current);
      if (composerRef.current) ro.observe(composerRef.current);
    }

    if (isKeyboardOpen) {
      requestAnimationFrame(scrollToEnd);
      const t1 = window.setTimeout(scrollToEnd, 140);
      const t2 = window.setTimeout(scrollToEnd, 320);
      return () => {
        ro?.disconnect();
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }

    return () => {
      ro?.disconnect();
    };
  }, [isMobile, isKeyboardOpen]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, composerVisibility.maxTextareaHeightPx)}px`;
  }, [draft, composerVisibility.maxTextareaHeightPx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAttachMenu(false);
        setShowEmojiPicker(false);
        setShowStickerPicker(false);
        setShowTimerMenu(false);
        setViewingOnceMsg(null);
        setOpenReactionMsgId(null);
        setMobileActionMsg(null);
        setMsgInfoTarget(null);
        setForwardTargets(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const jumpToMessage = (id: string) => {
    const node = document.getElementById(`pappo-msg-${id}`);
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightMsgId(id);
    window.setTimeout(() => setHighlightMsgId((cur) => (cur === id ? null : cur)), 1200);
  };

  const emitTyping = (val: string) => {
    onTypingChange(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => onTypingChange(false), 1800);
  };

  const sendPayload = (overrides: Partial<Parameters<ChatViewProps['onSendMessage']>[0]> = {}) => {
    const isInteractiveCard = Boolean(
      overrides.game ||
        overrides.poll ||
        overrides.eventCard ||
        overrides.checklist ||
        overrides.moodCheck ||
        overrides.luckyDraw ||
        overrides.reminder
    );
    const applyOnceView = overrides.onceView ?? (!isInteractiveCard && onceViewEnabled ? true : undefined);
    const applySelfDestruct =
      overrides.selfDestructSec ?? (selfDestructSec > 0 ? selfDestructSec : undefined);

    onSendMessage({
      text: '',
      textStyle: 'normal',
      bubbleEffect: 'none',
      screenEffect: 'none',
      attachments: [],
      onceView: applyOnceView,
      selfDestructSec: applySelfDestruct,
      replyTo: replyTo
        ? {
            messageId: replyTo.id,
            senderName: replyTo.senderId === currentUser.id ? currentUser.name : replyTo.senderName,
            textPreview: formatAttachmentPreviewLabel(replyTo),
          }
        : undefined,
      ...overrides,
    });
    setReplyTo(null);
    if (applyOnceView) {
      setOnceViewEnabled(false);
    }
    if (uiSettings.closeMenusOnSend) {
      setShowAttachMenu(false);
      setShowEmojiPicker(false);
      setShowStickerPicker(false);
      setShowTimerMenu(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = draft.trim();
    if (editingMsg) {
      if (!clean) return;
      onEditMessage(editingMsg.id, clean);
      setEditingMsg(null);
      setDraft('');
      onNotify?.('Mensagem editada.');
      return;
    }
    if (!canSendInCurrentRoom) {
      onNotify?.('Somente administradores podem enviar mensagens neste grupo.');
      return;
    }
    if (slowModeRemaining > 0) {
      onNotify?.(`Modo lento ativo: aguarde ${slowModeRemaining}s para enviar.`);
      return;
    }
    if (!clean && pendingAttachments.length === 0) return;
    sendPayload({ text: clean, attachments: pendingAttachments });
    setDraft('');
    setPendingAttachments([]);
    onTypingChange(false);
  };

  const applyFormat = (kind: 'bold' | 'italic' | 'strike' | 'spoiler' | 'code' | 'pre') => {
    const inp = inputRef.current;
    const start = inp?.selectionStart ?? draft.length;
    const end = inp?.selectionEnd ?? draft.length;
    const sel = draft.slice(start, end) || 'texto';
    const wrapped =
      kind === 'bold'
        ? `*${sel}*`
        : kind === 'italic'
        ? `_${sel}_`
        : kind === 'strike'
        ? `~${sel}~`
        : kind === 'spoiler'
        ? `||${sel}||`
        : kind === 'code'
        ? `\`${sel}\``
        : `\`\`\`\n${sel}\n\`\`\``;
    const next = draft.slice(0, start) + wrapped + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      inp?.focus();
      inp?.setSelectionRange(start, start + wrapped.length);
    });
  };

  const openCodeInspectorForAttachment = async (att: ChatAttachment) => {
    try {
      let code = att.codePacket || '';
      if (!code && att.dataUrl && att.dataUrl.startsWith('data:')) {
        const encoded = await dataUrlToCodePacket(att.dataUrl, att.name, att.mimeType);
        code = encoded.code;
      }
      if (!code) {
        onNotify?.('Código ainda está sendo recebido.');
        return;
      }
      const summary = summarizeCodePacket(code);
      if (!summary) {
        onNotify?.('Formato de código indisponível para este anexo.');
        return;
      }
      setCopiedCodePacket(false);
      setInspectedCode({
        name: att.name,
        mimeType: att.mimeType,
        code,
        summary,
      });
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Não foi possível gerar o código.');
    }
  };

  const handleExportChatTxt = () => {
    const lines = [
      `Pappo® — ${chatTitle}`,
      `Exportado em ${new Date().toLocaleString('pt-BR')}`,
      `Total de mensagens: ${activeMessages.length}`,
      '----------------------------------------',
      '',
    ];
    for (const m of activeMessages) {
      const dt = new Date(m.timestamp).toLocaleString('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const body = m.text || formatAttachmentPreviewLabel(m) || '';
      lines.push(`[${dt}] ${m.senderName}: ${body}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pappo-${chatTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'conversa'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify?.('Conversa exportada em .txt.');
  };

  const handleFilesSelected = (files: FileList | null, forceKind?: 'image' | 'file') => {
    if (!files?.length) return;
    const list = Array.from(files);
    setEncodingFilesCount((c) => c + list.length);
    list.forEach((file) => {
      void fileToCodePacket(file)
        .then(({ code, summary, dataUrl }) => {
          const kind =
            forceKind === 'image' || file.type.startsWith('image/')
              ? 'image'
              : inferAttachmentKind(file.type, file.name, false);
          setPendingAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind,
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              dataUrl,
              codeTransferId: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              codeCodec: summary.codec,
              codeChecksum: summary.checksum,
              codeLength: summary.encodedLength,
              codeRatio: summary.compressionRatio,
              codePacket: code,
              transferProgress: 100,
            },
          ]);
        })
        .catch((err) => {
          onNotify?.(
            err instanceof Error
              ? err.message
              : `Não foi possível codificar ${file.name}.`
          );
        })
        .finally(() => {
          setEncodingFilesCount((c) => Math.max(0, c - 1));
        });
    });
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioMimeType();
      let rec: MediaRecorder;
      try {
        rec = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      } catch {
        rec = new MediaRecorder(stream);
      }
      recordedChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      mediaRecorderRef.current = rec;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 400);
    } catch {
      onNotify?.('Não foi possível acessar o microfone.');
    }
  };

  const finishVoiceRecording = (send: boolean) => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
    setRecording(false);
    if (!rec) return;
    if (!send) {
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
      mediaRecorderRef.current = null;
      return;
    }
    const resolvedMime = rec.mimeType || pickSupportedAudioMimeType() || 'audio/webm';
    const ext = mimeToAudioExt(resolvedMime);
    rec.addEventListener('stop', () => {
      const blob = new Blob(recordedChunksRef.current, { type: resolvedMime });
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        const waveform = await computeWaveformFromDataUrl(dataUrl, 24).catch(() =>
          defaultWaveform(24)
        );
        sendPayload({
          attachments: [
            {
              id: `aud-${Date.now()}`,
              kind: 'audio',
              name: `audio-${durationSec}s.${ext}`,
              mimeType: resolvedMime,
              size: blob.size,
              dataUrl,
              durationSec,
              voiceEffect,
              waveform,
            },
          ],
        });
      };
      reader.readAsDataURL(blob);
      mediaRecorderRef.current = null;
    });
    try {
      rec.stop();
    } catch {
      mediaRecorderRef.current = null;
    }
  };

  const openAttachmentPreview = (msg: ChatMessage, att: ChatAttachment, imgIndex = 0) => {
    if (att.kind === 'image') {
      const imgs = msg.attachments
        .filter((a) => a.kind === 'image')
        .map((a) => ({ url: a.dataUrl, name: a.name }));
      setPreviewState({ mode: 'image', items: imgs, index: imgIndex, title: att.name });
      return;
    }
    if (att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.name)) {
      setPreviewState({
        mode: 'pdf',
        title: att.name,
        downloadUrl: att.dataUrl,
        downloadName: att.name,
      });
      return;
    }
    if (isTextPreviewableFilename(att.name) && att.dataUrl.startsWith('data:')) {
      try {
        const base64 = att.dataUrl.split(',')[1] || '';
        const binary = atob(base64);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        const decoded = new TextDecoder('utf-8').decode(bytes);
        setPreviewState({
          mode: 'code',
          title: att.name,
          text: decoded,
          lang: att.name.split('.').pop() || 'text',
          downloadUrl: att.dataUrl,
          downloadName: att.name,
        });
        return;
      } catch {
        // fallback below
      }
    }
    setPreviewState({
      mode: 'file',
      title: att.name,
      badge: (att.name.split('.').pop() || 'ARQ').slice(0, 4),
      downloadUrl: att.dataUrl,
      downloadName: att.name,
    });
  };

  const computeBubbleProps = (isMe: boolean): { className: string; style: React.CSSProperties } => {
    let cls = isMe ? 'bubble-out' : 'bubble-in';
    if (bs.variant === 'outline') cls += isMe ? ' bubble-outline-out' : ' bubble-outline-in';
    else if (bs.variant === 'glass') cls += isMe ? ' bubble-glass-out' : ' bubble-glass-in';

    const style: React.CSSProperties = {};
    if (bs.radius !== null && bs.radius !== undefined) {
      style.borderRadius = `${bs.radius}px`;
      if (isMe) style.borderBottomRightRadius = `${Math.min(10, bs.radius)}px`;
      else style.borderBottomLeftRadius = `${Math.min(10, bs.radius)}px`;
    }
    if (isMe && bs.outColor) {
      if (bs.variant === 'outline') {
        style.borderColor = bs.outColor;
        style.color = bs.outColor;
      } else {
        style.background =
          bs.variant === 'gradient'
            ? `linear-gradient(135deg, ${bs.outColor}, color-mix(in srgb, ${bs.outColor} 65%, #000))`
            : bs.outColor;
        style.color = contrastTextFor(bs.outColor);
      }
    }
    if (!isMe && bs.inColor) {
      if (bs.variant === 'outline') {
        style.borderColor = bs.inColor;
      } else {
        style.background = bs.inColor;
        style.color = contrastTextFor(bs.inColor);
        style.borderColor = 'transparent';
      }
    }
    return { className: cls, style };
  };

  const wallpaperBgStyle = useMemo<React.CSSProperties>(() => {
    const st: React.CSSProperties = {
      filter: wp.blur > 0 ? `blur(${wp.blur}px)` : 'none',
      transform: wp.blur > 0 ? 'scale(1.04)' : 'none',
    };
    if (wp.type === 'image' && wp.image) {
      st.backgroundImage = `url("${wp.image}")`;
      st.backgroundPosition = `${wp.posX}% ${wp.posY}%`;
      if (wp.fit === 'tile') {
        st.backgroundSize = `${Math.round(wp.zoom * 2.4)}px auto`;
        st.backgroundRepeat = 'repeat';
      } else if (wp.fit === 'contain') {
        st.backgroundSize = wp.zoom > 100 ? `${wp.zoom}% auto` : 'contain';
        st.backgroundRepeat = 'no-repeat';
        st.backgroundColor = 'hsl(var(--surface-chat))';
      } else {
        st.backgroundSize = wp.zoom > 100 ? `${wp.zoom}%` : 'cover';
        st.backgroundRepeat = 'no-repeat';
      }
    } else if (wp.type === 'color' && wp.color) {
      st.backgroundColor = wp.color;
    } else {
      const preset = PAPPO_WALLPAPERS.find((p) => p.id === wp.presetId) || PAPPO_WALLPAPERS[0];
      if (preset.css) st.background = preset.css;
    }
    return st;
  }, [wp]);

  const patternClass =
    wp.pattern === 'dots'
      ? 'chat-pattern-dots'
      : wp.pattern === 'grid'
      ? 'chat-pattern-grid'
      : wp.pattern === 'diagonal'
      ? 'chat-pattern-diagonal'
      : '';

  const dimBg =
    (wp.type === 'image' && wp.image) || (wp.type === 'preset' && wp.presetId !== 'default')
      ? `rgba(0,0,0,${Math.min(0.75, wp.dim / 100)})`
      : 'transparent';

  const mediaItems = useMemo(() => {
    const imgs: Array<{ msg: ChatMessage; att: ChatAttachment; idx: number }> = [];
    const files: Array<{ msg: ChatMessage; att: ChatAttachment }> = [];
    activeMessages.forEach((m) => {
      let iIdx = 0;
      (m.attachments || []).forEach((att) => {
        if (att.kind === 'image') {
          imgs.push({ msg: m, att, idx: iIdx++ });
        } else if (att.kind !== 'sticker') {
          files.push({ msg: m, att });
        }
      });
    });
    return { imgs, files };
  }, [activeMessages]);

  const starredMsgs = useMemo(
    () => activeMessages.filter((m) => m.starredBy?.includes(currentUser.id)),
    [activeMessages, currentUser.id]
  );

  const selectedList = useMemo(
    () => activeMessages.filter((m) => selectedIds.has(m.id)),
    [activeMessages, selectedIds]
  );

  const updateWp = (patch: Partial<PappoWallpaperConfig>) => {
    onUpdateWallpaper?.(group.roomCode, { ...wp, ...patch });
  };
  const updateBs = (patch: Partial<PappoBubbleStyleConfig>) => {
    onUpdateBubbleStyle?.(group.roomCode, { ...bs, ...patch });
  };

  return (
    <div className="flex-1 h-full min-w-0 max-w-full flex relative overflow-hidden">
      {/* MAIN CHAT SECTION */}
      <section
        className="flex-1 flex flex-col h-full min-w-0 min-h-0 relative"
        onDragEnter={(e) => {
          if (isMobile || !e.dataTransfer?.types?.includes('Files')) return;
          e.preventDefault();
          dragCounterRef.current += 1;
          setIsDraggingFiles(true);
        }}
        onDragOver={(e) => {
          if (isMobile || !e.dataTransfer?.types?.includes('Files')) return;
          e.preventDefault();
        }}
        onDragLeave={() => {
          if (isMobile) return;
          dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
          if (dragCounterRef.current === 0) setIsDraggingFiles(false);
        }}
        onDrop={(e) => {
          if (isMobile) return;
          e.preventDefault();
          dragCounterRef.current = 0;
          setIsDraggingFiles(false);
          if (group.kind === 'group' && group.allowMedia === false && !isUserGroupAdmin) {
            onNotify?.('O envio de mídia está desativado neste grupo.');
            return;
          }
          if (e.dataTransfer?.files?.length) {
            handleFilesSelected(e.dataTransfer.files);
          }
        }}
      >
        {isDraggingFiles && !isMobile && (
          <div className="absolute inset-3 z-40 rounded-3xl border-2 border-dashed border-primary bg-background/80 backdrop-blur-md flex flex-col items-center justify-center gap-2 pointer-events-none animate-pop-in shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
              <ImagePlus className="w-7 h-7" />
            </div>
            <p className="text-sm font-bold text-foreground">Solte para enviar em {chatTitle}</p>
            <p className="text-xs text-muted-foreground">
              Fotos, vídeos, PDFs e arquivos são codificados automaticamente
            </p>
          </div>
        )}
        {/* FLOATING MINIMALIST CHAT HEADER (flex sibling on mobile so it never overlaps messages) */}
        <header
          className={`z-20 flex items-center justify-between gap-2 transition-all duration-150 ${
            isMobile
              ? `shrink-0 relative px-2.5 bg-background/95 backdrop-blur-xl border-b border-border/40 ${
                  isKeyboardOpen
                    ? 'pt-1.5 pb-1.5'
                    : 'pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1.5'
                }`
              : 'absolute left-3 right-3 top-3 md:left-4 md:right-4 pointer-events-none'
          }`}
        >
          <div
            className={`floating-pill rounded-full py-1.5 flex items-center gap-2 min-w-0 pointer-events-auto ${
              isMobile ? 'pl-1.5 pr-3.5 max-w-[calc(100%-132px)]' : 'pl-2 pr-4'
            }`}
          >
            {onExitConversation && (isMobile || !effectiveLayoutMode) && (
              <button
                type="button"
                onClick={onExitConversation}
                aria-label="Voltar"
                className={`${
                  isMobile ? 'flex h-9 w-9' : 'md:hidden flex h-8 w-8'
                } rounded-full hover:bg-accent items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform`}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowInfoDrawer(true);
                setDrawerTab('info');
              }}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <div className="relative shrink-0">
                <Avatar src={chatAvatar} name={chatTitle} size="sm" />
                <span
                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-card ${
                    isPartnerOnline ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold tracking-tight leading-tight truncate text-foreground flex items-center gap-1">
                  {group.kind === 'group' && group.themeEmoji && <span>{group.themeEmoji}</span>}
                  <span className="truncate">{chatTitle}</span>
                </h2>
                <p
                  className={`text-[11px] leading-tight mt-0.5 truncate ${
                    connectionStatus !== 'connected'
                      ? 'text-amber-500 font-medium'
                      : typingNames.length
                      ? 'text-emerald-500 font-medium'
                      : 'text-muted-foreground'
                  }`}
                >
                  {connectionStatus === 'reconnecting'
                    ? 'Reconectando...'
                    : connectionStatus === 'connecting'
                    ? 'Conectando...'
                    : typingNames.length
                    ? `${typingNames.join(', ')} digitando...`
                    : group.kind === 'dm'
                    ? isPartnerOnline
                      ? 'Online'
                      : uiSettings.hideLastSeen
                      ? 'Offline'
                      : `@${dmPartner?.handle || 'contato'}`
                    : formatCompactGroupSubtitle({
                        memberCount: groupMemberIds.length,
                        creatorName: profiles[group.creatorId]?.name,
                        roomCode: group.roomCode,
                        isMobile,
                        onlineCount: groupOnlineCount,
                      })}
                </p>
              </div>
            </button>
          </div>

          <div className="floating-pill rounded-full p-1 flex items-center gap-0.5 shrink-0 pointer-events-auto">
            {!isMobile && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((v) => !v);
                    setSelectedIds(new Set());
                  }}
                  title="Selecionar mensagens"
                  aria-label="Selecionar mensagens"
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    selectMode
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <CheckSquare className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInfoDrawer(true);
                    setDrawerTab('wallpaper');
                  }}
                  title="Fundo deste chat"
                  aria-label="Fundo deste chat"
                  className="h-8 w-8 rounded-full hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Palette className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((v) => !v);
                    if (searchOpen) setSearchQuery('');
                  }}
                  title="Buscar nesta conversa"
                  aria-label="Buscar nesta conversa"
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    searchOpen
                      ? 'bg-accent text-foreground'
                      : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onStartCall('audio')}
              title="Ligação de voz"
              aria-label="Ligação de voz"
              className={`${
                isMobile ? 'h-9 w-9' : 'h-8 w-8'
              } rounded-full hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer active:scale-95`}
            >
              <Phone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onStartCall('video')}
              title="Chamada de vídeo"
              aria-label="Chamada de vídeo"
              className={`${
                isMobile ? 'h-9 w-9' : 'h-8 w-8'
              } rounded-full hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer active:scale-95`}
            >
              <Video className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowInfoDrawer((v) => !v)}
              title="Painel da conversa"
              aria-label="Painel da conversa"
              className={`${
                isMobile ? 'h-9 w-9' : 'h-8 w-8'
              } rounded-full flex items-center justify-center transition-colors cursor-pointer active:scale-95 ${
                showInfoDrawer
                  ? 'bg-accent text-foreground'
                  : 'hover:bg-accent text-muted-foreground hover:text-foreground'
              }`}
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* FLOATING TOP STACK (ANNOUNCEMENT / PINNED / SEARCH / SELECT MODE) */}
        <div
          className={
            isMobile
              ? 'shrink-0 relative z-[18] px-2.5 py-1.5 flex flex-col items-center gap-1.5 empty:hidden bg-background/85 backdrop-blur-md border-b border-border/30'
              : 'absolute top-[68px] left-3 right-3 md:left-4 md:right-4 z-[18] flex flex-col items-center gap-2 pointer-events-none'
          }
        >
          {group.kind === 'group' &&
            group.pinnedAnnouncement &&
            dismissedAnnouncement !== `${group.roomCode}:${group.pinnedAnnouncement}` &&
            !selectMode &&
            !(isMobile && isKeyboardOpen && !searchOpen) && (
              <div className="pointer-events-auto floating-pill rounded-full pl-3 pr-1.5 py-1 flex items-center gap-2 max-w-lg w-full animate-pop-in border border-amber-500/30">
                <Megaphone className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <button
                  type="button"
                  onClick={() => onOpenGroupAdmin('overview')}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-500 leading-none">
                    Aviso do admin
                  </span>
                  <span className="block text-xs truncate mt-0.5 text-foreground">
                    {group.pinnedAnnouncement}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedAnnouncement(`${group.roomCode}:${group.pinnedAnnouncement}`)
                  }
                  title="Ocultar aviso"
                  className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          {pinnedMsg && !selectMode && !(isMobile && isKeyboardOpen && !searchOpen) && (
            <div className="pointer-events-auto floating-pill rounded-full pl-3 pr-1.5 py-1 flex items-center gap-2 max-w-lg w-full animate-pop-in">
              <Pin className="w-3.5 h-3.5 text-primary shrink-0" />
              <button
                type="button"
                onClick={() => jumpToMessage(pinnedMsg.id)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground leading-none">
                  Fixada
                </span>
                <span className="block text-xs truncate mt-0.5 text-foreground">
                  {formatMessageTextPlain(formatAttachmentPreviewLabel(pinnedMsg))}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onTogglePin(pinnedMsg.id)}
                title="Desafixar"
                className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {searchOpen && (
            <div className="pointer-events-auto floating-pill rounded-full pl-3.5 pr-1.5 py-1 max-w-md w-full flex items-center gap-2 animate-pop-in">
              <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar mensagens..."
                className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground min-w-0 text-foreground"
              />
              {searchQuery.trim() && (
                <span className="text-[10.5px] text-muted-foreground shrink-0 tabular-nums">
                  {filteredMessages.length}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                }}
                className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {selectMode && (
            <div className="pointer-events-auto floating-pill rounded-full pl-3.5 pr-1.5 py-1 flex items-center gap-1.5 animate-pop-in">
              <span className="text-xs font-semibold pr-1 tabular-nums">
                {selectedIds.size} selecionada{selectedIds.size === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const text = selectedList
                    .map((m) => formatAttachmentPreviewLabel(m))
                    .join('\n');
                  if (!text) return;
                  try {
                    await navigator.clipboard.writeText(text);
                    onNotify?.('Mensagens copiadas!');
                  } catch {
                    // ignore
                  }
                }}
                className="h-7 px-2.5 rounded-full hover:bg-accent text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Copiar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  selectedList.forEach((m) => onToggleStarMessage?.(m.id));
                  setSelectMode(false);
                  setSelectedIds(new Set());
                  onNotify?.('Mensagens salvas!');
                }}
                className="h-7 px-2.5 rounded-full hover:bg-accent text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salvar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedList.length) {
                    setForwardTargets(selectedList);
                    setForwardSelectedRooms(new Set());
                  }
                }}
                title="Encaminhar"
                className="h-7 px-2.5 rounded-full hover:bg-accent text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Forward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  selectedList.forEach((m) => {
                    if (m.senderId === currentUser.id) onDeleteMessage(m.id);
                  });
                  setSelectMode(false);
                  setSelectedIds(new Set());
                  onNotify?.('Mensagens excluídas.');
                }}
                title="Excluir selecionadas"
                className="h-7 px-2.5 rounded-full hover:bg-rose-500/15 text-rose-500 text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedIds(new Set());
                }}
                title="Cancelar seleção"
                className="h-7 w-7 rounded-full bg-secondary hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* MESSAGE VIEWPORT WITH WALLPAPER LAYERS */}
        <div
          ref={viewportWrapRef}
          className="flex-1 min-h-0 relative overflow-hidden"
          style={{ backgroundColor: 'hsl(var(--surface-chat))' }}
        >
          <div
            className="absolute inset-0 pointer-events-none transition-all duration-300"
            style={wallpaperBgStyle}
          />
          <div className={`absolute inset-0 pointer-events-none ${patternClass}`} />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: dimBg }}
          />

          <div
            ref={listRef}
            onScroll={() => {
              const el = listRef.current;
              if (!el) return;
              const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
              isNearBottomRef.current = distFromBottom <= 140;
              setShowScrollBottom(distFromBottom > 180);
            }}
            onClick={() => {
              setOpenReactionMsgId(null);
              setShowAttachMenu(false);
              setShowEmojiPicker(false);
              setShowStickerPicker(false);
            }}
            className={`absolute inset-0 overflow-y-auto overscroll-contain custom-scroll z-[2] ${(() => {
              if (isMobile) {
                return 'px-3 py-2.5';
              }
              const showAnnouncement =
                group.kind === 'group' &&
                Boolean(group.pinnedAnnouncement) &&
                dismissedAnnouncement !== `${group.roomCode}:${group.pinnedAnnouncement}` &&
                !selectMode;
              const showPinned = Boolean(pinnedMsg) && !selectMode;
              const bannerCount = (showAnnouncement ? 1 : 0) + (showPinned ? 1 : 0);
              const desktopTop =
                bannerCount >= 2 ? 'pt-44' : bannerCount === 1 ? 'pt-32' : 'pt-24';
              return `px-3.5 md:px-6 lg:px-10 ${desktopTop} pb-32`;
            })()}`}
          >
            <div
              className="mx-auto space-y-1.5"
              style={{ maxWidth: uiSettings.chatWidth === 'wide' ? '72rem' : '56rem' }}
            >
              {filteredMessages.length === 0 ? (
                <div className="py-20 text-center">
                  <span className="floating-pill px-4 py-1.5 rounded-full text-xs text-muted-foreground">
                    {searchOpen && searchQuery.trim()
                      ? 'Nenhuma mensagem encontrada.'
                      : 'Nenhuma mensagem ainda. Diga olá no Pappo®!'}
                  </span>
                </div>
              ) : (
                filteredMessages.map((msg, i) => {
                  const isMe = msg.senderId === currentUser.id;
                  const prev = filteredMessages[i - 1];
                  const showDateDivider = !prev || startOfDay(prev.timestamp) !== startOfDay(msg.timestamp);
                  const grouped =
                    uiSettings.groupMessages &&
                    !showDateDivider &&
                    prev?.senderId === msg.senderId &&
                    msg.timestamp - prev.timestamp < 5 * 60000;
                  const selected = selectedIds.has(msg.id);
                  const isStarred = Boolean(msg.starredBy?.includes(currentUser.id));
                  const bubbleAttrs = computeBubbleProps(isMe);
                  const imgs = (msg.attachments || []).filter((a) => a.kind === 'image');
                  const stickersOnly =
                    (msg.attachments || []).length === 1 &&
                    msg.attachments[0].kind === 'sticker' &&
                    !msg.text;
                  const otherAtts = (msg.attachments || []).filter(
                    (a) => a.kind !== 'image' && a.kind !== 'sticker'
                  );
                  const firstUrl = msg.text ? extractFirstUrl(msg.text) : null;
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(
                    ([, users]) => Array.isArray(users) && users.length > 0
                  );
                  const readByOthers = (msg.readBy || []).some((uid) => uid !== currentUser.id);
                  const deliveredToOthers = (msg.deliveredTo || []).some((uid) => uid !== currentUser.id);
                  const effectClass =
                    msg.bubbleEffect === 'slam'
                      ? 'bubble-fx-slam'
                      : msg.bubbleEffect === 'gentle'
                      ? 'bubble-fx-gentle'
                      : msg.bubbleEffect === 'loud'
                      ? 'bubble-fx-loud'
                      : '';

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="flex justify-center my-4">
                          <span className="floating-pill px-3.5 py-1 rounded-full text-[10.5px] font-medium text-muted-foreground">
                            {fmtDateGroup(msg.timestamp)}
                          </span>
                        </div>
                      )}

                      {msg.systemEvent ? (
                        <div className="flex justify-center my-2">
                          <span className="floating-pill px-3.5 py-1 rounded-full text-[11px] text-muted-foreground">
                            {msg.text}
                          </span>
                        </div>
                      ) : (
                        <div
                          id={`pappo-msg-${msg.id}`}
                          className={`group flex items-end gap-2 ${
                            isMe ? 'justify-end' : 'justify-start'
                          } ${grouped ? '!mt-1' : '!mt-2.5'} ${
                            selected ? 'bg-primary/10 rounded-2xl p-1 -mx-1' : ''
                          } ${highlightMsgId === msg.id ? 'msg-highlight' : ''} animate-message-in`}
                        >
                          {!isMe && selectMode && (
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => {
                                setSelectedIds((prevSet) => {
                                  const next = new Set(prevSet);
                                  if (next.has(msg.id)) next.delete(msg.id);
                                  else next.add(msg.id);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded accent-primary shrink-0 cursor-pointer self-center"
                            />
                          )}

                          {/* Hover Action Bar (Own messages on left - desktop only) */}
                          {isMe && !selectMode && !isMobile && (
                            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity floating-pill rounded-full p-0.5 hidden sm:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenReactionMsgId((cur) => (cur === msg.id ? null : msg.id));
                                }}
                                title="Reagir"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <SmilePlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(null);
                                  setReplyTo(msg);
                                  inputRef.current?.focus();
                                }}
                                title="Responder"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onTogglePin(msg.id)}
                                title={msg.pinned ? 'Desafixar' : 'Fixar no topo'}
                                className={`h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer ${
                                  msg.pinned
                                    ? 'text-primary'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setForwardTargets([msg]);
                                  setForwardSelectedRooms(new Set());
                                }}
                                title="Encaminhar"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Forward className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleStarMessage?.(msg.id)}
                                title="Favoritar"
                                className={`h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer ${
                                  isStarred
                                    ? 'text-amber-500'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setMsgInfoTarget(msg)}
                                title="Detalhes"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                              {msg.text && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(msg.text);
                                      onNotify?.('Copiada!');
                                    } catch {
                                      // ignore
                                    }
                                  }}
                                  title="Copiar"
                                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {msg.text && !msg.codeBlock && !msg.poll && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTo(null);
                                    setEditingMsg(msg);
                                    setDraft(msg.text);
                                    inputRef.current?.focus();
                                  }}
                                  title="Editar"
                                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteMessage(msg.id);
                                  onNotify?.('Mensagem excluída.');
                                }}
                                title="Excluir"
                                className="h-7 w-7 rounded-full hover:bg-rose-500/15 flex items-center justify-center text-muted-foreground hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <div className="relative max-w-[82%] sm:max-w-[70%] lg:max-w-[62%]">
                            {openReactionMsgId === msg.id && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className={`absolute -top-11 ${
                                  isMe ? 'right-0' : 'left-0'
                                } z-20 floating-pill rounded-full px-1.5 py-1 flex items-center gap-0.5 animate-pop-in`}
                              >
                                {QUICK_REACTIONS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => {
                                      onToggleReaction(msg.id, em);
                                      setOpenReactionMsgId(null);
                                    }}
                                    className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-sm hover:scale-125 transition-transform cursor-pointer"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}

                            {stickersOnly ? (
                              <img
                                src={msg.attachments[0].dataUrl}
                                alt={msg.attachments[0].name}
                                className="w-32 h-32 object-contain drop-shadow-md"
                              />
                            ) : (
                              <div
                                onClick={(e) => openMobileMsgActions(msg, e)}
                                className={`${bubbleAttrs.className} ${effectClass} ${
                                  isMobile && !selectMode ? 'bubble-touch-target cursor-pointer active:scale-[0.985] transition-transform' : ''
                                }`}
                                style={bubbleAttrs.style}
                              >
                                {group.kind === 'group' && !isMe && !grouped && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenProfile(msg.senderId)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold mb-1 opacity-90 hover:underline cursor-pointer"
                                  >
                                    <span>
                                      {resolveMessageSenderName(msg.senderId, msg.senderName, {
                                        memberNicknames: group.memberNicknames,
                                        contactAliases: contactPrefs,
                                        profiles,
                                      })}
                                    </span>
                                    {isGroupCreator(group, msg.senderId) && (
                                      <span className="px-1.5 py-0 rounded-full bg-amber-500/20 text-amber-500 text-[9px] font-bold inline-flex items-center gap-0.5">
                                        <Crown className="w-2.5 h-2.5" />
                                        <span>Criador</span>
                                      </span>
                                    )}
                                    {!isGroupCreator(group, msg.senderId) &&
                                      isGroupAdmin(group, msg.senderId) && (
                                        <span className="px-1.5 py-0 rounded-full bg-primary/15 text-primary text-[9px] font-bold inline-flex items-center gap-0.5">
                                          <ShieldCheck className="w-2.5 h-2.5" />
                                          <span>Admin</span>
                                        </span>
                                      )}
                                  </button>
                                )}

                                {msg.forwardedFrom && (
                                  <div className="text-[10px] opacity-70 flex items-center gap-1 mb-0.5 italic">
                                    <Forward className="w-3 h-3" />
                                    <span>Encaminhada</span>
                                  </div>
                                )}

                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => jumpToMessage(msg.replyTo!.messageId)}
                                    className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-xl border-l-2 text-[11px] cursor-pointer ${
                                      isMe
                                        ? 'bg-white/15 border-white/70'
                                        : 'bg-secondary border-primary/60'
                                    }`}
                                  >
                                    <span className="block font-semibold">
                                      {msg.replyTo.senderName}
                                    </span>
                                    <span className="block truncate opacity-80">
                                      {formatMessageTextPlain(msg.replyTo.textPreview)}
                                    </span>
                                  </button>
                                )}

                                {/* View-Once (1x) Capsule */}
                                {msg.onceView ? (() => {
                                  const openedByMe = Boolean(msg.openedBy?.includes(currentUser.id));
                                  const openedByOther = Boolean(
                                    (msg.openedBy || []).some((id) => id !== msg.senderId)
                                  );
                                  const kindLabel = getOnceViewContentLabel(msg);

                                  if (isMe) {
                                    return (
                                      <div
                                        className={`flex items-center gap-2.5 min-w-[208px] py-1 pr-1 ${
                                          openedByOther ? 'opacity-80' : ''
                                        }`}
                                      >
                                        <span
                                          className={`h-8 w-8 rounded-full border border-dashed flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                            openedByOther
                                              ? 'border-white/35 bg-white/10'
                                              : 'border-amber-300/80 bg-amber-400/20 text-amber-200'
                                          }`}
                                        >
                                          {openedByOther ? <EyeOff className="w-3.5 h-3.5" /> : '1×'}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-[12.5px] font-semibold leading-tight truncate">
                                            {kindLabel} de visualização única
                                          </p>
                                          <p className="text-[10.5px] opacity-75 leading-tight mt-0.5">
                                            {openedByOther ? 'Aberta pelo destinatário' : 'Aguardando abertura'}
                                          </p>
                                        </div>
                                      </div>
                                    );
                                  }

                                  if (openedByMe) {
                                    return (
                                      <div className="flex items-center gap-2.5 min-w-[202px] py-1 pr-1 opacity-75">
                                        <span className="h-8 w-8 rounded-full bg-secondary border border-border flex items-center justify-center shrink-0">
                                          <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <p className="text-[12.5px] font-semibold leading-tight">
                                            Aberta · 1×
                                          </p>
                                          <p className="text-[10.5px] text-muted-foreground leading-tight mt-0.5">
                                            {kindLabel} bloqueada após visualização
                                          </p>
                                        </div>
                                      </div>
                                    );
                                  }

                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setViewingOnceMsg(msg);
                                        onMarkOnceOpened?.(group.roomCode, msg.id);
                                      }}
                                      className="flex items-center gap-2.5 min-w-[216px] py-1 pr-1.5 text-left group cursor-pointer"
                                    >
                                      <span className="h-9 w-9 rounded-full border-2 border-dashed border-amber-500/80 bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xs font-extrabold shrink-0 group-hover:scale-105 transition-transform">
                                        1×
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-[12.5px] font-semibold leading-tight flex items-center gap-1">
                                          <Eye className="w-3 h-3 text-amber-500 shrink-0" />
                                          <span className="truncate">{kindLabel} · Visualização única</span>
                                        </p>
                                        <p className="text-[10.5px] text-muted-foreground leading-tight mt-0.5">
                                          Toque para abrir · trava ao fechar
                                        </p>
                                      </div>
                                    </button>
                                  );
                                })() : (
                                  <>
                                {/* Pending Code-Packet Transfer Cards */}
                                {imgs.length === 1 && !imgs[0].dataUrl && (
                                  <div
                                    className={`mb-1.5 rounded-2xl p-3 min-w-[215px] max-w-[290px] ${
                                      isMe ? 'bg-white/15' : 'bg-secondary'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 text-xs font-semibold">
                                      {imgs[0].transferError ? (
                                        <X className="w-4 h-4 text-rose-400 shrink-0" />
                                      ) : (
                                        <Loader2 className="w-4 h-4 animate-spin shrink-0 opacity-80" />
                                      )}
                                      <span className="truncate">{imgs[0].name}</span>
                                    </div>
                                    <p className="text-[10.5px] opacity-75 mt-1">
                                      {imgs[0].transferError
                                        ? imgs[0].transferError
                                        : `Decodificando imagem · ${imgs[0].transferProgress ?? 0}%`}
                                    </p>
                                    {!imgs[0].transferError && (
                                      <div className="mt-2 h-1.5 w-full rounded-full bg-black/15 overflow-hidden">
                                        <div
                                          className="h-full bg-current transition-all duration-150 rounded-full"
                                          style={{ width: `${Math.max(8, imgs[0].transferProgress ?? 0)}%` }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Images */}
                                {imgs.length === 1 && isSafeMediaUrl(imgs[0].dataUrl) && (
                                  <div className="mb-1.5 relative group/img overflow-hidden rounded-2xl">
                                    <img
                                      src={imgs[0].dataUrl}
                                      alt={imgs[0].name}
                                      onClick={() => openAttachmentPreview(msg, imgs[0], 0)}
                                      className="w-full max-w-[300px] max-h-[250px] object-cover cursor-zoom-in block hover:opacity-95 transition-opacity"
                                    />
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void openCodeInspectorForAttachment(imgs[0]);
                                      }}
                                      title="Ver código da imagem (PAPPO-CODE-V1)"
                                      className="absolute bottom-2 right-2 h-6 px-2 rounded-full bg-black/65 text-white backdrop-blur-sm text-[10px] font-mono font-semibold flex items-center gap-1 opacity-80 sm:opacity-0 sm:group-hover/img:opacity-100 hover:bg-black/85 transition-opacity cursor-pointer"
                                    >
                                      <Code2 className="w-3 h-3" />
                                      <span>{imgs[0].codeCodec === 'gz64' ? 'GZ' : 'CODE'}</span>
                                    </button>
                                  </div>
                                )}
                                {imgs.length > 1 && (
                                  <div className="mb-1.5 grid grid-cols-2 gap-1 w-[248px] sm:w-[272px] rounded-2xl overflow-hidden">
                                    {imgs.slice(0, 4).map((img, idx) => (
                                      <button
                                        key={img.id}
                                        type="button"
                                        onClick={() =>
                                          img.dataUrl
                                            ? openAttachmentPreview(msg, img, idx)
                                            : undefined
                                        }
                                        className={`relative overflow-hidden rounded-xl cursor-pointer ${
                                          imgs.length === 3 && idx === 0 ? 'row-span-2 h-full' : 'h-[108px]'
                                        } ${!img.dataUrl ? 'bg-secondary flex flex-col items-center justify-center p-2 text-[10px]' : ''}`}
                                      >
                                        {img.dataUrl ? (
                                          <img
                                            src={img.dataUrl}
                                            alt={img.name}
                                            className="w-full h-full object-cover block"
                                          />
                                        ) : (
                                          <>
                                            <Loader2 className="w-4 h-4 animate-spin opacity-70" />
                                            <span className="mt-1 opacity-75 tabular-nums">
                                              {img.transferProgress ?? 0}%
                                            </span>
                                          </>
                                        )}
                                        {idx === 3 && imgs.length > 4 && (
                                          <span className="absolute inset-0 bg-black/55 text-white font-semibold text-base flex items-center justify-center">
                                            +{imgs.length - 4}
                                          </span>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Other Attachments (Video, Audio, Files) */}
                                {otherAtts.map((att) =>
                                  !att.dataUrl ? (
                                    <div
                                      key={att.id}
                                      className={`mb-1.5 rounded-2xl p-2.5 min-w-[215px] ${
                                        isMe ? 'bg-white/15' : 'bg-secondary'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 text-xs font-semibold">
                                        {att.transferError ? (
                                          <X className="w-4 h-4 text-rose-400 shrink-0" />
                                        ) : (
                                          <Loader2 className="w-4 h-4 animate-spin shrink-0 opacity-80" />
                                        )}
                                        <span className="truncate">{att.name}</span>
                                      </div>
                                      <p className="text-[10.5px] opacity-75 mt-1">
                                        {att.transferError
                                          ? att.transferError
                                          : `Recebendo código… ${att.transferProgress ?? 0}%`}
                                      </p>
                                      {!att.transferError && (
                                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/15 overflow-hidden">
                                          <div
                                            className="h-full bg-current transition-all duration-150 rounded-full"
                                            style={{ width: `${Math.max(8, att.transferProgress ?? 0)}%` }}
                                          />
                                        </div>
                                      )}
                                    </div>
                                  ) : att.kind === 'audio' ? (
                                    <div key={att.id} className="mb-1">
                                      <AudioBubblePlayer attachment={att} isOwn={isMe} />
                                    </div>
                                  ) : att.kind === 'video' ? (
                                    <div key={att.id} className="mb-1.5 relative group/vid overflow-hidden rounded-2xl max-w-[300px]">
                                      <ResilientVideo
                                        src={att.dataUrl}
                                        className="w-full max-h-[240px] rounded-2xl bg-black"
                                      />
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void openCodeInspectorForAttachment(att);
                                        }}
                                        title="Ver código do vídeo"
                                        className="absolute top-2 right-2 h-6 px-2 rounded-full bg-black/65 text-white backdrop-blur-sm text-[10px] font-mono font-semibold flex items-center gap-1 opacity-80 sm:opacity-0 sm:group-hover/vid:opacity-100 hover:bg-black/85 transition-opacity cursor-pointer"
                                      >
                                        <Code2 className="w-3 h-3" />
                                        <span>CODE</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <div
                                      key={att.id}
                                      className={`mb-1.5 flex items-center gap-2 p-2 rounded-2xl min-w-[215px] ${
                                        isMe ? 'bg-white/15' : 'bg-secondary'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => openAttachmentPreview(msg, att)}
                                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                      >
                                        <span className="h-8 w-8 rounded-xl bg-black/15 flex items-center justify-center text-[10px] font-bold uppercase shrink-0">
                                          {(att.name.split('.').pop() || 'ARQ').slice(0, 4)}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block text-xs font-semibold truncate">
                                            {att.name}
                                          </span>
                                          <span className="block text-[10px] opacity-75">
                                            {formatBytesCompact(att.size)}
                                            {att.codeCodec === 'gz64' ? ' · gz' : ''} • Visualizar
                                          </span>
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void openCodeInspectorForAttachment(att)}
                                        title="Ver código do arquivo"
                                        className="h-7 w-7 rounded-full hover:bg-black/15 flex items-center justify-center shrink-0 cursor-pointer"
                                      >
                                        <Code2 className="w-3.5 h-3.5" />
                                      </button>
                                      <a
                                        href={att.dataUrl}
                                        download={att.name}
                                        title="Baixar"
                                        className="h-7 w-7 rounded-full hover:bg-black/15 flex items-center justify-center shrink-0"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </a>
                                    </div>
                                  )
                                )}

                                {/* Call Log */}
                                {msg.callLog && (
                                  <div className="flex items-center gap-2.5 min-w-[200px]">
                                    <span
                                      className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                                        msg.callLog.status === 'missed' ||
                                        msg.callLog.status === 'rejected'
                                          ? 'bg-rose-500/20 text-rose-500'
                                          : 'bg-emerald-500/20 text-emerald-500'
                                      }`}
                                    >
                                      {msg.callLog.status === 'missed' ||
                                      msg.callLog.status === 'rejected' ? (
                                        <PhoneMissed className="w-4 h-4" />
                                      ) : msg.callLog.mode === 'video' ? (
                                        <Video className="w-4 h-4" />
                                      ) : (
                                        <Phone className="w-4 h-4" />
                                      )}
                                    </span>
                                    <div className="text-xs">
                                      <p className="font-semibold">
                                        {msg.callLog.mode === 'video'
                                          ? 'Chamada de vídeo'
                                          : 'Ligação de voz'}
                                      </p>
                                      <p className="text-[10.5px] opacity-75">
                                        {msg.callLog.status === 'missed'
                                          ? 'Não atendida'
                                          : msg.callLog.status === 'rejected'
                                          ? 'Recusada'
                                          : msg.callLog.durationSec
                                          ? `${Math.floor(msg.callLog.durationSec / 60)}m ${
                                              msg.callLog.durationSec % 60
                                            }s`
                                          : 'Iniciada'}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {/* Poll */}
                                {msg.poll && (() => {
                                  const total =
                                    msg.poll.options.reduce(
                                      (s, o) => s + o.voterIds.length,
                                      0
                                    ) || 1;
                                  return (
                                    <div className="min-w-[235px]">
                                      <p className="font-semibold text-[13px] mb-2">
                                        {msg.poll.question}
                                      </p>
                                      <div className="space-y-1.5">
                                        {msg.poll.options.map((opt) => {
                                          const pct = Math.round(
                                            (opt.voterIds.length / total) * 100
                                          );
                                          const voted = opt.voterIds.includes(currentUser.id);
                                          return (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              onClick={() => onVotePoll(msg.id, opt.id)}
                                              className={`w-full text-left rounded-xl p-2 relative overflow-hidden border cursor-pointer ${
                                                isMe
                                                  ? 'border-white/20 bg-white/10'
                                                  : 'border-border bg-secondary/70'
                                              }`}
                                            >
                                              <span
                                                className={`absolute inset-y-0 left-0 transition-all ${
                                                  isMe ? 'bg-white/20' : 'bg-primary/15'
                                                }`}
                                                style={{ width: `${pct}%` }}
                                              />
                                              <span className="relative flex justify-between text-xs gap-2">
                                                <span className="truncate font-medium">
                                                  {voted ? '✓ ' : ''}
                                                  {opt.label}
                                                </span>
                                                <span className="tabular-nums opacity-80 shrink-0">
                                                  {pct}%
                                                </span>
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })()}

                                {/* Checklist */}
                                {msg.checklist && (() => {
                                  const items = msg.checklist.items || [];
                                  const doneCount = items.filter(
                                    (it) => it.checkedBy.length > 0
                                  ).length;
                                  const pct = Math.round(
                                    (doneCount / Math.max(1, items.length)) * 100
                                  );
                                  return (
                                    <div className="min-w-[235px] max-w-[320px]">
                                      <div className="flex items-center justify-between gap-2 mb-1.5">
                                        <span className="font-semibold text-[13px] truncate">
                                          {msg.checklist.title}
                                        </span>
                                        <span className="text-[10.5px] opacity-75 tabular-nums shrink-0">
                                          {doneCount}/{items.length}
                                        </span>
                                      </div>
                                      <div className="h-1.5 rounded-full bg-black/15 overflow-hidden mb-2">
                                        <div
                                          className="h-full bg-emerald-400 transition-all"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                      <div className="space-y-1.5">
                                        {items.map((it) => {
                                          const done = it.checkedBy.length > 0;
                                          return (
                                            <button
                                              key={it.id}
                                              type="button"
                                              onClick={() =>
                                                onToggleChecklistItem?.(msg.id, it.id)
                                              }
                                              className="w-full text-left flex items-center gap-2 text-xs py-0.5 hover:opacity-90 cursor-pointer"
                                            >
                                              <span
                                                className={`h-4 w-4 rounded-md border flex items-center justify-center text-[10px] shrink-0 ${
                                                  done
                                                    ? 'bg-emerald-500 border-emerald-500 text-white'
                                                    : 'border-current/40'
                                                }`}
                                              >
                                                {done ? '✓' : ''}
                                              </span>
                                              <span className={done ? 'line-through opacity-65' : ''}>
                                                {it.text}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })()}

                                {/* Structured Note (Pappo®) */}
                                {msg.note && (
                                  <div
                                    className={`min-w-[225px] max-w-[340px] rounded-2xl p-2.5 border ${
                                      isMe
                                        ? 'bg-white/15 border-white/20'
                                        : 'bg-secondary/80 border-border'
                                    }`}
                                  >
                                    <p className="text-[12.5px] font-semibold flex items-center gap-1.5 mb-1">
                                      <StickyNote className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                      <span className="truncate">{msg.note.title}</span>
                                    </p>
                                    <p className="text-xs whitespace-pre-wrap leading-relaxed opacity-90">
                                      {msg.note.body}
                                    </p>
                                  </div>
                                )}

                                {/* Reminder (Pappo®) */}
                                {msg.reminder && (
                                  <div
                                    className={`min-w-[215px] rounded-2xl p-2.5 flex items-center gap-2.5 ${
                                      isMe ? 'bg-white/15' : 'bg-secondary/80'
                                    }`}
                                  >
                                    <span className="h-9 w-9 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                                      <AlarmClock className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold truncate">
                                        {msg.reminder.title}
                                      </p>
                                      <p className="text-[10.5px] opacity-80 truncate">
                                        {msg.reminder.when}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {/* Code Block */}
                                {msg.codeBlock && (
                                  <div
                                    className={`min-w-[230px] max-w-[360px] rounded-2xl overflow-hidden border ${
                                      isMe
                                        ? 'border-white/15 bg-black/25'
                                        : 'border-border bg-secondary/75'
                                    }`}
                                  >
                                    <div
                                      className={`px-3 py-1.5 flex items-center justify-between gap-2 border-b text-[11px] ${
                                        isMe ? 'border-white/15' : 'border-border'
                                      }`}
                                    >
                                      <span className="font-mono font-semibold truncate flex items-center gap-1.5">
                                        <Code2 className="w-3.5 h-3.5 opacity-80 shrink-0" />
                                        <span className="truncate">
                                          {msg.codeBlock.title || `codigo.${msg.codeBlock.language}`}
                                        </span>
                                      </span>
                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          title="Tela cheia / Executar"
                                          onClick={() =>
                                            setPreviewState({
                                              mode: 'code',
                                              title:
                                                msg.codeBlock!.title ||
                                                `codigo.${msg.codeBlock!.language}`,
                                              lang: msg.codeBlock!.language,
                                              text: msg.codeBlock!.code,
                                              msgId: msg.id,
                                              downloadName:
                                                msg.codeBlock!.title ||
                                                `codigo.${msg.codeBlock!.language}`,
                                            })
                                          }
                                          className="h-6 w-6 rounded-full hover:bg-black/15 flex items-center justify-center cursor-pointer"
                                        >
                                          <Maximize2 className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          title="Copiar código"
                                          onClick={async () => {
                                            try {
                                              await navigator.clipboard.writeText(
                                                msg.codeBlock!.code
                                              );
                                              onNotify?.('Código copiado!');
                                            } catch {
                                              // ignore
                                            }
                                          }}
                                          className="h-6 w-6 rounded-full hover:bg-black/15 flex items-center justify-center cursor-pointer"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                    <pre className="px-3 py-2 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-[120px] opacity-95">
                                      {msg.codeBlock.code.split('\n').slice(0, 6).join('\n')}
                                    </pre>
                                  </div>
                                )}

                                {/* Location */}
                                {msg.location && (
                                  <div
                                    className={`min-w-[210px] rounded-2xl p-2 flex items-center gap-2.5 ${
                                      isMe ? 'bg-white/15' : 'bg-secondary'
                                    }`}
                                  >
                                    <span className="h-9 w-9 rounded-xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0">
                                      <MapPin className="w-4 h-4" />
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold">Localização</p>
                                      <p className="text-[11px] opacity-80 truncate">
                                        {msg.location.label}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {/* Shared Contact */}
                                {msg.sharedContact && (
                                  <div
                                    className={`min-w-[220px] rounded-2xl p-2.5 flex items-center gap-2.5 border ${
                                      isMe
                                        ? 'bg-white/15 border-white/20'
                                        : 'bg-secondary/80 border-border'
                                    }`}
                                  >
                                    <Avatar
                                      src={msg.sharedContact.avatarUrl}
                                      name={msg.sharedContact.name}
                                      size="sm"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-semibold truncate">
                                        {msg.sharedContact.name}
                                      </p>
                                      <p className="text-[10.5px] opacity-75 font-mono truncate">
                                        @{msg.sharedContact.handle} · {msg.sharedContact.appId}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                {/* Lucky Draw */}
                                {msg.luckyDraw && (
                                  <div
                                    className={`min-w-[225px] rounded-2xl p-3 border ${
                                      isMe
                                        ? 'bg-white/15 border-white/20'
                                        : 'bg-secondary/80 border-border'
                                    }`}
                                  >
                                    <p className="text-[11px] opacity-75 flex items-center gap-1.5">
                                      <Dices className="w-3.5 h-3.5" />
                                      <span>{msg.luckyDraw.title}</span>
                                    </p>
                                    <p className="text-sm font-bold mt-1">
                                      🎉 {msg.luckyDraw.winner}
                                    </p>
                                  </div>
                                )}

                                {/* Event RSVP */}
                                {msg.eventCard && (
                                  <div
                                    className={`min-w-[240px] rounded-2xl p-3 border space-y-2 ${
                                      isMe
                                        ? 'bg-white/15 border-white/20'
                                        : 'bg-secondary/80 border-border'
                                    }`}
                                  >
                                    <div>
                                      <p className="text-xs font-semibold flex items-center gap-1.5">
                                        <CalendarPlus className="w-3.5 h-3.5" />
                                        <span>{msg.eventCard.title}</span>
                                      </p>
                                      <p className="text-[10.5px] opacity-80 mt-0.5">
                                        {msg.eventCard.dateTime}
                                        {msg.eventCard.location ? ` · ${msg.eventCard.location}` : ''}
                                      </p>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1 text-[10.5px]">
                                      {(
                                        [
                                          ['going', 'Vou', msg.eventCard.rsvp.going],
                                          ['maybe', 'Talvez', msg.eventCard.rsvp.maybe],
                                          ['declined', 'Não', msg.eventCard.rsvp.declined],
                                        ] as const
                                      ).map(([st, lbl, list]) => {
                                        const active = list.includes(currentUser.id);
                                        return (
                                          <button
                                            key={st}
                                            type="button"
                                            onClick={() => onEventRsvp?.(msg.id, st)}
                                            className={`py-1 rounded-full border font-medium cursor-pointer ${
                                              active
                                                ? isMe
                                                  ? 'bg-white text-slate-900 border-white'
                                                  : 'bg-primary text-primary-foreground border-primary'
                                                : 'border-current/25 hover:bg-black/10'
                                            }`}
                                          >
                                            {lbl} ({list.length})
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* Mood Check-in */}
                                {msg.moodCheck && (
                                  <div className="min-w-[235px] space-y-2">
                                    <p className="text-xs font-semibold">{msg.moodCheck.prompt}</p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {msg.moodCheck.options.map((opt) => {
                                        const voted = opt.voterIds.includes(currentUser.id);
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => onMoodVote?.(msg.id, opt.id)}
                                            className={`px-2.5 py-1 rounded-full text-[11px] border inline-flex items-center gap-1 cursor-pointer ${
                                              voted
                                                ? isMe
                                                  ? 'bg-white text-slate-900 border-white font-semibold'
                                                  : 'bg-primary text-primary-foreground border-primary font-semibold'
                                                : 'border-current/25 hover:bg-black/10'
                                            }`}
                                          >
                                            <span>{opt.emoji}</span>
                                            <span>{opt.label}</span>
                                            {opt.voterIds.length > 0 && (
                                              <span className="tabular-nums opacity-75">
                                                {opt.voterIds.length}
                                              </span>
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* Chat Games */}
                                {msg.game && onGameAction && (
                                  <ChatGameCard
                                    game={msg.game}
                                    currentUserId={currentUser.id}
                                    profiles={profiles}
                                    isOwn={isMe}
                                    onAction={(act) => onGameAction(msg.id, act)}
                                  />
                                )}

                                {/* Text + Markdown + Link Card */}
                                {msg.text && (
                                  <>
                                    <FormattedText
                                      text={msg.text}
                                      enableMarkdown={uiSettings.markdownFormat}
                                      highlightQuery={searchOpen ? searchQuery : ''}
                                      isOwn={isMe}
                                    />
                                    {firstUrl && (
                                      <div className="mt-1.5">
                                        <LinkPreviewCard url={firstUrl} isOwnBubble={isMe} />
                                      </div>
                                    )}
                                  </>
                                )}
                                  </>
                                )}

                                {/* Timestamp + Receipts */}
                                {(uiSettings.showTimestamps || Boolean(msg.selfDestructSec)) && (
                                  <div
                                    className={`flex items-center justify-end gap-1 mt-1 text-[10px] leading-none ${
                                      isMe ? 'opacity-75' : 'text-muted-foreground'
                                    }`}
                                  >
                                    {msg.selfDestructSec && msg.selfDestructSec > 0 && (
                                      <span
                                        title={`Mensagem temporária (${fmtSelfDestructLabel(msg.selfDestructSec)})`}
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 font-semibold tabular-nums mr-0.5"
                                      >
                                        <Timer className="w-2.5 h-2.5" />
                                        <span>{fmtSelfDestructLabel(msg.selfDestructSec)}</span>
                                      </span>
                                    )}
                                    {msg.pinned && <span title="Fixada">📌</span>}
                                    {isStarred && <span className="text-amber-400">★</span>}
                                    {msg.editedAt && <span>editada</span>}
                                    {uiSettings.showTimestamps && (
                                      <span className="tabular-nums">
                                        {fmtMsgTime(msg.timestamp, uiSettings.timeFormat)}
                                      </span>
                                    )}
                                    {isMe && uiSettings.readReceipts && uiSettings.showTimestamps && (
                                      <span
                                        title={
                                          readByOthers
                                            ? 'Lida'
                                            : deliveredToOthers
                                            ? 'Entregue'
                                            : 'Enviada'
                                        }
                                        className={`inline-flex ${
                                          readByOthers
                                            ? 'text-sky-400'
                                            : deliveredToOthers
                                            ? 'opacity-90'
                                            : 'opacity-65'
                                        }`}
                                      >
                                        {readByOthers || deliveredToOthers ? (
                                          <CheckCheck className="w-3.5 h-3.5" />
                                        ) : (
                                          <Check className="w-3.5 h-3.5" />
                                        )}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Reactions */}
                            {reactionEntries.length > 0 && (
                              <div
                                className={`flex flex-wrap gap-1 mt-1 ${
                                  isMe ? 'justify-end' : 'justify-start'
                                }`}
                              >
                                {reactionEntries.map(([emoji, users]) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() =>
                                      onToggleReaction(msg.id, emoji as TapbackEmoji)
                                    }
                                    className="px-2 py-0.5 rounded-full floating-pill text-[11.5px] hover:scale-105 transition-transform cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <span>{emoji}</span>
                                    {users.length > 1 && (
                                      <span className="text-[10px] font-semibold tabular-nums">
                                        {users.length}
                                      </span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Hover Action Bar (Incoming messages on right - desktop only) */}
                          {!isMe && !selectMode && !isMobile && (
                            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity floating-pill rounded-full p-0.5 hidden sm:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenReactionMsgId((cur) => (cur === msg.id ? null : msg.id));
                                }}
                                title="Reagir"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <SmilePlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsg(null);
                                  setReplyTo(msg);
                                  inputRef.current?.focus();
                                }}
                                title="Responder"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onTogglePin(msg.id)}
                                title={msg.pinned ? 'Desafixar' : 'Fixar no topo'}
                                className={`h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer ${
                                  msg.pinned
                                    ? 'text-primary'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setForwardTargets([msg]);
                                  setForwardSelectedRooms(new Set());
                                }}
                                title="Encaminhar"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Forward className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleStarMessage?.(msg.id)}
                                title="Favoritar"
                                className={`h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer ${
                                  isStarred
                                    ? 'text-amber-500'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setMsgInfoTarget(msg)}
                                title="Detalhes"
                                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                              {msg.text && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(msg.text);
                                      onNotify?.('Copiada!');
                                    } catch {
                                      // ignore
                                    }
                                  }}
                                  title="Copiar"
                                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {isMe && selectMode && (
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => {
                                setSelectedIds((prevSet) => {
                                  const next = new Set(prevSet);
                                  if (next.has(msg.id)) next.delete(msg.id);
                                  else next.add(msg.id);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded accent-primary shrink-0 cursor-pointer self-center"
                            />
                          )}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })
              )}

              {typingNames.length > 0 && uiSettings.typingIndicators && (
                <div className="flex justify-start !mt-2.5">
                  <div className="bubble-in flex items-center gap-1.5 !py-3">
                    <span className="typing-dot h-2 w-2 rounded-full bg-muted-foreground/75" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-muted-foreground/75" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-muted-foreground/75" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {showScrollBottom && (
            <button
              type="button"
              onClick={() =>
                listRef.current?.scrollTo({
                  top: listRef.current.scrollHeight,
                  behavior: 'smooth',
                })
              }
              title="Ir para o fim"
              className={`absolute z-[15] h-9 w-9 rounded-full floating-pill flex items-center justify-center hover:scale-105 transition-all cursor-pointer ${
                isMobile ? 'right-3 bottom-3' : 'right-5 bottom-28'
              }`}
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* FLOATING MINIMALIST COMPOSER DOCK (real flex sibling on mobile) */}
        <footer
          ref={composerRef}
          className={`z-20 ${
            isMobile
              ? `shrink-0 relative px-2 pt-1.5 border-t border-border/40 bg-background/95 backdrop-blur-xl ${
                  isKeyboardOpen ? 'pb-1.5' : 'pappo-mobile-safe-bottom'
                }`
              : 'absolute bottom-3 left-3 right-3 md:left-4 md:right-4 pointer-events-none'
          }`}
        >
          <div
            className="mx-auto relative pointer-events-auto"
            style={{ maxWidth: uiSettings.chatWidth === 'wide' ? '72rem' : '56rem' }}
          >
            {/* Quick Reply Chips */}
            {uiSettings.quickReplies && !draft.trim() && !editingMsg && !selectMode && !isKeyboardOpen && (
              <div className="mb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {PAPPO_QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => sendPayload({ text: qr })}
                    className="floating-pill px-3 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap hover:bg-accent transition-colors shrink-0 cursor-pointer"
                  >
                    {qr}
                  </button>
                ))}
              </div>
            )}

            {/* Formatting Bar */}
            {showFormattingBar && (
              <div className="mb-2 floating-pill rounded-full px-2 py-1 w-fit flex items-center gap-0.5 animate-pop-in">
                <button
                  type="button"
                  onClick={() => applyFormat('bold')}
                  title="Negrito (*texto*)"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat('italic')}
                  title="Itálico (_texto_)"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat('strike')}
                  title="Tachado (~texto~)"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat('spoiler')}
                  title="Spoiler (||texto oculto||)"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat('code')}
                  title="Código (`código`)"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <Code className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => applyFormat('pre')}
                  title="Bloco de código"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                >
                  <Braces className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Reply / Edit Context Banner */}
            {(editingMsg || replyTo) && (
              <div className="mb-2 floating-pill px-3.5 py-2 rounded-2xl flex items-center justify-between gap-3 animate-pop-in">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-7 w-7 rounded-full bg-primary/12 text-primary flex items-center justify-center shrink-0">
                    {editingMsg ? (
                      <Pencil className="w-3.5 h-3.5" />
                    ) : (
                      <Reply className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold leading-tight text-foreground">
                      {editingMsg
                        ? 'Editando mensagem'
                        : `Respondendo a ${
                            replyTo!.senderId === currentUser.id
                              ? currentUser.name
                              : replyTo!.senderName
                          }`}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {editingMsg
                        ? editingMsg.text
                        : formatAttachmentPreviewLabel(replyTo)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMsg(null);
                    setReplyTo(null);
                    if (editingMsg) setDraft('');
                  }}
                  aria-label="Cancelar"
                  className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Active ephemeral tool chips (1x / Timer) */}
            {(onceViewEnabled || selfDestructSec > 0) && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {onceViewEnabled && (
                  <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-semibold">
                    <span className="font-extrabold">1×</span>
                    <span>Visualização única ativa</span>
                    <button
                      type="button"
                      onClick={() => setOnceViewEnabled(false)}
                      aria-label="Desativar visualização única"
                      className="h-4 w-4 rounded-full hover:bg-amber-500/25 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
                {selfDestructSec > 0 && (
                  <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-semibold">
                    <Timer className="w-3 h-3" />
                    <span>Temporária: {fmtSelfDestructLabel(selfDestructSec)}</span>
                    <button
                      type="button"
                      onClick={() => setSelfDestructSec(0)}
                      aria-label="Desativar temporizador"
                      className="h-4 w-4 rounded-full hover:bg-sky-500/25 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                )}
              </div>
            )}

            {/* Self-Destruct Timer Popover */}
            {showTimerMenu && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-[calc(100%+10px)] right-0 floating-pill rounded-3xl p-2 z-30 animate-pop-in ${
                  isMobile ? 'left-0 right-0 w-full' : 'w-[228px]'
                }`}
              >
                <div className="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-border">
                  <span className="text-[11.5px] font-semibold flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 text-sky-500" />
                    <span>Mensagem temporária</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTimerMenu(false)}
                    className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className={isMobile ? 'grid grid-cols-3 gap-1.5' : 'flex flex-col gap-0.5'}>
                  {SELF_DESTRUCT_OPTIONS.map((opt) => {
                    const active = selfDestructSec === opt.sec;
                    return (
                      <button
                        key={opt.sec}
                        type="button"
                        onClick={() => {
                          setSelfDestructSec(opt.sec);
                          setShowTimerMenu(false);
                          onNotify?.(
                            opt.sec === 0
                              ? 'Temporizador desativado.'
                              : `Mensagens somem em ${opt.label}.`
                          );
                        }}
                        className={`px-3 py-2 rounded-2xl text-[12px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'hover:bg-accent text-foreground'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pending Attachments (encoded as PAPPO-CODE-V1) */}
            {(pendingAttachments.length > 0 || encodingFilesCount > 0) && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {encodingFilesCount > 0 && (
                  <div className="floating-pill flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    <span>Convertendo em código ({encodingFilesCount})…</span>
                  </div>
                )}
                {pendingAttachments.map((att, i) => (
                  <div
                    key={att.id}
                    className="floating-pill flex items-center gap-2 pr-1.5 pl-1 py-1 rounded-full text-xs"
                  >
                    {att.kind === 'image' && att.dataUrl ? (
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        className="h-7 w-7 rounded-full object-cover"
                      />
                    ) : (
                      <span className="h-7 w-7 rounded-full bg-secondary flex items-center justify-center">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <div className="min-w-0 max-w-[140px]">
                      <span className="block truncate leading-tight font-medium">{att.name}</span>
                      {att.codeCodec && (
                        <span className="block text-[9.5px] leading-tight text-emerald-600 dark:text-emerald-400 font-mono">
                          {att.codeCodec === 'gz64' ? 'Código gz' : 'Código'} · #{att.codeChecksum?.slice(0, 6)}
                        </span>
                      )}
                    </div>
                    {att.codePacket && (
                      <button
                        type="button"
                        onClick={() => void openCodeInspectorForAttachment(att)}
                        title="Inspecionar código pronto para envio"
                        className="h-5 w-5 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                      >
                        <Code2 className="w-3 h-3 text-muted-foreground" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      className="h-5 w-5 rounded-full hover:bg-rose-500/20 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Attach Menu Popover / Mobile Bottom Sheet */}
            {showAttachMenu && isMobile && (
              <div
                onClick={() => setShowAttachMenu(false)}
                className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"
              />
            )}
            {showAttachMenu && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={
                  isMobile
                    ? 'fixed inset-x-0 bottom-0 z-50 mx-auto max-w-[440px] bg-card border-t border-border rounded-t-[28px] p-4 shadow-2xl animate-sheet-up pappo-mobile-safe-bottom'
                    : 'absolute bottom-[calc(100%+10px)] left-0 w-[238px] max-h-[60vh] overflow-y-auto custom-scroll floating-pill rounded-3xl p-1.5 z-30 animate-pop-in'
                }
              >
                {isMobile && (
                  <div className="flex items-center justify-between mb-3 px-1">
                    <span className="text-[13px] font-semibold text-foreground">Anexar ou criar</span>
                    <button
                      type="button"
                      onClick={() => setShowAttachMenu(false)}
                      aria-label="Fechar menu"
                      className="h-8 w-8 rounded-full bg-secondary flex items-center justify-center text-muted-foreground cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className={isMobile ? 'space-y-3 max-h-[60dvh] overflow-y-auto custom-scroll pb-1' : 'flex flex-col gap-1.5 py-0.5'}>
                {[
                  {
                    section: 'Mídia & Arquivos',
                    items: [
                      {
                        label: 'Imagem ou foto',
                        icon: <ImageIcon className="w-4 h-4" />,
                        bg: 'bg-sky-500/15 text-sky-500',
                        onClick: () => imageInputRef.current?.click(),
                      },
                      {
                        label: 'Vídeo / PDF / Arquivo',
                        icon: <FileText className="w-4 h-4" />,
                        bg: 'bg-violet-500/15 text-violet-500',
                        onClick: () => fileInputRef.current?.click(),
                      },
                      {
                        label: 'Lousa (desenho)',
                        icon: <Paintbrush className="w-4 h-4" />,
                        bg: 'bg-fuchsia-500/15 text-fuchsia-500',
                        onClick: () => setShowSketchPad(true),
                      },
                      {
                        label: 'Figurinhas',
                        icon: <Sticker className="w-4 h-4" />,
                        bg: 'bg-yellow-500/15 text-yellow-600 dark:text-yellow-400',
                        onClick: () => {
                          if (isMobile) inputRef.current?.blur();
                          setShowStickerPicker(true);
                        },
                      },
                    ],
                  },
                  {
                    section: 'Código & Conversa',
                    items: [
                      {
                        label: 'Colar código de arquivo',
                        icon: <Code className="w-4 h-4" />,
                        bg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                        onClick: () => {
                          setPasteCodeInput('');
                          setPasteCodeError('');
                          setPasteCodePreview(null);
                          setShowPasteCodeModal(true);
                        },
                      },
                      {
                        label: 'Enviar código',
                        icon: <Code2 className="w-4 h-4" />,
                        bg: 'bg-indigo-500/15 text-indigo-500',
                        onClick: () => setShowCodeModal(true),
                      },
                      {
                        label: 'Nota estruturada',
                        icon: <StickyNote className="w-4 h-4" />,
                        bg: 'bg-orange-500/15 text-orange-500',
                        onClick: () => setShowNoteModal(true),
                      },
                      {
                        label: 'Criar checklist',
                        icon: <ListChecks className="w-4 h-4" />,
                        bg: 'bg-teal-500/15 text-teal-500',
                        onClick: () => setShowChecklistModal(true),
                      },
                      {
                        label: 'Criar lembrete',
                        icon: <AlarmClock className="w-4 h-4" />,
                        bg: 'bg-rose-500/15 text-rose-500',
                        onClick: () => setShowReminderModal(true),
                      },
                      ...(onOpenTools
                        ? [
                            {
                              label: 'Ferramentas',
                              icon: <Wrench className="w-4 h-4" />,
                              bg: 'bg-primary/12 text-primary',
                              onClick: () => onOpenTools('snippets'),
                            },
                          ]
                        : []),
                    ],
                  },
                  {
                    section: 'Interativo',
                    items: [
                      {
                        label: 'Criar enquete',
                        icon: <BarChart2 className="w-4 h-4" />,
                        bg: 'bg-amber-500/15 text-amber-500',
                        onClick: () => setShowPollModal(true),
                      },
                      {
                        label: 'Jogos no chat',
                        icon: <Gamepad2 className="w-4 h-4" />,
                        bg: 'bg-blue-500/15 text-blue-500',
                        onClick: () => setShowGamePicker(true),
                      },
                      {
                        label: 'Sorteio rápido',
                        icon: <Dices className="w-4 h-4" />,
                        bg: 'bg-pink-500/15 text-pink-500',
                        onClick: () => setShowDrawModal(true),
                      },
                      {
                        label: 'Evento (RSVP)',
                        icon: <CalendarPlus className="w-4 h-4" />,
                        bg: 'bg-cyan-500/15 text-cyan-500',
                        onClick: () => setShowEventModal(true),
                      },
                      {
                        label: 'Check-in de clima',
                        icon: <Sparkles className="w-4 h-4" />,
                        bg: 'bg-lime-500/15 text-lime-600 dark:text-lime-400',
                        onClick: () => setShowMoodModal(true),
                      },
                    ],
                  },
                  {
                    section: 'Privacidade & Tempo',
                    items: [
                      {
                        label: onceViewEnabled ? 'Desativar 1×' : 'Visualização única (1×)',
                        icon: <Eye className="w-4 h-4" />,
                        bg: onceViewEnabled
                          ? 'bg-amber-500 text-white'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                        onClick: () => {
                          setOnceViewEnabled((prev) => {
                            const next = !prev;
                            onNotify?.(
                              next
                                ? 'Visualização única ativada para o próximo envio.'
                                : 'Visualização única desativada.'
                            );
                            return next;
                          });
                        },
                      },
                      {
                        label:
                          selfDestructSec > 0
                            ? `Temporária (${fmtSelfDestructLabel(selfDestructSec)})`
                            : 'Mensagem temporária',
                        icon: <Timer className="w-4 h-4" />,
                        bg:
                          selfDestructSec > 0
                            ? 'bg-sky-500 text-white'
                            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
                        onClick: () => setShowTimerMenu(true),
                      },
                      {
                        label: locatingGps ? 'Obtendo GPS...' : 'Enviar localização',
                        icon: <MapPin className="w-4 h-4" />,
                        bg: 'bg-emerald-500/15 text-emerald-500',
                        onClick: () => {
                          const sendFallback = (note?: string) => {
                            sendPayload({
                              location: {
                                label: currentUser.location || 'Localização atual',
                                lat: -23.5505,
                                lng: -46.6333,
                              },
                            });
                            if (note) onNotify?.(note);
                          };
                          if (typeof navigator === 'undefined' || !navigator.geolocation) {
                            sendFallback('GPS indisponível. Localização padrão enviada.');
                            return;
                          }
                          setLocatingGps(true);
                          navigator.geolocation.getCurrentPosition(
                            (pos) => {
                              setLocatingGps(false);
                              const lat = Number(pos.coords.latitude.toFixed(5));
                              const lng = Number(pos.coords.longitude.toFixed(5));
                              sendPayload({
                                location: {
                                  label: currentUser.location || `GPS (${lat}, ${lng})`,
                                  lat,
                                  lng,
                                },
                              });
                              onNotify?.('Localização GPS enviada.');
                            },
                            () => {
                              setLocatingGps(false);
                              sendFallback('Permissão de GPS negada. Localização do perfil enviada.');
                            },
                            { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
                          );
                        },
                      },
                      {
                        label: 'Enviar contato',
                        icon: <UserPlus className="w-4 h-4" />,
                        bg: 'bg-slate-500/15 text-slate-500',
                        onClick: () => setShowContactPicker(true),
                      },
                    ],
                  },
                ].map((groupItem) => (
                  <div key={groupItem.section}>
                    <p className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {groupItem.section}
                    </p>
                    <div className={isMobile ? 'grid grid-cols-4 gap-2' : 'flex flex-col'}>
                      {groupItem.items.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            item.onClick();
                          }}
                          className={
                            isMobile
                              ? 'flex flex-col items-center gap-1.5 p-2 rounded-2xl active:bg-accent transition-colors text-center cursor-pointer'
                              : 'w-full flex items-center gap-2.5 px-3 py-1.5 rounded-2xl hover:bg-accent text-[12.5px] transition-colors text-left cursor-pointer'
                          }
                        >
                          <span
                            className={`${
                              isMobile ? 'h-11 w-11 rounded-2xl' : 'h-7 w-7 rounded-xl'
                            } flex items-center justify-center shrink-0 ${item.bg}`}
                          >
                            {item.icon}
                          </span>
                          <span
                            className={
                              isMobile
                                ? 'text-[10px] leading-tight text-foreground font-medium line-clamp-2'
                                : 'truncate text-foreground'
                            }
                          >
                            {item.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                </div>
              </div>
            )}
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                handleFilesSelected(e.target.files, 'image');
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => {
                handleFilesSelected(e.target.files, 'file');
                e.target.value = '';
              }}
              className="hidden"
            />

            {/* Emoji Picker */}
            {showEmojiPicker && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-[calc(100%+10px)] left-0 floating-pill rounded-3xl overflow-hidden z-30 animate-pop-in ${
                  isMobile ? 'right-0 w-full max-w-full' : 'w-[308px] sm:w-[340px]'
                }`}
              >
                <div className="px-3 pt-2.5 pb-2 border-b border-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {EMOJI_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setEmojiCategory(cat.id)}
                        className={`h-8 px-2.5 rounded-xl text-sm cursor-pointer shrink-0 ${
                          emojiCategory === cat.id ? 'bg-accent' : 'opacity-70 hover:bg-accent/50'
                        }`}
                      >
                        {cat.icon}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(false)}
                    className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div
                  className={`p-2.5 grid gap-1 overflow-y-auto custom-scroll ${
                    isMobile ? 'grid-cols-7 max-h-[min(220px,38vh)]' : 'grid-cols-8 max-h-[220px]'
                  }`}
                >
                  {(emojiCategory === 'recent'
                    ? recentEmojis
                    : (EMOJI_CATEGORIES.find((c) => c.id === emojiCategory)?.items || []).map(
                        (item) => item.char
                      )
                  ).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => prev + em);
                        setRecentEmojis(recordRecentEmoji(em));
                        if (!isMobile) inputRef.current?.focus();
                      }}
                      className={`${
                        isMobile ? 'h-10 w-full text-xl' : 'h-8 w-8 text-lg'
                      } rounded-xl hover:bg-accent active:scale-95 flex items-center justify-center transition-transform cursor-pointer`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sticker Picker */}
            {showStickerPicker && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`absolute bottom-[calc(100%+10px)] left-0 floating-pill rounded-3xl p-3 z-30 animate-pop-in space-y-2.5 ${
                  isMobile ? 'right-0 w-full max-w-full' : 'w-[300px]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Figurinhas ({stickers.length})</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStickerPicker(false);
                        setShowStickerMaker(true);
                      }}
                      className="h-7 px-2.5 rounded-full bg-primary text-primary-foreground text-[11px] font-medium cursor-pointer"
                    >
                      Criar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStickerPicker(false)}
                      className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {stickers.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    Nenhuma figurinha ainda. Crie a primeira!
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 max-h-[180px] overflow-y-auto custom-scroll">
                    {stickers.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          sendPayload({
                            attachments: [
                              {
                                id: `stk-${Date.now()}`,
                                kind: 'sticker',
                                name: st.name,
                                mimeType: 'image/png',
                                size: st.dataUrl.length,
                                dataUrl: st.dataUrl,
                              },
                            ],
                          });
                          setShowStickerPicker(false);
                        }}
                        className="p-1.5 rounded-2xl hover:bg-accent cursor-pointer"
                      >
                        <img src={st.dataUrl} alt={st.name} className="w-full h-12 object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Voice Recording Bar (Mobile + PC with all 12 voice modifiers) */}
            {recording ? (
              <div className="floating-pill border-rose-500/40 rounded-[24px] px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rec-dot h-2.5 w-2.5 rounded-full bg-rose-500 shrink-0" />
                    <span className="text-xs font-semibold text-rose-500 truncate">
                      Gravando
                    </span>
                    <span className="text-xs font-mono tabular-nums shrink-0">
                      {Math.floor(recordSeconds / 60)}:
                      {String(recordSeconds % 60).padStart(2, '0')}
                    </span>
                    {voiceEffect !== 'normal' && (
                      <span className="hidden min-[420px]:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10.5px] font-semibold truncate">
                        <Wand2 className="w-2.5 h-2.5 shrink-0" />
                        <span>
                          {VOICE_EFFECTS.find((ef) => ef.id === voiceEffect)?.label ?? voiceEffect}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => finishVoiceRecording(false)}
                      className="h-8 px-2.5 sm:px-3 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => finishVoiceRecording(true)}
                      className="h-8 px-3 sm:px-3.5 rounded-full bg-primary text-primary-foreground text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <SendHorizontal className="w-3.5 h-3.5" />
                      <span>Enviar</span>
                    </button>
                  </div>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Modificador de voz"
                  className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 -mx-1 px-1"
                >
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-muted-foreground shrink-0 pr-0.5">
                    <Wand2 className="w-3 h-3" />
                    <span>Voz:</span>
                  </span>
                  {VOICE_EFFECTS.map((ef) => {
                    const active = voiceEffect === ef.id;
                    return (
                      <button
                        key={ef.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setVoiceEffect(ef.id)}
                        title={ef.desc}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'bg-secondary hover:bg-accent text-foreground'
                        }`}
                      >
                        {ef.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className={
                  isMobile
                    ? 'bg-card/90 border border-border/60 shadow-sm flex items-end gap-0.5 rounded-[24px] py-1.5 pl-1.5 pr-1'
                    : 'floating-pill flex items-end gap-1 rounded-[28px] p-1.5 pl-2'
                }
              >
                <button
                  type="button"
                  title="Anexar ou criar"
                  aria-label="Anexar ou criar"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isMobile) inputRef.current?.blur();
                    setShowEmojiPicker(false);
                    setShowStickerPicker(false);
                    setShowAttachMenu((v) => !v);
                  }}
                  className={`${
                    isMobile ? 'h-[34px] w-[34px]' : 'h-9 w-9'
                  } rounded-full hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 transition-colors cursor-pointer`}
                >
                  <Plus className="w-[19px] h-[19px]" />
                </button>
                {!isMobile && (
                  <button
                    type="button"
                    title="Formatar texto"
                    onClick={() => setShowFormattingBar((v) => !v)}
                    className={`hidden sm:flex h-9 w-9 rounded-full items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      showFormattingBar
                        ? 'bg-accent text-foreground'
                        : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Type className="w-[17px] h-[17px]" />
                  </button>
                )}
                <button
                  type="button"
                  title="Emojis"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isMobile) inputRef.current?.blur();
                    setShowAttachMenu(false);
                    setShowStickerPicker(false);
                    setShowEmojiPicker((v) => !v);
                  }}
                  className={`${
                    isMobile ? 'h-[34px] w-[34px]' : 'h-9 w-9'
                  } rounded-full hover:bg-accent text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 transition-colors cursor-pointer`}
                >
                  <Smile className="w-[18px] h-[18px]" />
                </button>
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  enterKeyHint={uiSettings.enterToSend ? 'send' : 'enter'}
                  onFocus={() => {
                    if (!isMobile) return;
                    setShowAttachMenu(false);
                    setShowEmojiPicker(false);
                    setShowStickerPicker(false);
                    const scrollToEnd = () => {
                      const el = listRef.current;
                      if (el) el.scrollTop = el.scrollHeight;
                    };
                    window.setTimeout(scrollToEnd, 180);
                    window.setTimeout(scrollToEnd, 380);
                  }}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    emitTyping(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && uiSettings.enterToSend) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  onPaste={(e) => {
                    const files = e.clipboardData?.files;
                    if (!files?.length) return;
                    if (group.kind === 'group' && group.allowMedia === false && !isUserGroupAdmin) {
                      onNotify?.('O envio de mídia está desativado neste grupo.');
                      return;
                    }
                    e.preventDefault();
                    handleFilesSelected(files);
                    onNotify?.(
                      files.length === 1
                        ? 'Arquivo colado e preparado para envio rápido.'
                        : `${files.length} arquivos colados e preparados.`
                    );
                  }}
                  disabled={!canSendInCurrentRoom}
                  placeholder={
                    !canSendInCurrentRoom
                      ? 'Somente administradores enviam mensagens'
                      : slowModeRemaining > 0
                      ? `Modo lento: aguarde ${slowModeRemaining}s...`
                      : 'Mensagem...'
                  }
                  style={{ maxHeight: `${composerVisibility.maxTextareaHeightPx}px` }}
                  className={`flex-1 min-w-0 bg-transparent resize-none border-0 outline-none leading-6 px-1 custom-scroll placeholder:text-muted-foreground text-foreground disabled:opacity-60 ${
                    isMobile ? 'text-[16px] py-[5px]' : 'text-[14px] py-1.5'
                  }`}
                />
                {composerVisibility.showOnceViewButton && (
                  <button
                    type="button"
                    title={
                      onceViewEnabled
                        ? 'Visualização única ativa (clique para desativar)'
                        : 'Ativar visualização única (1×)'
                    }
                    aria-label="Visualização única"
                    aria-pressed={onceViewEnabled}
                    onPointerDown={(e) => {
                      if (isMobile) e.preventDefault();
                    }}
                    onClick={() => {
                      setOnceViewEnabled((prev) => {
                        const next = !prev;
                        onNotify?.(
                          next
                            ? 'Próximo envio em visualização única (1×).'
                            : 'Visualização única desativada.'
                        );
                        return next;
                      });
                    }}
                    className={`${
                      isMobile ? 'h-8 px-1.5 min-w-[28px]' : 'h-8 px-1.5 min-w-[32px]'
                    } rounded-full flex items-center justify-center shrink-0 text-[11px] font-extrabold transition-all cursor-pointer ${
                      onceViewEnabled
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 ring-1 ring-amber-500/50'
                        : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    1×
                  </button>
                )}
                {!isMobile && (
                  <button
                    type="button"
                    title="Mensagem temporária"
                    aria-label="Mensagem temporária"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAttachMenu(false);
                      setShowEmojiPicker(false);
                      setShowStickerPicker(false);
                      setShowTimerMenu((v) => !v);
                    }}
                    className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      selfDestructSec > 0 || showTimerMenu
                        ? 'bg-sky-500/18 text-sky-600 dark:text-sky-300 ring-1 ring-sky-500/40'
                        : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Timer className="w-[17px] h-[17px]" />
                  </button>
                )}
                {composerVisibility.showMicButton && (
                  <button
                    type="button"
                    title={
                      voiceEffect !== 'normal'
                        ? `Gravar áudio (voz: ${VOICE_EFFECTS.find((e) => e.id === voiceEffect)?.label ?? voiceEffect})`
                        : 'Gravar áudio'
                    }
                    aria-label="Gravar áudio"
                    onClick={startVoiceRecording}
                    className={`relative ${
                      isMobile ? 'h-[34px] w-[34px]' : 'h-9 w-9'
                    } rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      voiceEffect !== 'normal'
                        ? 'bg-primary/12 text-primary ring-1 ring-primary/35'
                        : 'hover:bg-accent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Mic className="w-[18px] h-[18px]" />
                    {voiceEffect !== 'normal' && (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-primary" />
                    )}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!canSendInCurrentRoom || slowModeRemaining > 0}
                  onPointerDown={(e) => {
                    if (isMobile) e.preventDefault();
                  }}
                  title={
                    !canSendInCurrentRoom
                      ? 'Somente administradores podem enviar'
                      : slowModeRemaining > 0
                      ? `Aguarde ${slowModeRemaining}s`
                      : 'Enviar'
                  }
                  aria-label="Enviar mensagem"
                  className={`${
                    isMobile ? 'h-[34px] min-w-[34px]' : 'h-9 min-w-[36px]'
                  } px-2 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold tabular-nums`}
                >
                  {!canSendInCurrentRoom ? (
                    <Lock className="w-4 h-4" />
                  ) : slowModeRemaining > 0 ? (
                    <span>{slowModeRemaining}s</span>
                  ) : (
                    <ArrowUp className="w-[18px] h-[18px]" />
                  )}
                </button>
              </form>
            )}

            {uiSettings.showCharCounter && (
              <div className="flex items-center justify-end px-4 mt-1 min-h-[14px]">
                <span className="text-[10.5px] text-muted-foreground tabular-nums">
                  {draft.length} caracteres
                </span>
              </div>
            )}
          </div>
        </footer>
      </section>

      {/* RIGHT DETAILS DRAWER (Info / Visual / Mídia / Salvas) */}
      {showInfoDrawer && (
        <aside
          className={
            isMobile
              ? 'absolute inset-0 w-full shrink-0 bg-card flex flex-col h-full z-40 shadow-2xl pappo-mobile-safe-top pappo-mobile-safe-bottom'
              : 'absolute xl:static right-0 top-0 bottom-0 w-full sm:max-w-[332px] xl:w-[332px] shrink-0 bg-card border-l border-border flex flex-col h-full z-30 shadow-2xl xl:shadow-none'
          }
        >
          <div className="h-[60px] px-4 border-b border-border flex items-center justify-between shrink-0">
            <h3 className="text-[14px] font-semibold tracking-tight text-foreground">Detalhes</h3>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              aria-label="Fechar detalhes"
              className="h-9 w-9 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="px-3 pt-2.5 pb-2 border-b border-border grid grid-cols-4 gap-1 shrink-0">
            {(
              [
                ['info', 'Info'],
                ['wallpaper', 'Visual'],
                ['media', 'Mídia'],
                ['starred', 'Salvas'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDrawerTab(id)}
                className={`py-1.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                  drawerTab === id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
            {drawerTab === 'info' && (
              <>
                {group.kind === 'group' ? (
                  <div className="rounded-2xl overflow-hidden border border-border bg-secondary/40">
                    <div
                      className="h-20 relative"
                      style={
                        group.coverUrl
                          ? {
                              backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.6), rgba(0,0,0,0.12)), url("${group.coverUrl}")`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : { background: getGroupCoverStyle(group) }
                      }
                    />
                    <div className="px-3 pb-3 -mt-7 text-center">
                      <div className="mx-auto w-fit rounded-full ring-4 ring-card shadow-md">
                        <Avatar src={chatAvatar} name={chatTitle} size="xl" />
                      </div>
                      <h4 className="text-sm font-bold mt-2 text-foreground flex items-center justify-center gap-1">
                        {group.themeEmoji && <span>{group.themeEmoji}</span>}
                        <span>{chatTitle}</span>
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {group.description || `Código: ${group.roomCode}`}
                      </p>
                      {group.tags && group.tags.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1 mt-2">
                          {group.tags.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-full bg-card border border-border text-[10px] font-medium text-muted-foreground"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      {groupAdminsList.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-border/70 flex flex-wrap justify-center gap-1.5">
                          {groupAdminsList.slice(0, 3).map((adm) => (
                            <span
                              key={adm.userId}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                adm.isCreator
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-primary/15 text-primary'
                              }`}
                            >
                              {adm.isCreator ? <Crown className="w-2.5 h-2.5" /> : <ShieldCheck className="w-2.5 h-2.5" />}
                              <span>{adm.profile?.name || 'Admin'}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-3 gap-1.5 mt-3">
                        <button
                          type="button"
                          onClick={() => onOpenGroupAdmin('overview')}
                          className="h-8 rounded-xl bg-card border border-border hover:border-primary text-[10.5px] font-semibold cursor-pointer"
                        >
                          Info/Capa
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenGroupAdmin('members')}
                          className="h-8 rounded-xl bg-card border border-border hover:border-primary text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Users className="w-3 h-3" />
                          <span>{groupMemberIds.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenGroupAdmin('visual')}
                          className="h-8 rounded-xl bg-card border border-border hover:border-primary text-[10.5px] font-semibold cursor-pointer"
                        >
                          Fundo
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <div className="mx-auto w-fit rounded-full ring-2 ring-border shadow-sm">
                      <Avatar src={chatAvatar} name={chatTitle} size="xl" />
                    </div>
                    <h4 className="text-base font-semibold mt-3 text-foreground">{chatTitle}</h4>
                    <p className="text-xs text-muted-foreground">
                      {dmPartner?.handle ? `@${dmPartner.handle}` : 'Conversa direta'}
                    </p>
                  </div>
                )}

                {group.kind === 'group' && group.pinnedAnnouncement && (
                  <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3 space-y-1">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Aviso fixado</span>
                    </p>
                    <p className="text-xs text-foreground leading-relaxed">{group.pinnedAnnouncement}</p>
                  </div>
                )}

                {group.kind === 'group' && group.rules && (
                  <div className="rounded-2xl bg-secondary/50 border border-border p-3 space-y-1">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                      <span>Regras do grupo</span>
                    </p>
                    <p className="text-xs text-foreground whitespace-pre-line leading-relaxed">
                      {group.rules}
                    </p>
                  </div>
                )}

                {group.kind === 'group' && (
                  <div className="rounded-2xl bg-secondary/40 border border-border p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
                        Membros ({groupMemberIds.length})
                        {groupOnlineCount > 0 ? ` · ${groupOnlineCount} online` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenGroupAdmin('members')}
                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Ver todos
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {groupMemberIds.slice(0, 6).map((uid) => {
                        const prof = profiles[uid];
                        const label = group.memberNicknames?.[uid] || prof?.name || `Usuário`;
                        const isCr = isGroupCreator(group, uid);
                        const isAdm = isGroupAdmin(group, uid);
                        const online = uid === currentUser.id || isUserOnlineInMesh(uid, globalPeers, peers);
                        return (
                          <button
                            key={uid}
                            type="button"
                            onClick={() => {
                              setShowInfoDrawer(false);
                              onOpenProfile(uid);
                            }}
                            title={isCr ? `${label} (Criador)` : isAdm ? `${label} (Admin)` : label}
                            className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full bg-card border border-border hover:border-primary/60 text-[10.5px] font-medium cursor-pointer"
                          >
                            <span className="relative shrink-0">
                              <Avatar src={prof?.avatarUrl || ''} name={label} size="xs" />
                              {online && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1 ring-card" />
                              )}
                            </span>
                            <span className="max-w-[82px] truncate">{label}</span>
                            {isCr && <Crown className="w-2.5 h-2.5 text-amber-500 shrink-0" />}
                            {!isCr && isAdm && <ShieldCheck className="w-2.5 h-2.5 text-primary shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    {groupProtectionBadges.length > 0 && (
                      <div className="pt-1.5 border-t border-border/70 flex flex-wrap gap-1">
                        {groupProtectionBadges.map((badge) => (
                          <span
                            key={badge}
                            className="px-2 py-0.5 rounded-full bg-card border border-border text-[9.5px] font-semibold text-muted-foreground"
                          >
                            {badge}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-border/70 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] text-muted-foreground">Código de convite</p>
                        <p className="font-mono text-xs font-bold tracking-wider truncate">{group.roomCode}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(group.roomCode);
                            setCopiedDrawerCode(true);
                            onNotify?.('Código do grupo copiado!');
                            window.setTimeout(() => setCopiedDrawerCode(false), 1600);
                          } catch {
                            // ignore
                          }
                        }}
                        className="h-7 px-2.5 rounded-full bg-card border border-border hover:border-primary text-[10.5px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedDrawerCode ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedDrawerCode ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl bg-secondary/60 border border-border p-2.5 text-center">
                    <p className="text-sm font-semibold tabular-nums">{activeMessages.length}</p>
                    <p className="text-[10px] text-muted-foreground">Msgs</p>
                  </div>
                  <div className="rounded-2xl bg-secondary/60 border border-border p-2.5 text-center">
                    <p className="text-sm font-semibold tabular-nums">
                      {mediaItems.imgs.length + mediaItems.files.length}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Mídias</p>
                  </div>
                  <div className="rounded-2xl bg-secondary/60 border border-border p-2.5 text-center">
                    <p className="text-sm font-semibold tabular-nums">{starredMsgs.length}</p>
                    <p className="text-[10px] text-muted-foreground">Salvas</p>
                  </div>
                </div>

                {isMobile && (
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowInfoDrawer(false);
                        setSearchOpen(true);
                      }}
                      className="h-11 rounded-2xl bg-secondary/70 hover:bg-accent border border-border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                      <span>Buscar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowInfoDrawer(false);
                        setSelectMode(true);
                        setSelectedIds(new Set());
                      }}
                      className="h-11 rounded-2xl bg-secondary/70 hover:bg-accent border border-border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer"
                    >
                      <CheckSquare className="w-4 h-4" />
                      <span>Selecionar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab('wallpaper')}
                      className="h-11 rounded-2xl bg-secondary/70 hover:bg-accent border border-border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer"
                    >
                      <Palette className="w-4 h-4" />
                      <span>Visual</span>
                    </button>
                  </div>
                )}

                <div className="rounded-2xl border border-border bg-card overflow-hidden divide-y divide-border">
                  <button
                    type="button"
                    onClick={() => setDrawerTab('wallpaper')}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-accent/50 text-xs font-medium cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Palette className="w-4 h-4 text-muted-foreground" />
                      <span>Fundo e balões</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenGroupAdmin('overview')}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-accent/50 text-xs font-medium cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Settings2 className="w-4 h-4 text-muted-foreground" />
                      <span>{group.kind === 'dm' ? 'Opções da conversa' : 'Gerenciar grupo'}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExportChatTxt}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-accent/50 text-xs font-medium cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Download className="w-4 h-4 text-muted-foreground" />
                      <span>Exportar conversa (.txt)</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleMuteRoom(group.roomCode)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-accent/50 text-xs font-medium cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {isMuted ? (
                        <BellOff className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <Bell className="w-4 h-4 text-muted-foreground" />
                      )}
                      <span>{isMuted ? 'Silenciado' : 'Notificações'}</span>
                    </span>
                    <span
                      className={`w-8 h-[18px] rounded-full p-0.5 flex items-center ${
                        isMuted ? 'bg-muted-foreground/30 justify-start' : 'bg-primary justify-end'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-card" />
                    </span>
                  </button>
                  {onTogglePinRoom && (
                    <button
                      type="button"
                      onClick={() => onTogglePinRoom(group.roomCode)}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-accent/50 text-xs font-medium cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Pin className="w-4 h-4 text-muted-foreground" />
                        <span>{isPinnedRoom ? 'Desafixar conversa' : 'Fixar conversa'}</span>
                      </span>
                      <span className="text-muted-foreground">{isPinnedRoom ? 'Sim' : 'Não'}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!uiSettings.confirmClear) {
                        onClearConversation(group.roomCode);
                        onNotify?.('Histórico limpo.');
                      } else {
                        setShowClearConfirm(true);
                      }
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 border border-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Limpar histórico</span>
                  </button>
                  {group.kind === 'group' && !isCurrentUserAdmin && (
                    <button
                      type="button"
                      onClick={() => onLeaveGroup(group.roomCode)}
                      className="w-full py-2 rounded-2xl text-xs font-medium text-muted-foreground hover:bg-accent cursor-pointer"
                    >
                      Sair do grupo
                    </button>
                  )}
                  {canDeleteRoom && (
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(group.roomCode)}
                      className="w-full py-2 rounded-2xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      Excluir conversa
                    </button>
                  )}
                </div>
              </>
            )}

            {drawerTab === 'wallpaper' && (
              <div className="space-y-4">
                <div>
                  <p className="text-[11.5px] font-semibold mb-2">Modelos prontos</p>
                  <div className="grid grid-cols-3 gap-2">
                    {PAPPO_WALLPAPERS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          updateWp({
                            type: 'preset',
                            presetId: p.id,
                            image: '',
                            pattern: p.pattern,
                            blur: 0,
                            dim: p.id === 'default' ? 0 : 12,
                          })
                        }
                        className={`rounded-2xl p-1 border cursor-pointer ${
                          wp.type === 'preset' && wp.presetId === p.id
                            ? 'border-primary ring-2 ring-primary/25'
                            : 'border-border'
                        }`}
                      >
                        <span
                          className="block h-10 rounded-xl"
                          style={{ background: p.preview }}
                        />
                        <span className="block text-[10px] mt-1 truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11.5px] font-semibold mb-2">Cor sólida</p>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {PAPPO_SOLID_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateWp({ type: 'color', color: c, image: '', blur: 0, dim: 0 })}
                        className="h-6 w-6 rounded-full border border-border cursor-pointer"
                        style={{ background: c }}
                      />
                    ))}
                    <input
                      type="color"
                      value={wp.color || '#18181b'}
                      onChange={(e) =>
                        updateWp({ type: 'color', color: e.target.value, image: '', dim: 0 })
                      }
                      className="h-6 w-8 rounded border border-border bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => wpFileInputRef.current?.click()}
                    className="w-full h-9 rounded-2xl bg-secondary hover:bg-accent border border-dashed border-border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Enviar imagem própria</span>
                  </button>
                  <input
                    ref={wpFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => {
                        const raw = String(r.result || '');
                        if (!raw) return;
                        void compressWallpaperDataUrl(raw, 1920, 0.85).then((optimized) => {
                          updateWp({
                            type: 'image',
                            image: optimized,
                            fit: 'cover',
                            posX: 50,
                            posY: 50,
                            zoom: 100,
                            blur: 0,
                            dim: 22,
                            pattern: 'none',
                          });
                          onNotify?.('Fundo aplicado e salvo!');
                        });
                      };
                      r.readAsDataURL(f);
                      e.target.value = '';
                    }}
                  />
                </div>

                {wp.type === 'image' && wp.image && (
                  <div className="p-3 rounded-2xl bg-secondary/50 border border-border space-y-2.5">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['cover', 'Preencher'],
                          ['contain', 'Ajustar'],
                          ['tile', 'Repetir'],
                        ] as const
                      ).map(([v, l]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => updateWp({ fit: v })}
                          className={`py-1 rounded-full text-[10.5px] font-medium cursor-pointer ${
                            wp.fit === v
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-card border border-border'
                          }`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span>Zoom</span>
                        <span>{wp.zoom}%</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={220}
                        value={wp.zoom}
                        onChange={(e) => updateWp({ zoom: Number(e.target.value) })}
                        className="ui-range w-full"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px]">Pos. X</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={wp.posX}
                          onChange={(e) => updateWp({ posX: Number(e.target.value) })}
                          className="ui-range w-full"
                        />
                      </div>
                      <div>
                        <span className="text-[10px]">Pos. Y</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={wp.posY}
                          onChange={(e) => updateWp({ posY: Number(e.target.value) })}
                          className="ui-range w-full"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10.5px] mb-1">
                        <span>Desfoque</span>
                        <span>{wp.blur}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        value={wp.blur}
                        onChange={(e) => updateWp({ blur: Number(e.target.value) })}
                        className="ui-range w-full"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-[11.5px] font-semibold mb-1.5">Padrão</p>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['dots', 'Pontos'],
                        ['grid', 'Grade'],
                        ['diagonal', 'Linhas'],
                        ['none', 'Limpo'],
                      ] as const
                    ).map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => updateWp({ pattern: v })}
                        className={`py-1.5 rounded-full text-[10.5px] font-medium cursor-pointer ${
                          wp.pattern === v
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span>Escurecimento</span>
                    <span>{wp.dim}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={75}
                    value={wp.dim}
                    onChange={(e) => updateWp({ dim: Number(e.target.value) })}
                    className="ui-range w-full"
                  />
                </div>

                <div className="pt-3 border-t border-border space-y-3">
                  <p className="text-[11.5px] font-semibold">Estilo dos balões desta conversa</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['default', 'Padrão'],
                        ['outline', 'Contorno'],
                        ['glass', 'Vidro'],
                        ['gradient', 'Gradiente'],
                      ] as const
                    ).map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => updateBs({ variant: v })}
                        className={`py-1.5 rounded-full text-[11px] font-medium cursor-pointer ${
                          bs.variant === v
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-secondary'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2 rounded-2xl bg-secondary/55 border border-border">
                      <span className="block text-[10px] text-muted-foreground mb-1">
                        Meus balões
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={bs.outColor || '#2563eb'}
                          onChange={(e) => updateBs({ outColor: e.target.value })}
                          className="h-6 w-8 rounded border border-border bg-transparent cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => updateBs({ outColor: '' })}
                          className="text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Padrão
                        </button>
                      </div>
                    </div>
                    <div className="p-2 rounded-2xl bg-secondary/55 border border-border">
                      <span className="block text-[10px] text-muted-foreground mb-1">
                        Contato
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={bs.inColor || '#ffffff'}
                          onChange={(e) => updateBs({ inColor: e.target.value })}
                          className="h-6 w-8 rounded border border-border bg-transparent cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => updateBs({ inColor: '' })}
                          className="text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          Padrão
                        </button>
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10.5px] mb-1">
                      <span>Arredondamento</span>
                      <span>{bs.radius ?? uiSettings.bubbleRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={28}
                      value={bs.radius ?? uiSettings.bubbleRadius}
                      onChange={(e) => updateBs({ radius: Number(e.target.value) })}
                      className="ui-range w-full"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 pt-2 border-t border-border">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyVisualToAll?.(wp, bs);
                      onNotify?.('Visual aplicado a todos!');
                    }}
                    className="h-8 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                  >
                    Aplicar visual a todos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetRoomVisual?.(group.roomCode);
                      onNotify?.('Visual restaurado.');
                    }}
                    className="h-8 rounded-full text-rose-500 hover:bg-rose-500/10 text-xs font-medium cursor-pointer"
                  >
                    Restaurar padrão
                  </button>
                </div>
              </div>
            )}

            {drawerTab === 'media' && (
              mediaItems.imgs.length === 0 && mediaItems.files.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  <ImageIcon className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  Nenhuma mídia compartilhada.
                </div>
              ) : (
                <div className="space-y-3">
                  {mediaItems.imgs.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {mediaItems.imgs.map(({ msg, att, idx }) => (
                        <img
                          key={att.id}
                          src={att.dataUrl}
                          alt={att.name}
                          onClick={() => openAttachmentPreview(msg, att, idx)}
                          className="h-20 w-full rounded-xl object-cover cursor-zoom-in border border-border"
                        />
                      ))}
                    </div>
                  )}
                  {mediaItems.files.length > 0 && (
                    <div className="space-y-1.5">
                      {mediaItems.files.map(({ msg, att }) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => openAttachmentPreview(msg, att)}
                          className="w-full flex items-center gap-2 p-2 rounded-2xl bg-secondary hover:bg-accent text-xs cursor-pointer text-left"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate flex-1">{att.name}</span>
                          <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}

            {drawerTab === 'starred' && (
              starredMsgs.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  <Star className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  Nenhuma mensagem salva.
                </div>
              ) : (
                <div className="space-y-2">
                  {starredMsgs.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => jumpToMessage(m.id)}
                      className="w-full text-left p-3 rounded-2xl bg-secondary/60 hover:bg-accent border border-border text-xs cursor-pointer"
                    >
                      <span className="block text-[10px] text-muted-foreground mb-0.5 tabular-nums">
                        {fmtMsgTime(m.timestamp, uiSettings.timeFormat)}
                      </span>
                      <span className="block truncate">
                        {formatMessageTextPlain(formatAttachmentPreviewLabel(m))}
                      </span>
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        </aside>
      )}

      {/* MODALS */}
      {previewState && (
        <UniversalPreviewModal
          preview={previewState}
          codeFontSize={uiSettings.codeFontSize}
          codeWrapDefault={uiSettings.codeWrapDefault}
          codeLineNumbers={uiSettings.codeLineNumbers}
          onClose={() => setPreviewState(null)}
          onSaveCode={onUpdateCodeBlock}
          onNotify={onNotify}
        />
      )}

      {mobileActionMsg && (
        <div
          onClick={() => setMobileActionMsg(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-card border-t border-border rounded-t-[28px] p-4 shadow-2xl animate-sheet-up pappo-mobile-safe-bottom space-y-3"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs text-muted-foreground truncate">
                {formatMessageTextPlain(formatAttachmentPreviewLabel(mobileActionMsg))}
              </p>
              <button
                type="button"
                onClick={() => setMobileActionMsg(null)}
                aria-label="Fechar ações"
                className="h-8 w-8 rounded-full bg-secondary flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-1 bg-secondary/60 border border-border rounded-full p-1.5">
              {QUICK_REACTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onToggleReaction(mobileActionMsg.id, em);
                    setMobileActionMsg(null);
                  }}
                  className="h-11 w-11 rounded-full hover:bg-accent active:scale-110 transition-transform flex items-center justify-center text-xl cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingMsg(null);
                  setReplyTo(mobileActionMsg);
                  setMobileActionMsg(null);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
              >
                <Reply className="w-4 h-4 text-muted-foreground" />
                <span>Responder</span>
              </button>
              {mobileActionMsg.text && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(mobileActionMsg.text);
                      onNotify?.('Copiada!');
                    } catch {
                      // ignore
                    }
                    setMobileActionMsg(null);
                  }}
                  className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-muted-foreground" />
                  <span>Copiar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onTogglePin(mobileActionMsg.id);
                  setMobileActionMsg(null);
                }}
                className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
              >
                <Pin className={`w-4 h-4 ${mobileActionMsg.pinned ? 'text-primary' : 'text-muted-foreground'}`} />
                <span>{mobileActionMsg.pinned ? 'Desafixar' : 'Fixar'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleStarMessage?.(mobileActionMsg.id);
                  setMobileActionMsg(null);
                }}
                className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
              >
                <Star
                  className={`w-4 h-4 ${
                    mobileActionMsg.starredBy?.includes(currentUser.id)
                      ? 'text-amber-500'
                      : 'text-muted-foreground'
                  }`}
                />
                <span>Favoritar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setForwardTargets([mobileActionMsg]);
                  setForwardSelectedRooms(new Set());
                  setMobileActionMsg(null);
                }}
                className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
              >
                <Forward className="w-4 h-4 text-muted-foreground" />
                <span>Encaminhar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMsgInfoTarget(mobileActionMsg);
                  setMobileActionMsg(null);
                }}
                className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
              >
                <Info className="w-4 h-4 text-muted-foreground" />
                <span>Detalhes</span>
              </button>
              {mobileActionMsg.senderId === currentUser.id &&
                mobileActionMsg.text &&
                !mobileActionMsg.codeBlock &&
                !mobileActionMsg.poll && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(mobileActionMsg);
                      setDraft(mobileActionMsg.text);
                      setMobileActionMsg(null);
                      requestAnimationFrame(() => inputRef.current?.focus());
                    }}
                    className="h-11 px-3.5 rounded-2xl bg-secondary hover:bg-accent text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4 text-muted-foreground" />
                    <span>Editar</span>
                  </button>
                )}
              {mobileActionMsg.senderId === currentUser.id && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMessage(mobileActionMsg.id);
                    onNotify?.('Mensagem excluída.');
                    setMobileActionMsg(null);
                  }}
                  className="h-11 px-3.5 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 text-[13px] font-medium flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {msgInfoTarget && (
        <div
          onClick={() => setMsgInfoTarget(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Detalhes da mensagem</h3>
              <button
                type="button"
                onClick={() => setMsgInfoTarget(null)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                <p className="text-[10.5px] text-muted-foreground">Enviada em</p>
                <p className="font-medium mt-0.5">
                  {fmtDateGroup(msgInfoTarget.timestamp)} às{' '}
                  {fmtMsgTime(msgInfoTarget.timestamp, uiSettings.timeFormat)}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                <p className="text-[10.5px] text-muted-foreground">Status</p>
                <p className="font-medium mt-0.5">
                  {(msgInfoTarget.readBy || []).some((u) => u !== currentUser.id)
                    ? 'Lida'
                    : 'Entregue'}
                  {msgInfoTarget.editedAt ? ' • Editada' : ''}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-secondary/60 border border-border">
                <p className="text-[10.5px] text-muted-foreground">Estatísticas</p>
                <p className="font-medium mt-0.5">
                  {(msgInfoTarget.text || '').length} caracteres •{' '}
                  {(msgInfoTarget.text || '').trim()
                    ? msgInfoTarget.text.trim().split(/\s+/).length
                    : 0}{' '}
                  palavras
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {forwardTargets && (
        <div
          onClick={() => setForwardTargets(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Encaminhar mensagem</h3>
              <button
                type="button"
                onClick={() => setForwardTargets(null)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-[260px] overflow-y-auto custom-scroll mb-4">
              {allGroups.map((g) => {
                const picked = forwardSelectedRooms.has(g.roomCode);
                const label =
                  g.kind === 'dm'
                    ? profiles[g.dmParticipantIds?.find((id) => id !== currentUser.id) || '']?.name ||
                      g.name
                    : g.name;
                return (
                  <button
                    key={g.roomCode}
                    type="button"
                    onClick={() => {
                      setForwardSelectedRooms((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.roomCode)) next.delete(g.roomCode);
                        else next.add(g.roomCode);
                        return next;
                      });
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-accent text-left text-xs cursor-pointer"
                  >
                    <Avatar src={g.avatarUrl} name={label} size="xs" />
                    <span className="flex-1 font-medium truncate">{label}</span>
                    <span
                      className={`h-5 w-5 rounded-full border flex items-center justify-center text-[11px] ${
                        picked
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'border-border'
                      }`}
                    >
                      {picked ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForwardTargets(null)}
                className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!forwardSelectedRooms.size) return;
                  forwardSelectedRooms.forEach((rc) => {
                    forwardTargets.forEach((m) => onForwardMessage?.(rc, m));
                  });
                  setForwardTargets(null);
                  setSelectMode(false);
                  setSelectedIds(new Set());
                  onNotify?.(`Encaminhada para ${forwardSelectedRooms.size} conversa(s)!`);
                }}
                className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
              >
                Encaminhar
              </button>
            </div>
          </div>
        </div>
      )}

      {showClearConfirm && (
        <div
          onClick={() => setShowClearConfirm(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="h-10 w-10 rounded-2xl bg-rose-500/12 text-rose-500 flex items-center justify-center mb-3">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold">Limpar histórico?</h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Todas as mensagens desta conversa serão removidas da sessão atual.
            </p>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="h-8 px-3.5 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearConversation(group.roomCode);
                  setShowClearConfirm(false);
                  onNotify?.('Histórico limpo.');
                }}
                className="h-8 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>
        </div>
      )}

      {showCodeModal && (
        <div
          onClick={() => setShowCodeModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
                  <Code2 className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold">Enviar trecho de código</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCodeModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!codeBody.trim()) return;
                sendPayload({
                  codeBlock: {
                    title: codeTitle.trim() || `codigo.${codeLang === 'javascript' ? 'js' : codeLang}`,
                    language: codeLang,
                    code: codeBody,
                  },
                });
                setCodeTitle('');
                setCodeBody('');
                setShowCodeModal(false);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={codeTitle}
                  onChange={(e) => setCodeTitle(e.target.value)}
                  placeholder="exemplo.js"
                  className="w-full h-9 px-3 rounded-2xl bg-secondary border border-border text-xs outline-none font-mono"
                />
                <select
                  value={codeLang}
                  onChange={(e) => setCodeLang(e.target.value)}
                  className="w-full h-9 px-3 rounded-2xl bg-secondary border border-border text-xs outline-none"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">TypeScript</option>
                  <option value="python">Python</option>
                  <option value="html">HTML</option>
                  <option value="css">CSS</option>
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                  <option value="sql">SQL</option>
                  <option value="bash">Bash</option>
                  <option value="text">Texto simples</option>
                </select>
              </div>
              <textarea
                rows={8}
                required
                value={codeBody}
                onChange={(e) => setCodeBody(e.target.value)}
                placeholder="Cole ou escreva seu código aqui..."
                className="w-full p-3 rounded-2xl bg-secondary border border-border text-xs font-mono leading-relaxed outline-none resize-y custom-scroll"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCodeModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Enviar código
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPollModal && (
        <div
          onClick={() => setShowPollModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-card border border-border rounded-3xl p-6 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Criar enquete</h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const opts = pollOpts.map((o) => o.trim()).filter(Boolean);
                if (!pollQ.trim() || opts.length < 2) return;
                sendPayload({
                  poll: {
                    question: pollQ.trim(),
                    allowMultiple: false,
                    options: opts.map((label, i) => ({
                      id: `opt-${Date.now()}-${i}`,
                      label,
                      voterIds: [],
                    })),
                  },
                });
                setPollQ('');
                setPollOpts(['', '', '']);
                setShowPollModal(false);
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={pollQ}
                onChange={(e) => setPollQ(e.target.value)}
                placeholder="Qual a pergunta?"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              {pollOpts.map((val, idx) => (
                <input
                  key={idx}
                  required={idx < 2}
                  value={val}
                  onChange={(e) =>
                    setPollOpts((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                  }
                  placeholder={`Opção ${idx + 1}${idx === 2 ? ' (opcional)' : ''}`}
                  className="w-full h-9 px-3.5 rounded-2xl bg-secondary border border-border text-sm outline-none"
                />
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPollModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Enviar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showChecklistModal && (
        <div
          onClick={() => setShowChecklistModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-teal-500" />
                <span>Criar checklist</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowChecklistModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const items = chkItemsText
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (!chkTitle.trim() || !items.length) return;
                sendPayload({
                  checklist: {
                    title: chkTitle.trim(),
                    items: items.map((text, idx) => ({
                      id: `chk-${Date.now()}-${idx}`,
                      text,
                      checkedBy: [],
                    })),
                  },
                });
                setChkTitle('');
                setChkItemsText('');
                setShowChecklistModal(false);
              }}
              className="space-y-3"
            >
              <input
                required
                value={chkTitle}
                onChange={(e) => setChkTitle(e.target.value)}
                placeholder="Título da lista"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              <textarea
                rows={4}
                required
                value={chkItemsText}
                onChange={(e) => setChkItemsText(e.target.value)}
                placeholder="Um item por linha"
                className="w-full p-3 rounded-2xl bg-secondary border border-border text-xs outline-none resize-none custom-scroll"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowChecklistModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Enviar lista
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNoteModal && (
        <div
          onClick={() => setShowNoteModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-orange-500" />
                <span>Nova nota estruturada</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteTitle.trim() || !noteBody.trim()) return;
                sendPayload({ note: { title: noteTitle.trim(), body: noteBody.trim() } });
                setNoteTitle('');
                setNoteBody('');
                setShowNoteModal(false);
              }}
              className="space-y-3"
            >
              <input
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Título da nota"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              <textarea
                rows={4}
                required
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Escreva os detalhes, decisões ou anotações..."
                className="w-full p-3 rounded-2xl bg-secondary border border-border text-xs outline-none resize-none custom-scroll"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNoteModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Enviar nota
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showReminderModal && (
        <div
          onClick={() => setShowReminderModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <AlarmClock className="w-4 h-4 text-rose-500" />
                <span>Criar lembrete</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!remTitle.trim() || !remWhen.trim()) return;
                sendPayload({ reminder: { title: remTitle.trim(), when: remWhen.trim() } });
                setRemTitle('');
                setRemWhen('');
                setShowReminderModal(false);
              }}
              className="space-y-3"
            >
              <input
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Lembrar de..."
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              <input
                required
                value={remWhen}
                onChange={(e) => setRemWhen(e.target.value)}
                placeholder="Ex.: Hoje às 18:00"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-xs outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReminderModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Enviar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEventModal && (
        <div
          onClick={() => setShowEventModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Criar evento (RSVP)</h3>
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!evTitle.trim() || !evWhen.trim()) return;
                sendPayload({
                  eventCard: {
                    title: evTitle.trim(),
                    dateTime: evWhen.trim(),
                    location: evWhere.trim() || undefined,
                    rsvp: { going: [currentUser.id], maybe: [], declined: [] },
                  },
                });
                setEvTitle('');
                setEvWhen('');
                setEvWhere('');
                setShowEventModal(false);
              }}
              className="space-y-2.5"
            >
              <input
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="Nome do evento"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              <input
                required
                value={evWhen}
                onChange={(e) => setEvWhen(e.target.value)}
                placeholder="Data e hora (ex.: Sexta, 20:00)"
                className="w-full h-9 px-3.5 rounded-2xl bg-secondary border border-border text-xs outline-none"
              />
              <input
                value={evWhere}
                onChange={(e) => setEvWhere(e.target.value)}
                placeholder="Local (opcional)"
                className="w-full h-9 px-3.5 rounded-2xl bg-secondary border border-border text-xs outline-none"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Criar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showMoodModal && (
        <div
          onClick={() => setShowMoodModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Check-in de clima</h3>
              <button
                type="button"
                onClick={() => setShowMoodModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={moodPrompt}
              onChange={(e) => setMoodPrompt(e.target.value)}
              className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMoodModal(false)}
                className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  sendPayload({
                    moodCheck: {
                      prompt: moodPrompt.trim() || 'Como está o clima?',
                      options: [
                        { id: 'm1', emoji: '🚀', label: 'Animado', voterIds: [] },
                        { id: 'm2', emoji: '😎', label: 'Tranquilo', voterIds: [] },
                        { id: 'm3', emoji: '☕', label: 'Focado', voterIds: [] },
                        { id: 'm4', emoji: '😴', label: 'Cansado', voterIds: [] },
                      ],
                    },
                  });
                  setShowMoodModal(false);
                }}
                className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
              >
                Enviar
              </button>
            </div>
          </div>
        </div>
      )}

      {showDrawModal && (
        <div
          onClick={() => setShowDrawModal(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">Sorteio rápido</h3>
              <button
                type="button"
                onClick={() => setShowDrawModal(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const opts = drawOptionsText
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (opts.length < 2) return;
                const winnerIndex = Math.floor(Math.random() * opts.length);
                sendPayload({
                  luckyDraw: {
                    title: drawTitle.trim() || 'Sorteio rápido',
                    options: opts,
                    winner: opts[winnerIndex],
                    winnerIndex,
                    createdAt: Date.now(),
                  },
                });
                setDrawOptionsText('');
                setShowDrawModal(false);
              }}
              className="space-y-2.5"
            >
              <input
                value={drawTitle}
                onChange={(e) => setDrawTitle(e.target.value)}
                placeholder="Título do sorteio"
                className="w-full h-10 px-4 rounded-2xl bg-secondary border border-border text-sm outline-none"
              />
              <textarea
                rows={4}
                required
                value={drawOptionsText}
                onChange={(e) => setDrawOptionsText(e.target.value)}
                placeholder="Uma opção por linha"
                className="w-full p-3 rounded-2xl bg-secondary border border-border text-xs outline-none resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDrawModal(false)}
                  className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
                >
                  Sortear
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showGamePicker && (
        <div
          onClick={() => setShowGamePicker(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in space-y-2.5"
          >
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-semibold">Escolher jogo</h3>
              <button
                type="button"
                onClick={() => setShowGamePicker(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {(['tictactoe', 'connect4', 'rps', 'memory'] as ChatGameType[]).map((gt) => (
              <button
                key={gt}
                type="button"
                onClick={() => {
                  const game = createInitialGameState({
                    type: gt,
                    mode: group.kind === 'group' ? 'team' : '1v1',
                    creatorId: currentUser.id,
                    opponentIds: dmPartnerId ? [dmPartnerId] : [],
                    alfaName: currentUser.name,
                    omegaName: dmPartner?.name || 'Desafiante',
                  });
                  sendPayload({ game });
                  setShowGamePicker(false);
                }}
                className="w-full p-3 rounded-2xl bg-secondary hover:bg-accent text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4 text-primary" />
                <span>{CHAT_GAME_LABELS[gt]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {showContactPicker && (
        <div
          onClick={() => setShowContactPicker(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-card border border-border rounded-3xl p-5 shadow-2xl animate-pop-in space-y-2"
          >
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-semibold">Compartilhar contato</h3>
              <button
                type="button"
                onClick={() => setShowContactPicker(false)}
                className="h-7 w-7 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-[260px] overflow-y-auto custom-scroll">
              {Object.values(profiles)
                .filter((p) => p.id !== currentUser.id)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      sendPayload({
                        sharedContact: {
                          userId: p.id,
                          name: p.name,
                          handle: p.handle,
                          appId: p.appId,
                          avatarUrl: p.avatarUrl,
                          accentColor: p.accentColor,
                          bio: p.bio,
                        },
                      });
                      setShowContactPicker(false);
                    }}
                    className="w-full flex items-center gap-2.5 p-2 rounded-2xl hover:bg-accent text-left text-xs cursor-pointer"
                  >
                    <Avatar src={p.avatarUrl} name={p.name} size="xs" />
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{p.name}</p>
                      <p className="text-[10.5px] text-muted-foreground truncate">@{p.handle}</p>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {showSketchPad && (
        <SketchPadModal
          onClose={() => setShowSketchPad(false)}
          onSendSketch={(dataUrl) => {
            sendPayload({
              attachments: [
                {
                  id: `sk-${Date.now()}`,
                  kind: 'image',
                  name: 'desenho.png',
                  mimeType: 'image/png',
                  size: dataUrl.length,
                  dataUrl,
                },
              ],
            });
            setShowSketchPad(false);
          }}
        />
      )}

      {showStickerMaker && (
        <StickerMakerModal
          ownerId={currentUser.id}
          onClose={() => setShowStickerMaker(false)}
          onSaveSticker={(st) => {
            onCreateSticker(st);
            setShowStickerMaker(false);
          }}
        />
      )}

      {/* Opaque Full-Screen View-Once (1x) Viewer Modal */}
      {viewingOnceMsg && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-[90] bg-zinc-950 text-zinc-50 flex flex-col select-none pappo-mobile-safe-top pappo-mobile-safe-bottom"
        >
          <header className="h-[60px] px-4 border-b border-white/10 flex items-center justify-between shrink-0 gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="h-8 w-8 rounded-full border border-dashed border-amber-400/80 bg-amber-400/15 text-amber-300 flex items-center justify-center text-xs font-extrabold shrink-0">
                1×
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold truncate">
                  {resolveMessageSenderName(viewingOnceMsg.senderId, viewingOnceMsg.senderName, {
                    memberNicknames: group.memberNicknames,
                    contactAliases: contactPrefs,
                    profiles,
                  })}
                </p>
                <p className="text-[10.5px] text-zinc-400 truncate">
                  Visualização única · fecha e bloqueia permanentemente
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setViewingOnceMsg(null)}
              aria-label="Fechar visualização única"
              className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-5 overflow-y-auto relative">
            <div
              className={`max-w-xl w-full flex flex-col items-center gap-4 transition-all duration-150 ${
                onceViewerBlurred ? 'blur-2xl scale-95 opacity-30' : ''
              }`}
            >
              {(viewingOnceMsg.attachments || []).map((att) =>
                att.kind === 'image' && isSafeMediaUrl(att.dataUrl) ? (
                  <img
                    key={att.id}
                    src={att.dataUrl}
                    alt={att.name}
                    draggable={false}
                    className="max-h-[65dvh] max-w-full rounded-3xl object-contain shadow-2xl pointer-events-none"
                  />
                ) : att.kind === 'video' && isSafeMediaUrl(att.dataUrl) ? (
                  <ResilientVideo
                    key={att.id}
                    src={att.dataUrl}
                    className="max-h-[62dvh] max-w-full rounded-3xl bg-black"
                  />
                ) : att.kind === 'audio' ? (
                  <div key={att.id} className="w-full max-w-sm p-4 rounded-3xl bg-white/10">
                    <AudioBubblePlayer attachment={att} isOwn />
                  </div>
                ) : (
                  <div
                    key={att.id}
                    className="w-full max-w-sm p-4 rounded-3xl bg-white/10 border border-white/10 flex items-center gap-3"
                  >
                    <FileText className="w-7 h-7 text-amber-300 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{att.name}</p>
                      <p className="text-xs text-zinc-400">{formatBytesCompact(att.size)}</p>
                    </div>
                  </div>
                )
              )}

              {viewingOnceMsg.text && (
                <div className="w-full max-w-md rounded-3xl bg-white/10 border border-white/10 px-5 py-4 text-[15px] leading-relaxed text-center whitespace-pre-wrap break-words">
                  {viewingOnceMsg.text}
                </div>
              )}

              {viewingOnceMsg.location && (
                <div className="w-full max-w-sm rounded-3xl bg-white/10 border border-white/10 p-4 text-center space-y-1">
                  <MapPin className="w-6 h-6 text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold">{viewingOnceMsg.location.label}</p>
                  <p className="text-xs text-zinc-400 tabular-nums">
                    {viewingOnceMsg.location.lat.toFixed(5)}, {viewingOnceMsg.location.lng.toFixed(5)}
                  </p>
                </div>
              )}
            </div>

            {onceViewerBlurred && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="px-4 py-2 rounded-full bg-black/80 border border-white/15 text-xs font-semibold flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-amber-400" />
                  <span>Conteúdo oculto fora de foco</span>
                </div>
              </div>
            )}
          </main>

          <footer className="px-4 py-3 border-t border-white/10 flex items-center justify-center shrink-0">
            <button
              type="button"
              onClick={() => setViewingOnceMsg(null)}
              className="h-11 px-6 rounded-full bg-white text-zinc-950 text-[13px] font-semibold hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              Fechar e bloquear (1×)
            </button>
          </footer>
        </div>
      )}
      {/* Code-Packet Inspector Modal (PAPPO-CODE-V1) */}
      {inspectedCode && (
        <div
          onClick={() => setInspectedCode(null)}
          className="fixed inset-0 z-[72] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[26px] bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Code2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold truncate">{inspectedCode.name}</h4>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {inspectedCode.summary.version} · {inspectedCode.summary.codec}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedCode(null)}
                aria-label="Fechar"
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto custom-scroll">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-secondary/70 border border-border p-2.5 text-center">
                  <p className="text-xs font-semibold tabular-nums">
                    {formatBytesCompact(inspectedCode.summary.originalSize)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Qualidade original</p>
                </div>
                <div className="rounded-2xl bg-secondary/70 border border-border p-2.5 text-center">
                  <p className="text-xs font-semibold tabular-nums">
                    {inspectedCode.summary.encodedLength.toLocaleString('pt-BR')} chars
                  </p>
                  <p className="text-[10px] text-muted-foreground">Tamanho do código</p>
                </div>
                <div className="rounded-2xl bg-secondary/70 border border-border p-2.5 text-center">
                  <p className="text-xs font-semibold font-mono truncate">
                    #{inspectedCode.summary.checksum}
                  </p>
                  <p className="text-[10px] text-muted-foreground">Integridade</p>
                </div>
              </div>
              <div className="rounded-2xl bg-zinc-950 text-zinc-100 border border-border p-3 font-mono text-[10.5px] leading-relaxed break-all max-h-[220px] overflow-y-auto custom-scroll">
                {formatCodePreviewSnippet(inspectedCode.code, 900)}
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Este arquivo é transmitido em blocos de código escrito sem perda de qualidade e
                reconstruído automaticamente no aparelho de quem recebe.
              </p>
            </div>
            <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([inspectedCode.code], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${inspectedCode.name}.pcode`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                  onNotify?.('Arquivo .pcode baixado.');
                }}
                className="h-9 px-3.5 rounded-full bg-secondary hover:bg-accent text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar .pcode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(inspectedCode.code)
                    .then(() => {
                      setCopiedCodePacket(true);
                      onNotify?.('Código completo copiado!');
                      window.setTimeout(() => setCopiedCodePacket(false), 1800);
                    })
                    .catch(() => onNotify?.('Não foi possível copiar o código.'));
                }}
                className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
              >
                {copiedCodePacket ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar código</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paste / Import PAPPO-CODE-V1 Modal */}
      {showPasteCodeModal && (
        <div
          onClick={() => setShowPasteCodeModal(false)}
          className="fixed inset-0 z-[72] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[26px] bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Code className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-semibold">Colar código de arquivo</h4>
                  <p className="text-[11px] text-muted-foreground">
                    Reconstrói foto, vídeo ou PDF de um código PAPPO-CODE-V1
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPasteCodeModal(false)}
                className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto custom-scroll">
              <textarea
                rows={5}
                value={pasteCodeInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setPasteCodeInput(val);
                  setPasteCodeError('');
                  setPasteCodePreview(null);
                }}
                placeholder="Cole aqui o código que começa com PAPPO-CODE-V1|..."
                className="w-full rounded-2xl border border-border bg-background p-3 text-xs font-mono leading-relaxed outline-none focus:ring-2 focus:ring-ring resize-none"
              />
              {pasteCodeError && (
                <p className="text-xs text-rose-500 font-medium">{pasteCodeError}</p>
              )}
              {pasteCodePreview && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold truncate">{pasteCodePreview.name}</span>
                    <span className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                      ✓ #{pasteCodePreview.summary.checksum}
                    </span>
                  </div>
                  {pasteCodePreview.safeInline &&
                    pasteCodePreview.mimeType.startsWith('image/') && (
                      <img
                        src={pasteCodePreview.dataUrl}
                        alt={pasteCodePreview.name}
                        className="max-h-[180px] rounded-xl object-contain mx-auto bg-black/5"
                      />
                    )}
                  <p className="text-[11px] text-muted-foreground">
                    {formatBytesCompact(pasteCodePreview.size)} · {pasteCodePreview.mimeType}
                  </p>
                </div>
              )}
            </div>
            <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={decodingPastedCode || !pasteCodeInput.trim()}
                onClick={() => {
                  const trimmed = pasteCodeInput.trim();
                  if (!isPappoCodePacket(trimmed)) {
                    setPasteCodeError('O texto precisa começar com PAPPO-CODE-V1|');
                    return;
                  }
                  setDecodingPastedCode(true);
                  setPasteCodeError('');
                  void decodeCodePacket(trimmed)
                    .then((decoded) => {
                      setPasteCodePreview({
                        name: decoded.fileName,
                        mimeType: decoded.safeInline
                          ? decoded.mimeType
                          : 'application/octet-stream',
                        size: decoded.originalSize,
                        dataUrl: decoded.dataUrl,
                        code: trimmed,
                        summary: decoded,
                        safeInline: decoded.safeInline,
                      });
                    })
                    .catch((err) => {
                      setPasteCodeError(
                        err instanceof Error ? err.message : 'Código inválido ou corrompido.'
                      );
                    })
                    .finally(() => setDecodingPastedCode(false));
                }}
                className="h-9 px-3.5 rounded-full bg-secondary hover:bg-accent text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {decodingPastedCode ? 'Decodificando…' : 'Interpretar código'}
              </button>
              <button
                type="button"
                disabled={!pasteCodePreview}
                onClick={() => {
                  if (!pasteCodePreview) return;
                  const kind = pasteCodePreview.mimeType.startsWith('image/')
                    ? 'image'
                    : inferAttachmentKind(pasteCodePreview.mimeType, pasteCodePreview.name, false);
                  sendPayload({
                    attachments: [
                      {
                        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        kind,
                        name: pasteCodePreview.name,
                        mimeType: pasteCodePreview.mimeType,
                        size: pasteCodePreview.size,
                        dataUrl: pasteCodePreview.dataUrl,
                        codeTransferId: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                        codeCodec: pasteCodePreview.summary.codec,
                        codeChecksum: pasteCodePreview.summary.checksum,
                        codeLength: pasteCodePreview.summary.encodedLength,
                        codeRatio: pasteCodePreview.summary.compressionRatio,
                        codePacket: pasteCodePreview.code,
                        transferProgress: 100,
                      },
                    ],
                  });
                  setShowPasteCodeModal(false);
                  onNotify?.('Arquivo reconstruído e enviado!');
                }}
                className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-45 cursor-pointer"
              >
                Enviar na conversa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
