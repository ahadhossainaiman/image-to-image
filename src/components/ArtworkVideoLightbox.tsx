import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Maximize, Minimize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ArtworkMedia } from "@/data/catalog";

type Video = Extract<ArtworkMedia, { kind: "video" }>;
type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

const controlClassName = "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-colors hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40";
const rangeClassName = "min-w-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function ArtworkVideoLightbox({ video }: { video: Video }) {
  const [open, setOpen] = useState(false);
  const previewRef = useRef<HTMLVideoElement>(null);
  const title = video.name || video.alt;

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview || open || typeof IntersectionObserver === "undefined") return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;

    function updatePlayback() {
      if (!preview) return;
      if (inView && !motion.matches) {
        void preview.play().catch(() => {});
      } else if (!preview.paused) {
        preview.pause();
      }
    }

    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      inView = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.5);
      updatePlayback();
    }, { threshold: 0.5 });
    observer.observe(preview);
    motion.addEventListener("change", updatePlayback);

    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updatePlayback);
      if (!preview.paused) preview.pause();
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Open video: ${title}`}
          className="group absolute inset-0 grid cursor-pointer place-items-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          <video
            ref={previewRef}
            src={video.src}
            poster={video.poster}
            preload="none"
            muted
            loop
            playsInline
            aria-hidden="true"
            className="absolute inset-0 size-full object-contain"
          />
          <span className="relative grid size-14 place-items-center rounded-full border border-primary/70 bg-background/85 text-accent shadow-lg backdrop-blur-sm transition-colors group-hover:bg-background group-hover:text-foreground motion-safe:transition motion-safe:group-hover:scale-105 sm:size-16">
            <Play className="ml-0.5 size-5 fill-current sm:size-6" aria-hidden="true" />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="w-[calc(100%_-_1rem)] max-w-5xl gap-0 rounded-md border-primary/50 bg-card p-1.5 shadow-2xl motion-reduce:animate-none sm:w-[calc(100%_-_2rem)] sm:p-2
          [&>button]:top-3 [&>button]:right-3 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-full
          [&>button]:opacity-100 [&>button[data-state=open]]:bg-black/75 [&>button[data-state=open]]:text-white"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <ArtworkVideoPlayer video={video} open={open} />
      </DialogContent>
    </Dialog>
  );
}

function ArtworkVideoPlayer({ video, open }: { video: Video; open: boolean }) {
  const playerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<FullscreenVideo>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const isSilent = muted || volume === 0;

  useEffect(() => {
    setCanFullscreen(Boolean(document.fullscreenEnabled || videoRef.current?.webkitEnterFullscreen));
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === playerRef.current);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || open || element.paused) return;
    element.pause();
  }, [open]);

  function togglePlayback() {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused || element.ended) {
      void element.play().catch(() => setLoading(false));
    } else {
      element.pause();
    }
  }

  async function toggleFullscreen() {
    const player = playerRef.current;
    if (!player) return;

    try {
      if (document.fullscreenElement === player) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && player.requestFullscreen) {
        await player.requestFullscreen();
      } else {
        videoRef.current?.webkitEnterFullscreen?.();
      }
    } catch {
      // Playback can continue if fullscreen is unavailable.
    }
  }

  return (
    <div ref={playerRef} data-fullscreen={fullscreen} className="group/player overflow-hidden rounded-sm bg-black data-[fullscreen=true]:grid data-[fullscreen=true]:grid-rows-[minmax(0,1fr)_auto]">
      <div className="relative grid aspect-[4/5] max-h-[calc(100dvh_-_7rem)] place-items-center sm:aspect-video group-data-[fullscreen=true]/player:aspect-auto group-data-[fullscreen=true]/player:max-h-none">
        <video
          ref={videoRef}
          src={video.src}
          poster={video.poster}
          aria-label={video.alt}
          autoPlay={open}
          muted={muted}
          playsInline
          preload="auto"
          onCanPlay={() => setLoading(false)}
          onWaiting={() => setLoading(true)}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setLoading(false)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onDurationChange={(event) => {
            const length = event.currentTarget.duration;
            setDuration(Number.isFinite(length) ? length : 0);
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onVolumeChange={(event) => {
            setMuted(event.currentTarget.muted);
            setVolume(event.currentTarget.volume);
          }}
          onError={() => {
            setLoading(false);
            setPlaying(false);
            setFailed(true);
          }}
          className="absolute inset-0 size-full object-contain"
        />
        {loading && (
          <span role="status" className="pointer-events-none relative grid size-12 place-items-center rounded-full bg-black/75 text-white">
            <LoaderCircle className="size-6 motion-safe:animate-spin" aria-hidden="true" />
            <span className="sr-only">Loading video</span>
          </span>
        )}
        {failed && <p role="alert" className="relative rounded-md bg-black/85 px-4 py-3 text-center text-sm text-white">This video couldn’t be loaded.</p>}
      </div>
      <div role="group" aria-label="Video controls" className="border-t border-border bg-card px-2 pt-1 pb-0.5 sm:px-4 sm:py-1.5">
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
          min={0}
          max={duration || 1}
          step="any"
          value={currentTime}
          disabled={!duration || failed}
          onChange={(event) => {
            const time = event.currentTarget.valueAsNumber;
            if (videoRef.current) videoRef.current.currentTime = time;
            setCurrentTime(time);
          }}
          className={`${rangeClassName} block h-6 w-full`}
        />
        <div className="flex items-center gap-1 sm:gap-2">
          <button type="button" aria-label={playing ? "Pause video" : "Play video"} onClick={togglePlayback} disabled={failed} className={controlClassName}>
            {playing ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="size-5 fill-current" aria-hidden="true" />}
          </button>
          <span className="flex-1 whitespace-nowrap text-xs text-muted-foreground tabular-nums">{formatTime(currentTime)} / {formatTime(duration)}</span>
          <button
            type="button"
            aria-label={isSilent ? "Unmute video" : "Mute video"}
            onClick={() => {
              const element = videoRef.current;
              if (!element) return;
              if (element.volume === 0) element.volume = 1;
              element.muted = !isSilent;
            }}
            disabled={failed}
            className={controlClassName}
          >
            {isSilent ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
          </button>
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            disabled={failed}
            onChange={(event) => {
              const element = videoRef.current;
              if (!element) return;
              element.volume = event.currentTarget.valueAsNumber;
              element.muted = false;
            }}
            className={`${rangeClassName} hidden h-6 w-20 sm:block`}
          />
          {canFullscreen && (
            <button type="button" aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"} onClick={toggleFullscreen} disabled={failed} className={controlClassName}>
              {fullscreen ? <Minimize className="size-5" aria-hidden="true" /> : <Maximize className="size-5" aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
