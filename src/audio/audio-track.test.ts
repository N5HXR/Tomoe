import { describe, expect, it } from 'vitest';
import { BAR_TICKS } from '../model/note';
import { audioEndTick, audioPlaybackWindow } from './audio-track';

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
});
