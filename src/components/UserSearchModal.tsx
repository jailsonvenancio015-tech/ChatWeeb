import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  MessageCircle,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { FollowRelation, PeerNode, UserProfile } from '../types/app';
import { Avatar } from './Avatar';
import {
  getFollowStatus,
  isThoughtActive,
  isUserBlocked,
  searchProfiles,
} from '../utils/meshProtocol';

interface UserSearchModalProps {
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  peers: PeerNode[];
  followRelations: FollowRelation[];
  blockedUserIds: string[];
  onClose: () => void;
  onMergeDirectoryProfiles: (incoming: UserProfile[]) => void;
  onOpenProfile: (userId: string) => void;
  onStartPrivateChat: (userId: string) => void;
  onRequestFollow: (userId: string) => void;
  onToggleBlockUser: (userId: string) => void;
}

export const UserSearchModal: React.FC<UserSearchModalProps> = ({
  currentUser,
  profiles,
  peers,
  followRelations,
  blockedUserIds,
  onClose,
  onMergeDirectoryProfiles,
  onOpenProfile,
  onStartPrivateChat,
  onRequestFollow,
  onToggleBlockUser,
}) => {
  const [query, setQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'online' | 'blocked'>('all');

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

  const onlineUserIds = useMemo(
    () => new Set(peers.map((p) => p.userId)),
    [peers]
  );

  const results = useMemo(() => {
    const matched = searchProfiles(profiles, query, currentUser.id);
    if (filterTab === 'online') {
      return matched.filter((p) => onlineUserIds.has(p.id));
    }
    if (filterTab === 'blocked') {
      return matched.filter((p) => isUserBlocked(p.id, blockedUserIds));
    }
    return matched;
  }, [profiles, query, currentUser.id, filterTab, onlineUserIds, blockedUserIds]);

  return (
    <div
      role="dialog"
      aria-label="Buscar pessoas e perfis"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl max-h-[85vh] flex flex-col rounded-xl bg-[var(--card)] text-[var(--ink)] border border-[var(--line)] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 pt-4 pb-3 border-b border-[var(--line)] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold">Buscar Pessoas</h2>
              <p className="text-xs text-[var(--mut)]">
                Encontre perfis por nome, @usuário ou ID exclusivo
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar busca de pessoas"
              className="w-8 h-8 rounded-lg bg-[var(--card2)] border border-[var(--line)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome, @handle ou USR-XXXX..."
              autoFocus
              className="w-full min-h-[40px] pl-10 pr-9 py-2 rounded-lg bg-[var(--card2)] border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--card2)] border border-[var(--line)]">
            {(
              [
                ['all', 'Todos'],
                ['online', 'Online agora'],
                ['blocked', `Bloqueados (${blockedUserIds.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterTab(id)}
                className={`py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  filterTab === id
                    ? 'bg-[var(--card)] text-[var(--ink)] shadow-xs border border-[var(--line)]'
                    : 'text-[var(--mut)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2 scrollbar-thin">
          {results.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--mut)]">
              {filterTab === 'blocked'
                ? 'Nenhum usuário bloqueado.'
                : 'Nenhum perfil encontrado para esta busca.'}
            </div>
          ) : (
            results.map((prof) => {
              const isOnline = onlineUserIds.has(prof.id);
              const blocked = isUserBlocked(prof.id, blockedUserIds);
              const followStatus = getFollowStatus(currentUser.id, prof.id, followRelations);
              const thought = isThoughtActive(prof.thoughtBubble) ? prof.thoughtBubble : null;

              return (
                <div
                  key={prof.id}
                  className="p-3 rounded-xl bg-[var(--card2)]/65 border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onOpenProfile(prof.id);
                      onClose();
                    }}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <Avatar src={prof.avatarUrl} name={prof.name} size="md" />
                      {isOnline && (
                        <span
                          title="Online agora"
                          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[var(--card)]"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: prof.accentColor || '#18181b' }}
                        />
                        <p className="text-sm font-semibold truncate">{prof.name}</p>
                      </div>
                      <p className="text-xs text-[var(--mut)] truncate font-mono">
                        @{prof.handle} · {prof.appId}
                      </p>
                      {thought && (
                        <p className="text-[11px] text-foreground truncate mt-0.5 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span>
                            {thought.emoji} {thought.text}
                          </span>
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {blocked ? (
                      <button
                        type="button"
                        onClick={() => onToggleBlockUser(prof.id)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Desbloquear</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onStartPrivateChat(prof.id);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-primary hover:opacity-90 text-primary-foreground text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Conversar</span>
                        </button>

                        {followStatus === 'accepted' ? (
                          <button
                            type="button"
                            onClick={() => onRequestFollow(prof.id)}
                            title="Clique para parar de seguir"
                            aria-label={`Parar de seguir ${prof.name}`}
                            className="px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--line)] hover:border-rose-500/50 hover:text-rose-500 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Seguindo</span>
                          </button>
                        ) : followStatus === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => onRequestFollow(prof.id)}
                            title="Clique para cancelar solicitação"
                            aria-label={`Cancelar solicitação para ${prof.name}`}
                            className="px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--line)] hover:border-rose-500/50 hover:text-rose-500 text-xs font-medium text-[var(--mut)] cursor-pointer transition-colors"
                          >
                            Cancelar solicitação
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRequestFollow(prof.id)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--line)] hover:border-[var(--acc)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-[var(--acc)]" />
                            <span>{prof.isPrivate ? 'Solicitar' : 'Seguir'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleBlockUser(prof.id)}
                          aria-label={`Bloquear ${prof.name}`}
                          title={`Bloquear ${prof.name}`}
                          className="w-8 h-8 rounded-lg bg-[var(--card)] border border-[var(--line)] hover:border-rose-500/40 text-[var(--mut)] hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
