import { TICKS_PER_BEAT } from '../model/note';
import { DEFAULT_BPM, ticksToSeconds } from '../transport/schedule';

export interface AudioPlaybackWindow {
  delaySeconds: number;
  offsetSeconds: number;
}

export function secondsToTimelineTicks(seconds: number, bpm = DEFAULT_BPM): number {
  return Math.max(0, seconds) * (bpm / 60) * TICKS_PER_BEAT;
}

export function audioEndTick(
  startTick: number,
  durationSeconds: number,
  bpm = DEFAULT_BPM,
): number {
  return Math.max(0, startTick) + secondsToTimelineTicks(durationSeconds, bpm);
}

export function audioPlaybackWindow(
  clipStartTick: number,
  durationSeconds: number,
  playbackStartTick: number,
  bpm = DEFAULT_BPM,
): AudioPlaybackWindow | null {
  const normalizedClipStart = Math.max(0, clipStartTick);
  const normalizedPlaybackStart = Math.max(0, playbackStartTick);
  const clipEnd = audioEndTick(normalizedClipStart, durationSeconds, bpm);
  if (normalizedPlaybackStart >= clipEnd) return null;

  if (normalizedPlaybackStart <= normalizedClipStart) {
    return {
      delaySeconds: ticksToSeconds(normalizedClipStart - normalizedPlaybackStart, bpm),
      offsetSeconds: 0,
    };
  }

  return {
    delaySeconds: 0,
    offsetSeconds: ticksToSeconds(normalizedPlaybackStart - normalizedClipStart, bpm),
  };
}
