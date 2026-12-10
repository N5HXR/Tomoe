import { isInstrumentId, type InstrumentId } from '../lib/instruments';
import { BAR_TICKS, TICKS_PER_BEAT, type Note } from '../model/note';
import {
  DEFAULT_SONG_SETTINGS,
  GRID_DENOMINATORS,
  METER_DENOMINATORS,
  normalizeSongSettings,
  type SongSettings,
} from '../model/song';
import {
  MAX_PARTS,
  cloneParts,
  createInitialParts,
  fillPartSlots,
  hasPartNoteOverlaps,
  type Part,
} from '../model/part';
import { DEFAULT_BPM } from '../transport/schedule';

export const TOMOE_PROJECT_FORMAT = 'tomoe-project';
export const TOMOE_PROJECT_VERSION = 8;
export const TOMOE_FILE_EXTENSION = '.tomoe.json';
export const TOMOE_BUNDLE_EXTENSION = '.tomoe.zip';

export interface ProjectAudioTake {
  assetId: string;
  name: string;
  startTick: number;
  durationSeconds: number;
  gainDb: number;
  muted: boolean;
  mimeType: string;
}

export interface ProjectAudioAsset extends ProjectAudioTake {
  blob: Blob;
}

export interface TomoeProject {
  format: typeof TOMOE_PROJECT_FORMAT;
  version: typeof TOMOE_PROJECT_VERSION;
  metadata: { name: string; createdAt: string; updatedAt: string };
  song: SongSettings & { playbackEnd: 'last-occupied-bar' };
  parts: Part[];
  workspace: { activePartId: string };
  settings: { useMidiVelocity: boolean };
  audio: { takes: ProjectAudioTake[] };
}

interface LegacyTrack {
  id: 'melody';
  name: 'Melody';
  instrumentId: InstrumentId;
  notes: Note[];
}

interface LegacySong {
  beatsPerBar: number;
  bpm: number;
  grid: '1/16';
  playbackEnd: 'last-occupied-bar';
}

interface LegacyProject {
  metadata: TomoeProject['metadata'];
  track: LegacyTrack;
  settings: TomoeProject['settings'];
}

type LegacySavedPart = Omit<Part, 'midiOutput'>;

interface LegacyPartsProject {
  format: typeof TOMOE_PROJECT_FORMAT;
  metadata: TomoeProject['metadata'];
  song: LegacySong;
  parts: LegacySavedPart[];
  workspace: TomoeProject['workspace'];
  settings: TomoeProject['settings'];
}

interface Version6Project extends Omit<LegacyPartsProject, 'parts'> {
  version: 6;
  parts: Part[];
  audio: { take: Omit<ProjectAudioTake, 'name'> | null };
}

interface Version7Project extends Omit<LegacyPartsProject, 'parts'> {
  version: 7;
  parts: Part[];
  audio: { takes: ProjectAudioTake[] };
}

export interface ProjectContent {
  name: string;
  parts: readonly Part[];
  activePartId: string;
  useMidiVelocity: boolean;
  audioTakes?: readonly ProjectAudioTake[];
  song?: SongSettings;
  createdAt?: string;
}

export function normalizeProjectName(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Give this idea a name before saving.');
  if (name.length > 80) throw new Error('Project names must be 80 characters or fewer.');
  return name;
}

export function createProjectDocument(
  content: ProjectContent,
  now = new Date(),
): TomoeProject {
  const timestamp = now.toISOString();
  const parts = cloneParts(content.parts);
  if (!parts.some((part) => part.id === content.activePartId)) {
    throw new Error('The active instrument is missing from this project.');
  }
  return {
    format: TOMOE_PROJECT_FORMAT,
    version: TOMOE_PROJECT_VERSION,
    metadata: {
      name: normalizeProjectName(content.name),
      createdAt: content.createdAt ?? timestamp,
      updatedAt: timestamp,
    },
    song: {
      ...normalizeSongSettings(content.song ?? DEFAULT_SONG_SETTINGS),
      playbackEnd: 'last-occupied-bar',
    },
    parts,
    workspace: { activePartId: content.activePartId },
    settings: { useMidiVelocity: content.useMidiVelocity },
    audio: { takes: (content.audioTakes ?? []).map((take) => ({ ...take })) },
  };
}

export function serializeProject(document: TomoeProject): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

