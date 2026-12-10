import { describe, expect, it } from 'vitest';
import type { Note } from '../model/note';
import {
  adjustSelectedVelocities,
  clampVelocity,
  selectedVelocityRange,
} from './velocity';

const notes: Note[] = [
  { id: 'quiet', pitch: 60, start: 0, duration: 960, velocity: 4 },
  { id: 'middle', pitch: 64, start: 960, duration: 960, velocity: 72 },
  { id: 'loud', pitch: 67, start: 1920, duration: 960, velocity: 124 },
];

describe('velocity editing', () => {
  it('keeps MIDI velocities in the audible 1–127 range', () => {
    expect(clampVelocity(-20)).toBe(1);
    expect(clampVelocity(64.6)).toBe(65);
    expect(clampVelocity(200)).toBe(127);
  });

  it('applies one delta independently and clamps each selected note', () => {
    const adjusted = adjustSelectedVelocities(notes, ['quiet', 'loud'], 8);
    expect(adjusted.map((note) => note.velocity)).toEqual([12, 72, 127]);
    expect(adjustSelectedVelocities(adjusted, ['quiet', 'loud'], -8)
      .map((note) => note.velocity)).toEqual([4, 72, 119]);
  });

  it('summarizes uniform and mixed selections', () => {
    expect(selectedVelocityRange(notes, ['middle'])).toEqual({ minimum: 72, maximum: 72 });
    expect(selectedVelocityRange(notes, ['quiet', 'loud'])).toEqual({ minimum: 4, maximum: 124 });
    expect(selectedVelocityRange(notes, ['missing'])).toBeNull();
  });
});
