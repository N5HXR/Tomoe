import { describe, expect, it } from 'vitest';
import { createInitialParts } from '../model/part';
import { createProjectDocument } from './project-file';
import { serializeProject } from './project-file';
import { createProjectBundle, loadProjectFile } from './project-bundle';

const project = () => createProjectDocument({
  name: 'Audio sketch',
  parts: createInitialParts(),
  activePartId: 'part-piano',
  useMidiVelocity: true,
  audioTake: {
    assetId: 'take-1',
    startTick: 3840,
    durationSeconds: 2.5,
    gainDb: 15,
    muted: false,
    mimeType: 'audio/webm;codecs=opus',
  },
});

describe('Tomoe project bundles', () => {
  it('round-trips the readable manifest and binary audio as one file', async () => {
    const audio = new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: 'audio/webm;codecs=opus',
    });
    const bundle = await createProjectBundle(project(), audio);
    const loaded = await loadProjectFile(
      new File([bundle], 'Audio sketch.tomoe.zip', { type: bundle.type }),
    );

    expect(loaded.project.audio.take).toMatchObject({ assetId: 'take-1', gainDb: 15 });
    expect(loaded.audioBlob).not.toBeNull();
    expect(new Uint8Array(await loaded.audioBlob!.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );
  });

  it('rejects an audio manifest when the recording is missing', async () => {
    await expect(createProjectBundle(project(), null)).rejects.toThrow('missing its recording');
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
    expect(loaded.audioBlob).toBeNull();
  });
});
