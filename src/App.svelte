<script lang="ts">
  import { onDestroy } from 'svelte';
  import { AudioCapture, type AudioInputInfo } from './audio/audio-capture';
  import {
    audioEndTick,
    audioPlaybackWindow,
    dbToGain,
    waveformPeaks,
  } from './audio/audio-track';
  import { PartHistory } from './editing/part-history';
  import {
    COARSE_VELOCITY_STEP,
    DEFAULT_DRAW_VELOCITY,
    FINE_VELOCITY_STEP,
    adjustSelectedVelocities,
    clampVelocity,
    selectedVelocityRange,
  } from './editing/velocity';
  import { BrowserSynth, PLAYBACK_LEAD_IN_MS, type SynthState } from './lib/synth';
  import { instrumentById } from './lib/instruments';
  import {
    MidiController,
    resolveMidiVelocity,
    type MidiInputInfo,
    type MidiOutputInfo,
    type MidiStatus,
  } from './midi/midi-controller';
  import {
    playbackEndTick,
    type Note,
  } from './model/note';
  import {
    DEFAULT_SONG_SETTINGS,
    GRID_DENOMINATORS,
    METER_DENOMINATORS,
    barTicks,
    beatTicks,
    clampBpm,
    gridLabel,
    gridTicks,
    normalizeSongSettings,
    quarterNoteBpm,
    type SongSettings,
  } from './model/song';
  import {
    allPartNotes,
    cloneParts,
    createInitialParts,
    findNoteCollision,
    partIsConfigured,
    replacePartNotes,
    type Part,
    type PartVoice,
  } from './model/part';
  import {
    finishRecordedNote,
    type PendingRecordedNote,
  } from './recording/midi-recording';
  import type {
    ProjectAudioAsset,
    ProjectAudioTake,
    TomoeProject,
  } from './persistence/project-file';
  import {
    buildPlaybackEvents,
    secondsToTicks,
    type PlaybackEvent,
  } from './transport/schedule';
  import PianoRoll from './ui/PianoRoll.svelte';
  import PartSettingsModal from './ui/PartSettingsModal.svelte';
  import ProjectPanel from './ui/ProjectPanel.svelte';

  const synth = new BrowserSynth();
  const history = new PartHistory();
  const audioCapture = new AudioCapture();

  interface AudioTake {
    assetId: string;
    name: string;
    blob: Blob;
    buffer: AudioBuffer | null;
    startTick: number;
    durationSeconds: number;
    gainDb: number;
    muted: boolean;
    mimeType: string;
    peaks: number[];
  }

  const MAX_AUDIO_TAKES = 4;

  let parts: Part[] = createInitialParts();
  let activePartId = parts[0].id;
  let selectedIds: string[] = [];
  let state: SynthState = 'idle';
  let errorMessage = '';
  let isPlaying = false;
  let playheadTick = 0;
  let playbackStartTime = 0;
  let transportEndTick = 0;
  let playbackStartBar = 0;
  let animationFrame: number | null = null;
  let midiInputs: MidiInputInfo[] = [];
  let midiOutputs: MidiOutputInfo[] = [];
  let selectedMidiInputId = '';
  let midiStatus: MidiStatus = {
    state: 'idle',
    message: 'Keyboard not connected',
  };
  let useMidiVelocity = true;
  let isCountingIn = false;
  let countdownValue: number | 'Ready' = 3;
  let isRecording = false;
  let isAudioRecording = false;
  let countInMode: 'midi' | 'audio' = 'midi';
  let isDuplicating = false;
  let duplicateRequest = 0;
  let isHarmonyActive = false;
  let harmonyBarIndex = 0;
  let placedNoteIds: string[] = [];
  let settingsPartId: string | null = null;
  let countInToken = 0;
  let countInTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveCountInWait: (() => void) | null = null;
  let recordingBaseNotes: Note[] = [];
  let recordedNotes: Note[] = [];
  let recordingStartTick = 0;
  let pendingRecordedNotes = new Map<number, PendingRecordedNote>();
  let audioInputs: AudioInputInfo[] = [];
  let selectedAudioInputId = '';
  let audioInputState: 'idle' | 'connecting' | 'ready' | 'error' = 'idle';
  let audioInputMessage = 'Audio input not connected';
  let audioTakes: AudioTake[] = [];
  let audioMetronomeEnabled = true;
  let metronomeTimer: ReturnType<typeof setInterval> | null = null;
  let setupOpen = true;
  let songSettings: SongSettings = { ...DEFAULT_SONG_SETTINGS };
  let tempoDrag: { pointerId: number; startY: number; startBpm: number } | null = null;
  let newNoteVelocity = DEFAULT_DRAW_VELOCITY;
  let velocityKeyGesture: { partId: string; before: Note[] } | null = null;
  let heldVelocityKeys = new Set<string>();
  let velocityDrag: {
    pointerId: number;
    partId: string;
    startY: number;
    startVelocity: number;
    before: Note[];
    selectedIds: string[];
  } | null = null;

  $: transportActive = isPlaying || isRecording || isAudioRecording || isCountingIn;
  $: barTickSize = barTicks(songSettings);
  $: beatTickSize = beatTicks(songSettings);
  $: gridTickSize = gridTicks(songSettings);
  $: transportBpm = quarterNoteBpm(songSettings);
  $: controlsLocked = transportActive || isDuplicating;
  $: activePart = parts.find((part) => part.id === activePartId) ?? parts[0];
  $: settingsPart = parts.find((part) => part.id === settingsPartId) ?? null;
  $: activeNotes = activePart?.notes ?? [];
  $: selectedVelocity = selectedVelocityRange(activeNotes, selectedIds);
  $: velocityControlText = selectedVelocity
    ? selectedVelocity.minimum === selectedVelocity.maximum
      ? `Velocity ${selectedVelocity.minimum}`
      : `Velocity ${selectedVelocity.minimum}–${selectedVelocity.maximum}`
    : `New velocity ${newNoteVelocity}`;
  $: allNotes = allPartNotes(parts);
  $: lastPlacedTick = findLastPlacedTick(allNotes);
  $: backgroundParts = parts.filter((part) => part.visible && part.id !== activePartId);
  $: noteEndTick = playbackEndTick(allNotes, barTickSize);
  $: takeEndTick = audioTakes.reduce(
    (latest, take) => Math.max(
      latest,
      audioEndTick(take.startTick, take.durationSeconds, transportBpm),
    ),
    0,
  );
  $: songEndTick = Math.max(noteEndTick, takeEndTick);
  $: songBars = songEndTick === 0 ? 0 : Math.ceil(songEndTick / barTickSize);
  $: playbackStartTick = playbackStartBar * barTickSize;
  $: maximumPlaybackStartBar = Math.max(0, songBars - 1);
  $: if (!transportActive && playbackStartBar > maximumPlaybackStartBar) {
    playbackStartBar = maximumPlaybackStartBar;
    playheadTick = playbackStartBar * barTickSize;
  }

  const midi = new MidiController({
    onNoteOn: handleMidiNoteOn,
    onNoteOff: handleMidiNoteOff,
    onReleaseAll: handleMidiReleaseAll,
    onInputsChanged: (inputs, selectedId) => {
      midiInputs = inputs;
      selectedMidiInputId = selectedId;
    },
    onOutputsChanged: (outputs) => {
      midiOutputs = outputs;
      if (
        transportActive &&
        parts.some((part) => part.midiOutput && !outputIsConnected(part.midiOutput, outputs))
      ) stopTransport();
    },
    onStatusChanged: (status) => {
      midiStatus = status;
      if (transportActive && status.state !== 'connected' && (isRecording || isCountingIn)) {
        stopTransport();
      }
    },
  });

  $: playheadPosition = formatPosition(playheadTick);

  const statusCopy: Record<SynthState, string> = {
    idle: 'Sound is off',
    loading: 'Loading instruments…',
    ready: 'Sound ready',
    error: 'Sound could not start',
  };

  async function startSound() {
    state = 'loading';
    errorMessage = '';

    try {
      await synth.start(parts, activePartId);
      audioTakes = await Promise.all(audioTakes.map((take) =>
        take.buffer ? take : decodeAudioTake(take, take.blob)
      ));
      state = 'ready';
    } catch (error) {
      console.error(error);
      errorMessage =
        error instanceof Error
          ? error.message
          : 'An unexpected audio error occurred.';
      state = 'error';
    }
  }

  async function connectKeyboard() {
    if (state !== 'ready' || transportActive) return;
    try {
      await midi.connect();
    } catch (error) {
      const permissionDenied =
        error instanceof DOMException && error.name === 'SecurityError';
      midiStatus = {
        state: 'error',
        message: permissionDenied
          ? 'MIDI permission was not granted. Use Connect keyboard to try again.'
          : error instanceof Error
            ? error.message
            : 'The MIDI keyboard could not be connected.',
      };
    }
  }

  async function connectAudioInput(deviceId?: string) {
    if (transportActive) return;
    audioInputState = 'connecting';
    audioInputMessage = 'Connecting audio input…';
    try {
      audioInputs = await audioCapture.connect(deviceId);
      const selected = deviceId
        ? audioInputs.find((input) => input.id === deviceId)
        : audioInputs[0];
      selectedAudioInputId = selected?.id ?? '';
      audioInputState = 'ready';
      audioInputMessage = selected ? `${selected.name} ready` : 'Audio input ready';
    } catch (error) {
      audioInputState = 'error';
      audioInputMessage = error instanceof Error
        ? error.message
        : 'The audio input could not be connected.';
    }
  }

  function chooseAudioInput(event: Event) {
    const id = (event.currentTarget as HTMLSelectElement).value;
    void connectAudioInput(id);
  }

  function chooseMidiInput(event: Event) {
    const id = (event.currentTarget as HTMLSelectElement).value;
    releasePerformanceNotes();
    midi.selectInput(id);
  }

  function choosePart(partId: string) {
    if (controlsLocked) return;
    const selectedPart = parts.find((part) => part.id === partId);
    if (!selectedPart || !partIsConfigured(selectedPart)) return;
    releasePerformanceNotes();
    parts = parts.map((part) =>
      part.id === partId ? { ...part, visible: true } : part,
    );
    activePartId = partId;
    selectedIds = [];
    if (state === 'ready') synth.selectPart(partId);
  }

  function togglePartVisibility(partId: string) {
    const part = parts.find((candidate) => candidate.id === partId);
    if (controlsLocked || partId === activePartId || !part || !partIsConfigured(part)) return;
    parts = parts.map((part) =>
      part.id === partId ? { ...part, visible: !part.visible } : part,
    );
  }

  async function loadProject(project: TomoeProject, audioBlobs: Map<string, Blob>) {
    if (transportActive) stopTransport();
    parts = cloneParts(project.parts);
    activePartId = project.workspace.activePartId;
    selectedIds = [];
    history.clear();
    placedNoteIds = [];
    audioTakes = project.audio.takes.map((take) => ({
      ...take,
      blob: audioBlobs.get(take.assetId)!,
      buffer: null,
      peaks: [],
    }));
    playbackStartBar = 0;
    playheadTick = 0;
    useMidiVelocity = project.settings.useMidiVelocity;
    songSettings = normalizeSongSettings(project.song);
    if (state === 'ready') {
      synth.configureParts(parts, activePartId);
      audioTakes = await Promise.all(audioTakes.map((take) =>
        decodeAudioTake(take, take.blob)
      ));
    }
  }

  async function decodeAudioTake(
    take: AudioTake,
    blob: Blob,
  ): Promise<AudioTake> {
    const buffer = await synth.decodeAudio(blob);
    return {
      ...take,
      blob,
      buffer,
      durationSeconds: buffer.duration,
      peaks: waveformPeaks(
        Array.from(
          { length: buffer.numberOfChannels },
          (_, channel) => buffer.getChannelData(channel),
        ),
      ),
    };
  }

  function projectAudioAssets(takes: readonly AudioTake[]): ProjectAudioAsset[] {
    return takes.map(({
      assetId, name, startTick, durationSeconds, gainDb, muted, mimeType, blob,
    }) => ({ assetId, name, startTick, durationSeconds, gainDb, muted, mimeType, blob }));
  }

  function formatPosition(tick: number) {
    const bar = Math.floor(tick / barTickSize);
    const tickInBar = tick - bar * barTickSize;
    const beat = Math.min(songSettings.numerator - 1, Math.floor(tickInBar / beatTickSize));
    const tickInBeat = tickInBar - beat * beatTickSize;
    const division = Math.floor(tickInBeat / gridTickSize);
    return `${bar + 1}.${beat + 1}.${division + 1}`;
  }

  function updatePlayhead() {
    if (!isPlaying && !isRecording && !isAudioRecording) return;

    const elapsedSeconds = Math.max(0, synth.currentTime - playbackStartTime);
    const elapsedTick = secondsToTicks(elapsedSeconds, transportBpm);
    const recording = isRecording || isAudioRecording;
    const absoluteTick = (recording ? recordingStartTick : playbackStartTick) + elapsedTick;
    if (!recording && absoluteTick >= transportEndTick) {
      isPlaying = false;
      playheadTick = playbackStartTick;
      animationFrame = null;
      return;
    }

    playheadTick = recording ? absoluteTick : Math.min(transportEndTick, absoluteTick);
    animationFrame = requestAnimationFrame(updatePlayhead);
  }

  async function play() {
    if (state !== 'ready' || transportActive || (allNotes.length === 0 && audioTakes.length === 0)) return;
    errorMessage = '';

    try {
      transportEndTick = songEndTick;
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, transportBpm, playbackStartTick),
        playbackStartTick,
      );
      playheadTick = playbackStartTick;
      isPlaying = true;
      animationFrame = requestAnimationFrame(updatePlayhead);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Playback could not start.';
    }
  }

  function stopPlayback() {
    if (animationFrame !== null) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
    if (isPlaying) stopScheduledPlayback();
    isPlaying = false;
    playheadTick = playbackStartTick;
  }

  function waitForCountInBeat(durationMs = 1000): Promise<void> {
    return new Promise((resolve) => {
      resolveCountInWait = resolve;
      countInTimer = setTimeout(() => {
        countInTimer = null;
        resolveCountInWait = null;
        resolve();
      }, durationMs);
    });
  }

  function cancelCountIn() {
    countInToken += 1;
    if (countInTimer) clearTimeout(countInTimer);
    countInTimer = null;
    resolveCountInWait?.();
    resolveCountInWait = null;
    isCountingIn = false;
    countdownValue = 3;
  }

  async function record() {
    if (
      state !== 'ready' ||
      midiStatus.state !== 'connected' ||
      transportActive
    ) return;

    errorMessage = '';
    recordingStartTick = playbackStartTick;
    playheadTick = recordingStartTick;
    selectedIds = [];
    recordingBaseNotes = activeNotes.map((note) => ({ ...note }));
    recordedNotes = [];
    pendingRecordedNotes = new Map();
    countInMode = 'midi';
    isCountingIn = true;
    const token = ++countInToken;

    const countInBeatMs = 60_000 / songSettings.bpm;
    for (const value of Array.from(
      { length: songSettings.numerator },
      (_, index) => songSettings.numerator - index,
    )) {
      countdownValue = value;
      await waitForCountInBeat(countInBeatMs);
      if (token !== countInToken) return;
    }

    try {
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, transportBpm, recordingStartTick),
        recordingStartTick,
      );
      if (token !== countInToken) {
        stopScheduledPlayback();
        return;
      }
      isCountingIn = false;
      isRecording = true;
      playheadTick = recordingStartTick;
      animationFrame = requestAnimationFrame(updatePlayhead);
    } catch (error) {
      cancelCountIn();
      errorMessage = error instanceof Error ? error.message : 'Recording could not start.';
    }
  }

  async function recordAudio() {
    if (
      state !== 'ready' ||
      audioInputState !== 'ready' ||
      transportActive
    ) return;
    if (audioTakes.length >= MAX_AUDIO_TAKES) {
      errorMessage = `Tomoe can hold up to ${MAX_AUDIO_TAKES} audio layers. Clear one before recording.`;
      return;
    }

    errorMessage = '';
    recordingStartTick = playbackStartTick;
    playheadTick = recordingStartTick;
    selectedIds = [];
    countInMode = 'audio';
    isCountingIn = true;
    const token = ++countInToken;

    const beatDurationMs = 60_000 / songSettings.bpm;
    const countInStartedAt = performance.now();
    const countInCues: Array<number | 'Ready'> = Array.from(
      { length: songSettings.numerator },
      (_, index) => index === 0 ? 'Ready' : songSettings.numerator - index,
    );
    for (const [index, value] of countInCues.entries()) {
      countdownValue = value;
      if (audioMetronomeEnabled) {
        synth.scheduleMetronomeClick(synth.currentTime + 0.01, index === 0);
      }
      const targetTime = countInStartedAt + (index + 1) * beatDurationMs -
        (index === countInCues.length - 1 ? PLAYBACK_LEAD_IN_MS : 0);
      await waitForCountInBeat(Math.max(0, targetTime - performance.now()));
      if (token !== countInToken) return;
    }

    let captureStarted = false;
    try {
      audioCapture.start();
      captureStarted = true;
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, transportBpm, recordingStartTick),
        recordingStartTick,
        true,
      );
      if (token !== countInToken) {
        stopScheduledPlayback();
        await audioCapture.stop();
        return;
      }
      isCountingIn = false;
      isAudioRecording = true;
      if (audioMetronomeEnabled) {
        startAudioMetronome(playbackStartTime, recordingStartTick);
      }
      playheadTick = recordingStartTick;
      animationFrame = requestAnimationFrame(updatePlayhead);
    } catch (error) {
      if (captureStarted) {
        try {
          await audioCapture.stop();
        } catch {
          // Preserve the original start/scheduling error.
        }
      }
      cancelCountIn();
      errorMessage = error instanceof Error ? error.message : 'Audio recording could not start.';
    }
  }

  function recordingElapsedSeconds() {
    return Math.max(0, synth.currentTime - playbackStartTime);
  }

  function closeRecordedPitch(pitch: number, releaseSeconds: number) {
    const pending = pendingRecordedNotes.get(pitch);
    if (!pending) return;
    pendingRecordedNotes.delete(pitch);
    const completed = finishRecordedNote(
      pending,
      releaseSeconds,
      transportBpm,
      recordingStartTick,
      gridTickSize,
    );
    if (!completed) return;
    if (findNoteCollision([...recordingBaseNotes, ...recordedNotes], completed)) return;
    recordedNotes = [...recordedNotes, completed];
    parts = replacePartNotes(parts, activePartId, [
      ...recordingBaseNotes,
      ...recordedNotes,
    ]);
  }

  function handleMidiNoteOn(pitch: number, sourceVelocity: number) {
    if (state !== 'ready') return;
    const velocity = resolveMidiVelocity(sourceVelocity, useMidiVelocity);
    if (activePart.midiOutput) {
      try {
        midi.playLiveOutputNote(activePart.midiOutput, pitch, velocity);
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : 'The MIDI output could not play.';
        return;
      }
    } else {
      synth.playLiveNote(pitch, velocity);
    }
    if (!isRecording) return;

    const onsetSeconds = recordingElapsedSeconds();
    closeRecordedPitch(pitch, onsetSeconds);
    pendingRecordedNotes.set(pitch, {
      id: crypto.randomUUID(),
      pitch,
      velocity,
      onsetSeconds,
    });
  }

  function handleMidiNoteOff(pitch: number) {
    synth.releaseLiveNote(pitch);
    midi.releaseLiveOutputNote(pitch);
    if (isRecording) closeRecordedPitch(pitch, recordingElapsedSeconds());
  }

  function handleMidiReleaseAll() {
    if (isRecording) {
      const releaseSeconds = recordingElapsedSeconds();
      for (const pitch of [...pendingRecordedNotes.keys()]) {
        closeRecordedPitch(pitch, releaseSeconds);
      }
    }
    releasePerformanceNotes();
  }

  function finishRecording(releaseSeconds = recordingElapsedSeconds()) {
    if (!isRecording) return;
    for (const pitch of [...pendingRecordedNotes.keys()]) {
      closeRecordedPitch(pitch, releaseSeconds);
    }
    isRecording = false;
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    stopScheduledPlayback();
    const completedNotes = [...recordingBaseNotes, ...recordedNotes];
    rememberNewNotes(recordingBaseNotes, completedNotes);
    parts = history.commit(
      parts,
      activePartId,
      recordingBaseNotes,
      completedNotes,
    );
    playheadTick = playbackStartTick;
  }

  async function finishAudioRecording() {
    if (!isAudioRecording) return;
    isAudioRecording = false;
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    stopScheduledPlayback();
    playheadTick = playbackStartTick;

    try {
      const captured = await audioCapture.stop();
      const manifest: ProjectAudioTake = {
        assetId: crypto.randomUUID(),
        name: `Audio ${audioTakes.length + 1}`,
        startTick: recordingStartTick,
        durationSeconds: 1,
        gainDb: 0,
        muted: false,
        mimeType: captured.mimeType,
      };
      const take = await decodeAudioTake({
        ...manifest,
        blob: captured.blob,
        buffer: null,
        peaks: [],
      }, captured.blob);
      audioTakes = [...audioTakes, take];
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'The audio take could not be completed.';
    }
  }

  function stopTransport() {
    if (isCountingIn) {
      cancelCountIn();
      playheadTick = playbackStartTick;
      return;
    }
    if (isRecording) {
      finishRecording();
      return;
    }
    if (isAudioRecording) {
      void finishAudioRecording();
      return;
    }
    stopPlayback();
  }

  function stopBeforeEdit() {
    if (transportActive) stopTransport();
  }

  function clearAudioTake(assetId: string) {
    if (
      controlsLocked ||
      !audioTakes.some((take) => take.assetId === assetId) ||
      !window.confirm('Delete this audio layer?')
    ) return;
    audioTakes = audioTakes.filter((take) => take.assetId !== assetId);
  }

  function adjustAudioGain(assetId: string, deltaDb: number) {
    if (controlsLocked) return;
    audioTakes = audioTakes.map((take) => take.assetId === assetId
      ? { ...take, gainDb: Math.min(24, Math.max(-24, take.gainDb + deltaDb)) }
      : take
    );
  }

  function toggleAudioMute(assetId: string) {
    if (controlsLocked) return;
    audioTakes = audioTakes.map((take) => take.assetId === assetId
      ? { ...take, muted: !take.muted }
      : take
    );
  }

  function renameAudioTake(assetId: string, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const name = input.value.trim().slice(0, 40);
    audioTakes = audioTakes.map((take) => take.assetId === assetId
      ? { ...take, name: name || take.name }
      : take
    );
  }

  function formatGain(decibels: number) {
    return `${decibels > 0 ? '+' : ''}${decibels} dB`;
  }

  function audition(pitch: number) {
    if (state !== 'ready') return;
    try {
      if (activePart.midiOutput) midi.playOutputNote(activePart.midiOutput, pitch);
      else synth.playNote(pitch);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'The note could not play.';
      if (!activePart.midiOutput) state = 'error';
    }
  }

  function previewNotes(next: Note[]) {
    stopBeforeEdit();
    parts = replacePartNotes(parts, activePartId, next);
  }

  function findLastPlacedTick(currentNotes: readonly Note[]): number | null {
    const byId = new Map(currentNotes.map((note) => [note.id, note]));
    for (let index = placedNoteIds.length - 1; index >= 0; index -= 1) {
      const note = byId.get(placedNoteIds[index]);
      if (note) return note.start;
    }
    return null;
  }

  function rememberNewNotes(before: readonly Note[], after: readonly Note[]) {
    const existing = new Set(before.map((note) => note.id));
    const addedIds = after.filter((note) => !existing.has(note.id)).map((note) => note.id);
    if (addedIds.length > 0) placedNoteIds = [...placedNoteIds, ...addedIds];
  }

  function commitNotes(before: Note[], after: Note[]) {
    stopBeforeEdit();
    rememberNewNotes(before, after);
    parts = history.commit(parts, activePartId, before, after);
  }

  function selectNotes(ids: string[]) {
    selectedIds = ids;
  }

  function clearSelection() {
    if (isDuplicating) return;
    selectedIds = [];
  }

  function handleSelectionClickAway(event: PointerEvent) {
    if (selectedIds.length === 0 || isDuplicating) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('button, input, select, textarea, canvas.grid, canvas.ruler, .meter-settings, [role="dialog"]')) {
      return;
    }
    clearSelection();
  }

  function openPartSettings(partId: string) {
    if (controlsLocked) return;
    settingsPartId = partId;
  }

  function configurePart(partId: string, voice: PartVoice, color: string) {
    if (controlsLocked) return;
    const instrument = voice.type === 'fluidsynth'
      ? instrumentById(voice.instrumentId)
      : null;
    if (voice.type === 'fluidsynth' && !instrument) return;
    releasePerformanceNotes();
    const nextParts = parts.map((part) =>
      part.id === partId
        ? {
            ...part,
            instrumentId: voice.type === 'fluidsynth' ? voice.instrumentId : null,
            midiOutput: voice.type === 'midi-output' ? voice.output : null,
            name: voice.type === 'fluidsynth'
              ? instrument?.shortName ?? instrument?.name ?? part.name
              : voice.output.name,
            color,
            visible: true,
          }
        : part,
    );
    parts = nextParts;
    activePartId = partId;
    selectedIds = [];
    if (state === 'ready') synth.configureParts(nextParts, partId);
  }

  function outputIsConnected(
    target: MidiOutputInfo,
    outputs: readonly MidiOutputInfo[] = midiOutputs,
  ) {
    return outputs.some((output) =>
      output.id === target.id ||
      (output.name === target.name && output.manufacturer === target.manufacturer)
    );
  }

  function midiOutputEvents(events: readonly PlaybackEvent[]) {
    const byPart = new Map(parts.map((part) => [part.id, part]));
    return events.flatMap((event) => {
      const output = byPart.get(event.partId)?.midiOutput;
      return output ? [{ ...event, output }] : [];
    });
  }

  async function schedulePlayback(
    events: readonly PlaybackEvent[],
    timelineStartTick: number,
    includeAudioTake = true,
  ) {
    const outputEvents = midiOutputEvents(events);
    midi.assertOutputsAvailable(outputEvents.map((event) => event.output));
    const startTime = await synth.scheduleSequence(events);
    try {
      midi.scheduleOutputSequence(outputEvents);
      if (includeAudioTake) {
        for (const take of audioTakes) {
          if (!take.buffer) throw new Error('Start audio to prepare the saved audio layers.');
          const window = audioPlaybackWindow(
            take.startTick,
            take.durationSeconds,
            timelineStartTick,
            transportBpm,
          );
          if (window) {
            synth.scheduleAudio(
              take.buffer,
              startTime,
              window.delaySeconds,
              window.offsetSeconds,
              take.muted ? 0 : dbToGain(take.gainDb),
            );
          }
        }
      }
      return startTime;
    } catch (error) {
      synth.stopSequence();
      throw error;
    }
  }

  function stopScheduledPlayback() {
    stopAudioMetronome();
    synth.stopSequence();
    midi.stopOutputSequence();
  }

  function startAudioMetronome(startTime: number, startTick: number) {
    stopAudioMetronome();
    const beatSeconds = 60 / songSettings.bpm;
    let nextBeat = Math.floor(startTick / beatTickSize);
    let nextTime = startTime;
    const scheduleAhead = () => {
      const horizon = synth.currentTime + 0.2;
      while (nextTime < horizon) {
        synth.scheduleMetronomeClick(nextTime, nextBeat % songSettings.numerator === 0);
        nextBeat += 1;
        nextTime += beatSeconds;
      }
    };
    scheduleAhead();
    metronomeTimer = setInterval(scheduleAhead, 50);
  }

  function stopAudioMetronome() {
    if (metronomeTimer) clearInterval(metronomeTimer);
    metronomeTimer = null;
  }

  function releasePerformanceNotes() {
    synth.releaseLiveNotes();
    midi.releaseAllOutputNotes();
  }

  function setPlaybackStart(barIndex: number) {
    if (controlsLocked) return;
    const normalizedBar = Math.max(
      0,
      Math.min(maximumPlaybackStartBar, Math.floor(barIndex)),
    );
    playbackStartBar = normalizedBar;
    playheadTick = normalizedBar * barTickSize;
  }

  function undo() {
    if (isDuplicating) return;
    stopBeforeEdit();
    const result = history.undo(parts);
    parts = result.parts;
    if (result.partId) choosePart(result.partId);
    selectedIds = [];
  }

  function beginVelocityKeyGesture() {
    if (velocityKeyGesture) return;
    velocityKeyGesture = {
      partId: activePartId,
      before: activeNotes.map((note) => ({ ...note })),
    };
  }

  function finishVelocityKeyGesture() {
    const gesture = velocityKeyGesture;
    velocityKeyGesture = null;
    heldVelocityKeys = new Set();
    if (!gesture) return;
    const after = parts.find((part) => part.id === gesture.partId)?.notes ?? gesture.before;
    parts = history.commit(parts, gesture.partId, gesture.before, after);
  }

  function adjustSelectionVelocity(delta: number) {
    if (selectedIds.length === 0 || controlsLocked) return;
    parts = replacePartNotes(
      parts,
      activePartId,
      adjustSelectedVelocities(activeNotes, selectedIds, delta),
    );
  }

  function beginVelocityDrag(event: PointerEvent) {
    if (event.button !== 0 || controlsLocked) return;
    event.preventDefault();
    const control = event.currentTarget as HTMLButtonElement;
    velocityDrag = {
      pointerId: event.pointerId,
      partId: activePartId,
      startY: event.clientY,
      startVelocity: newNoteVelocity,
      before: activeNotes.map((note) => ({ ...note })),
      selectedIds: [...selectedIds],
    };
    control.setPointerCapture(event.pointerId);
  }

  function updateVelocityDrag(event: PointerEvent) {
    const gesture = velocityDrag;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const pixelsPerStep = event.shiftKey ? 7 : 2;
    const delta = Math.round((gesture.startY - event.clientY) / pixelsPerStep);
    if (gesture.selectedIds.length === 0) {
      newNoteVelocity = clampVelocity(gesture.startVelocity + delta);
      return;
    }
    parts = replacePartNotes(
      parts,
      gesture.partId,
      adjustSelectedVelocities(gesture.before, gesture.selectedIds, delta),
    );
  }

  function finishVelocityDrag(event: PointerEvent) {
    const gesture = velocityDrag;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    velocityDrag = null;
    const control = event.currentTarget as HTMLButtonElement;
    if (control.hasPointerCapture(event.pointerId)) control.releasePointerCapture(event.pointerId);
    if (gesture.selectedIds.length === 0) return;
    const after = parts.find((part) => part.id === gesture.partId)?.notes ?? gesture.before;
    parts = history.commit(parts, gesture.partId, gesture.before, after);
  }

  function updateMeter(field: 'numerator' | 'denominator' | 'gridDenominator', event: Event) {
    if (controlsLocked) return;
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    const next = normalizeSongSettings({ ...songSettings, [field]: value });
    songSettings = next;
    playheadTick = playbackStartBar * barTicks(next);
  }

  function beginTempoDrag(event: PointerEvent) {
    if (event.button !== 0 || controlsLocked) return;
    event.preventDefault();
    tempoDrag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startBpm: songSettings.bpm,
    };
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
  }

  function updateTempoDrag(event: PointerEvent) {
    if (!tempoDrag || tempoDrag.pointerId !== event.pointerId) return;
    const pixelsPerStep = event.shiftKey ? 7 : 2;
    const delta = Math.round((tempoDrag.startY - event.clientY) / pixelsPerStep);
    songSettings = { ...songSettings, bpm: clampBpm(tempoDrag.startBpm + delta) };
  }

  function finishTempoDrag(event: PointerEvent) {
    if (!tempoDrag || tempoDrag.pointerId !== event.pointerId) return;
    tempoDrag = null;
    const control = event.currentTarget as HTMLButtonElement;
    if (control.hasPointerCapture(event.pointerId)) control.releasePointerCapture(event.pointerId);
  }

  function redo() {
    if (isDuplicating) return;
    stopBeforeEdit();
    const result = history.redo(parts);
    parts = result.parts;
    if (result.partId) choosePart(result.partId);
    selectedIds = [];
  }

  function removeSelected() {
    if (selectedIds.length === 0 || isDuplicating) return;
    stopBeforeEdit();
    const selected = new Set(selectedIds);
    parts = history.commit(
      parts,
      activePartId,
      activeNotes,
      activeNotes.filter((note) => !selected.has(note.id)),
    );
    selectedIds = [];
  }

  function handleKeydown(event: KeyboardEvent) {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
    ) return;

    const modifier = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape' && selectedIds.length > 0 && !isDuplicating) {
      event.preventDefault();
      clearSelection();
      return;
    }
    if (
      !modifier && !event.altKey &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
      selectedIds.length > 0 && !controlsLocked
    ) {
      event.preventDefault();
      beginVelocityKeyGesture();
      heldVelocityKeys.add(event.key);
      const step = event.shiftKey ? FINE_VELOCITY_STEP : COARSE_VELOCITY_STEP;
      adjustSelectionVelocity(event.key === 'ArrowUp' ? step : -step);
      return;
    }
    if (
      !modifier &&
      !event.altKey &&
      event.key.toLowerCase() === 'd' &&
      selectedIds.length > 0 &&
      !controlsLocked
    ) {
      event.preventDefault();
      duplicateRequest += 1;
      return;
    }
    if (isDuplicating) return;
    if (modifier && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? redo() : undo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeSelected();
    }
  }

  function handleKeyup(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    heldVelocityKeys.delete(event.key);
    if (heldVelocityKeys.size === 0) finishVelocityKeyGesture();
  }

  function handleWindowBlur() {
    finishVelocityKeyGesture();
  }

  onDestroy(() => {
    cancelCountIn();
    stopAudioMetronome();
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    midi.disconnect();
    audioCapture.disconnect();
    synth.stopAll();
  });
