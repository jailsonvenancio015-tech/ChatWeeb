import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-amber-950 text-amber-100 border border-amber-700/60 shadow-lg flex items-center gap-2 text-xs font-medium whitespace-nowrap"
    >
      <WifiOff size={14} className="shrink-0" />
      <span>Sem conexão — visualização local ativa</span>
    </div>
  );
};
