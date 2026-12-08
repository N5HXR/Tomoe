import { describe, expect, it } from 'vitest';
import { BrowserProjectStore } from './browser-project-store';
import { createProjectDocument } from './project-file';
import { createInitialParts } from '../model/part';

const project = (name: string, timestamp: string) =>
  createProjectDocument({
    name,
    parts: createInitialParts(),
    activePartId: 'part-piano',
    useMidiVelocity: true,
  }, new Date(timestamp));

describe('BrowserProjectStore', () => {
  it('prevents duplicate names unless replacement is explicit', () => {
    const store = new BrowserProjectStore(new MemoryStorage());
    store.save(project('Evening song', '2026-12-01T00:00:00Z'));
    expect(() =>
      store.save(project('EVENING SONG', '2026-12-02T00:00:00Z')),
    ).toThrow('already exists');

    store.save(project('EVENING SONG', '2026-12-02T00:00:00Z'), true);
    expect(store.list()).toHaveLength(1);
    expect(store.get('evening song')?.metadata.name).toBe('EVENING SONG');
  });

  it('lists the most recently updated project first', () => {
    const store = new BrowserProjectStore(new MemoryStorage());
    store.save(project('Older', '2026-12-01T00:00:00Z'));
    store.save(project('Newer', '2026-12-03T00:00:00Z'));
    expect(store.list().map((item) => item.metadata.name)).toEqual(['Newer', 'Older']);
  });
});

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}
