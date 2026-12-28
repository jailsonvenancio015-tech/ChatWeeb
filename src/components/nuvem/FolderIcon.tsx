import React from 'react';
import { Folder, icons } from 'lucide-react';
import { contrastTextForHex, hexToRgba } from '../../utils/cloudUtils';
import type { FolderCardStyle } from '../../types/cloud';

interface DynamicIconProps {
  name: string;
  size?: number;
  color?: string;
  className?: string;
  strokeWidth?: number;
}

export const DynamicLucideIcon: React.FC<DynamicIconProps> = ({
  name,
  size = 20,
  color,
  className,
  strokeWidth = 2,
}) => {
  const registry = icons as Record<string, React.ComponentType<any>>;
  const IconComp = registry[name] || Folder;
  return (
    <IconComp
      size={size}
      color={color}
      className={className}
      strokeWidth={strokeWidth}
    />
  );
};

interface FolderGlyphProps {
  color: string;
  iconName: string;
  iconColor: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  folderStyle?: FolderCardStyle;
}

const SIZE_MAP = {
  xs: { box: 'w-6 h-6 rounded-md', icon: 13 },
  sm: { box: 'w-9 h-9 rounded-lg', icon: 18 },
  md: { box: 'w-11 h-11 rounded-xl', icon: 22 },
  lg: { box: 'w-14 h-14 rounded-2xl', icon: 28 },
  xl: { box: 'w-16 h-16 rounded-2xl', icon: 32 },
};

export const FolderGlyph: React.FC<FolderGlyphProps> = ({
  color,
  iconName,
  iconColor,
  size = 'md',
  folderStyle = 'tinted',
}) => {
  const cfg = SIZE_MAP[size];
  const resolvedBg =
    folderStyle === 'solid'
      ? color
      : folderStyle === 'minimal'
      ? 'transparent'
      : hexToRgba(color, 0.14);

  const resolvedBorder =
    folderStyle === 'minimal'
      ? `1px solid ${hexToRgba(color, 0.35)}`
      : folderStyle === 'tinted'
      ? `1px solid ${hexToRgba(color, 0.24)}`
      : '1px solid rgba(255,255,255,0.12)';

  const resolvedIconColor =
    folderStyle === 'solid'
      ? iconColor || contrastTextForHex(color)
      : iconColor && iconColor.toUpperCase() !== '#FFFFFF'
      ? iconColor
      : color;

  return (
    <div
      className={`${cfg.box} shrink-0 flex items-center justify-center transition-transform duration-150`}
      style={{
        backgroundColor: resolvedBg,
        border: resolvedBorder,
      }}
    >
      <DynamicLucideIcon
        name={iconName || 'Folder'}
        size={cfg.icon}
        color={resolvedIconColor}
        strokeWidth={1.9}
      />
    </div>
  );
};
