import { describe, expect, it } from 'vitest';
import { BAR_TICKS, GRID_TICKS } from '../model/note';
import { finishRecordedNote } from './midi-recording';

const pending = (onsetSeconds: number) => ({
  id: 'recorded',
  pitch: 64,
  velocity: 83,
  onsetSeconds,
});

describe('finishRecordedNote', () => {
  it('snaps onset and release independently to the nearest sixteenth', () => {
    expect(finishRecordedNote(pending(0.07), 0.56)).toEqual({
      id: 'recorded',
      pitch: 64,
      velocity: 83,
      start: GRID_TICKS,
      duration: GRID_TICKS * 3,
    });
  });

  it('gives a quickly tapped note one sixteenth of duration', () => {
    expect(finishRecordedNote(pending(0.01), 0.02)?.duration).toBe(GRID_TICKS);
  });

  it('records beyond the former eight-bar boundary', () => {
    const note = finishRecordedNote(pending(15.9), 18);
    expect(note?.start).toBe(BAR_TICKS * 8 - GRID_TICKS);
    expect(note?.duration).toBe(BAR_TICKS + GRID_TICKS);
  });

  it('places a focused recording relative to its selected start measure', () => {
    const recordingStart = BAR_TICKS * 39;
    const note = finishRecordedNote(pending(0.07), 0.56, 120, recordingStart);

    expect(note).toEqual({
      id: 'recorded',
      pitch: 64,
      velocity: 83,
      start: recordingStart + GRID_TICKS,
      duration: GRID_TICKS * 3,
    });
  });
});
