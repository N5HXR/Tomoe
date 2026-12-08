import {
  GRID_TICKS,
  snapTick,
  type Note,
} from '../model/note';
import { DEFAULT_BPM, secondsToTicks } from '../transport/schedule';

export interface PendingRecordedNote {
  id: string;
  pitch: number;
  velocity: number;
  onsetSeconds: number;
}

export function finishRecordedNote(
  pending: PendingRecordedNote,
  releaseSeconds: number,
  bpm = DEFAULT_BPM,
): Note | null {
  const rawStart = secondsToTicks(Math.max(0, pending.onsetSeconds), bpm);
  const start = Math.max(0, snapTick(rawStart));
  const rawEnd = secondsToTicks(Math.max(0, releaseSeconds), bpm);
  const snappedEnd = Math.max(0, snapTick(rawEnd));
  const end = Math.max(start + GRID_TICKS, snappedEnd);

  return {
    id: pending.id,
    pitch: Math.min(127, Math.max(0, Math.round(pending.pitch))),
    start,
    duration: end - start,
    velocity: Math.min(127, Math.max(1, Math.round(pending.velocity))),
  };
}
