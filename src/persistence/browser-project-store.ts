import { parseProject, serializeProject, type TomoeProject } from './project-file';

const KEY_PREFIX = 'tomoe.project.v1.';

const projectKey = (name: string) => `${KEY_PREFIX}${name.trim().toLocaleLowerCase()}`;

export interface AudioBlobStore {
  get(projectName: string, assetId: string): Promise<Blob | null>;
  put(projectName: string, assetId: string, blob: Blob): Promise<void>;
  delete(projectName: string, assetId: string): Promise<void>;
}

export class IndexedDbAudioBlobStore implements AudioBlobStore {
  private readonly databaseName = 'tomoe-audio-v1';
  private readonly storeName = 'takes';

  async get(projectName: string, assetId: string): Promise<Blob | null> {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const request = database
        .transaction(this.storeName, 'readonly')
        .objectStore(this.storeName)
        .get(this.key(projectName, assetId));
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error('Browser audio could not be read.'));
    });
  }

  async put(projectName: string, assetId: string, blob: Blob): Promise<void> {
    const database = await this.open();
    await this.complete(
      database.transaction(this.storeName, 'readwrite'),
      (store) => store.put(blob, this.key(projectName, assetId)),
    );
  }

  async delete(projectName: string, assetId: string): Promise<void> {
    const database = await this.open();
    await this.complete(
      database.transaction(this.storeName, 'readwrite'),
      (store) => store.delete(this.key(projectName, assetId)),
    );
  }

  private key(projectName: string, assetId: string) {
    return `${projectKey(projectName)}::${assetId}`;
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(this.storeName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Browser audio storage could not open.'));
    });
  }

  private complete(
    transaction: IDBTransaction,
    operation: (store: IDBObjectStore) => IDBRequest,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      operation(transaction.objectStore(this.storeName));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(
        transaction.error ?? new Error('Browser audio could not be saved.'),
      );
      transaction.onabort = () => reject(
        transaction.error ?? new Error('Browser audio storage was interrupted.'),
      );
    });
  }
}

export class BrowserProjectStore {
  constructor(
    private readonly storage: Storage = window.localStorage,
    private readonly audioStorage: AudioBlobStore = new IndexedDbAudioBlobStore(),
  ) {}

  get(name: string): TomoeProject | null {
    const text = this.storage.getItem(projectKey(name));
    return text ? parseProject(text) : null;
  }

  async load(name: string): Promise<{ project: TomoeProject; audioBlobs: Map<string, Blob> } | null> {
    const project = this.get(name);
    if (!project) return null;
    const audioBlobs = new Map<string, Blob>();
    for (const take of project.audio.takes) {
      const blob = await this.audioStorage.get(project.metadata.name, take.assetId);
      if (!blob) throw new Error(`That browser save is missing “${take.name}”.`);
      audioBlobs.set(take.assetId, blob);
    }
    return { project, audioBlobs };
  }

  async save(
    document: TomoeProject,
    audioBlobs: ReadonlyMap<string, Blob>,
    replace = false,
  ): Promise<void> {
    const key = projectKey(document.metadata.name);
    const existing = this.get(document.metadata.name);
    if (!replace && existing) {
      throw new Error(`A browser save named “${document.metadata.name}” already exists.`);
    }
    for (const take of document.audio.takes) {
      const blob = audioBlobs.get(take.assetId);
      if (!blob) throw new Error(`The audio layer “${take.name}” is missing its recording.`);
      await this.audioStorage.put(document.metadata.name, take.assetId, blob);
    }
    this.storage.setItem(key, serializeProject(document));
    const currentIds = new Set(document.audio.takes.map((take) => take.assetId));
    for (const previousTake of existing?.audio.takes ?? []) {
      if (!currentIds.has(previousTake.assetId)) {
        await this.audioStorage.delete(existing!.metadata.name, previousTake.assetId);
      }
    }
  }

  list(): TomoeProject[] {
    const projects: TomoeProject[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(KEY_PREFIX)) continue;
      const text = this.storage.getItem(key);
      if (!text) continue;
      try {
        projects.push(parseProject(text));
      } catch {
        // Keep one damaged browser entry from hiding valid projects.
      }
    }
    return projects.sort((left, right) =>
      right.metadata.updatedAt.localeCompare(left.metadata.updatedAt),
    );
  }
}
