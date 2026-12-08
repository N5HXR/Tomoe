import { describe, expect, it } from 'vitest';
import { createNote } from './note';
import {
  createInitialParts,
  findNoteCollision,
  hasPartNoteOverlaps,
} from './part';

describe('parts', () => {
  it('creates three configured voices and five empty slots', () => {
    const parts = createInitialParts();
    expect(parts.map((part) => part.instrumentId)).toEqual([
      'piano',
      'electric-piano',
      'warm-pad',
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(new Set(parts.map((part) => part.color)).size).toBe(8);
    expect(parts.slice(3).every((part) => !part.visible && part.notes.length === 0)).toBe(true);
  });

  it('detects same-pitch time overlap but allows adjacency and harmony', () => {
    const first = createNote('first', 60, 0);
    const overlap = { ...createNote('overlap', 60, 0), start: 720 };
    const adjacent = createNote('adjacent', 60, 960);
    const harmony = createNote('harmony', 64, 0);
    expect(findNoteCollision([first], overlap)?.id).toBe('first');
    expect(findNoteCollision([first], adjacent)).toBeNull();
    expect(findNoteCollision([first], harmony)).toBeNull();
    expect(hasPartNoteOverlaps([first, overlap])).toBe(true);
  });
});