export function parseProject(text: string): TomoeProject {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isRecord(value) || value.format !== TOMOE_PROJECT_FORMAT) {
    throw new Error('This is not a Tomoe project file.');
  }

  if (value.version === 1 || value.version === 2) {
    validateMetadata(value.metadata);
    if (value.version === 1) validateLegacySongV1(value.song);
    else validateLegacySong(value.song);
    validateLegacyTrack(
      value.track,
      value.version === 1 ? 8 * BAR_TICKS : Number.MAX_SAFE_INTEGER,
    );
    validateSettings(value.settings);
    return migrateLegacy(value as unknown as LegacyProject);
  }

  if (value.version === 3 || value.version === 4 || value.version === 5) {
    validateMetadata(value.metadata);
    validateLegacySong(value.song);
    validateParts(value.parts, value.version);
    if (value.version === 5) validateWorkspace(value.workspace, value.parts as Part[]);
    else validateLegacyWorkspace(value.workspace, value.parts as LegacySavedPart[]);
    validateSettings(value.settings);
    return migratePartsProject(
      value as unknown as LegacyPartsProject,
      value.version === 3,
      value.version === 5,
    );
  }

  if (value.version === 6) {
    validateMetadata(value.metadata);
    validateLegacySong(value.song);
    validateParts(value.parts, 6);
    validateWorkspace(value.workspace, value.parts as Part[]);
    validateSettings(value.settings);
    validateVersion6Audio(value.audio);
    return migrateVersion6(value as unknown as Version6Project);
  }

  if (value.version === 7) {
    validateMetadata(value.metadata);
    validateLegacySong(value.song);
    validateParts(value.parts, 7);
    validateWorkspace(value.workspace, value.parts as Part[]);
    validateSettings(value.settings);
    validateAudio(value.audio);
    return migrateVersion7(value as unknown as Version7Project);
  }

  if (value.version !== TOMOE_PROJECT_VERSION) {
    throw new Error(`Tomoe project version ${String(value.version)} is not supported.`);
  }
  validateMetadata(value.metadata);
  validateSong(value.song);
  validateParts(value.parts, TOMOE_PROJECT_VERSION);
  validateWorkspace(value.workspace, value.parts as Part[]);
  validateSettings(value.settings);
  validateAudio(value.audio);
  return value as unknown as TomoeProject;
}

export function projectFileName(name: string): string {
  const safe = normalizeProjectName(name)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/g, '');
  return `${safe || 'Tomoe idea'}${TOMOE_FILE_EXTENSION}`;
}

export function projectBundleName(name: string): string {
  return projectFileName(name).replace(TOMOE_FILE_EXTENSION, TOMOE_BUNDLE_EXTENSION);
}

function migrateLegacy(legacy: LegacyProject): TomoeProject {
  const parts = createInitialParts(legacy.track.instrumentId, legacy.track.notes);
  const activePart = parts.find((part) => part.instrumentId === legacy.track.instrumentId)!;
  return {
    format: TOMOE_PROJECT_FORMAT,
    version: TOMOE_PROJECT_VERSION,
    metadata: { ...legacy.metadata },
    song: {
      ...DEFAULT_SONG_SETTINGS,
      playbackEnd: 'last-occupied-bar',
    },
    parts,
    workspace: { activePartId: activePart.id },
    settings: { ...legacy.settings },
    audio: { takes: [] },
  };
}

function migratePartsProject(
  project: LegacyPartsProject,
  fillSlots: boolean,
  preserveMidiOutput = false,
): TomoeProject {
  const migrated: Part[] = project.parts.map((part) => ({
    ...part,
    midiOutput: preserveMidiOutput ? (part as Part).midiOutput : null,
  }));
  return {
    format: TOMOE_PROJECT_FORMAT,
    version: TOMOE_PROJECT_VERSION,
    metadata: { ...project.metadata },
    song: { ...DEFAULT_SONG_SETTINGS, playbackEnd: 'last-occupied-bar' },
    parts: fillSlots ? fillPartSlots(migrated) : migrated,
    workspace: { ...project.workspace },
    settings: { ...project.settings },
    audio: { takes: [] },
  };
}

function migrateVersion6(project: Version6Project): TomoeProject {
  return {
    ...project,
    version: TOMOE_PROJECT_VERSION,
    song: { ...DEFAULT_SONG_SETTINGS, playbackEnd: 'last-occupied-bar' },
    audio: {
      takes: project.audio.take
        ? [{ ...project.audio.take, name: 'Audio 1' }]
        : [],
    },
  };
}

function migrateVersion7(project: Version7Project): TomoeProject {
  return {
    ...project,
    version: TOMOE_PROJECT_VERSION,
    song: { ...DEFAULT_SONG_SETTINGS, playbackEnd: 'last-occupied-bar' },
    audio: { takes: project.audio.takes.map((take) => ({ ...take })) },
  };
}

function validateMetadata(value: unknown): asserts value is TomoeProject['metadata'] {
  if (!isRecord(value)) throw new Error('Project metadata is missing.');
  normalizeProjectName(asString(value.name, 'Project name'));
  validateTimestamp(value.createdAt, 'creation');
  validateTimestamp(value.updatedAt, 'update');
}

