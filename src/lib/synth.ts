import { AudioWorkletNodeSynthesizer, type ISequencer } from 'js-synthesizer';
import { instrumentById, type InstrumentId } from './instruments';
import type { PlaybackEvent } from '../transport/schedule';

const TEST_VELOCITY = 100;
const AUDITION_DURATION_MS = 560;
export const PLAYBACK_LEAD_IN_MS = 60;
const PART_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export interface SynthPart {
  id: string;
  instrumentId: InstrumentId | null;
}

export type SynthState = 'idle' | 'loading' | 'ready' | 'error';

export class BrowserSynth {
  private context: AudioContext | null = null;
  private synth: AudioWorkletNodeSynthesizer | null = null;
  private soundfontId: number | null = null;
  private sequencer: ISequencer | null = null;
  private sequencerClientId: number | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | null = null;
  private auditionPitch: number | null = null;
  private liveNotes = new Map<number, number>();
  private audioSources = new Set<AudioBufferSourceNode>();
  private metronomeSources = new Set<OscillatorNode>();
  private partChannels = new Map<string, number>();
  private activePartId = '';

  async start(parts: readonly SynthPart[], activePartId: string): Promise<void> {
    if (this.context && this.synth && this.soundfontId !== null) {
      await this.context.resume();
      this.configureParts(parts, activePartId);
      return;
    }

    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;

    try {
      const assetUrl = (file: string) =>
        new URL(`assets/${file}`, `${window.location.origin}${import.meta.env.BASE_URL}`).href;

      await context.audioWorklet.addModule(assetUrl('libfluidsynth-2.4.6.js'));
      await context.audioWorklet.addModule(assetUrl('js-synthesizer.worklet.js'));

      const synth = new AudioWorkletNodeSynthesizer();
      synth.init(context.sampleRate);
      const node = synth.createAudioNode(context);
      node.connect(context.destination);

      const response = await fetch(assetUrl('TimGM6mb.sf2'));
      if (!response.ok) {
        throw new Error(`Sound library request failed (${response.status}).`);
      }

      const soundfontId = await synth.loadSFont(await response.arrayBuffer());
      const sequencer = await synth.createSequencer();
      const sequencerClientId = await sequencer.registerSynthesizer(synth);
      this.synth = synth;
      this.soundfontId = soundfontId;
      this.sequencer = sequencer;
      this.sequencerClientId = sequencerClientId;
      this.configureParts(parts, activePartId);
      await context.resume();
    } catch (error) {
      await context.close();
      this.context = null;
      this.synth = null;
      this.soundfontId = null;
      this.sequencer = null;
      this.sequencerClientId = null;
      throw error;
    }
  }

  configureParts(parts: readonly SynthPart[], activePartId: string): void {
    if (!this.synth || this.soundfontId === null) {
      return;
    }

    if (parts.length > PART_CHANNELS.length) {
      throw new Error(`Tomoe can play at most ${PART_CHANNELS.length} parts.`);
    }
    this.stopSequence();
    this.partChannels.clear();
    parts.forEach((part, index) => {
      if (part.instrumentId === null) return;
      const instrument = instrumentById(part.instrumentId);
      if (!instrument) throw new Error(`Unknown instrument: ${part.instrumentId}`);
      const channel = PART_CHANNELS[index];
      this.partChannels.set(part.id, channel);
      this.synth?.midiProgramSelect(channel, this.soundfontId as number, 0, instrument.program);
    });
    this.selectPart(activePartId);
  }

  selectPart(partId: string): void {
    this.stopAudition();
    this.releaseLiveNotes();
    this.activePartId = partId;
  }

  playNote(pitch = 60, durationMs = AUDITION_DURATION_MS): void {
    if (!this.synth) {
      throw new Error('The instrument is not ready yet.');
    }

    this.stopAudition();
    const channel = this.activeChannel();
    this.synth.midiNoteOn(channel, pitch, TEST_VELOCITY);
    this.auditionPitch = pitch;
    this.noteTimer = setTimeout(() => {
      this.synth?.midiNoteOff(channel, pitch);
      this.auditionPitch = null;
      this.noteTimer = null;
    }, durationMs);
  }

  playLiveNote(pitch: number, velocity: number): void {
    if (!this.synth) return;
    this.stopAudition();
    const channel = this.activeChannel();
    const previousChannel = this.liveNotes.get(pitch);
    if (previousChannel !== undefined) this.synth.midiNoteOff(previousChannel, pitch);
    this.synth.midiNoteOn(
      channel,
      Math.min(127, Math.max(0, pitch)),
      Math.min(127, Math.max(1, velocity)),
    );
    this.liveNotes.set(pitch, channel);
  }

