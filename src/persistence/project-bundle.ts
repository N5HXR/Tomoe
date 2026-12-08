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
  audioBlob: Blob | null;
}

function audioPath(project: TomoeProject): string | null {
  const take = project.audio.take;
  if (!take) return null;
  const extension = take.mimeType.includes('webm') ? 'webm' : 'audio';
  return `audio/${take.assetId}.${extension}`;
}

export async function createProjectBundle(
  project: TomoeProject,
  audioBlob: Blob | null,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {
    [MANIFEST_PATH]: strToU8(serializeProject(project)),
  };
  const path = audioPath(project);
  if (path) {
    if (!audioBlob || audioBlob.size === 0) {
      throw new Error('The project audio take is missing its recording.');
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
    if (project.audio.take) {
      throw new Error('This audio project is missing its bundled recording.');
    }
    return { project, audioBlob: null };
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
  const path = audioPath(project);
  if (!path) return { project, audioBlob: null };
  const audio = files[path];
  if (!audio?.length) throw new Error('The Tomoe project bundle has no recorded audio take.');
  return {
    project,
    audioBlob: new Blob([arrayBuffer(audio)], { type: project.audio.take?.mimeType }),
  };
}
