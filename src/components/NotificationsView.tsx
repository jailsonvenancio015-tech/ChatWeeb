import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  MessageCircle,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { FollowRelation, NotificationItem, SocialPost, UserProfile } from '../types/app';
import { Avatar } from './Avatar';
import {
  getDevicePushState,
  subscribeDevicePush,
  type DevicePushStatus,
} from '../services/pushClient';

interface NotificationsViewProps {
  currentUser: UserProfile;
  profiles: Record<string, UserProfile>;
  followRelations: FollowRelation[];
  notifications: NotificationItem[];
  posts?: SocialPost[];
  onRespondFollow: (fromUserId: string, status: 'accepted' | 'rejected') => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
  onOpenProfile: (userId: string) => void;
  onOpenViewer?: (post: SocialPost) => void;
  authToken?: string | null;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  profiles,
  followRelations,
  notifications,
  onRespondFollow,
  onMarkAllRead,
  onClearNotifications,
  onOpenProfile,
  authToken = null,
}) => {
  const [pushStatus, setPushStatus] = useState<DevicePushStatus | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');

  useEffect(() => {
    let alive = true;
    void getDevicePushState().then((st) => {
      if (alive) setPushStatus(st.status);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushFeedback('');
    const res = await subscribeDevicePush(authToken);
    setPushStatus(res.status);
    if (!res.ok && res.error) setPushFeedback(res.error);
    else if (res.ok) setPushFeedback('Alertas ativados neste dispositivo.');
    setPushBusy(false);
  };

  const pendingRequests = followRelations.filter(
    (r) => r.toUserId === currentUser.id && r.status === 'pending'
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  const renderIcon = (type: NotificationItem['type']) => {
    switch (type) {
      case 'comment':
      case 'mention':
        return <MessageCircle className="w-4 h-4 text-foreground" />;
      case 'follow':
      case 'follow_accept':
        return <UserPlus className="w-4 h-4 text-emerald-500" />;
      default:
        return <Sparkles className="w-4 h-4 text-amber-500" />;
    }
  };

  const describe = (item: NotificationItem): string => {
    switch (item.type) {
      case 'mention':
        return item.text ? `mencionou você: "${item.text}"` : 'mencionou você em uma conversa';
      case 'follow_accept':
        return 'aceitou sua solicitação de contato';
      case 'follow':
        return item.text || 'enviou uma solicitação de contato';
      default:
        return item.text || 'interagiu com você';
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6 px-3.5 sm:px-6 pb-28 space-y-4 sm:space-y-5">
      <div className="p-4 sm:p-5 rounded-3xl bg-card border border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Bell className="w-5 h-5" />
            <span>Avisos</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Solicitações de contato e alertas em tempo real
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="h-9 px-3.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Marcar lidas</span>
            </button>
          )}
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={onClearNotifications}
              className="h-9 px-3.5 rounded-full bg-secondary hover:bg-accent border border-border text-xs font-semibold inline-flex items-center gap-1.5 text-muted-foreground hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
          )}
        </div>
      </div>

      {pushStatus && pushStatus !== 'subscribed' && pushStatus !== 'unsupported' && (
        <section className="rounded-3xl bg-card border border-border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="h-9 w-9 rounded-2xl bg-secondary flex items-center justify-center text-foreground shrink-0">
              <BellRing className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Alertas fora do app
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                {pushStatus === 'ios-needs-install'
                  ? 'No iPhone/iPad, toque em Compartilhar e "Adicionar à Tela de Início" para receber alertas com foto.'
                  : pushStatus === 'denied'
                  ? 'As notificações estão bloqueadas neste navegador. Libere nas configurações do site.'
                  : 'Receba foto do remetente e prévia da mensagem mesmo com o app fechado.'}
              </p>
              {pushFeedback && (
                <p className="text-[11.5px] font-medium text-emerald-600 dark:text-emerald-400 mt-1">
                  {pushFeedback}
                </p>
              )}
            </div>
          </div>
          {(pushStatus === 'default' || pushStatus === 'granted-not-subscribed') && (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleEnablePush()}
              className="h-9 px-4 rounded-full bg-primary text-primary-foreground text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
            >
              {pushBusy ? 'Ativando…' : 'Ativar alertas'}
            </button>
          )}
        </section>
      )}

      {/* Pending Contact Requests */}
      {pendingRequests.length > 0 && (
        <section className="rounded-3xl bg-card border border-border overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Solicitações pendentes ({pendingRequests.length})
            </h2>
          </div>
          <div className="divide-y divide-border">
            {pendingRequests.map((req) => {
              const user = profiles[req.fromUserId];
              if (!user) return null;
              return (
                <div
                  key={`${req.fromUserId}-${req.toUserId}`}
                  className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(user.id)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar src={user.avatarUrl} name={user.name} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{user.name}</p>
                      <p className="text-xs text-muted-foreground truncate">@{user.handle}</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRespondFollow(req.fromUserId, 'accepted')}
                      className="h-8 px-3 rounded-full bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Aceitar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondFollow(req.fromUserId, 'rejected')}
                      className="h-8 w-8 rounded-full bg-secondary hover:bg-accent border border-border flex items-center justify-center text-muted-foreground cursor-pointer"
                      aria-label="Recusar solicitação"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Alerts List */}
      <section className="rounded-3xl bg-card border border-border overflow-hidden">
        {notifications.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <Bell className="w-7 h-7 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-medium text-foreground">Tudo em dia</p>
            <p className="text-xs text-muted-foreground">
              Quando houver novos contatos ou menções, aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {notifications.map((item) => {
              const actor = profiles[item.fromUserId];
              const actorName = actor?.name || item.fromName || 'Usuário';
              const actorAvatar = actor?.avatarUrl || item.fromAvatar || '';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenProfile(actor?.id || item.fromUserId)}
                  className={`w-full px-5 py-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    item.read ? 'hover:bg-accent/40' : 'bg-secondary/60 hover:bg-secondary'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Avatar src={actorAvatar} name={actorName} size="md" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-card border border-border flex items-center justify-center">
                      {renderIcon(item.type)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground leading-snug">
                      <span className="font-semibold">{actorName}</span>{' '}
                      <span className="text-muted-foreground">{describe(item)}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {new Date(item.timestamp).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  {!item.read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
