import { describe, expect, it } from 'vitest';
import { createNote, type Note } from '../model/note';
import { NoteHistory } from './note-history';

describe('NoteHistory', () => {
  it('undoes and redoes exact note collections', () => {
    const history = new NoteHistory();
    const empty: Note[] = [];
    const one = history.commit(empty, [createNote('a', 60, 0)]);
    const two = history.commit(one, [...one, createNote('b', 62, 960)]);

    expect(history.undo(two)).toEqual(one);
    expect(history.redo(one)).toEqual(two);
  });

  it('clears redo history when a new edit is committed', () => {
    const history = new NoteHistory();
    const one = history.commit([], [createNote('a', 60, 0)]);
    history.undo(one);
    history.commit([], [createNote('b', 64, 0)]);

    expect(history.canRedo).toBe(false);
  });

  it('does not add unchanged previews to history', () => {
    const history = new NoteHistory();
    const notes = [createNote('a', 60, 0)];
    history.commit(notes, notes);
    expect(history.canUndo).toBe(false);
  });

  it('returns defensive copies from history', () => {
    const history = new NoteHistory();
    const one = history.commit([], [createNote('a', 60, 0)]);
    const emptyAgain = history.undo(one);
    one[0].pitch = 99;
    expect(history.redo(emptyAgain)[0].pitch).toBe(60);
  });

  it('clears undo and redo when a different project is opened', () => {
    const history = new NoteHistory();
    const one = history.commit([], [createNote('a', 60, 0)]);
    history.undo(one);
    history.clear();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });
});
