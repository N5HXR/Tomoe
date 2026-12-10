import { snapTick, type Note } from '../model/note';
import { hasPartNoteOverlaps } from '../model/part';

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export function duplicateSelectedNotes(
  notes: readonly Note[],
  selectedIds: readonly string[],
  createId: () => string,
): { duplicates: Note[]; duplicateIds: string[] } {
  const selected = new Set(selectedIds);
  const duplicates = notes
    .filter((note) => selected.has(note.id))
    .map((note) => ({ ...note, id: createId() }));
  return {
    duplicates,
    duplicateIds: duplicates.map((note) => note.id),
  };
}

export function moveSelectedNotes(
  notes: readonly Note[],
  selectedIds: readonly string[],
  tickDelta: number,
  pitchDelta: number,
  minimumPitch: number,
  maximumPitch: number,
  gridTicks?: number,
): Note[] | null {
  const selected = new Set(selectedIds);
  const moving = notes.filter((note) => selected.has(note.id));
  if (moving.length === 0) return [...notes];

  const earliestStart = Math.min(...moving.map((note) => note.start));
  const lowestPitch = Math.min(...moving.map((note) => note.pitch));
  const highestPitch = Math.max(...moving.map((note) => note.pitch));
  const boundedTickDelta = Math.max(-earliestStart, snapTick(tickDelta, gridTicks));
  const boundedPitchDelta = clamp(
    Math.round(pitchDelta),
    minimumPitch - lowestPitch,
    maximumPitch - highestPitch,
  );

  const moved = notes.map((note) =>
    selected.has(note.id)
      ? {
          ...note,
          start: note.start + boundedTickDelta,
          pitch: note.pitch + boundedPitchDelta,
        }
      : note,
  );

  return hasPartNoteOverlaps(moved) ? null : moved;
}
