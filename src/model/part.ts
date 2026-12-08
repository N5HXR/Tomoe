import {
  defaultInstrumentIds,
  instrumentById,
  type InstrumentId,
} from '../lib/instruments';
import { cloneNotes, notesEqual, type Note } from './note';

export const MAX_PARTS = 8;

export const PART_COLORS = [
  '#D6A15F',
  '#6FA89A',
  '#9A86B8',
  '#C97868',
  '#7E9CC2',
  '#A8A36A',
  '#C184A6',
  '#78A879',
] as const;

export interface MidiOutputTarget {
  id: string;
  name: string;
  manufacturer: string;
}

export type PartVoice =
  | { type: 'fluidsynth'; instrumentId: InstrumentId }
  | { type: 'midi-output'; output: MidiOutputTarget };

export interface Part {
  id: string;
  name: string;
  instrumentId: InstrumentId | null;
  midiOutput: MidiOutputTarget | null;
  color: string;
  visible: boolean;
  notes: Note[];
}

export const partIsConfigured = (part: Part) =>
  part.instrumentId !== null || part.midiOutput !== null;

export function createInitialParts(
  activeInstrumentId: InstrumentId = 'piano',
  activeNotes: readonly Note[] = [],
): Part[] {
  return Array.from({ length: MAX_PARTS }, (_, index) => {
    const instrumentId = defaultInstrumentIds[index] ?? null;
    const instrument = instrumentById(instrumentId);
    return {
      id: instrumentId ? `part-${instrumentId}` : `part-${index + 1}`,
      name: instrument ? instrument.shortName ?? instrument.name : `Voice ${index + 1}`,
      instrumentId,
      midiOutput: null,
      color: PART_COLORS[index],
      visible: instrument !== null,
      notes: instrumentId === activeInstrumentId ? cloneNotes(activeNotes) : [],
    };
  });
}

export function fillPartSlots(parts: readonly Part[]): Part[] {
  const filled = cloneParts(parts).slice(0, MAX_PARTS);
  const ids = new Set(filled.map((part) => part.id));
  while (filled.length < MAX_PARTS) {
    const index = filled.length;
    let id = `part-${index + 1}`;
    while (ids.has(id)) id = `${id}-empty`;
    ids.add(id);
    filled.push({
      id,
      name: `Voice ${index + 1}`,
      instrumentId: null,
      midiOutput: null,
      color: PART_COLORS[index],
      visible: false,
      notes: [],
    });
  }
  return filled;
}

export function allPartNotes(parts: readonly Part[]): Note[] {
  return parts.flatMap((part) => part.notes);
}

export function cloneParts(parts: readonly Part[]): Part[] {
  return parts.map((part) => ({ ...part, notes: cloneNotes(part.notes) }));
}

export function replacePartNotes(
  parts: readonly Part[],
  partId: string,
  notes: readonly Note[],
): Part[] {
  return parts.map((part) =>
    part.id === partId ? { ...part, notes: cloneNotes(notes) } : part,
  );
}

export function notesOverlap(left: Note, right: Note): boolean {
  return (
    left.pitch === right.pitch &&
    left.start < right.start + right.duration &&
    right.start < left.start + left.duration
  );
}

export function findNoteCollision(
  notes: readonly Note[],
  candidate: Note,
): Note | null {
  return notes.find(
    (note) => note.id !== candidate.id && notesOverlap(note, candidate),
  ) ?? null;
}

export function hasPartNoteOverlaps(notes: readonly Note[]): boolean {
  const byPitch = new Map<number, Note[]>();
  for (const note of notes) {
    const samePitch = byPitch.get(note.pitch) ?? [];
    if (samePitch.some((other) => notesOverlap(other, note))) return true;
    samePitch.push(note);
    byPitch.set(note.pitch, samePitch);
  }
  return false;
}

export function partNotesEqual(left: readonly Part[], right: readonly Part[]): boolean {
  return (
    left.length === right.length &&
    left.every((part, index) =>
      part.id === right[index]?.id && notesEqual(part.notes, right[index].notes),
    )
  );
}
