import { describe, expect, it } from 'vitest';
import {
  barTicks,
  beatTicks,
  gridTicks,
  normalizeSongSettings,
  quarterNoteBpm,
  type SongSettings,
} from './song';

describe('song settings', () => {
  it('derives beat, bar, and grid timing from the meter', () => {
    const song: SongSettings = {
      numerator: 6,
      denominator: 8,
      gridDenominator: 16,
      bpm: 90,
    };
    expect(beatTicks(song)).toBe(480);
    expect(barTicks(song)).toBe(2880);
    expect(gridTicks(song)).toBe(240);
    expect(quarterNoteBpm(song)).toBe(45);
  });

  it('keeps settings inside the supported musical range', () => {
    expect(normalizeSongSettings({
      numerator: 99,
      denominator: 8,
      gridDenominator: 4,
      bpm: 900,
    })).toEqual({
      numerator: 16,
      denominator: 8,
      gridDenominator: 8,
      bpm: 300,
    });
  });
});
