import { describe, expect, it } from 'vitest';
import { BAR_TICKS, createNote } from '../model/note';
import {
  harmonyFitForBar,
  harmonyFitForPitchClass,
  notesIntersectingBar,
} from './harmony';

describe('harmony lens', () => {
  it('treats every pitch class as safe in an empty measure', () => {
    expect(harmonyFitForBar([], 0)).toEqual(Array(12).fill(100));
  });

  it('maps a single tone to consonant and dissonant intervals', () => {
    const fit = harmonyFitForPitchClass(new Set([0]), 0);
    const fifth = harmonyFitForPitchClass(new Set([0]), 7);
    const semitone = harmonyFitForPitchClass(new Set([0]), 1);
    expect(fit).toBe(100);
    expect(fifth).toBe(95);
    expect(semitone).toBe(10);
  });

  it('counts notes that sound into a measure but excludes boundary endings', () => {
    const sustaining = { ...createNote('sustain', 60, 0), duration: BAR_TICKS + 240 };
    const endingAtBoundary = { ...createNote('end', 64, 0), duration: BAR_TICKS };
    const inside = createNote('inside', 67, BAR_TICKS + 240);
    expect(notesIntersectingBar([sustaining, endingAtBoundary, inside], 1))
      .toEqual([sustaining, inside]);
  });

  it('does not weight repeated octaves more heavily', () => {
    const oneC = harmonyFitForBar([createNote('c4', 60, 0)], 0);
    const threeCs = harmonyFitForBar([
      createNote('c3', 48, 0),
      createNote('c4', 60, 0),
      createNote('c5', 72, 0),
    ], 0);
    expect(threeCs).toEqual(oneC);
  });

  it('gives a modest bonus when a candidate completes a familiar chord', () => {
    const cAndE = new Set([0, 4]);
    expect(harmonyFitForPitchClass(cAndE, 7)).toBeGreaterThan(95);
    expect(harmonyFitForPitchClass(cAndE, 2)).toBeLessThan(80);
  });

  it('always treats an existing pitch class as safe to repeat', () => {
    expect(harmonyFitForPitchClass(new Set([0, 1, 6]), 1)).toBe(100);
  });
});
