import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  ContactPreference,
  FollowRelation,
  PeerNode,
  UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { getFollowStatus, isUserBlocked } from '../utils/meshProtocol';
import {
  filterDirectoryUsers,
  type DirectoryFilterTab,
} from '../utils/profileDirectory';

interface UsersDirectoryViewProps {
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  globalPeers: PeerNode[];
  roomPeers: PeerNode[];
  followRelations: FollowRelation[];
  blockedUserIds: string[];
  contactPrefs: Record<string, ContactPreference>;
  onMergeDirectoryProfiles: (incoming: UserProfile[]) => void;
  onOpenProfile: (userId: string) => void;
  onStartPrivateChat: (userId: string) => void;
  onStartCallWithUser: (userId: string, mode: 'audio' | 'video') => void;
  onRequestFollow: (userId: string) => void;
  onToggleBlockUser: (userId: string) => void;
}

export const UsersDirectoryView: React.FC<UsersDirectoryViewProps> = ({
  currentUser,
  profiles,
  globalPeers,
  roomPeers,
  followRelations,
  blockedUserIds,
  contactPrefs,
  onMergeDirectoryProfiles,
  onOpenProfile,
  onStartPrivateChat,
  onStartCallWithUser,
  onRequestFollow,
  onToggleBlockUser,
}) => {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<DirectoryFilterTab>('all');

  useEffect(() => {
    fetch('/api/directory')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.profiles)) {
          onMergeDirectoryProfiles(data.profiles as UserProfile[]);
        }
      })
      .catch(() => {});
  }, [onMergeDirectoryProfiles]);

  const onlineUserIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of globalPeers) set.add(p.userId);
    for (const p of roomPeers) set.add(p.userId);
    return set;
  }, [globalPeers, roomPeers]);

  const results = useMemo(
    () =>
      filterDirectoryUsers({
        profiles,
        currentUserId: currentUser.id,
        query,
        filter: filterTab,
        onlineUserIds,
        followRelations,
        blockedUserIds,
      }),
    [profiles, currentUser.id, query, filterTab, onlineUserIds, followRelations, blockedUserIds]
  );

  const onlineCount = useMemo(
    () =>
      Object.values(profiles).filter(
        (p) => p.id !== currentUser.id && p.id !== 'user-draft' && onlineUserIds.has(p.id)
      ).length,
    [profiles, currentUser.id, onlineUserIds]
  );

  return (
    <div className="flex-1 h-full overflow-y-auto bg-transparent text-[var(--ink)] scrollbar-thin pb-28">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* Liquid Glass Directory Header */}
        <div className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <Users className="w-5 h-5 text-[var(--acc)]" />
                <span>Buscar Usuários</span>
              </h1>
              <p className="text-xs text-[var(--mut)] mt-0.5 tabular-nums">
                {results.length} perfil(is) listado(s) · {onlineCount} online agora
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-full liquid-glass-floating text-xs overflow-x-auto max-w-full no-scrollbar">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'online', label: `Online (${onlineCount})` },
                  { id: 'following', label: 'Seguindo' },
                  { id: 'blocked', label: `Bloqueados (${blockedUserIds.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-3 py-1.5 rounded-full font-medium whitespace-nowrap transition-all cursor-pointer ${
                    filterTab === tab.id
                      ? 'liquid-floating-btn-accent border-transparent'
                      : 'text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, @usuário ou ID exclusivo (USR-XXXX)..."
              className="w-full h-10 pl-10 pr-9 rounded-full bg-[var(--bg)]/80 border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca de usuários"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Directory Table / List */}
        {results.length === 0 ? (
          <div className="rounded-3xl liquid-glass-panel p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-xl liquid-glass-subtle text-[var(--acc)] mx-auto flex items-center justify-center">
              <Users className="w-5 h-5" strokeWidth={1.65} />
            </div>
            <p className="text-sm font-semibold">
              {filterTab === 'blocked'
                ? 'Nenhum usuário bloqueado'
                : 'Nenhum usuário encontrado'}
            </p>
            <p className="text-xs text-[var(--mut)] max-w-sm mx-auto">
              Ajuste o filtro ou digite outro nome, @usuário ou código de identificação.
            </p>
          </div>
        ) : (
          <div className="rounded-3xl liquid-glass-panel divide-y divide-[var(--line)] overflow-hidden">
            {results.map((prof) => {
              const isOnline = onlineUserIds.has(prof.id);
              const blocked = isUserBlocked(prof.id, blockedUserIds);
              const followStatus = getFollowStatus(currentUser.id, prof.id, followRelations);
              const alias = contactPrefs[prof.id]?.alias;
              const displayName = alias || prof.name;

              return (
                <div
                  key={prof.id}
                  className="p-3.5 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--card2)]/60 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(prof.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <Avatar
                        src={prof.avatarUrl}
                        name={displayName}
                        size="md"
                        frameStyle={prof.avatarFrame}
                      />
                      {isOnline && (
                        <span
                          title="Online agora"
                          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[var(--card)]"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-semibold truncate">{displayName}</p>
                        <VerifiedBadge profile={prof} size="xs" />
                      </div>
                      <p className="text-xs text-[var(--mut)] truncate font-mono tabular-nums">
                        @{prof.handle} · {prof.appId}
                      </p>
                      <p className="text-xs text-[var(--mut)] truncate mt-0.5">
                        {isOnline ? 'Online agora · ' : ''}
                        {prof.quickStatus || prof.bio || 'Disponível no Pappo®'}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {blocked ? (
                      <button
                        type="button"
                        onClick={() => onToggleBlockUser(prof.id)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-full liquid-floating-btn-accent text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Desbloquear</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartPrivateChat(prof.id)}
                          aria-label={`Conversar com ${displayName}`}
                          className="min-h-[36px] px-3.5 py-1.5 rounded-full liquid-floating-btn-accent text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Conversar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onStartCallWithUser(prof.id, 'audio')}
                          aria-label={`Ligar por voz para ${displayName}`}
                          title="Chamada de voz"
                          className="w-9 h-9 rounded-full liquid-floating-btn text-[var(--acc)] flex items-center justify-center cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onStartCallWithUser(prof.id, 'video')}
                          aria-label={`Ligar por vídeo para ${displayName}`}
                          title="Chamada de vídeo"
                          className="w-9 h-9 rounded-full liquid-floating-btn text-[var(--acc)] flex items-center justify-center cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestFollow(prof.id)}
                          aria-label={
                            followStatus === 'accepted'
                              ? `Seguindo ${displayName}`
                              : followStatus === 'pending'
                              ? `Solicitação pendente para ${displayName}`
                              : `Seguir ${displayName}`
                          }
                          className={`min-h-[36px] px-3.5 py-1.5 rounded-full liquid-floating-btn text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                            followStatus === 'accepted'
                              ? 'text-[var(--ink)]'
                              : followStatus === 'pending'
                              ? 'text-[var(--mut)]'
                              : 'text-[var(--ink)]'
                          }`}
                        >
                          {followStatus === 'accepted' ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5 text-foreground" />
                              <span>Seguindo</span>
                            </>
                          ) : followStatus === 'pending' ? (
                            <span>Pendente</span>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5 text-[var(--acc)]" />
                              <span>{prof.isPrivate ? 'Solicitar' : 'Seguir'}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleBlockUser(prof.id)}
                          aria-label={`Bloquear ${displayName}`}
                          title="Bloquear"
                          className="w-9 h-9 rounded-full liquid-floating-btn hover:border-rose-500/50 text-[var(--mut)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