function validateSong(value: unknown): asserts value is TomoeProject['song'] {
  if (
    !isRecord(value) ||
    !isIntegerBetween(value.numerator, 1, 16) ||
    !METER_DENOMINATORS.includes(value.denominator as never) ||
    !GRID_DENOMINATORS.includes(value.gridDenominator as never) ||
    (value.gridDenominator as number) < (value.denominator as number) ||
    !isIntegerBetween(value.bpm, 30, 300) ||
    value.playbackEnd !== 'last-occupied-bar'
  ) {
    throw new Error('This project uses song settings that this Tomoe version cannot open.');
  }
}

function validateLegacySong(value: unknown): asserts value is LegacySong {
  if (
    !isRecord(value) ||
    value.beatsPerBar !== 4 ||
    value.bpm !== DEFAULT_BPM ||
    value.grid !== '1/16' ||
    value.playbackEnd !== 'last-occupied-bar'
  ) throw new Error('This project uses song settings that this Tomoe version cannot open.');
}

function validateLegacySongV1(value: unknown) {
  if (
    !isRecord(value) ||
    value.bars !== 8 ||
    value.beatsPerBar !== 4 ||
    value.bpm !== DEFAULT_BPM ||
    value.grid !== '1/16'
  ) {
    throw new Error('This project uses song settings that this Tomoe version cannot open.');
  }
}

function validateLegacyTrack(value: unknown, maximumEnd: number): asserts value is LegacyTrack {
  if (
    !isRecord(value) ||
    value.id !== 'melody' ||
    value.name !== 'Melody' ||
    !Array.isArray(value.notes)
  ) {
    throw new Error('The melody track is missing or invalid.');
  }
  if (!isInstrumentId(value.instrumentId)) {
    throw new Error('The project uses an unknown instrument.');
  }
  validateNotes(value.notes, new Set(), maximumEnd);
}

function validateParts(value: unknown, version: 3 | 4 | 5 | 6 | 7 | 8): asserts value is Part[] {
  const legacyVersion3 = version === 3;
  if (
    !Array.isArray(value) ||
    (legacyVersion3
      ? value.length < 1 || value.length > MAX_PARTS
      : value.length !== MAX_PARTS)
  ) {
    throw new Error(
      legacyVersion3
        ? `A project must contain between 1 and ${MAX_PARTS} instrument parts.`
        : `A project must contain exactly ${MAX_PARTS} voice slots.`,
    );
  }
  const partIds = new Set<string>();
  const noteIds = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || !Array.isArray(item.notes)) {
      throw new Error('An instrument part is invalid.');
    }
    const id = asString(item.id, 'Part id');
    if (partIds.has(id)) throw new Error('The project contains duplicate part ids.');
    partIds.add(id);
    const name = asString(item.name, 'Part name').trim();
    if (!name || name.length > 80) throw new Error('A part name is invalid.');
    const instrumentId = item.instrumentId;
    if (instrumentId !== null && !isInstrumentId(instrumentId)) {
      throw new Error('A part uses an unknown instrument.');
    }
    if (legacyVersion3 && instrumentId === null) {
      throw new Error('A legacy part is missing its instrument.');
    }
    const midiOutput = version >= 5 ? validateMidiOutput(item.midiOutput) : null;
    if (version >= 5 && instrumentId !== null && midiOutput !== null) {
      throw new Error('A part cannot use FluidSynth and MIDI Out at the same time.');
    }
    if (typeof item.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(item.color)) {
      throw new Error('A part color is invalid.');
    }
    if (typeof item.visible !== 'boolean') throw new Error('Part visibility is invalid.');
    if (instrumentId === null && midiOutput === null && (item.visible || item.notes.length > 0)) {
      throw new Error('An unconfigured voice slot must be hidden and empty.');
    }
    validateNotes(item.notes, noteIds, Number.MAX_SAFE_INTEGER);
    if (hasPartNoteOverlaps(item.notes as Note[])) {
      throw new Error(`The part “${name}” contains overlapping notes on the same pitch.`);
    }
  }
}

function validateMidiOutput(value: unknown) {
  if (value === null) return null;
  if (!isRecord(value)) throw new Error('A MIDI output destination is invalid.');
  const id = asString(value.id, 'MIDI output id').trim();
  const name = asString(value.name, 'MIDI output name').trim();
  const manufacturer = asString(value.manufacturer, 'MIDI output manufacturer').trim();
  if (!id || !name || id.length > 256 || name.length > 256 || manufacturer.length > 256) {
    throw new Error('A MIDI output destination is invalid.');
  }
  return { id, name, manufacturer };
}

