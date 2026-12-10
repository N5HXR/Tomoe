import { describe, expect, it } from 'vitest';
import { BAR_TICKS, GRID_TICKS } from '../model/note';
import { createInitialParts } from '../model/part';
import {
  createProjectDocument,
  parseProject,
  projectFileName,
  serializeProject,
} from './project-file';

const note = {
  id: 'note-1',
  pitch: 64,
  start: GRID_TICKS,
  duration: GRID_TICKS * 2,
  velocity: 91,
};

const legacySong = {
  beatsPerBar: 4,
  bpm: 120,
  grid: '1/16' as const,
  playbackEnd: 'last-occupied-bar' as const,
};

const content = () => {
  const parts = createInitialParts('electric-piano', [note]);
  parts[0].visible = false;
  return {
    name: 'First melody',
    parts,
    activePartId: 'part-electric-piano',
    useMidiVelocity: false,
  };
};

describe('Tomoe project files', () => {
  it('round-trips readable versioned parts and workspace decisions', () => {
    const document = createProjectDocument(content(), new Date('2026-12-08T01:02:03Z'));
    const text = serializeProject(document);
    expect(text).toContain('\n  "version": 8');
    expect(parseProject(text)).toEqual(document);
    expect(document.parts[0].visible).toBe(false);
    expect(document.workspace.activePartId).toBe('part-electric-piano');
  });

  it('preserves creation time while advancing update time', () => {
    const document = createProjectDocument(
      { ...content(), createdAt: '2026-12-01T00:00:00.000Z' },
      new Date('2026-12-08T01:02:03Z'),
    );
    expect(document.metadata.createdAt).toBe('2026-12-01T00:00:00.000Z');
    expect(document.metadata.updatedAt).toBe('2026-12-08T01:02:03.000Z');
  });

  it('round-trips tempo, meter, and minimum note duration', () => {
    const document = createProjectDocument({
      ...content(),
      song: { numerator: 7, denominator: 8, gridDenominator: 32, bpm: 84 },
    });
    expect(parseProject(serializeProject(document)).song).toEqual({
      numerator: 7,
      denominator: 8,
      gridDenominator: 32,
      bpm: 84,
      playbackEnd: 'last-occupied-bar',
    });
  });

  it('rejects unsupported versions, unsafe bounds, and same-part overlap', () => {
    const document = createProjectDocument(content());
    expect(() => parseProject(JSON.stringify({ ...document, version: 9 }))).toThrow(
      'version 9 is not supported',
    );
    document.parts[1].notes[0].duration = Number.MAX_SAFE_INTEGER;
    expect(() => parseProject(JSON.stringify(document))).toThrow('end is invalid');

    const overlapDocument = createProjectDocument(content());
    overlapDocument.parts[1].notes.push({ ...note, id: 'note-2', start: GRID_TICKS * 2 });
    expect(() => parseProject(JSON.stringify(overlapDocument))).toThrow('overlapping notes');
  });

  it('stores later notes and migrates fixed-track version 2 projects', () => {
    const later = { ...note, start: BAR_TICKS * 12 };
    const current = content();
    current.parts[1].notes = [later];
    const document = createProjectDocument(current);
    expect(parseProject(serializeProject(document)).parts[1].notes[0].start).toBe(
      BAR_TICKS * 12,
    );

    const legacy = {
      format: 'tomoe-project',
      version: 2,
      metadata: document.metadata,
      song: { beatsPerBar: 4, bpm: 120, grid: '1/16', playbackEnd: 'last-occupied-bar' },
      track: {
        id: 'melody',
        name: 'Melody',
        instrumentId: 'warm-pad',
        notes: [note],
      },
      settings: { useMidiVelocity: true },
    };
    const migrated = parseProject(JSON.stringify(legacy));
    expect(migrated.version).toBe(8);
    expect(migrated.parts).toHaveLength(8);
    expect(migrated.parts.find((part) => part.instrumentId === 'warm-pad')?.notes).toEqual([note]);
    expect(migrated.workspace.activePartId).toBe('part-warm-pad');
  });

  it('adds empty voice slots when opening a version 3 multi-part project', () => {
    const document = createProjectDocument(content());
    const legacyParts = document.parts.slice(0, 3);
    const migrated = parseProject(JSON.stringify({
      ...document,
      version: 3,
      song: legacySong,
      parts: legacyParts,
    }));
    expect(migrated.version).toBe(8);
    expect(migrated.parts).toHaveLength(8);
    expect(migrated.parts.slice(3).every((part) => part.instrumentId === null)).toBe(true);
  });

  it('round-trips a newly configured General MIDI voice and rejects used empty slots', () => {
    const configured = content();
    configured.parts[3] = {
      ...configured.parts[3],
      name: 'Violin',
      instrumentId: 'gm-40',
      visible: true,
      notes: [{ ...note, id: 'violin-note' }],
    };
    expect(parseProject(serializeProject(createProjectDocument(configured))).parts[3])
      .toMatchObject({ name: 'Violin', instrumentId: 'gm-40', visible: true });

    const invalid = createProjectDocument(content());
    invalid.parts[3].notes = [{ ...note, id: 'empty-slot-note' }];
    expect(() => parseProject(serializeProject(invalid))).toThrow('hidden and empty');
  });

  it('round-trips a MIDI output voice and migrates version 4 voices to FluidSynth', () => {
    const external = content();
    external.parts[3] = {
      ...external.parts[3],
      name: 'FM-1',
      instrumentId: null,
      midiOutput: { id: 'output-1', name: 'FM-1', manufacturer: 'M-VAVE' },
      visible: true,
      notes: [{ ...note, id: 'external-note' }],
    };
    const saved = createProjectDocument(external);
    expect(parseProject(serializeProject(saved)).parts[3]).toMatchObject({
      instrumentId: null,
      midiOutput: { id: 'output-1', name: 'FM-1', manufacturer: 'M-VAVE' },
    });

    const version4 = JSON.parse(serializeProject(createProjectDocument(content())));
    version4.version = 4;
    version4.song = legacySong;
    for (const part of version4.parts) delete part.midiOutput;
    const migrated = parseProject(JSON.stringify(version4));
    expect(migrated.version).toBe(8);
    expect(migrated.parts.every((part) => part.midiOutput === null)).toBe(true);

    const version5 = JSON.parse(serializeProject(saved));
    version5.version = 5;
    version5.song = legacySong;
    delete version5.audio;
    const migratedVersion5 = parseProject(JSON.stringify(version5));
    expect(migratedVersion5.version).toBe(8);
    expect(migratedVersion5.audio.takes).toEqual([]);
    expect(migratedVersion5.parts[3].midiOutput).toEqual(external.parts[3].midiOutput);

    const conflicting = createProjectDocument(content());
    conflicting.parts[0].midiOutput = {
      id: 'output-1',
      name: 'FM-1',
      manufacturer: 'M-VAVE',
    };
    expect(() => parseProject(serializeProject(conflicting))).toThrow(
      'cannot use FluidSynth and MIDI Out',
    );
  });

  it('creates a filesystem-safe plaintext filename', () => {
    expect(projectFileName('  My: Idea?  ')).toBe('My- Idea-.tomoe.json');
  });

  it('round-trips audio take timing and mix settings', () => {
    const document = createProjectDocument({
      ...content(),
      audioTakes: [{
        assetId: 'take-1',
        name: 'Chimes',
        startTick: BAR_TICKS,
        durationSeconds: 12.5,
        gainDb: 15,
        muted: true,
        mimeType: 'audio/webm;codecs=opus',
      }],
    });
    expect(parseProject(serializeProject(document)).audio.takes).toEqual(document.audio.takes);
  });

  it('migrates a version 6 single take into the first named audio layer', () => {
    const document = createProjectDocument(content());
    const version6 = {
      ...document,
      version: 6,
      song: legacySong,
      audio: {
        take: {
          assetId: 'take-1',
          startTick: BAR_TICKS,
          durationSeconds: 3,
          gainDb: 6,
          muted: false,
          mimeType: 'audio/webm',
        },
      },
    };
    expect(parseProject(JSON.stringify(version6)).audio.takes).toEqual([
      expect.objectContaining({ assetId: 'take-1', name: 'Audio 1' }),
    ]);
  });

  it('opens version 7 browser saves with the original fixed song settings', () => {
    const document = createProjectDocument(content());
    const migrated = parseProject(JSON.stringify({
      ...document,
      version: 7,
      song: legacySong,
    }));
    expect(migrated.version).toBe(8);
    expect(migrated.song).toEqual({
      numerator: 4,
      denominator: 4,
      gridDenominator: 16,
      bpm: 120,
      playbackEnd: 'last-occupied-bar',
    });
  });
});
