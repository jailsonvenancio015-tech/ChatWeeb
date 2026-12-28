import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallPanelProps {
  compact?: boolean;
  onNotice?: (message: string) => void;
}

export const PWAInstallPanel: React.FC<PWAInstallPanelProps> = ({ compact = false, onNotice }) => {
  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<'accepted' | 'dismissed' | 'unavailable' | null>(
    null
  );

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(pwa.standaloneInstallUrl);
      setCopied(true);
      onNotice?.('Link direto de instalação copiado.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotice?.('Não foi possível copiar o link.');
    }
  };

  const handleDirectInstall = async () => {
    setInstalling(true);
    try {
      const outcome = await pwa.install();
      setLastOutcome(outcome);
      if (outcome === 'accepted') {
        onNotice?.('Aplicativo instalado no dispositivo.');
      } else if (outcome === 'dismissed') {
        onNotice?.('Instalação cancelada. Você pode instalar quando quiser.');
      }
    } finally {
      setInstalling(false);
    }
  };

  const browserModeLabel = pwa.isInstalled
    ? 'Aplicativo instalado'
    : pwa.isInIframe
    ? 'Modo de prévia'
    : pwa.isEdge
    ? 'Microsoft Edge'
    : pwa.isIOS
    ? 'Safari / iOS'
    : 'Navegador direto';

  return (
    <div
      className={
        compact
          ? 'p-4 rounded-2xl space-y-3'
          : 'surface-card p-5 sm:p-6 space-y-5 animate-fade-in'
      }
      style={
        compact
          ? {
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
            }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 btn-accent"
            aria-hidden="true"
          >
            <Smartphone size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Instalar aplicativo no dispositivo (PWA)
            </h3>
            <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {pwa.isInstalled
                ? 'O aplicativo já está instalado e pronto para uso em janela dedicada.'
                : pwa.isInIframe
                ? 'Clique abaixo para abrir fora do modo de prévia direto na instalação do Edge ou navegador.'
                : pwa.isInstallable
                ? 'Instalação direta liberada. Conclua em um único clique.'
                : pwa.isEdge
                ? 'Use o botão rápido do Microsoft Edge na barra de endereços ou o menu Aplicativos.'
                : 'Instale para abrir como app nativo no desktop ou celular com suporte offline.'}
            </p>
          </div>
        </div>
      </div>

      {/* Primary Action Area */}
      <div className="flex flex-wrap items-center gap-2.5">
        {pwa.isInstalled ? (
          <div
            className="h-10 px-4 rounded-xl text-xs font-semibold flex items-center gap-2"
            style={{
              backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
              color: '#059669',
            }}
          >
            <Check size={15} />
            <span>Instalado e ativo neste dispositivo</span>
          </div>
        ) : pwa.isInstallable ? (
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleDirectInstall()}
            className="h-11 px-5 rounded-xl text-xs sm:text-sm font-semibold btn-accent flex items-center gap-2 whitespace-nowrap active:scale-95 transition-transform disabled:opacity-60"
          >
            <Download size={16} />
            <span>{installing ? 'Abrindo instalador...' : 'Instalar aplicativo agora'}</span>
          </button>
        ) : pwa.isInIframe ? (
          <a
            href={pwa.standaloneInstallUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              onNotice?.('Abrindo fora da prévia para concluir a instalação no navegador.')
            }
            className="h-11 px-5 rounded-xl text-xs sm:text-sm font-semibold btn-accent flex items-center gap-2 whitespace-nowrap active:scale-95 transition-transform"
          >
            <ExternalLink size={16} />
            <span>Abrir no Edge / Navegador para instalar</span>
          </a>
        ) : null}

        {!pwa.isInstalled && (
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="h-11 px-4 rounded-xl text-xs font-semibold flex items-center gap-2 hover:bg-[var(--bg-hover)] whitespace-nowrap transition-colors"
            style={{
              backgroundColor: compact ? 'var(--bg-surface)' : 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          >
            {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
            <span>{copied ? 'Link copiado' : 'Copiar link para Edge'}</span>
          </button>
        )}
      </div>

      {/* Fast Browser-Specific Guidance */}
      {!pwa.isInstalled && !pwa.isInstallable && (
        <div
          className="rounded-xl p-3.5 space-y-2.5 text-xs"
          style={{
            backgroundColor: compact ? 'var(--bg-surface)' : 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
          }}
        >
          {pwa.isIOS ? (
            <>
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Passos rápidos no iPhone / iPad (Safari):
              </p>
              <ol className="space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                <li className="flex items-center gap-2">
                  <Share size={14} style={{ color: 'var(--accent)' }} className="shrink-0" />
                  <span>1. Toque no ícone Compartilhar na barra do Safari.</span>
                </li>
                <li className="flex items-center gap-2">
                  <PlusSquare size={14} style={{ color: 'var(--accent)' }} className="shrink-0" />
                  <span>2. Escolha “Adicionar à Tela de Início” e confirme.</span>
                </li>
              </ol>
            </>
          ) : (
            <>
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {pwa.isInIframe
                  ? 'Ao abrir na nova aba do Microsoft Edge:'
                  : 'Instalação rápida no Microsoft Edge / Chrome:'}
              </p>
              <ol className="space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                {pwa.isInIframe && (
                  <li className="flex items-start gap-2">
                    <span
                      className="w-5 h-5 rounded-md font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      1
                    </span>
                    <span>
                      Clique no botão azul <strong>“Instalar aplicativo agora”</strong> na faixa do
                      topo assim que a nova aba abrir.
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-2">
                  <span
                    className="w-5 h-5 rounded-md font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {pwa.isInIframe ? 2 : 1}
                  </span>
                  <span>
                    Clique no ícone <strong className="font-mono">⊕ App disponível</strong> no canto
                    direito da barra de endereços do Edge.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span
                    className="w-5 h-5 rounded-md font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {pwa.isInIframe ? 3 : 2}
                  </span>
                  <span>
                    Ou abra o menu <MoreHorizontal size={13} className="inline align-middle" /> →{' '}
                    <strong>Aplicativos</strong> → <strong>Instalar este site como um app</strong>.
                  </span>
                </li>
              </ol>
            </>
          )}
        </div>
      )}

      {lastOutcome === 'dismissed' && !pwa.isInstalled && (
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          O convite foi fechado. Se quiser instalar depois, use o ícone ⊕ da barra de endereços ou
          clique no botão acima quando disponível.
        </p>
      )}

      {/* Calm Metadata Row (no pulsing pills) */}
      {!compact && (
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 text-xs"
          style={{ borderTop: '1px solid var(--border-color)' }}
        >
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <p style={{ color: 'var(--text-muted)' }}>Ambiente</p>
            <p className="font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {browserModeLabel}
            </p>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <p style={{ color: 'var(--text-muted)' }}>Cache offline</p>
            <p
              className="font-semibold mt-0.5 flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <ShieldCheck size={13} className={pwa.swReady ? 'text-emerald-600' : ''} />
              <span>{pwa.swReady ? 'Service Worker ativo' : 'Carregando...'}</span>
            </p>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <p style={{ color: 'var(--text-muted)' }}>Conexão</p>
            <p className="font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
              {isOnline ? 'Online' : 'Offline'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

interface PWAInstallBannerProps {
  onNotice?: (message: string) => void;
}

/**
 * Appears automatically at top-level when the user opens the app via ?install=pwa
 * (e.g. from the 1-click "Abrir no Edge / Navegador para instalar" link inside preview)
 * so installing takes the minimum possible clicks.
 */
export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({ onNotice }) => {
  const pwa = usePWAInstall();
  const [copied, setCopied] = useState(false);

  // Only show when loaded outside the preview iframe with ?install=pwa and not installed yet
  if (pwa.isInstalled || pwa.isInIframe || !pwa.wantsInstallParam) {
    return null;
  }

  const handleInstall = async () => {
    const outcome = await pwa.install();
    if (outcome === 'accepted') {
      onNotice?.('Aplicativo instalado com sucesso.');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pwa.standaloneInstallUrl);
      setCopied(true);
      onNotice?.('Link copiado.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotice?.('Falha ao copiar link.');
    }
  };

  return (
    <div
      role="region"
      aria-label="Instalação rápida do aplicativo"
      className="w-full z-50 px-3 sm:px-5 py-2.5 border-b"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-color)',
      }}
    >
      <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg btn-accent flex items-center justify-center shrink-0">
            <Smartphone size={15} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              Pronto para instalar no {pwa.isEdge ? 'Microsoft Edge' : 'navegador'}
            </p>
            <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {pwa.isInstallable
                ? 'Clique em Instalar agora para adicionar ao dispositivo.'
                : pwa.isIOS
                ? 'Toque em Compartilhar → Adicionar à Tela de Início.'
                : 'Clique em ⊕ App disponível na barra de endereços ou menu ⋯ → Aplicativos → Instalar.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pwa.isInstallable ? (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="h-9 px-3.5 rounded-lg text-xs font-semibold btn-accent flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download size={14} />
              <span>Instalar agora</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              <span>{copied ? 'Copiado' : 'Copiar link'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={pwa.dismissInstallParam}
            aria-label="Fechar aviso de instalação"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
