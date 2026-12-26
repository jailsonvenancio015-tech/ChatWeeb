import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getMediaBlob, saveMediaBlob } from '../utils/localStore';
import { isSafeMediaUrl } from '../utils/meshProtocol';

export interface ResilientVideoProps
  extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src: string;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  wrapperClassName?: string;
  interactiveRetry?: boolean;
}

export const ResilientVideo: React.FC<ResilientVideoProps> = ({
  src,
  videoRef,
  wrapperClassName,
  interactiveRetry = true,
  className = '',
  style,
  onError,
  onLoadedData,
  onCanPlay,
  controls,
  ...rest
}) => {
  const internalRef = useRef<HTMLVideoElement>(null);
  const resolvedRef = videoRef ?? internalRef;
  const objectUrlRef = useRef<string | null>(null);
  const cachedFetchStartedRef = useRef<string | null>(null);

  const safeInitialSrc = isSafeMediaUrl(src) ? src : '';
  const [effectiveSrc, setEffectiveSrc] = useState<string>(safeInitialSrc);
  const [retryCount, setRetryCount] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // ignore
      }
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    setHasError(false);
    setRetryCount(0);
    setIsBuffering(false);
    revokeObjectUrl();
    setEffectiveSrc(safeInitialSrc);
    cachedFetchStartedRef.current = null;

    if (!safeInitialSrc) return;

    let cancelled = false;
    // If local data URL or relative server media, check IndexedDB immediately in background
    // so playback stays instant even if offline or after restart.
    if (safeInitialSrc.startsWith('/api/media/')) {
      void getMediaBlob(safeInitialSrc).then((rec) => {
        if (cancelled || !rec?.blob) return;
        const videoEl = resolvedRef.current;
        // If server video already failed or hasn't started cleanly, promote cached blob
        if (videoEl && videoEl.error) {
          const objUrl = URL.createObjectURL(rec.blob);
          revokeObjectUrl();
          objectUrlRef.current = objUrl;
          setEffectiveSrc(objUrl);
          setHasError(false);
        }
      });
    }

    return () => {
      cancelled = true;
      revokeObjectUrl();
    };
  }, [safeInitialSrc, revokeObjectUrl, resolvedRef]);

  const cacheRemoteVideoLocally = useCallback(async (urlToCache: string) => {
    if (!urlToCache || !urlToCache.startsWith('/api/media/')) return;
    if (cachedFetchStartedRef.current === urlToCache) return;
    cachedFetchStartedRef.current = urlToCache;
    try {
      const existing = await getMediaBlob(urlToCache);
      if (existing?.blob && existing.blob.size > 0) return;
      const res = await fetch(urlToCache);
      if (!res.ok) return;
      const blob = await res.blob();
      if (blob.size > 0 && blob.size <= 80 * 1024 * 1024) {
        const cleanName = urlToCache.split('/').pop() || 'video.mp4';
        await saveMediaBlob(urlToCache, blob, blob.type || 'video/mp4', cleanName);
      }
    } catch {
      // ignore offline cache failures
    }
  }, []);

  const tryRecoverVideo = useCallback(async () => {
    if (!safeInitialSrc) {
      setHasError(true);
      return;
    }

    // 1. Check IndexedDB cached blob first
    const cached = await getMediaBlob(safeInitialSrc);
    if (cached?.blob && cached.blob.size > 0) {
      const objUrl = URL.createObjectURL(cached.blob);
      revokeObjectUrl();
      objectUrlRef.current = objUrl;
      setEffectiveSrc(objUrl);
      setHasError(false);

      // Silently re-hydrate on server if missing so other users can view it again
      if (safeInitialSrc.startsWith('/api/media/')) {
        const fname = safeInitialSrc.replace(/^\/api\/media\//, '').split('?')[0];
        if (fname) {
          void fetch('/api/media/upload', {
            method: 'POST',
            headers: {
              'Content-Type': cached.mimeType || 'video/mp4',
              'X-File-Type': cached.mimeType || 'video/mp4',
              'X-File-Name': encodeURIComponent(cached.fileName || fname),
              'X-Media-Kind': 'video',
              'X-Preserve-Filename': fname,
            },
            body: cached.blob,
          }).catch(() => {});
        }
      }
      return;
    }

    // 2. Retry network once with cache-buster
    if (retryCount < 1 && safeInitialSrc.startsWith('/api/media/')) {
      setRetryCount((c) => c + 1);
      const sep = safeInitialSrc.includes('?') ? '&' : '?';
      setEffectiveSrc(`${safeInitialSrc}${sep}v=${Date.now()}`);
      setHasError(false);
      return;
    }

    setHasError(true);
    setIsBuffering(false);
  }, [safeInitialSrc, retryCount, revokeObjectUrl]);

  const handleManualRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setHasError(false);
    setRetryCount(0);
    setIsBuffering(true);
    void tryRecoverVideo();
  };

  if (!safeInitialSrc) {
    return null;
  }

  return (
    <div className={wrapperClassName || 'relative w-full h-full'}>
      <video
        ref={resolvedRef}
        src={effectiveSrc}
        controls={controls}
        style={style}
        className={className}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={(e) => {
          setIsBuffering(false);
          setHasError(false);
          onCanPlay?.(e);
        }}
        onLoadedData={(e) => {
          setIsBuffering(false);
          setHasError(false);
          void cacheRemoteVideoLocally(safeInitialSrc);
          onLoadedData?.(e);
        }}
        onError={(e) => {
          onError?.(e);
          void tryRecoverVideo();
        }}
        {...rest}
      />

      {isBuffering && !hasError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
          <div className="w-8 h-8 rounded-full border-2 border-white/30 border-t-white animate-spin" />
        </div>
      )}

      {hasError && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65 backdrop-blur-sm p-3 text-center">
          <p className="text-[11px] text-white/85 font-medium">
            {interactiveRetry ? 'Vídeo carregando ou indisponível' : 'Prévia de vídeo'}
          </p>
          {interactiveRetry && (
            <button
              type="button"
              onClick={handleManualRetry}
              className="pointer-events-auto px-3 py-1.5 rounded-full ios27-glass-overlay-btn text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar novamente</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
