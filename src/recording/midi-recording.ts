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
  recordingStartTick = 0,
  gridTicks = GRID_TICKS,
): Note | null {
  const normalizedStartTick = Math.max(0, recordingStartTick);
  const rawStart = normalizedStartTick + secondsToTicks(Math.max(0, pending.onsetSeconds), bpm);
  const start = Math.max(0, snapTick(rawStart, gridTicks));
  const rawEnd = normalizedStartTick + secondsToTicks(Math.max(0, releaseSeconds), bpm);
  const snappedEnd = Math.max(0, snapTick(rawEnd, gridTicks));
  const end = Math.max(start + gridTicks, snappedEnd);

  return {
    id: pending.id,
    pitch: Math.min(127, Math.max(0, Math.round(pending.pitch))),
    start,
    duration: end - start,
    velocity: Math.min(127, Math.max(1, Math.round(pending.velocity))),
  };
}
