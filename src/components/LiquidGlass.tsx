import React, { useCallback, useRef } from 'react';

/**
 * Hidden SVG filter definitions powering real Liquid Glass refraction
 * (inspired by rdev/liquid-glass-react and dashersw/liquid-glass-js).
 * Mount once near the root of the application.
 */
export const LiquidGlassFilters: React.FC = () => (
  <svg
    aria-hidden="true"
    width="0"
    height="0"
    style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none', overflow: 'hidden' }}
  >
    <defs>
      <filter
        id="liquid-glass-refract"
        x="-12%"
        y="-12%"
        width="124%"
        height="124%"
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012 0.018"
          numOctaves="2"
          seed="7"
          result="noise"
        />
        <feGaussianBlur in="noise" stdDeviation="2.2" result="softNoise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="softNoise"
          scale="8"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>

      <filter
        id="liquid-glass-refract-soft"
        x="-8%"
        y="-8%"
        width="116%"
        height="116%"
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.018 0.022"
          numOctaves="1"
          seed="3"
          result="noise"
        />
        <feGaussianBlur in="noise" stdDeviation="1.6" result="softNoise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="softNoise"
          scale="4"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
);

export type GlassVariant = 'panel' | 'toolbar' | 'floating' | 'modal' | 'subtle';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  interactiveSheen?: boolean;
  children: React.ReactNode;
}

/**
 * Reusable Liquid Glass container with optical edge highlight, layered backdrop blur,
 * and optional pointer-reactive sheen for desktop precision.
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  variant = 'panel',
  interactiveSheen = true,
  className = '',
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement>(null);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (interactiveSheen && e.pointerType === 'mouse' && ref.current) {
        const rect = ref.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;
          ref.current.style.setProperty('--lg-mx', `${x.toFixed(1)}%`);
          ref.current.style.setProperty('--lg-my', `${y.toFixed(1)}%`);
          ref.current.style.setProperty('--lg-sheen-opacity', '1');
        }
      }
      onPointerMove?.(e);
    },
    [interactiveSheen, onPointerMove]
  );

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (ref.current) {
        ref.current.style.setProperty('--lg-sheen-opacity', '0');
      }
      onPointerLeave?.(e);
    },
    [onPointerLeave]
  );

  const variantClass =
    variant === 'floating'
      ? 'liquid-glass-floating'
      : variant === 'toolbar'
      ? 'liquid-glass-toolbar'
      : variant === 'modal'
      ? 'liquid-glass-modal'
      : variant === 'subtle'
      ? 'liquid-glass-subtle'
      : 'liquid-glass-panel';

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`liquid-glass-sheen ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'default' | 'accent' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'icon';
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  tone = 'default',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const toneClass =
    tone === 'accent'
      ? 'bg-[var(--acc)] text-white border border-white/25 hover:brightness-110 shadow-[0_8px_22px_color-mix(in_srgb,var(--acc)_32%,transparent)]'
      : tone === 'danger'
      ? 'bg-rose-600/90 text-white border border-rose-300/30 hover:bg-rose-600 shadow-[0_8px_22px_rgba(225,29,72,0.32)]'
      : tone === 'ghost'
      ? 'bg-transparent text-[var(--ink)] border border-transparent hover:bg-[var(--glass-hover)]'
      : 'liquid-glass-btn text-[var(--ink)]';

  const sizeClass =
    size === 'icon'
      ? 'min-w-[40px] min-h-[40px] md:min-w-[36px] md:min-h-[36px] p-0 justify-center'
      : size === 'sm'
      ? 'min-h-[36px] md:min-h-[32px] px-3 text-xs'
      : 'min-h-[44px] md:min-h-[38px] px-4 text-sm';

  return (
    <button
      type={type}
      className={`inline-flex items-center gap-2 rounded-xl font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed ${toneClass} ${sizeClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
