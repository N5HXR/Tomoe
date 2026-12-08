import { describe, expect, it } from 'vitest';
import { BAR_TICKS } from '../model/note';
import {
  audioEndTick,
  audioPlaybackWindow,
  dbToGain,
  waveformPeaks,
} from './audio-track';

describe('audio track placement', () => {
  it('derives the take end from its musical start and recorded duration', () => {
    expect(audioEndTick(BAR_TICKS * 39, 4, 120)).toBe(BAR_TICKS * 41);
  });

  it('delays a take when playback begins before it', () => {
    expect(audioPlaybackWindow(BAR_TICKS * 4, 8, BAR_TICKS * 2, 120)).toEqual({
      delaySeconds: 4,
      offsetSeconds: 0,
    });
  });

  it('starts inside a take when playback begins after its start', () => {
    expect(audioPlaybackWindow(BAR_TICKS * 4, 8, BAR_TICKS * 6, 120)).toEqual({
      delaySeconds: 0,
      offsetSeconds: 4,
    });
  });

  it('omits a take that has already ended', () => {
    expect(audioPlaybackWindow(BAR_TICKS * 4, 4, BAR_TICKS * 6, 120)).toBeNull();
  });

  it('converts decibel level adjustments to linear playback gain', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(6)).toBeCloseTo(1.995, 3);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
  });

  it('builds a compact peak envelope across every audio channel', () => {
    const left = new Float32Array([0.1, -0.4, 0.2, 0.1]);
    const right = new Float32Array([0.2, 0.3, -0.8, 0.2]);
    expect(waveformPeaks([left, right], 2)).toEqual([
      expect.closeTo(0.4),
      expect.closeTo(0.8),
    ]);
  });
});