  releaseLiveNote(pitch: number): void {
    const channel = this.liveNotes.get(pitch);
    if (channel === undefined) return;
    this.synth?.midiNoteOff(channel, pitch);
    this.liveNotes.delete(pitch);
  }

  releaseLiveNotes(): void {
    for (const [pitch, channel] of this.liveNotes) {
      this.synth?.midiNoteOff(channel, pitch);
    }
    this.liveNotes.clear();
  }

  // Keep the M0 method available across Vite hot reloads while an older page
  // instance may still be alive in the browser.
  playTestNote(): void {
    this.playNote(60, 900);
  }

  async scheduleSequence(events: readonly PlaybackEvent[]): Promise<number> {
    if (
      !this.context ||
      !this.synth ||
      !this.sequencer ||
      this.sequencerClientId === null
    ) {
      throw new Error('The instrument is not ready yet.');
    }

    await this.context.resume();
    this.stopSequence();
    const baseTick = await this.sequencer.getTick();
    const startTime = this.context.currentTime + PLAYBACK_LEAD_IN_MS / 1000;

    for (const event of events) {
      const channel = this.partChannels.get(event.partId);
      if (channel === undefined) continue;
      this.sequencer.sendEventToClientAt(
        this.sequencerClientId,
        {
          type: 'note',
          channel,
          key: event.pitch,
          vel: event.velocity,
          duration: event.durationMs,
        },
        baseTick + PLAYBACK_LEAD_IN_MS + event.startMs,
        true,
      );
    }

    return startTime;
  }

  async decodeAudio(blob: Blob): Promise<AudioBuffer> {
    if (!this.context) throw new Error('Start audio before using an audio take.');
    return this.context.decodeAudioData(await blob.arrayBuffer());
  }

  scheduleAudio(
    buffer: AudioBuffer,
    transportStartTime: number,
    delaySeconds: number,
    offsetSeconds: number,
    gainValue = 1,
  ): void {
    if (!this.context) throw new Error('The instrument is not ready yet.');
    if (offsetSeconds >= buffer.duration) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.value = Math.max(0, gainValue);
    source.connect(gain);
    gain.connect(this.context.destination);
    source.addEventListener('ended', () => this.audioSources.delete(source), { once: true });
    this.audioSources.add(source);
    source.start(
      Math.max(this.context.currentTime, transportStartTime + Math.max(0, delaySeconds)),
      Math.max(0, offsetSeconds),
    );
  }

  scheduleMetronomeClick(startTime: number, accented: boolean): void {
    if (!this.context) throw new Error('The instrument is not ready yet.');
    const start = Math.max(this.context.currentTime, startTime);
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = accented ? 1320 : 880;
    gain.gain.setValueAtTime(accented ? 0.18 : 0.1, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);
    oscillator.connect(gain);
    gain.connect(this.context.destination);
    oscillator.addEventListener('ended', () => {
      this.metronomeSources.delete(oscillator);
      oscillator.disconnect();
      gain.disconnect();
    }, { once: true });
    this.metronomeSources.add(oscillator);
    oscillator.start(start);
    oscillator.stop(start + 0.06);
  }

  stopSequence(): void {
    if (this.sequencer && this.sequencerClientId !== null) {
      this.sequencer.removeAllEventsFromClient(this.sequencerClientId);
    }
    this.stopAudition();
    this.releaseLiveNotes();
    for (const source of this.audioSources) source.stop();
    this.audioSources.clear();
    for (const source of this.metronomeSources) source.stop();
    this.metronomeSources.clear();
    for (const channel of this.partChannels.values()) {
      this.synth?.midiAllSoundsOff(channel);
    }
  }

  get currentTime(): number {
    return this.context?.currentTime ?? 0;
  }

  stopAll(): void {
    this.stopSequence();
    this.stopAudition();
    this.synth?.midiAllSoundsOff();
  }

  private stopAudition(): void {
    if (this.noteTimer) {
      clearTimeout(this.noteTimer);
      this.noteTimer = null;
    }
    if (this.auditionPitch !== null) {
      this.synth?.midiNoteOff(this.activeChannel(), this.auditionPitch);
      this.auditionPitch = null;
    }
  }

  private activeChannel(): number {
    return this.partChannels.get(this.activePartId) ?? PART_CHANNELS[0];
  }
}
