import { describe, expect, it } from 'vitest';
import { BAR_TICKS, createNote } from '../model/note';
import {
  buildPlaybackEvents,
  secondsToTicks,
  songDurationSeconds,
  ticksToSeconds,
} from './schedule';

describe('transport schedule', () => {
  it('converts musical ticks at the selected tempo', () => {
    expect(ticksToSeconds(960, 120)).toBe(0.5);
    expect(secondsToTicks(0.5, 120)).toBe(960);
  });

  it('derives duration from the last occupied measure', () => {
    const note = createNote('late', 60, BAR_TICKS * 11);
    expect(songDurationSeconds([note], 120)).toBe(24);
    expect(secondsToTicks(songDurationSeconds([note], 120), 120)).toBe(BAR_TICKS * 12);
  });

  it('builds ordered millisecond events independent of note insertion order', () => {
    const later = createNote('later', 64, 960);
    const high = createNote('high', 67, 0);
    const low = createNote('low', 60, 0);

    expect(buildPlaybackEvents([{ id: 'part-piano', notes: [later, high, low] }], 120)).toEqual([
      {
        id: 'low',
        partId: 'part-piano',
        pitch: 60,
        velocity: 100,
        startMs: 0,
        durationMs: 500,
      },
      {
        id: 'high',
        partId: 'part-piano',
        pitch: 67,
        velocity: 100,
        startMs: 0,
        durationMs: 500,
      },
      {
        id: 'later',
        partId: 'part-piano',
        pitch: 64,
        velocity: 100,
        startMs: 500,
        durationMs: 500,
      },
    ]);
  });

  it('retains part ownership for concurrent events', () => {
    const piano = createNote('piano-note', 60, 0);
    const pad = createNote('pad-note', 60, 0);
    const events = buildPlaybackEvents([
      { id: 'part-pad', notes: [pad] },
      { id: 'part-piano', notes: [piano] },
    ]);
    expect(events.map((event) => [event.id, event.partId])).toEqual([
      ['pad-note', 'part-pad'],
      ['piano-note', 'part-piano'],
    ]);
  });

  it('starts playback at a measure cue and retains sustaining note tails', () => {
    const cue = BAR_TICKS * 2;
    const ended = { ...createNote('ended', 55, 0), duration: cue };
    const sustaining = {
      ...createNote('sustaining', 60, cue - 960),
      duration: 1920,
    };
    const later = createNote('later', 64, cue + 960);

    expect(buildPlaybackEvents([
      { id: 'part-piano', notes: [ended, sustaining, later] },
    ], 120, cue)).toEqual([
      {
        id: 'sustaining',
        partId: 'part-piano',
        pitch: 60,
        velocity: 100,
        startMs: 0,
        durationMs: 500,
      },
      {
        id: 'later',
        partId: 'part-piano',
        pitch: 64,
        velocity: 100,
        startMs: 500,
        durationMs: 500,
      },
    ]);
  });
});
