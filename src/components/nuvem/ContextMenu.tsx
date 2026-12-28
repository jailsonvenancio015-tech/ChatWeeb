import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  id: string;
  label?: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onSelect?: () => void;
}

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  open,
  x,
  y,
  title,
  items,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const actionableIndices = items
    .map((item, idx) => (!item.divider && !item.disabled ? idx : -1))
    .filter((idx) => idx >= 0);

  useLayoutEffect(() => {
    if (!open) return;
    setActiveIndex(-1);
    setIsMobile(window.innerWidth < 768);
    if (window.innerWidth < 768) return;
    const el = menuRef.current;
    const width = el?.offsetWidth || 236;
    const height = el?.offsetHeight || 220;
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(pad, Math.min(x, vw - width - pad));
    const top = Math.max(pad, Math.min(y, vh - height - pad));
    setPos({ left, top });
  }, [open, x, y, items.length]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      onClose();
    };
    const handleScroll = () => {
      if (window.innerWidth >= 768) onClose();
    };
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (actionableIndices.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const curPos = actionableIndices.indexOf(prev);
          const nextPos = curPos < 0 ? 0 : (curPos + 1) % actionableIndices.length;
          return actionableIndices[nextPos];
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const curPos = actionableIndices.indexOf(prev);
          const nextPos = curPos <= 0 ? actionableIndices.length - 1 : curPos - 1;
          return actionableIndices[nextPos];
        });
      } else if (e.key === 'Enter' && activeIndex >= 0) {
        const chosen = items[activeIndex];
        if (chosen && !chosen.divider && !chosen.disabled && chosen.onSelect) {
          e.preventDefault();
          onClose();
          chosen.onSelect();
        }
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, activeIndex, actionableIndices, items]);

  if (!open || items.length === 0 || typeof document === 'undefined') return null;

  // Render via portal directly into document.body so cards/main stacking contexts never trap or block taps
  if (isMobile) {
    return createPortal(
      <div
        className="fixed inset-0 z-[120] flex flex-col justify-end bg-slate-950/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      >
        <div
          ref={menuRef}
          role="menu"
          aria-label={title || 'Opções'}
          onClick={(e) => e.stopPropagation()}
          className="w-full rounded-t-3xl px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] floating-popover animate-sheet-up max-h-[82dvh] overflow-y-auto"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
          {title && (
            <div
              className="px-3 pb-2.5 mb-1.5 text-xs font-semibold truncate"
              style={{
                color: 'var(--text-secondary)',
                borderBottom: '1px solid var(--border-color)',
              }}
            >
              {title}
            </div>
          )}
          <div className="space-y-1">
            {items.map((item) => {
              if (item.divider) {
                return (
                  <div
                    key={item.id}
                    role="separator"
                    className="my-1.5 h-px mx-2"
                    style={{ backgroundColor: 'var(--border-color)' }}
                  />
                );
              }
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    onClose();
                    item.onSelect?.();
                  }}
                  className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center gap-3 text-left text-sm font-medium transition-colors active:scale-[0.99] disabled:opacity-45 ${
                    item.danger
                      ? 'text-red-600 dark:text-red-400 active:bg-red-500/10'
                      : 'active:bg-[var(--bg-hover)]'
                  }`}
                  style={{ color: item.danger ? undefined : 'var(--text-primary)' }}
                >
                  {Icon && <Icon size={18} className="shrink-0 opacity-85" />}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mt-2.5 w-full min-h-[46px] rounded-2xl text-sm font-semibold"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Fechar
          </button>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={title || 'Menu de contexto'}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        transformOrigin: 'top left',
      }}
      className="fixed z-[120] min-w-[228px] max-w-[272px] rounded-2xl p-1.5 floating-popover animate-bubble-open select-none"
    >
      {title && (
        <div
          className="px-2.5 pt-1.5 pb-1.5 mb-0.5 text-[11px] font-semibold truncate"
          style={{
            color: 'var(--text-muted)',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          {title}
        </div>
      )}
      <div className="space-y-0.5">
        {items.map((item, idx) => {
          if (item.divider) {
            return (
              <div
                key={item.id}
                role="separator"
                className="my-1 h-px"
                style={{ backgroundColor: 'var(--border-color)' }}
              />
            );
          }
          const Icon = item.icon;
          const highlighted = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onSelect?.();
              }}
              className={`w-full h-9 px-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-xs font-medium transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${
                item.danger ? 'text-red-600 dark:text-red-400' : ''
              }`}
              style={{
                backgroundColor: highlighted
                  ? item.danger
                    ? 'rgba(239, 68, 68, 0.1)'
                    : 'var(--bg-hover)'
                  : 'transparent',
                color: item.danger ? undefined : 'var(--text-primary)',
              }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                {Icon && <Icon size={14} className="shrink-0 opacity-85" />}
                <span className="truncate">{item.label}</span>
              </span>
              {item.shortcut && (
                <kbd
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {item.shortcut}
                </kbd>
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
};