function validateWorkspace(value: unknown, parts: readonly Part[]) {
  if (!isRecord(value) || typeof value.activePartId !== 'string') {
    throw new Error('Project workspace settings are missing.');
  }
  const active = parts.find((part) => part.id === value.activePartId);
  if (!active) throw new Error('The active part does not exist.');
  if (active.instrumentId === null && active.midiOutput === null) {
    throw new Error('The active part must have a voice.');
  }
  if (!active.visible) throw new Error('The active part must be visible.');
}

function validateLegacyWorkspace(value: unknown, parts: readonly LegacySavedPart[]) {
  if (!isRecord(value) || typeof value.activePartId !== 'string') {
    throw new Error('Project workspace settings are missing.');
  }
  const active = parts.find((part) => part.id === value.activePartId);
  if (!active) throw new Error('The active part does not exist.');
  if (active.instrumentId === null) throw new Error('The active part must have a voice.');
  if (!active.visible) throw new Error('The active part must be visible.');
}

function validateNotes(value: unknown[], ids: Set<string>, maximumEnd: number) {
  const minimumSupportedTicks = TICKS_PER_BEAT / 8;
  for (const item of value) {
    if (!isRecord(item)) throw new Error('A saved note is invalid.');
    const id = asString(item.id, 'Note id');
    if (ids.has(id)) throw new Error('The project contains duplicate note ids.');
    ids.add(id);
    if (!isIntegerBetween(item.pitch, 0, 127)) throw new Error('A note pitch is invalid.');
    if (!isIntegerBetween(item.start, 0, maximumEnd - minimumSupportedTicks)) {
      throw new Error('A note start is invalid.');
    }
    if (!isIntegerBetween(item.duration, minimumSupportedTicks, maximumEnd)) {
      throw new Error('A note duration is invalid.');
    }
    const end = (item.start as number) + (item.duration as number);
    if (!Number.isSafeInteger(end) || end > maximumEnd) throw new Error('A note end is invalid.');
    if ((item.start as number) % minimumSupportedTicks !== 0 || (item.duration as number) % minimumSupportedTicks !== 0) {
      throw new Error('A note is not aligned to a supported note grid.');
    }
    if (!isIntegerBetween(item.velocity, 1, 127)) throw new Error('A note velocity is invalid.');
  }
}

function validateSettings(value: unknown): asserts value is TomoeProject['settings'] {
  if (!isRecord(value) || typeof value.useMidiVelocity !== 'boolean') {
    throw new Error('Project settings are missing or invalid.');
  }
}

function validateVersion6Audio(value: unknown) {
  if (!isRecord(value) || !('take' in value)) {
    throw new Error('Project audio settings are missing.');
  }
  if (value.take === null) return;
  validateAudioTake(value.take, false, new Set());
}

function validateAudio(value: unknown): asserts value is TomoeProject['audio'] {
  if (!isRecord(value) || !Array.isArray(value.takes) || value.takes.length > 4) {
    throw new Error('Project audio settings are missing or invalid.');
  }
  const assetIds = new Set<string>();
  for (const take of value.takes) validateAudioTake(take, true, assetIds);
}

function validateAudioTake(value: unknown, requireName: boolean, assetIds: Set<string>) {
  if (!isRecord(value)) throw new Error('A saved audio layer is invalid.');
  const assetId = asString(value.assetId, 'Audio asset id').trim();
  const mimeType = asString(value.mimeType, 'Audio media type').trim();
  if (!assetId || assetId.length > 128 || !mimeType.startsWith('audio/')) {
    throw new Error('A saved audio layer is invalid.');
  }
  if (assetIds.has(assetId)) throw new Error('The project contains duplicate audio asset ids.');
  assetIds.add(assetId);
  if (requireName) {
    const name = asString(value.name, 'Audio layer name').trim();
    if (!name || name.length > 40) throw new Error('An audio layer name is invalid.');
  }
  if (!Number.isSafeInteger(value.startTick) || (value.startTick as number) < 0) {
    throw new Error('The audio take start is invalid.');
  }
  if (
    typeof value.durationSeconds !== 'number' ||
    !Number.isFinite(value.durationSeconds) ||
    value.durationSeconds <= 0 ||
    value.durationSeconds > 24 * 60 * 60
  ) throw new Error('The audio take duration is invalid.');
  if (!isIntegerBetween(value.gainDb, -24, 24)) {
    throw new Error('The audio take level is invalid.');
  }
  if (typeof value.muted !== 'boolean') {
    throw new Error('The audio take mute setting is invalid.');
  }
}

function validateTimestamp(value: unknown, label: string) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new Error(`The project ${label} time is invalid.`);
  }
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} is invalid.`);
  return value;
}

function isIntegerBetween(value: unknown, minimum: number, maximum: number) {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
