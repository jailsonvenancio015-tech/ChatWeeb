import React from 'react';
import { BadgeCheck } from 'lucide-react';
import type { UserProfile, VerifiedPalette } from '../types/app';
import { isProfileVerified } from '../utils/meshProtocol';

interface VerifiedBadgeProps {
  profile?: UserProfile | null;
  palette?: VerifiedPalette;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  followerCount?: number;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<VerifiedBadgeProps['size']>, { box: string; icon: string }> = {
  xs: { box: 'w-4 h-4', icon: 'w-3 h-3' },
  sm: { box: 'w-[18px] h-[18px]', icon: 'w-3.5 h-3.5' },
  md: { box: 'w-5 h-5', icon: 'w-4 h-4' },
  lg: { box: 'w-6 h-6', icon: 'w-[18px] h-[18px]' },
};

const PALETTE_CLASS: Record<VerifiedPalette, string> = {
  aurora: 'verified-aurora',
  gold: 'verified-gold',
  prism: 'verified-prism',
  ocean: 'verified-ocean',
};

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  profile,
  palette,
  size = 'sm',
  followerCount,
  className = '',
}) => {
  const resolvedCount = followerCount ?? profile?.followerCount;
  if (profile !== undefined && !isProfileVerified(profile, resolvedCount ?? 0)) {
    return null;
  }

  const resolvedPalette = palette ?? profile?.verifiedPalette ?? 'aurora';
  const dims = SIZE_MAP[size];
  const gradClass = PALETTE_CLASS[resolvedPalette] || PALETTE_CLASS.aurora;
  const label =
    typeof resolvedCount === 'number' && resolvedCount >= 10_000
      ? `Conta Verificada · ${resolvedCount.toLocaleString('pt-BR')} seguidores`
      : 'Conta Verificada';

  return (
    <span
      title={label}
      aria-label={label}
      className={`relative inline-flex items-center justify-center rounded-full shrink-0 ${dims.box} ${gradClass} verified-shimmer shadow-sm ring-1 ring-white/30 ${className}`}
    >
      <BadgeCheck className={`${dims.icon} text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]`} strokeWidth={2.4} />
    </span>
  );
};
