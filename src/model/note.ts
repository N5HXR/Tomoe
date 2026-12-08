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

export const snapTick = (tick: number) => Math.round(tick / GRID_TICKS) * GRID_TICKS;

export const floorTick = (tick: number) => Math.floor(tick / GRID_TICKS) * GRID_TICKS;

export function createNote(id: string, pitch: number, start: number): Note {
  return {
    id,
    pitch: clamp(Math.round(pitch), 0, 127),
    start: Math.max(0, floorTick(start)),
    duration: DEFAULT_NOTE_DURATION,
    velocity: DEFAULT_VELOCITY,
  };
}

export function setNoteEnd(note: Note, endTick: number): Note {
  return {
    ...note,
    duration: Math.max(GRID_TICKS, snapTick(endTick) - note.start),
  };
}

export function moveNote(note: Note, tickDelta: number, pitchDelta: number): Note {
  return {
    ...note,
    start: Math.max(0, note.start + snapTick(tickDelta)),
    pitch: clamp(note.pitch + Math.round(pitchDelta), 0, 127),
  };
}

export function resizeNoteLeft(note: Note, tickDelta: number): Note {
  const end = note.start + note.duration;
  const start = clamp(
    note.start + snapTick(tickDelta),
    0,
    end - GRID_TICKS,
  );

  return {
    ...note,
    start,
    duration: end - start,
  };
}

export function resizeNoteRight(note: Note, tickDelta: number): Note {
  const end = Math.max(
    note.start + GRID_TICKS,
    note.start + note.duration + snapTick(tickDelta),
  );

  return {
    ...note,
    duration: end - note.start,
  };
}

export function occupiedBarCount(notes: readonly Note[]): number {
  if (notes.length === 0) return 0;
  const finalNoteEnd = Math.max(...notes.map((note) => note.start + note.duration));
  return Math.ceil(finalNoteEnd / BAR_TICKS);
}

export function playbackEndTick(notes: readonly Note[]): number {
  return occupiedBarCount(notes) * BAR_TICKS;
}

export function visibleBarCount(notes: readonly Note[], playheadTick = 0): number {
  const playheadBars = Math.ceil(Math.max(0, playheadTick) / BAR_TICKS);
  return Math.max(
    INITIAL_VISIBLE_BARS,
    occupiedBarCount(notes) + TRAILING_VISIBLE_BARS,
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
