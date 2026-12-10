import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { createInitialParts } from '../model/part';
import { createProjectDocument } from './project-file';
import { serializeProject } from './project-file';
import { createProjectBundle, loadProjectFile } from './project-bundle';

const project = () => createProjectDocument({
  name: 'Audio sketch',
  parts: createInitialParts(),
  activePartId: 'part-piano',
  useMidiVelocity: true,
  audioTakes: [
    {
      assetId: 'take-1', name: 'Chimes', startTick: 3840, durationSeconds: 2.5,
      gainDb: 15, muted: false, mimeType: 'audio/webm;codecs=opus',
    },
    {
      assetId: 'take-2', name: 'Pad', startTick: 0, durationSeconds: 4,
      gainDb: 0, muted: true, mimeType: 'audio/webm;codecs=opus',
    },
  ],
});

describe('Tomoe project bundles', () => {
  it('round-trips the readable manifest and binary audio as one file', async () => {
    const blobs = new Map([
      ['take-1', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' })],
      ['take-2', new Blob([new Uint8Array([5, 6])], { type: 'audio/webm' })],
    ]);
    const bundle = await createProjectBundle(project(), blobs);
    const loaded = await loadProjectFile(
      new File([bundle], 'Audio sketch.tomoe.zip', { type: bundle.type }),
    );

    expect(loaded.project.audio.takes).toHaveLength(2);
    expect(loaded.project.audio.takes[0]).toMatchObject({ assetId: 'take-1', gainDb: 15 });
    expect(new Uint8Array(await loaded.audioBlobs.get('take-1')!.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
    expect((await loaded.audioBlobs.get('take-2')!.arrayBuffer()).byteLength).toBe(2);
  });

  it('rejects an audio manifest when the recording is missing', async () => {
    await expect(createProjectBundle(project(), new Map())).rejects.toThrow('missing its recording');
  });

  it('continues to open plaintext note-only project files', async () => {
    const noteOnly = createProjectDocument({
      name: 'Legacy-style file',
      parts: createInitialParts(),
      activePartId: 'part-piano',
      useMidiVelocity: true,
    });
    const loaded = await loadProjectFile(new File(
      [serializeProject(noteOnly)],
      'Legacy-style file.tomoe.json',
      { type: 'application/json' },
    ));
    expect(loaded.project.metadata.name).toBe('Legacy-style file');
    expect(loaded.audioBlobs.size).toBe(0);
  });

  it('opens a version 6 bundle as one named audio layer', async () => {
    const current = project();
    const original = current.audio.takes[0];
    const version6 = {
      ...current,
      version: 6,
      song: {
        beatsPerBar: 4,
        bpm: 120,
        grid: '1/16',
        playbackEnd: 'last-occupied-bar',
      },
      audio: { take: Object.fromEntries(
        Object.entries(original).filter(([key]) => key !== 'name'),
      ) },
    };
    const archive = zipSync({
      'project.json': strToU8(JSON.stringify(version6)),
      'audio/take-1.webm': new Uint8Array([9, 8, 7]),
    });
    const archiveBytes = new Uint8Array(archive.byteLength);
    archiveBytes.set(archive);
    const loaded = await loadProjectFile(
      new File([archiveBytes.buffer], 'version-6.tomoe.zip'),
    );

    expect(loaded.project.audio.takes[0].name).toBe('Audio 1');
    expect((await loaded.audioBlobs.get('take-1')!.arrayBuffer()).byteLength).toBe(3);
  });
});
