import type { Note } from '../model/note';

export const MIN_VELOCITY = 1;
export const MAX_VELOCITY = 127;
export const DEFAULT_DRAW_VELOCITY = 96;
export const COARSE_VELOCITY_STEP = 8;
export const FINE_VELOCITY_STEP = 1;

export function clampVelocity(value: number): number {
  return Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, Math.round(value)));
}

export function adjustSelectedVelocities(
  notes: readonly Note[],
  selectedIds: readonly string[],
  delta: number,
): Note[] {
  const selected = new Set(selectedIds);
  return notes.map((note) => selected.has(note.id)
    ? { ...note, velocity: clampVelocity(note.velocity + delta) }
    : note
  );
}

export function selectedVelocityRange(
  notes: readonly Note[],
  selectedIds: readonly string[],
): { minimum: number; maximum: number } | null {
  const selected = new Set(selectedIds);
  const velocities = notes
    .filter((note) => selected.has(note.id))
    .map((note) => note.velocity);
  if (velocities.length === 0) return null;
  return {
    minimum: Math.min(...velocities),
    maximum: Math.max(...velocities),
  };
}
