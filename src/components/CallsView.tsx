import React, { useMemo, useState } from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Video,
} from 'lucide-react';
import type {
  ChatMessage,
  ContactPreference,
  GroupConfig,
  PeerNode,
  UserProfile,
} from '../types/app';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { extractCallHistoryEntries } from '../utils/profileDirectory';
import { isUserOnlineInMesh } from '../utils/meshProtocol';

interface CallsViewProps {
  currentUser: UserProfile;
  groups: Record<string, GroupConfig>;
  messagesByRoom: Record<string, ChatMessage[]>;
  profiles: Record<string, UserProfile>;
  contacts: UserProfile[];
  contactPrefs: Record<string, ContactPreference>;
  globalPeers: PeerNode[];
  roomPeers: PeerNode[];
  onStartCallWithUser: (userId: string, mode: 'audio' | 'video') => void;
  onStartCallInRoom: (roomCode: string, mode: 'audio' | 'video') => void;
  onOpenProfile: (userId: string) => void;
}

function formatDurationShort(sec?: number): string {
  if (!sec || sec <= 0) return '';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

export const CallsView: React.FC<CallsViewProps> = ({
  currentUser,
  groups,
  messagesByRoom,
  profiles,
  contacts,
  contactPrefs,
  globalPeers,
  roomPeers,
  onStartCallWithUser,
  onStartCallInRoom,
  onOpenProfile,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'missed'>('all');

  const callHistory = useMemo(
    () =>
      extractCallHistoryEntries(
        groups,
        messagesByRoom,
        profiles,
        currentUser.id,
        contactPrefs
      ),
    [groups, messagesByRoom, profiles, currentUser.id, contactPrefs]
  );

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callHistory.filter((entry) => {
      if (filter === 'missed' && entry.status !== 'missed' && entry.status !== 'rejected') {
        return false;
      }
      if (!q) return true;
      return entry.title.toLowerCase().includes(q);
    });
  }, [callHistory, filter, search]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (!q) return true;
      const alias = contactPrefs[c.id]?.alias || '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q) ||
        alias.toLowerCase().includes(q)
      );
    });
  }, [contacts, contactPrefs, search]);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-transparent text-[var(--ink)] scrollbar-thin pb-28">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4">
        <div className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <Phone className="w-5 h-5 text-[var(--acc)]" />
                <span>Chamadas</span>
              </h1>
              <p className="text-xs text-[var(--mut)] mt-0.5">
                Ligações de voz e vídeo em tempo real entre contatos e grupos
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-full liquid-glass-floating text-xs">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3.5 py-1.5 rounded-full font-semibold cursor-pointer transition-all ${
                  filter === 'all'
                    ? 'liquid-floating-btn-accent border-transparent'
                    : 'text-[var(--mut)] hover:text-[var(--ink)]'
                }`}
              >
                Todas
              </button>
              <button
                type="button"
                onClick={() => setFilter('missed')}
                className={`px-3.5 py-1.5 rounded-full font-semibold cursor-pointer transition-all ${
                  filter === 'missed'
                    ? 'liquid-floating-btn-accent border-transparent'
                    : 'text-[var(--mut)] hover:text-[var(--ink)]'
                }`}
              >
                Perdidas
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--mut)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar contato ou chamada..."
              className="w-full h-10 pl-10 pr-4 rounded-full bg-[var(--bg)]/80 border border-[var(--line)] text-sm text-[var(--ink)] placeholder:text-[var(--mut)] focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>

        {/* Quick-Dial Contacts Strip */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[var(--mut)] px-1">
            Iniciar chamada rápida ({filteredContacts.length})
          </h2>
          {filteredContacts.length === 0 ? (
            <div className="rounded-2xl liquid-glass-panel p-6 text-center text-xs text-[var(--mut)]">
              Nenhum contato disponível no momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredContacts.map((contact) => {
                const pref = contactPrefs[contact.id];
                const displayName = pref?.alias || contact.name;
                const online = isUserOnlineInMesh(contact.id, globalPeers, roomPeers);
                return (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl liquid-glass-panel"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(contact.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="relative shrink-0">
                        <Avatar
                          src={contact.avatarUrl}
                          name={displayName}
                          size="md"
                          frameStyle={contact.avatarFrame}
                        />
                        {online && (
                          <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[var(--card)]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate flex items-center gap-1">
                          <span className="truncate">{displayName}</span>
                          <VerifiedBadge profile={contact} size="xs" />
                        </p>
                        <p className="text-xs text-[var(--mut)] truncate">
                          {online ? 'Online agora' : `@${contact.handle}`}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onStartCallWithUser(contact.id, 'audio')}
                        aria-label={`Ligar por voz para ${displayName}`}
                        title="Chamada de voz"
                        className="w-9 h-9 rounded-full liquid-floating-btn text-[var(--acc)] flex items-center justify-center cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCallWithUser(contact.id, 'video')}
                        aria-label={`Ligar por vídeo para ${displayName}`}
                        title="Chamada de vídeo"
                        className="w-9 h-9 rounded-full liquid-floating-btn-accent flex items-center justify-center cursor-pointer"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Call Logs */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[var(--mut)] px-1">
            Recentes ({filteredHistory.length})
          </h2>
          {filteredHistory.length === 0 ? (
            <div className="rounded-3xl liquid-glass-panel p-6 text-center space-y-2">
              <div className="w-11 h-11 rounded-xl liquid-glass-subtle text-[var(--acc)] mx-auto flex items-center justify-center">
                <Phone className="w-5 h-5" strokeWidth={1.65} />
              </div>
              <p className="text-sm font-semibold">Nenhuma chamada registrada</p>
              <p className="text-xs text-[var(--mut)] max-w-sm mx-auto">
                Toque em qualquer contato acima para iniciar uma chamada de áudio ou vídeo em tempo real.
              </p>
            </div>
          ) : (
            <div className="rounded-3xl liquid-glass-panel divide-y divide-[var(--line)] overflow-hidden">
              {filteredHistory.map((item) => {
                const isMissed = item.status === 'missed' || item.status === 'rejected';
                const dur = formatDurationShort(item.durationSec);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--card2)]/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={item.avatarUrl} name={item.title} size="md" />
                      <div className="min-w-0">
                        <p className={`text-sm font-semibold truncate ${isMissed ? 'text-rose-500' : ''}`}>
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[var(--mut)]">
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          ) : item.isOutgoing ? (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-foreground shrink-0" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5 text-foreground shrink-0" />
                          )}
                          <span>
                            {item.mode === 'video' ? 'Vídeo' : 'Voz'}
                            {isMissed
                              ? item.status === 'rejected'
                                ? ' · Recusada'
                                : ' · Perdida'
                              : dur
                              ? ` · ${dur}`
                              : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(item.timestamp).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onStartCallInRoom(item.roomCode, item.mode)}
                      aria-label={`Retornar chamada de ${item.mode === 'video' ? 'vídeo' : 'voz'} com ${item.title}`}
                      className="w-9 h-9 rounded-full liquid-floating-btn text-[var(--acc)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {item.mode === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <Phone className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
