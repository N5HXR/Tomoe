import { cloneNotes, notesEqual, type Note } from '../model/note';
import { replacePartNotes, type Part } from '../model/part';

interface PartEdit {
  partId: string;
  before: Note[];
  after: Note[];
}

export class PartHistory {
  private undoStack: PartEdit[] = [];
  private redoStack: PartEdit[] = [];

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

  commit(
    parts: readonly Part[],
    partId: string,
    before: readonly Note[],
    after: readonly Note[],
  ): Part[] {
    if (notesEqual(before, after)) return replacePartNotes(parts, partId, after);
    this.undoStack.push({
      partId,
      before: cloneNotes(before),
      after: cloneNotes(after),
    });
    this.redoStack = [];
    return replacePartNotes(parts, partId, after);
  }

  undo(parts: readonly Part[]): { parts: Part[]; partId: string | null } {
    const edit = this.undoStack.pop();
    if (!edit) return { parts: [...parts], partId: null };
    this.redoStack.push(edit);
    return {
      parts: replacePartNotes(parts, edit.partId, edit.before),
      partId: edit.partId,
    };
  }

  redo(parts: readonly Part[]): { parts: Part[]; partId: string | null } {
    const edit = this.redoStack.pop();
    if (!edit) return { parts: [...parts], partId: null };
    this.undoStack.push(edit);
    return {
      parts: replacePartNotes(parts, edit.partId, edit.after),
      partId: edit.partId,
    };
  }
}
