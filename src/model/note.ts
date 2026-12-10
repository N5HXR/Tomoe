export const TICKS_PER_BEAT = 960;
export const BEATS_PER_BAR = 4;
export const BAR_TICKS = TICKS_PER_BEAT * BEATS_PER_BAR;
export const INITIAL_VISIBLE_BARS = 8;
export const TRAILING_VISIBLE_BARS = 4;
export const GRID_TICKS = TICKS_PER_BEAT / 4;
export const DEFAULT_NOTE_DURATION = TICKS_PER_BEAT;
export const DEFAULT_VELOCITY = 100;

export interface Note {
  id: string;
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
}

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export const snapTick = (tick: number, gridTicks = GRID_TICKS) =>
  Math.round(tick / gridTicks) * gridTicks;

export const floorTick = (tick: number, gridTicks = GRID_TICKS) =>
  Math.floor(tick / gridTicks) * gridTicks;

export function createNote(id: string, pitch: number, start: number, gridTicks = GRID_TICKS): Note {
  return {
    id,
    pitch: clamp(Math.round(pitch), 0, 127),
    start: Math.max(0, floorTick(start, gridTicks)),
    duration: Math.max(DEFAULT_NOTE_DURATION, gridTicks),
    velocity: DEFAULT_VELOCITY,
  };
}

export function setNoteEnd(note: Note, endTick: number, gridTicks = GRID_TICKS): Note {
  return {
    ...note,
    duration: Math.max(gridTicks, snapTick(endTick, gridTicks) - note.start),
  };
}

export function moveNote(note: Note, tickDelta: number, pitchDelta: number, gridTicks = GRID_TICKS): Note {
  return {
    ...note,
    start: Math.max(0, note.start + snapTick(tickDelta, gridTicks)),
    pitch: clamp(note.pitch + Math.round(pitchDelta), 0, 127),
  };
}

export function resizeNoteLeft(note: Note, tickDelta: number, gridTicks = GRID_TICKS): Note {
  const end = note.start + note.duration;
  const start = clamp(
    note.start + snapTick(tickDelta, gridTicks),
    0,
    end - gridTicks,
  );

  return {
    ...note,
    start,
    duration: end - start,
  };
}

export function resizeNoteRight(note: Note, tickDelta: number, gridTicks = GRID_TICKS): Note {
  const end = Math.max(
    note.start + gridTicks,
    note.start + note.duration + snapTick(tickDelta, gridTicks),
  );

  return {
    ...note,
    duration: end - note.start,
  };
}

export function occupiedBarCount(notes: readonly Note[], barTicks = BAR_TICKS): number {
  if (notes.length === 0) return 0;
  const finalNoteEnd = Math.max(...notes.map((note) => note.start + note.duration));
  return Math.ceil(finalNoteEnd / barTicks);
}

export function playbackEndTick(notes: readonly Note[], barTicks = BAR_TICKS): number {
  return occupiedBarCount(notes, barTicks) * barTicks;
}

export function visibleBarCount(notes: readonly Note[], playheadTick = 0, barTicks = BAR_TICKS): number {
  const playheadBars = Math.ceil(Math.max(0, playheadTick) / barTicks);
  return Math.max(
    INITIAL_VISIBLE_BARS,
    occupiedBarCount(notes, barTicks) + TRAILING_VISIBLE_BARS,
    playheadBars + 1,
  );
}

export function replaceNote(notes: readonly Note[], replacement: Note): Note[] {
  return notes.map((note) => (note.id === replacement.id ? replacement : note));
}

export function deleteNote(notes: readonly Note[], id: string): Note[] {
  return notes.filter((note) => note.id !== id);
}

export function notesEqual(left: readonly Note[], right: readonly Note[]): boolean {
  return (
    left.length === right.length &&
    left.every((note, index) => {
      const other = right[index];
      return (
        note.id === other.id &&
        note.pitch === other.pitch &&
        note.start === other.start &&
        note.duration === other.duration &&
        note.velocity === other.velocity
      );
    })
  );
}

export function cloneNotes(notes: readonly Note[]): Note[] {
  return notes.map((note) => ({ ...note }));
}
