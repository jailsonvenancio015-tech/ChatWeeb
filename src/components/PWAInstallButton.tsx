import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShowGuideFallback?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  alwaysShowGuideFallback = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  if (!isInstallable && !isIOS && !alwaysShowGuideFallback) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Instalar aplicativo Pappo®"
        title="Instalar Pappo®"
        className={
          compact
            ? 'h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer'
            : 'inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-primary-foreground text-xs font-semibold shadow-sm cursor-pointer hover:opacity-95 transition-opacity'
        }
      >
        {isIOS ? <Smartphone className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        {!compact && (
          <span className="truncate">
            {isInstallable ? 'Instalar Pappo®' : isIOS ? 'Instalar no iPhone/iPad' : 'Instalar como App'}
          </span>
        )}
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-label="Como instalar o aplicativo Pappo®"
          className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-card border border-border p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Instalar Pappo®</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar instruções de instalação"
                className="w-8 h-8 rounded-full bg-secondary hover:bg-accent flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <div className="space-y-2.5 text-sm text-muted-foreground">
                <p>No Safari do iPhone ou iPad:</p>
                <p className="flex items-center gap-2 text-foreground font-medium">
                  <Share className="w-4 h-4 shrink-0" />
                  <span>1. Toque no botão Compartilhar na barra do Safari.</span>
                </p>
                <p className="text-foreground font-medium">
                  2. Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  No Chrome, Edge ou navegador compatível, clique no ícone de instalação na barra de endereços ou em <strong>Menu → Instalar aplicativo</strong>.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-9 rounded-full bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
