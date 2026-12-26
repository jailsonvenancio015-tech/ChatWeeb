import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Globe, Link2 } from 'lucide-react';
import {
  buildFallbackLinkPreview,
  normalizeExternalUrl,
  type LinkPreviewData,
} from '../utils/richLinks';
import { isSafeHttpUrl } from '../utils/meshProtocol';

const previewMemoryCache = new Map<string, LinkPreviewData>();
const previewInFlight = new Map<string, Promise<LinkPreviewData>>();

async function fetchLinkPreviewCached(rawUrl: string): Promise<LinkPreviewData> {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) {
    return buildFallbackLinkPreview(rawUrl);
  }
  const existing = previewMemoryCache.get(normalized);
  if (existing) return existing;

  const pending = previewInFlight.get(normalized);
  if (pending) return pending;

  const task = fetch(`/api/link-preview?url=${encodeURIComponent(normalized)}`)
    .then(async (res) => {
      if (!res.ok) return buildFallbackLinkPreview(normalized);
      const data = (await res.json()) as LinkPreviewData;
      if (data && data.ok) {
        previewMemoryCache.set(normalized, data);
        return data;
      }
      const fb = buildFallbackLinkPreview(normalized);
      previewMemoryCache.set(normalized, fb);
      return fb;
    })
    .catch(() => {
      const fb = buildFallbackLinkPreview(normalized);
      previewMemoryCache.set(normalized, fb);
      return fb;
    })
    .finally(() => {
      previewInFlight.delete(normalized);
    });

  previewInFlight.set(normalized, task);
  return task;
}

interface LinkPreviewCardProps {
  url: string;
  isOwnBubble?: boolean;
  compact?: boolean;
}

export const LinkPreviewCard: React.FC<LinkPreviewCardProps> = ({
  url,
  isOwnBubble = false,
  compact = false,
}) => {
  const normalized = normalizeExternalUrl(url);
  const [preview, setPreview] = useState<LinkPreviewData | null>(() => {
    if (!normalized) return null;
    return previewMemoryCache.get(normalized) || buildFallbackLinkPreview(normalized);
  });
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!normalized) return;
    let cancelled = false;
    setImgFailed(false);
    void fetchLinkPreviewCached(normalized).then((data) => {
      if (!cancelled) setPreview(data);
    });
    return () => {
      cancelled = true;
    };
  }, [normalized]);

  if (!normalized || !preview) return null;

  const safeThumb =
    preview.image && isSafeHttpUrl(preview.image) && !imgFailed ? preview.image : null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(normalized);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={`mt-2 w-full max-w-full min-w-0 rounded-xl overflow-hidden border transition-colors ${
        isOwnBubble
          ? 'bg-black/[0.06] dark:bg-black/25 border-black/10 dark:border-white/15 text-inherit'
          : 'bg-[var(--card2)]/85 border-[var(--line)] text-[var(--ink)]'
      }`}
    >
      {safeThumb && !compact && (
        <a
          href={normalized}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="block w-full max-h-32 overflow-hidden bg-black/5 dark:bg-black/25"
        >
          <img
            src={safeThumb}
            alt={preview.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-28 sm:h-32 object-cover"
          />
        </a>
      )}

      <div className="px-3 py-2 flex items-start justify-between gap-2.5">
        <a
          href={normalized}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="min-w-0 flex-1 space-y-0.5 group"
        >
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-75">
            <Globe className="w-3 h-3 shrink-0" />
            <span className="truncate">{preview.hostname}</span>
          </div>
          <p className="text-xs font-bold leading-snug line-clamp-1 group-hover:underline">
            {preview.title}
          </p>
          {preview.description && (
            <p className="text-[11px] opacity-80 leading-snug line-clamp-2 break-words">
              {preview.description}
            </p>
          )}
        </a>

        <div className="flex items-center gap-1 shrink-0 pt-0.5">
          <button
            type="button"
            onClick={handleCopy}
            title="Copiar link"
            aria-label="Copiar link"
            className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              isOwnBubble
                ? 'bg-black/10 dark:bg-white/15 hover:bg-black/20 dark:hover:bg-white/25 text-inherit'
                : 'bg-[var(--card)] hover:bg-[var(--acc)]/15 text-[var(--mut)] hover:text-[var(--acc)]'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <a
            href={normalized}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title="Abrir link externo"
            aria-label="Abrir link externo"
            className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              isOwnBubble
                ? 'bg-black/10 dark:bg-white/15 hover:bg-black/20 dark:hover:bg-white/25 text-inherit'
                : 'bg-[var(--card)] hover:bg-[var(--acc)]/15 text-[var(--acc)]'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {!compact && (
        <div
          className={`px-3 py-1 border-t text-[10px] font-mono truncate flex items-center gap-1 opacity-75 ${
            isOwnBubble ? 'border-black/10 dark:border-white/15' : 'border-[var(--line)]'
          }`}
        >
          <Link2 className="w-2.5 h-2.5 shrink-0" />
          <span className="truncate">{normalized}</span>
        </div>
      )}
    </div>
  );
};