</script>

<svelte:window onkeydown={handleKeydown} onkeyup={handleKeyup} onblur={handleWindowBlur} />

<svelte:head>
  <title>Tomoe — Musical Notebook</title>
  <meta
    name="description"
    content="A calm browser piano roll for sketching a melody."
  />
</svelte:head>

<main onpointerdown={handleSelectionClickAway}>
  <section class="notebook" aria-labelledby="page-title">
    <header class="page-header">
      <div class="primary-header-row">
        <div class="brand-lockup">
          <div class="eyebrow">Tomoe</div>
          <h1 id="page-title">Musical notebook</h1>
        </div>

        <button
          class="setup-toggle"
          class:open={setupOpen}
          aria-expanded={setupOpen}
          aria-controls="setup-drawer"
          onclick={() => setupOpen = !setupOpen}
        >Setup <span aria-hidden="true">{setupOpen ? '▴' : '▾'}</span></button>

        <div class="edit-actions header-edit-actions" aria-label="Edit actions">
          <button onclick={undo} disabled={!history.canUndo || isDuplicating} title="Undo (Ctrl+Z)">Undo</button>
          <button onclick={redo} disabled={!history.canRedo || isDuplicating} title="Redo (Ctrl+Y)">Redo</button>
          <button onclick={removeSelected} disabled={selectedIds.length === 0 || isDuplicating} title="Delete selected notes">
            Delete
          </button>
          <button
            class="velocity-control"
            class:active={velocityDrag !== null}
            disabled={controlsLocked}
            aria-label={`${velocityControlText}. Drag up or down to adjust; hold Shift for fine control.`}
            title="Drag vertically to adjust velocity · Shift-drag for fine control · ↑/↓ changes selected notes"
            onpointerdown={beginVelocityDrag}
            onpointermove={updateVelocityDrag}
            onpointerup={finishVelocityDrag}
            onpointercancel={finishVelocityDrag}
          >{velocityControlText}<span aria-hidden="true">↕</span></button>
        </div>

        <div class="song-facts" aria-label="Song settings">
          <span>{songBars === 0 ? 'Open length' : `${songBars} ${songBars === 1 ? 'bar' : 'bars'}`}</span>
          <details class="meter-settings">
            <summary title="Change meter and minimum note duration">{songSettings.numerator}/{songSettings.denominator}</summary>
            <div class="meter-popover">
              <label>Beats
                <select value={songSettings.numerator} onchange={(event) => updateMeter('numerator', event)} disabled={controlsLocked}>
                  {#each Array.from({ length: 16 }, (_, index) => index + 1) as value}
                    <option {value}>{value}</option>
                  {/each}
                </select>
              </label>
              <label>Beat note
                <select value={songSettings.denominator} onchange={(event) => updateMeter('denominator', event)} disabled={controlsLocked}>
                  {#each METER_DENOMINATORS as value}
                    <option {value}>1/{value}</option>
                  {/each}
                </select>
              </label>
              <label>Minimum note
                <select value={songSettings.gridDenominator} onchange={(event) => updateMeter('gridDenominator', event)} disabled={controlsLocked}>
                  {#each GRID_DENOMINATORS.filter((value) => value >= songSettings.denominator) as value}
                    <option {value}>1/{value}</option>
                  {/each}
                </select>
              </label>
            </div>
          </details>
          <button
            class="tempo-control"
            class:active={tempoDrag !== null}
            disabled={controlsLocked}
            title={`Tempo counts 1/${songSettings.denominator} beats · Drag vertically to change · Shift-drag for fine control`}
            onpointerdown={beginTempoDrag}
            onpointermove={updateTempoDrag}
            onpointerup={finishTempoDrag}
            onpointercancel={finishTempoDrag}
          >{songSettings.bpm} BPM <span aria-hidden="true">↕</span></button>
        </div>
      </div>

      <div id="setup-drawer" class="setup-drawer" hidden={!setupOpen}>
        <div class="setup-group project-setup">
          <span class="setup-label">Project</span>
          <nav class="menu-bar" aria-label="Project menu">
            <ProjectPanel
              {parts}
              {activePartId}
              {useMidiVelocity}
              song={songSettings}
              audioTakes={projectAudioAssets(audioTakes)}
              disabled={controlsLocked}
              onLoad={loadProject}
            />
          </nav>
        </div>

        <div class="setup-group sound-connection">
          <span class="setup-label">Sound</span>
          <div class="status-line" class:error={state === 'error'} aria-live="polite">
            <span class="status-dot" class:active={state === 'ready'}></span>
            <span>{statusCopy[state]}</span>
          </div>
          {#if state !== 'ready'}
            <button
              class="connection-button primary"
              onclick={startSound}
              disabled={state === 'loading'}
            >
              {state === 'loading' ? 'Loading…' : state === 'error' ? 'Retry sound' : 'Start audio'}
            </button>
            {/if}
        </div>

        <div class="setup-group midi-connection">
          <span class="setup-label">MIDI</span>
          <div
            class="midi-status"
            class:connected={midiStatus.state === 'connected'}
            class:error={midiStatus.state === 'error' || midiStatus.state === 'unsupported'}
            aria-live="polite"
            title={midiStatus.message}
          >
            <span class="status-dot" class:active={midiStatus.state === 'connected'}></span>
            <span>{midiStatus.state === 'connected' ? 'MIDI ready' : 'MIDI off'}</span>
          </div>

          <label class="velocity-toggle">
            <input type="checkbox" bind:checked={useMidiVelocity} disabled={transportActive} />
            <span>Velocity</span>
          </label>

          {#if midiInputs.length > 1}
            <label>
              <span class="visually-hidden">MIDI input</span>
              <select value={selectedMidiInputId} onchange={chooseMidiInput} disabled={transportActive}>
                {#each midiInputs as input}
                  <option value={input.id}>{input.name}</option>
                {/each}
              </select>
            </label>
          {/if}

          {#if midiStatus.state !== 'connected'}
            <button
              class="connection-button"
              onclick={connectKeyboard}
              disabled={state !== 'ready' || transportActive || midiStatus.state === 'requesting'}
            >
              {midiStatus.state === 'requesting' ? 'Connecting…' : 'Connect MIDI'}
            </button>
            {/if}
        </div>

        <div class="setup-group audio-input-setup">
          <span class="setup-label">Input</span>
          <div
            class="audio-input-status"
            class:ready={audioInputState === 'ready'}
            class:error={audioInputState === 'error'}
            title={audioInputMessage}
          >
            {#if audioInputState === 'idle' || audioInputState === 'error'}
              <button
                class="connection-button"
                onclick={() => connectAudioInput()}
                disabled={transportActive}
              >Connect input</button>
            {:else if audioInputState === 'connecting'}
              <span>Connecting…</span>
            {:else if audioInputs.length > 1}
              <label>
                <span class="visually-hidden">Audio input</span>
                <select
                  value={selectedAudioInputId}
                  onchange={chooseAudioInput}
                  disabled={transportActive}
                >
                  {#each audioInputs as input}
                    <option value={input.id}>{input.name}</option>
                  {/each}
                </select>
              </label>
            {:else}
              <span>{audioInputs[0]?.name ?? 'Input ready'}</span>
            {/if}
          </div>
        </div>
      </div>
    </header>

    {#if errorMessage}
      <div class="error-panel" role="alert">
        <strong>Something needs attention.</strong>
        <span>{errorMessage}</span>
      </div>
    {/if}

    <div class="workspace-toolbar">
      <div class="instrument-picker" aria-label="Instrument parts">
        {#each parts as part}
          <div
            class="part-chip"
            class:selected={activePartId === part.id}
            class:hidden={!part.visible}
            class:unconfigured={!partIsConfigured(part)}
            style={`--part-color: ${part.color}`}
          >
            {#if partIsConfigured(part)}
              <label title={activePartId === part.id ? 'The active instrument is always visible' : `Show ${part.name} notes`}>
                <input
                  type="checkbox"
                  checked={part.visible}
                  disabled={controlsLocked || activePartId === part.id}
                  aria-label={`Show ${part.name} notes`}
                  onchange={() => togglePartVisibility(part.id)}
                />
              </label>
            {:else}
              <span class="visibility-spacer" aria-hidden="true"></span>
            {/if}
            <button
              class="part-select"
              aria-pressed={activePartId === part.id}
              disabled={controlsLocked || !partIsConfigured(part)}
              onclick={() => choosePart(part.id)}
              title={partIsConfigured(part)
                ? part.midiOutput
                  ? `${part.name} · MIDI Out`
                  : part.name
                : `${part.name} is empty`}
            >
              <span class="part-swatch" aria-hidden="true"></span>
              {part.name}
            </button>
            <button
              class="part-settings"
              disabled={controlsLocked}
              onclick={() => openPartSettings(part.id)}
              aria-label={`Configure ${part.name}`}
              title={`Choose voice and color for ${part.name}`}
            >⋯</button>
          </div>
        {/each}
      </div>

      <div class="transport-actions" aria-label="Playback controls">
        <button
          class="play-button"
          onclick={play}
          disabled={state !== 'ready' || (allNotes.length === 0 && audioTakes.length === 0) || controlsLocked}
        >
          <span aria-hidden="true">▶</span> Play
        </button>
        <button
          class="record-button"
          onclick={record}
          disabled={state !== 'ready' || midiStatus.state !== 'connected' || controlsLocked}
        >
          <span aria-hidden="true">●</span> Record
        </button>
        <button
          class="audio-record-button"
          onclick={recordAudio}
          disabled={state !== 'ready' || audioInputState !== 'ready' || controlsLocked || audioTakes.length >= MAX_AUDIO_TAKES}
          title={audioTakes.length >= MAX_AUDIO_TAKES
            ? 'Delete an audio layer before recording another'
            : 'Record a new audio layer from the selected start measure'}
        >
          <span aria-hidden="true">●</span> Audio
        </button>
        <button onclick={stopTransport} disabled={!transportActive}>
          <span aria-hidden="true">■</span> Stop
        </button>
        {#if !transportActive && playbackStartBar > 0}
          <button
            class="playback-cue-reset"
            onclick={() => setPlaybackStart(0)}
            disabled={isDuplicating}
            title="Reset playback start to measure 1"
          >
            Start {playbackStartBar + 1} <span aria-hidden="true">×</span>
          </button>
        {:else}
          <output aria-label="Current position">{playheadPosition}</output>
        {/if}
      </div>

    </div>

    <div class="audio-track-bar" class:has-take={audioTakes.length > 0}>
      <div class="audio-track-title">
        <span class="audio-track-dot" aria-hidden="true"></span>
        <strong>Audio</strong>
      </div>
      <button
        class="audio-metronome-toggle"
        class:active={audioMetronomeEnabled}
        aria-pressed={audioMetronomeEnabled}
        onclick={() => audioMetronomeEnabled = !audioMetronomeEnabled}
        disabled={transportActive}
        title="Play an accented metronome during the count-in and audio recording"
      >Click {audioMetronomeEnabled ? 'on' : 'off'}</button>
      <div class="audio-take-summary">
        {#if audioTakes.length > 0}
          <div class="audio-layer-list">
            {#each audioTakes as take (take.assetId)}
              <div class="audio-layer-row">
                <input
                  class="audio-layer-name"
                  value={take.name}
                  maxlength="40"
                  aria-label="Audio layer name"
                  onblur={(event) => renameAudioTake(take.assetId, event)}
                  onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                  disabled={controlsLocked}
                />
                <div class="audio-take-block" class:muted={take.muted}>
                  <div class="audio-waveform" aria-hidden="true">
                    {#each take.peaks as peak}
                      <span style={`height: ${Math.max(4, peak * 100)}%`}></span>
                    {/each}
                  </div>
                  <span>
                    measure {Math.floor(take.startTick / barTickSize) + 1}
                    · {take.durationSeconds.toFixed(1)}s
                  </span>
                </div>
                <div class="audio-take-controls" aria-label={`${take.name} controls`}>
                  <button
                    class:active={take.muted}
                    aria-pressed={take.muted}
                    onclick={() => toggleAudioMute(take.assetId)}
                    disabled={controlsLocked}
                  >{take.muted ? 'Muted' : 'Mute'}</button>
                  <button
                    onclick={() => adjustAudioGain(take.assetId, -3)}
                    disabled={controlsLocked || take.gainDb <= -24}
                    aria-label={`Decrease ${take.name} level by 3 decibels`}
                  >−</button>
                  <output aria-label={`${take.name} playback level`}>{formatGain(take.gainDb)}</output>
                  <button
                    onclick={() => adjustAudioGain(take.assetId, 3)}
                    disabled={controlsLocked || take.gainDb >= 24}
                    aria-label={`Increase ${take.name} level by 3 decibels`}
                  >+</button>
                </div>
                <button onclick={() => clearAudioTake(take.assetId)} disabled={controlsLocked}>Delete</button>
              </div>
            {/each}
          </div>
        {:else}
          <span>No audio layers · connect an input to record</span>
        {/if}
      </div>
    </div>

    <div class="roll-stage">
      {#if isCountingIn}
        <div class="recording-overlay count-in" role="status" aria-live="assertive">
          <strong class:word={typeof countdownValue === 'string'}>{countdownValue}</strong>
          <span>{countInMode === 'audio' ? 'One measure count-in…' : 'Recording starts…'}</span>
        </div>
      {:else if isRecording || isAudioRecording}
        <div class="recording-overlay recording-now" role="status">
          <span class="recording-dot"></span>
          <strong>{isAudioRecording ? 'Recording audio' : 'Recording MIDI'}</strong>
        </div>
      {/if}

      <PianoRoll
        notes={activeNotes}
        timelineNotes={allNotes}
        {backgroundParts}
        activeColor={activePart.color}
        {selectedIds}
        {newNoteVelocity}
        {barTickSize}
        {beatTickSize}
        {gridTickSize}
        {duplicateRequest}
        {lastPlacedTick}
        {playbackStartBar}
        isPlaying={isPlaying || isRecording || isAudioRecording}
        {playheadTick}
        disabled={isCountingIn || isRecording || isAudioRecording}
        onNotesChange={previewNotes}
        onCommit={commitNotes}
        onSelect={selectNotes}
        onAudition={audition}
        onDuplicateModeChange={(active) => isDuplicating = active}
        onHarmonyModeChange={(active, barIndex) => {
          isHarmonyActive = active;
          harmonyBarIndex = barIndex;
        }}
        onPlaybackStartChange={setPlaybackStart}
      />
    </div>

    <footer>
      <span>{allNotes.length} {allNotes.length === 1 ? 'note' : 'notes'} · {activeNotes.length} in {activePart.name}</span>
      <span>{isHarmonyActive ? `Harmony lens · measure ${harmonyBarIndex + 1}` : `${gridLabel(songSettings)} grid`}</span>
      <span>{isAudioRecording ? 'Recording audio input' : isRecording ? 'Recording MIDI' : isCountingIn ? 'Get ready…' : isDuplicating ? 'Duplicate: move, then click · Esc to cancel' : isHarmonyActive ? 'Green fits · gold adds tension · red clashes' : selectedIds.length > 1 ? `${selectedIds.length} notes selected` : selectedIds.length === 1 ? 'Note selected' : 'Ready for a note'}</span>
    </footer>
  </section>
</main>

{#if settingsPart}
  <PartSettingsModal
    part={settingsPart}
    {midiOutputs}
    disabled={controlsLocked}
    onSave={configurePart}
    onClose={() => settingsPartId = null}
  />
{/if}
