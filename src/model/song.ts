import { TICKS_PER_BEAT } from './note';

export const METER_DENOMINATORS = [2, 4, 8, 16] as const;
export const GRID_DENOMINATORS = [2, 4, 8, 16, 32] as const;
export const MIN_BPM = 30;
export const MAX_BPM = 300;

export type MeterDenominator = typeof METER_DENOMINATORS[number];
export type GridDenominator = typeof GRID_DENOMINATORS[number];

export interface SongSettings {
  numerator: number;
  denominator: MeterDenominator;
  gridDenominator: GridDenominator;
  bpm: number;
}

export const DEFAULT_SONG_SETTINGS: SongSettings = {
  numerator: 4,
  denominator: 4,
  gridDenominator: 16,
  bpm: 120,
};

export const beatTicks = (song: SongSettings) =>
  TICKS_PER_BEAT * (4 / song.denominator);

export const barTicks = (song: SongSettings) => song.numerator * beatTicks(song);

export const gridTicks = (song: SongSettings) =>
  TICKS_PER_BEAT * (4 / song.gridDenominator);

// The transport stores quarter-note ticks, while the displayed BPM follows
// the meter's denominator (for example, eighth-note pulses in 3/8).
export const quarterNoteBpm = (song: SongSettings) =>
  song.bpm * (4 / song.denominator);

export const gridLabel = (song: SongSettings) => `1/${song.gridDenominator}`;

export const clampBpm = (value: number) =>
  Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value)));

export function normalizeSongSettings(song: SongSettings): SongSettings {
  const denominator = METER_DENOMINATORS.includes(song.denominator)
    ? song.denominator
    : DEFAULT_SONG_SETTINGS.denominator;
  const availableGrids = GRID_DENOMINATORS.filter((value) => value >= denominator);
  const gridDenominator = availableGrids.includes(song.gridDenominator)
    ? song.gridDenominator
    : availableGrids[0];
  return {
    numerator: Math.min(16, Math.max(1, Math.round(song.numerator))),
    denominator,
    gridDenominator,
    bpm: clampBpm(song.bpm),
  };
}
