import { describe, expect, it } from 'vitest';
import { BrowserProjectStore, type AudioBlobStore } from './browser-project-store';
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
  it('prevents duplicate names unless replacement is explicit', async () => {
    const store = new BrowserProjectStore(new MemoryStorage(), new MemoryAudioStore());
    await store.save(project('Evening song', '2026-12-01T00:00:00Z'), new Map());
    await expect(
      store.save(project('EVENING SONG', '2026-12-02T00:00:00Z'), new Map()),
    ).rejects.toThrow('already exists');

    await store.save(project('EVENING SONG', '2026-12-02T00:00:00Z'), new Map(), true);
    expect(store.list()).toHaveLength(1);
    expect(store.get('evening song')?.metadata.name).toBe('EVENING SONG');
  });

  it('lists the most recently updated project first', async () => {
    const store = new BrowserProjectStore(new MemoryStorage(), new MemoryAudioStore());
    await store.save(project('Older', '2026-12-01T00:00:00Z'), new Map());
    await store.save(project('Newer', '2026-12-03T00:00:00Z'), new Map());
    expect(store.list().map((item) => item.metadata.name)).toEqual(['Newer', 'Older']);
  });

  it('keeps a browser-saved audio blob with its project manifest', async () => {
    const audioStorage = new MemoryAudioStore();
    const store = new BrowserProjectStore(new MemoryStorage(), audioStorage);
    const document = createProjectDocument({
      name: 'Sung idea',
      parts: createInitialParts(),
      activePartId: 'part-piano',
      useMidiVelocity: true,
      audioTakes: [{
        assetId: 'take-1',
        name: 'Vocal',
        startTick: 0,
        durationSeconds: 3,
        gainDb: 15,
        muted: false,
        mimeType: 'audio/webm',
      }],
    });
    const blob = new Blob(['audio'], { type: 'audio/webm' });

    await store.save(document, new Map([['take-1', blob]]));
    const loaded = await store.load('sung idea');
    expect(loaded?.project.audio.takes[0]?.gainDb).toBe(15);
    expect(await loaded?.audioBlobs.get('take-1')?.text()).toBe('audio');
  });
});

class MemoryAudioStore implements AudioBlobStore {
  private values = new Map<string, Blob>();
  get(projectName: string, assetId: string) {
    return Promise.resolve(this.values.get(`${projectName.toLowerCase()}::${assetId}`) ?? null);
  }
  put(projectName: string, assetId: string, blob: Blob) {
    this.values.set(`${projectName.toLowerCase()}::${assetId}`, blob);
    return Promise.resolve();
  }
  delete(projectName: string, assetId: string) {
    this.values.delete(`${projectName.toLowerCase()}::${assetId}`);
    return Promise.resolve();
  }
}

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
