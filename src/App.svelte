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
  import { BrowserSynth, type SynthState } from './lib/synth';
  import { instrumentById } from './lib/instruments';
  import {
    MidiController,
    resolveMidiVelocity,
    type MidiInputInfo,
    type MidiOutputInfo,
    type MidiStatus,
  } from './midi/midi-controller';
  import {
    BAR_TICKS,
    BEATS_PER_BAR,
    GRID_TICKS,
    TICKS_PER_BEAT,
    occupiedBarCount,
    playbackEndTick,
    type Note,
  } from './model/note';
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
    DEFAULT_BPM,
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
    blob: Blob;
    buffer: AudioBuffer | null;
    startTick: number;
    durationSeconds: number;
    gainDb: number;
    muted: boolean;
    mimeType: string;
    peaks: number[];
  }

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
  let countdownValue = 3;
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
  let audioTake: AudioTake | null = null;

  $: transportActive = isPlaying || isRecording || isAudioRecording || isCountingIn;
  $: controlsLocked = transportActive || isDuplicating;
  $: activePart = parts.find((part) => part.id === activePartId) ?? parts[0];
  $: settingsPart = parts.find((part) => part.id === settingsPartId) ?? null;
  $: activeNotes = activePart?.notes ?? [];
  $: allNotes = allPartNotes(parts);
  $: lastPlacedTick = findLastPlacedTick(allNotes);
  $: backgroundParts = parts.filter((part) => part.visible && part.id !== activePartId);
  $: noteEndTick = playbackEndTick(allNotes);
  $: takeEndTick = audioTake
    ? audioEndTick(audioTake.startTick, audioTake.durationSeconds, DEFAULT_BPM)
    : 0;
  $: songEndTick = Math.max(noteEndTick, takeEndTick);
  $: songBars = songEndTick === 0 ? 0 : Math.ceil(songEndTick / BAR_TICKS);
  $: playbackStartTick = playbackStartBar * BAR_TICKS;
  $: maximumPlaybackStartBar = Math.max(0, songBars - 1);
  $: if (!transportActive && playbackStartBar > maximumPlaybackStartBar) {
    playbackStartBar = maximumPlaybackStartBar;
    playheadTick = playbackStartBar * BAR_TICKS;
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
      if (audioTake && !audioTake.buffer) {
        audioTake = await decodeAudioTake(audioTake, audioTake.blob);
      }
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

  async function loadProject(project: TomoeProject, audioBlob: Blob | null) {
    if (transportActive) stopTransport();
    parts = cloneParts(project.parts);
    activePartId = project.workspace.activePartId;
    selectedIds = [];
    history.clear();
    placedNoteIds = [];
    audioTake = project.audio.take && audioBlob
      ? {
          ...project.audio.take,
          blob: audioBlob,
          buffer: null,
          peaks: [],
        }
      : null;
    playbackStartBar = 0;
    playheadTick = 0;
    useMidiVelocity = project.settings.useMidiVelocity;
    if (state === 'ready') {
      synth.configureParts(parts, activePartId);
      if (audioTake) audioTake = await decodeAudioTake(audioTake, audioTake.blob);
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

  function projectAudioAsset(): ProjectAudioAsset | null {
    if (!audioTake) return null;
    const {
      assetId,
      startTick,
      durationSeconds,
      gainDb,
      muted,
      mimeType,
      blob,
    } = audioTake;
    return { assetId, startTick, durationSeconds, gainDb, muted, mimeType, blob };
  }

  function formatPosition(tick: number) {
    const barTicks = TICKS_PER_BEAT * BEATS_PER_BAR;
    const bar = Math.floor(tick / barTicks);
    const tickInBar = tick - bar * barTicks;
    const beat = Math.min(3, Math.floor(tickInBar / TICKS_PER_BEAT));
    const tickInBeat = tickInBar - beat * TICKS_PER_BEAT;
    const sixteenth = Math.min(3, Math.floor(tickInBeat / GRID_TICKS));
    return `${bar + 1}.${beat + 1}.${sixteenth + 1}`;
  }

  function updatePlayhead() {
    if (!isPlaying && !isRecording && !isAudioRecording) return;

    const elapsedSeconds = Math.max(0, synth.currentTime - playbackStartTime);
    const elapsedTick = secondsToTicks(elapsedSeconds, DEFAULT_BPM);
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
    if (state !== 'ready' || transportActive || (allNotes.length === 0 && !audioTake)) return;
    errorMessage = '';

    try {
      transportEndTick = songEndTick;
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, DEFAULT_BPM, playbackStartTick),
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

  function waitForCountInBeat(): Promise<void> {
    return new Promise((resolve) => {
      resolveCountInWait = resolve;
      countInTimer = setTimeout(() => {
        countInTimer = null;
        resolveCountInWait = null;
        resolve();
      }, 1000);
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

    for (const value of [3, 2, 1]) {
      countdownValue = value;
      await waitForCountInBeat();
      if (token !== countInToken) return;
    }

    try {
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, DEFAULT_BPM, recordingStartTick),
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
    if (audioTake && !window.confirm('Replace the current audio take with a new recording?')) return;

    errorMessage = '';
    recordingStartTick = playbackStartTick;
    playheadTick = recordingStartTick;
    selectedIds = [];
    countInMode = 'audio';
    isCountingIn = true;
    const token = ++countInToken;

    for (const value of [3, 2, 1]) {
      countdownValue = value;
      await waitForCountInBeat();
      if (token !== countInToken) return;
    }

    let captureStarted = false;
    try {
      audioCapture.start();
      captureStarted = true;
      playbackStartTime = await schedulePlayback(
        buildPlaybackEvents(parts, DEFAULT_BPM, recordingStartTick),
        recordingStartTick,
        false,
      );
      if (token !== countInToken) {
        stopScheduledPlayback();
        await audioCapture.stop();
        return;
      }
      isCountingIn = false;
      isAudioRecording = true;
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
      DEFAULT_BPM,
      recordingStartTick,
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
        startTick: recordingStartTick,
        durationSeconds: 1,
        gainDb: 0,
        muted: false,
        mimeType: captured.mimeType,
      };
      audioTake = await decodeAudioTake({
        ...manifest,
        blob: captured.blob,
        buffer: null,
        peaks: [],
      }, captured.blob);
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

  function clearAudioTake() {
    if (
      controlsLocked ||
      !audioTake ||
      !window.confirm('Clear the recorded audio take? This test build does not save audio files.')
    ) return;
    audioTake = null;
  }

  function adjustAudioGain(deltaDb: number) {
    if (!audioTake || controlsLocked) return;
    audioTake = {
      ...audioTake,
      gainDb: Math.min(24, Math.max(-24, audioTake.gainDb + deltaDb)),
    };
  }

  function toggleAudioMute() {
    if (!audioTake || controlsLocked) return;
    audioTake = { ...audioTake, muted: !audioTake.muted };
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
      if (includeAudioTake && audioTake) {
        if (!audioTake.buffer) throw new Error('Start audio to prepare the saved audio take.');
        const window = audioPlaybackWindow(
          audioTake.startTick,
          audioTake.durationSeconds,
          timelineStartTick,
          DEFAULT_BPM,
        );
        if (window) {
          synth.scheduleAudio(
            audioTake.buffer,
            startTime,
            window.delaySeconds,
            window.offsetSeconds,
            audioTake.muted ? 0 : dbToGain(audioTake.gainDb),
          );
        }
      }
      return startTime;
    } catch (error) {
      synth.stopSequence();
      throw error;
    }
  }

  function stopScheduledPlayback() {
    synth.stopSequence();
    midi.stopOutputSequence();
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
    playheadTick = normalizedBar * BAR_TICKS;
  }

  function undo() {
    if (isDuplicating) return;
    stopBeforeEdit();
    const result = history.undo(parts);
    parts = result.parts;
    if (result.partId) choosePart(result.partId);
    selectedIds = [];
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

  onDestroy(() => {
    cancelCountIn();
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    midi.disconnect();
    audioCapture.disconnect();
    synth.stopAll();
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<svelte:head>
  <title>Tomoe — Musical Notebook</title>
  <meta
    name="description"
    content="A calm browser piano roll for sketching a melody."
  />
</svelte:head>

<main>
  <section class="notebook" aria-labelledby="page-title">
    <header class="page-header">
      <div class="brand-lockup">
        <div class="eyebrow">Tomoe</div>
        <h1 id="page-title">Musical notebook</h1>
      </div>
      <nav class="menu-bar" aria-label="Project menu">
        <ProjectPanel
          {parts}
          {activePartId}
          {useMidiVelocity}
          audioTake={projectAudioAsset()}
          disabled={controlsLocked}
          onLoad={loadProject}
        />
      </nav>

      <div class="edit-actions header-edit-actions" aria-label="Edit actions">
        <button onclick={undo} disabled={!history.canUndo || isDuplicating} title="Undo (Ctrl+Z)">Undo</button>
        <button onclick={redo} disabled={!history.canRedo || isDuplicating} title="Redo (Ctrl+Y)">Redo</button>
        <button onclick={removeSelected} disabled={selectedIds.length === 0 || isDuplicating} title="Delete selected notes">
          Delete
        </button>
      </div>

      <div class="connection-toolbar" aria-label="Audio and MIDI connections">
        <div class="connection-group sound-connection">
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

        <div class="connection-divider" aria-hidden="true"></div>

        <div class="connection-group midi-connection">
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
      </div>

      <div class="song-facts" aria-label="Song settings">
        <span>{songBars === 0 ? 'Open length' : `${songBars} ${songBars === 1 ? 'bar' : 'bars'}`}</span>
        <span>4/4</span>
        <span>120 BPM</span>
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
          disabled={state !== 'ready' || (allNotes.length === 0 && !audioTake) || controlsLocked}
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
          disabled={state !== 'ready' || audioInputState !== 'ready' || controlsLocked}
          title="Record the connected audio input from the selected start measure"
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

    <div class="audio-track-bar" class:has-take={audioTake !== null}>
      <div class="audio-track-title">
        <span class="audio-track-dot" aria-hidden="true"></span>
        <strong>Audio</strong>
      </div>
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
      <div class="audio-take-summary">
        {#if audioTake}
          <div class="audio-take-block" class:muted={audioTake.muted}>
            <div class="audio-waveform" aria-hidden="true">
              {#each audioTake.peaks as peak}
                <span style={`height: ${Math.max(4, peak * 100)}%`}></span>
              {/each}
            </div>
            <span>
              Take · measure {Math.floor(audioTake.startTick / BAR_TICKS) + 1}
              · {audioTake.durationSeconds.toFixed(1)}s
            </span>
          </div>
          <div class="audio-take-controls" aria-label="Audio take controls">
            <button
              class:active={audioTake.muted}
              aria-pressed={audioTake.muted}
              onclick={toggleAudioMute}
              disabled={controlsLocked}
            >{audioTake.muted ? 'Muted' : 'Mute'}</button>
            <button
              onclick={() => adjustAudioGain(-3)}
              disabled={controlsLocked || audioTake.gainDb <= -24}
              aria-label="Decrease audio level by 3 decibels"
              title="Decrease audio level"
            >−</button>
            <output aria-label="Audio playback level">{formatGain(audioTake.gainDb)}</output>
            <button
              onclick={() => adjustAudioGain(3)}
              disabled={controlsLocked || audioTake.gainDb >= 24}
              aria-label="Increase audio level by 3 decibels"
              title="Increase audio level"
            >+</button>
          </div>
          <button onclick={clearAudioTake} disabled={controlsLocked}>Clear</button>
        {:else}
          <span>No take · audio is temporary in this test build</span>
        {/if}
      </div>
    </div>

    <div class="roll-stage">
      {#if isCountingIn}
        <div class="recording-overlay count-in" role="status" aria-live="assertive">
          <strong>{countdownValue}</strong>
          <span>{countInMode === 'audio' ? 'Audio recording starts…' : 'Recording starts…'}</span>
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
      <span>{isHarmonyActive ? `Harmony lens · measure ${harmonyBarIndex + 1}` : 'Sixteenth-note grid'}</span>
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
