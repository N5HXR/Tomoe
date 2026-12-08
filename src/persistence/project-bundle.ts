import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  parseProject,
  serializeProject,
  type TomoeProject,
} from './project-file';

const MANIFEST_PATH = 'project.json';

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export interface LoadedProjectAsset {
  project: TomoeProject;
  audioBlobs: Map<string, Blob>;
}

function audioPath(take: TomoeProject['audio']['takes'][number]): string {
  const extension = take.mimeType.includes('webm') ? 'webm' : 'audio';
  return `audio/${take.assetId}.${extension}`;
}

export async function createProjectBundle(
  project: TomoeProject,
  audioBlobs: ReadonlyMap<string, Blob>,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {
    [MANIFEST_PATH]: strToU8(serializeProject(project)),
  };
  for (const take of project.audio.takes) {
    const path = audioPath(take);
    const audioBlob = audioBlobs.get(take.assetId);
    if (!audioBlob || audioBlob.size === 0) {
      throw new Error(`The audio layer “${take.name}” is missing its recording.`);
    }
    files[path] = new Uint8Array(await audioBlob.arrayBuffer());
  }
  return new Blob([arrayBuffer(zipSync(files, { level: 0 }))], { type: 'application/zip' });
}

export async function loadProjectFile(file: File): Promise<LoadedProjectAsset> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) {
    const project = parseProject(strFromU8(bytes));
    if (project.audio.takes.length > 0) {
      throw new Error('This audio project is missing its bundled recordings.');
    }
    return { project, audioBlobs: new Map() };
  }

  let files: ReturnType<typeof unzipSync>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('This Tomoe project bundle is damaged or incomplete.');
  }
  const manifest = files[MANIFEST_PATH];
  if (!manifest) throw new Error('The Tomoe project bundle has no project.json manifest.');
  const project = parseProject(strFromU8(manifest));
  const audioBlobs = new Map<string, Blob>();
  for (const take of project.audio.takes) {
    const audio = files[audioPath(take)];
    if (!audio?.length) {
      throw new Error(`The Tomoe project bundle has no recording for “${take.name}”.`);
    }
    audioBlobs.set(take.assetId, new Blob([arrayBuffer(audio)], { type: take.mimeType }));
  }
  return { project, audioBlobs };
}
