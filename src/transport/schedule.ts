import { playbackEndTick, TICKS_PER_BEAT, type Note } from '../model/note';

export const DEFAULT_BPM = 120;

export interface PlaybackEvent {
  id: string;
  partId: string;
  pitch: number;
  velocity: number;
  startMs: number;
  durationMs: number;
}

export interface PlaybackPart {
  id: string;
  notes: readonly Note[];
}

export const ticksToSeconds = (ticks: number, bpm = DEFAULT_BPM) =>
  (ticks / TICKS_PER_BEAT) * (60 / bpm);

export const secondsToTicks = (seconds: number, bpm = DEFAULT_BPM) =>
  seconds * (bpm / 60) * TICKS_PER_BEAT;

export const songDurationSeconds = (notes: readonly Note[], bpm = DEFAULT_BPM) =>
  ticksToSeconds(playbackEndTick(notes), bpm);

export function buildPlaybackEvents(
  parts: readonly PlaybackPart[],
  bpm = DEFAULT_BPM,
  startTick = 0,
): PlaybackEvent[] {
  const normalizedStart = Math.max(0, startTick);
  return parts
    .flatMap((part) => part.notes.map((note) => ({ partId: part.id, note })))
    .filter(({ note }) => note.start + note.duration > normalizedStart)
    .sort(
      (left, right) =>
        Math.max(left.note.start, normalizedStart) -
          Math.max(right.note.start, normalizedStart) ||
        left.note.pitch - right.note.pitch ||
        left.note.id.localeCompare(right.note.id),
    )
    .map(({ partId, note }) => {
      const effectiveStart = Math.max(note.start, normalizedStart);
      return {
        id: note.id,
        partId,
        pitch: note.pitch,
        velocity: note.velocity,
        startMs: Math.round(
          ticksToSeconds(effectiveStart - normalizedStart, bpm) * 1000,
        ),
        durationMs: Math.max(
          1,
          Math.round(
            ticksToSeconds(note.start + note.duration - effectiveStart, bpm) * 1000,
          ),
        ),
      };
    });
}
