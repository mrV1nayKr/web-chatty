"use client";

import { useEffect, useRef, useState } from "react";
import { SERVER_URL } from "@/lib/api";
import { Play, Pause, Mic } from "lucide-react";

function fmt(sec: number) {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  return `${m}:${Math.floor(sec % 60)
    .toString()
    .padStart(2, "0")}`;
}

export function VoiceMessage({ url }: { url: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const audio = new Audio(`${SERVER_URL}${url}`);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => setDuration(audio.duration);
    audio.ontimeupdate = () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    audio.onended = () => {
      setPlaying(false);
      setProgress(0);
    };
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, [url]);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play();
      setPlaying(true);
    }
  }

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
  }

  return (
    <div className="flex w-64 items-center gap-2.5 rounded-lg border border-line bg-surface-3 px-3 py-2">
      <button
        onClick={toggle}
        aria-label={playing ? "Pause" : "Play"}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm text-black transition hover:bg-zinc-200"
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </button>
      <div className="min-w-0 flex-1">
        <div
          onClick={seek}
          className="group relative h-1.5 w-full cursor-pointer rounded-full bg-zinc-700"
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div className="h-full rounded-full bg-white" style={{ width: `${progress * 100}%` }} />
          <div
            className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white opacity-0 transition group-hover:opacity-100"
            style={{ left: `calc(${progress * 100}% - 6px)` }}
          />
        </div>
        <p className="mt-1 text-[10px] tabular-nums text-zinc-500">
          {fmt(audioRef.current?.currentTime ?? 0)} / {fmt(duration)}
        </p>
      </div>
      <Mic className="h-4 w-4 text-zinc-500" />
    </div>
  );
}
