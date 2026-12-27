import Hls from 'hls.js';
import { Maximize2, Pause, Play, Radio, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtractedVideo } from '../types';

interface MiniPlayerProps {
  video: ExtractedVideo;
  startTime?: number;
  useRelay: boolean;
  onExpand: (currentTime: number) => void;
  onClose: () => void;
}

export function MiniPlayer({ video, startTime = 0, useRelay, onExpand, onClose }: MiniPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const initialStartRef = useRef(startTime);
  const appliedSeekRef = useRef(false);
  const swipeStartYRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [isLiveStream, setIsLiveStream] = useState(false);

  const src = useRelay ? video.proxyUrl : video.url;

  const teardownPlayback = useCallback(() => {
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore teardown errors
      }
      hlsRef.current = null;
    }
    const el = videoRef.current;
    if (el) {
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // Ignore teardown errors
      }
    }
  }, []);

  const handleClose = useCallback(
    (e?: React.MouseEvent | React.TouchEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      teardownPlayback();
      onClose();
    },
    [onClose, teardownPlayback],
  );

  useEffect(() => {
    initialStartRef.current = startTime;
    appliedSeekRef.current = false;
  }, [src, startTime]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        teardownPlayback();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, teardownPlayback]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const seekTarget = initialStartRef.current;
    const isHls = video.format === 'hls' || video.url.toLowerCase().includes('.m3u8');

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        maxBufferLength: 20,
        startPosition: seekTarget > 1 ? seekTarget : -1,
      });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (data?.levels?.some((lvl) => lvl.details?.live)) {
          setIsLiveStream(true);
        }
        if (!appliedSeekRef.current && seekTarget > 1) {
          appliedSeekRef.current = true;
          try {
            el.currentTime = seekTarget;
          } catch {
            appliedSeekRef.current = false;
          }
        }
        el.play().catch(() => setPlaying(false));
      });
    } else {
      el.src = src;
      const applySeekAndPlay = () => {
        setIsLiveStream(!Number.isFinite(el.duration) || el.duration === Infinity);
        if (!appliedSeekRef.current && seekTarget > 1 && Number.isFinite(el.duration)) {
          appliedSeekRef.current = true;
          try {
            el.currentTime = seekTarget;
          } catch {
            appliedSeekRef.current = false;
          }
        }
        el.play().catch(() => setPlaying(false));
      };
      el.onloadedmetadata = applySeekAndPlay;
      el.oncanplay = () => {
        if (!appliedSeekRef.current && seekTarget > 1 && Number.isFinite(el.duration)) {
          appliedSeekRef.current = true;
          try {
            el.currentTime = seekTarget;
          } catch {
            // Ignore seek failure
          }
        }
      };
    }

    return () => {
      teardownPlayback();
    };
  }, [src, video.format, video.url, teardownPlayback]);

  const handleExpandClick = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const liveTime = videoRef.current?.currentTime || 0;
    const preserved = liveTime > 0 ? liveTime : initialStartRef.current;
    onExpand(preserved);
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  return (
    <aside
      aria-label="Floating broadcast player"
      className="sv-glass sv-sheet-up fixed right-3 bottom-[max(5.6rem,calc(env(safe-area-inset-bottom)+4.85rem))] z-[65] w-[286px] overflow-hidden rounded-2xl border border-white/15 bg-[#0A0C12]/95 shadow-2xl shadow-black/80 md:right-5 md:bottom-5 md:w-[320px]"
    >
      {/* Dedicated Top Header Bar — never overlaps video surface so Close & Expand always work cleanly */}
      <div
        onTouchStart={(e) => {
          swipeStartYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const startY = swipeStartYRef.current;
          if (startY === null) return;
          const dy = (e.touches[0]?.clientY ?? startY) - startY;
          if (dy > 48) {
            swipeStartYRef.current = null;
            handleClose(e);
          }
        }}
        onTouchEnd={() => {
          swipeStartYRef.current = null;
        }}
        className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#10131E] px-2.5 py-1.5 select-none"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
          {isLiveStream && <Radio className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
          <span className="truncate text-xs font-semibold text-white">{video.title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleExpandClick}
            title="Expand player"
            aria-label="Expand floating player"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition hover:border-[var(--sv-accent)] hover:bg-[var(--sv-accent)] hover:text-[var(--sv-accent-fg)] active:scale-95"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            title="Close floating player"
            aria-label="Close floating player"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/15 text-rose-200 transition hover:bg-rose-500 hover:text-white active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Video Viewport */}
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          poster={video.posterUrl}
          playsInline
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="h-full w-full cursor-pointer object-contain"
        />
      </div>

      {/* Bottom Playback Bar */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#0D1018] px-3 py-1.5 text-white">
        <button
          type="button"
          onClick={handleExpandClick}
          className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-zinc-300 transition hover:text-white"
        >
          {isLiveStream ? 'Live broadcast · Tap to expand' : 'Swipe bar down or tap × to close'}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute floating player' : 'Mute floating player'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause floating player' : 'Play floating player'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] transition hover:opacity-90"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
