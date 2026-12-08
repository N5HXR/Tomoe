import { describe, expect, it } from 'vitest';
import { createNote } from '../model/note';
import { createInitialParts } from '../model/part';
import { PartHistory } from './part-history';

describe('PartHistory', () => {
  it('undoes edits globally without changing part visibility', () => {
    const history = new PartHistory();
    let parts = createInitialParts();
    const piano = parts[0];
    parts = history.commit(parts, piano.id, [], [createNote('a', 60, 0)]);
    parts = parts.map((part) => ({ ...part, visible: false }));
    const result = history.undo(parts);
    expect(result.partId).toBe(piano.id);
    expect(result.parts[0].notes).toEqual([]);
    expect(result.parts.every((part) => !part.visible)).toBe(true);
  });
});
