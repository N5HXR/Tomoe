import { parseProject, serializeProject, type TomoeProject } from './project-file';

const KEY_PREFIX = 'tomoe.project.v1.';

const projectKey = (name: string) => `${KEY_PREFIX}${name.trim().toLocaleLowerCase()}`;

export class BrowserProjectStore {
  constructor(private readonly storage: Storage = window.localStorage) {}

  get(name: string): TomoeProject | null {
    const text = this.storage.getItem(projectKey(name));
    return text ? parseProject(text) : null;
  }

  save(document: TomoeProject, replace = false): void {
    const key = projectKey(document.metadata.name);
    if (!replace && this.storage.getItem(key) !== null) {
      throw new Error(`A browser save named “${document.metadata.name}” already exists.`);
    }
    this.storage.setItem(key, serializeProject(document));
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
