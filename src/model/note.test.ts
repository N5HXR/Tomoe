import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTE_DURATION,
  GRID_TICKS,
  BAR_TICKS,
  createNote,
  deleteNote,
  moveNote,
  replaceNote,
  resizeNoteLeft,
  resizeNoteRight,
  setNoteEnd,
  occupiedBarCount,
  playbackEndTick,
  visibleBarCount,
} from './note';

describe('note editing', () => {
  it('creates a snapped quarter note inside the song', () => {
    expect(createNote('a', 60.4, 370)).toEqual({
      id: 'a',
      pitch: 60,
      start: GRID_TICKS,
      duration: DEFAULT_NOTE_DURATION,
      velocity: 100,
    });
  });

  it('allows a created note beyond the initial eight-bar view', () => {
    expect(createNote('a', 200, BAR_TICKS * 12)).toMatchObject({
      pitch: 127,
      start: BAR_TICKS * 12,
    });
  });

  it('moves a note by grid and semitone deltas', () => {
    const note = createNote('a', 60, 0);
    expect(moveNote(note, 370, 2)).toMatchObject({
      start: GRID_TICKS * 2,
      pitch: 62,
    });
  });

  it('does not move a note before zero or outside the MIDI range', () => {
    const note = createNote('a', 0, 0);
    expect(moveNote(note, -5000, -20)).toMatchObject({ start: 0, pitch: 0 });
    expect(moveNote(note, BAR_TICKS * 20, 200)).toMatchObject({
      start: BAR_TICKS * 20,
      pitch: 127,
    });
  });

  it('resizes the left edge while preserving the end', () => {
    const note = createNote('a', 60, 960);
    const resized = resizeNoteLeft(note, -GRID_TICKS);
    expect(resized.start).toBe(720);
    expect(resized.start + resized.duration).toBe(note.start + note.duration);
  });

  it('keeps at least one grid cell when either edge is resized', () => {
    const note = createNote('a', 60, 960);
    expect(resizeNoteLeft(note, BAR_TICKS).duration).toBe(GRID_TICKS);
    expect(resizeNoteRight(note, -BAR_TICKS).duration).toBe(GRID_TICKS);
  });

  it('draws a new note to a sixteenth-note endpoint', () => {
    const note = createNote('a', 60, GRID_TICKS * 2);
    expect(setNoteEnd(note, GRID_TICKS * 5.2).duration).toBe(GRID_TICKS * 3);
    expect(setNoteEnd(note, GRID_TICKS).duration).toBe(GRID_TICKS);
  });

  it('derives playback and view length from occupied measures', () => {
    const note = createNote('late', 60, BAR_TICKS * 10 + GRID_TICKS);
    expect(occupiedBarCount([note])).toBe(11);
    expect(playbackEndTick([note])).toBe(BAR_TICKS * 11);
    expect(visibleBarCount([note])).toBe(15);
  });

  it('replaces and deletes by stable identifier', () => {
    const first = createNote('a', 60, 0);
    const second = createNote('b', 62, 960);
    const changed = { ...first, pitch: 65 };
    expect(replaceNote([first, second], changed)).toEqual([changed, second]);
    expect(deleteNote([changed, second], 'a')).toEqual([second]);
  });
});
