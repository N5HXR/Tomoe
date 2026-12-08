import { cloneNotes, notesEqual, type Note } from '../model/note';

export class NoteHistory {
  private undoStack: Note[][] = [];
  private redoStack: Note[][] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  commit(before: readonly Note[], after: readonly Note[]): Note[] {
    if (notesEqual(before, after)) {
      return cloneNotes(after);
    }

    this.undoStack.push(cloneNotes(before));
    this.redoStack = [];
    return cloneNotes(after);
  }

  undo(current: readonly Note[]): Note[] {
    const previous = this.undoStack.pop();
    if (!previous) {
      return cloneNotes(current);
    }

    this.redoStack.push(cloneNotes(current));
    return cloneNotes(previous);
  }

  redo(current: readonly Note[]): Note[] {
    const next = this.redoStack.pop();
    if (!next) {
      return cloneNotes(current);
    }

    this.undoStack.push(cloneNotes(current));
    return cloneNotes(next);
  }
}
