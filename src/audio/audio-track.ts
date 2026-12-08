import { TICKS_PER_BEAT } from '../model/note';
import { DEFAULT_BPM, ticksToSeconds } from '../transport/schedule';

export interface AudioPlaybackWindow {
  delaySeconds: number;
  offsetSeconds: number;
}

export const dbToGain = (decibels: number): number => 10 ** (decibels / 20);

export function waveformPeaks(
  channels: readonly Float32Array[],
  binCount = 96,
): number[] {
  const sampleCount = channels[0]?.length ?? 0;
  if (sampleCount === 0 || binCount <= 0) return [];
  const bins = Math.min(Math.max(1, Math.floor(binCount)), sampleCount);

  return Array.from({ length: bins }, (_, bin) => {
    const start = Math.floor((bin * sampleCount) / bins);
    const end = Math.max(start + 1, Math.floor(((bin + 1) * sampleCount) / bins));
    let peak = 0;
    for (const channel of channels) {
      for (let index = start; index < Math.min(end, channel.length); index += 1) {
        peak = Math.max(peak, Math.abs(channel[index]));
      }
    }
    return Math.min(1, peak);
  });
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
