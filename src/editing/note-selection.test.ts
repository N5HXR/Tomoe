import { describe, expect, it } from 'vitest';
import { GRID_TICKS, type Note } from '../model/note';
import { duplicateSelectedNotes, moveSelectedNotes } from './note-selection';

const note = (id: string, pitch: number, start: number, duration = GRID_TICKS): Note => ({
  id,
  pitch,
  start,
  duration,
  velocity: 100,
});

describe('moveSelectedNotes', () => {
  it('moves a group while preserving relative timing and pitch', () => {
    const notes = [note('a', 60, GRID_TICKS), note('b', 64, GRID_TICKS * 3)];
    expect(moveSelectedNotes(notes, ['a', 'b'], GRID_TICKS, 2, 48, 84)).toEqual([
      note('a', 62, GRID_TICKS * 2),
      note('b', 66, GRID_TICKS * 4),
    ]);
  });

  it('clamps the whole group at the timeline and pitch boundaries', () => {
    const notes = [note('a', 49, GRID_TICKS), note('b', 52, GRID_TICKS * 2)];
    expect(moveSelectedNotes(notes, ['a', 'b'], -GRID_TICKS * 9, -6, 48, 84)).toEqual([
      note('a', 48, 0),
      note('b', 51, GRID_TICKS),
    ]);
  });

  it('rejects a group move that collides with an unselected note', () => {
    const notes = [
      note('moving', 60, 0, GRID_TICKS * 2),
      note('fixed', 60, GRID_TICKS * 2, GRID_TICKS * 2),
    ];
    expect(moveSelectedNotes(notes, ['moving'], GRID_TICKS, 0, 48, 84)).toBeNull();
  });
});

describe('duplicateSelectedNotes', () => {
  it('copies only the selection with fresh stable identifiers', () => {
    const notes = [note('a', 60, 0), note('b', 64, GRID_TICKS)];
    let nextId = 0;
    const result = duplicateSelectedNotes(notes, ['b'], () => `copy-${++nextId}`);
    expect(result.duplicateIds).toEqual(['copy-1']);
    expect(result.duplicates).toEqual([{ ...notes[1], id: 'copy-1' }]);
  });
});
