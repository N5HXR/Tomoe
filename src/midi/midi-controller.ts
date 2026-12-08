export type MidiNoteMessage =
  | { type: 'note-on'; pitch: number; velocity: number }
  | { type: 'note-off'; pitch: number; velocity: number };

export interface MidiInputInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export interface MidiOutputInfo {
  id: string;
  name: string;
  manufacturer: string;
}

export interface MidiOutputPlaybackEvent {
  output: MidiOutputInfo;
  pitch: number;
  velocity: number;
  startMs: number;
  durationMs: number;
}

export type MidiConnectionState =
  | 'idle'
  | 'requesting'
  | 'connected'
  | 'disconnected'
  | 'unsupported'
  | 'error';

export interface MidiStatus {
  state: MidiConnectionState;
  message: string;
}

export const NOMINAL_MIDI_VELOCITY = 100;

export function resolveMidiVelocity(
  sourceVelocity: number,
  useSourceVelocity: boolean,
): number {
  return useSourceVelocity
    ? Math.min(127, Math.max(1, Math.round(sourceVelocity)))
    : NOMINAL_MIDI_VELOCITY;
}

export function parseMidiMessage(data: ArrayLike<number>): MidiNoteMessage | null {
  if (data.length < 3) return null;

  const command = data[0] & 0xf0;
  const pitch = data[1] & 0x7f;
  const velocity = data[2] & 0x7f;

  if (command === 0x90) {
    return velocity === 0
      ? { type: 'note-off', pitch, velocity: 0 }
      : { type: 'note-on', pitch, velocity };
  }

  if (command === 0x80) {
    return { type: 'note-off', pitch, velocity };
  }

  return null;
}

export function preferredInput(inputs: readonly MidiInputInfo[]): MidiInputInfo | null {
  const mpkInputs = inputs.filter((input) => /mpk\s*mini/i.test(input.name));
  if (mpkInputs.length > 0) {
    return [...mpkInputs].sort(
      (left, right) =>
        left.name.length - right.name.length || left.name.localeCompare(right.name),
    )[0];
  }
  return inputs[0] ?? null;
}

interface MidiControllerCallbacks {
  onNoteOn: (pitch: number, velocity: number) => void;
  onNoteOff: (pitch: number) => void;
  onReleaseAll: () => void;
  onInputsChanged: (inputs: MidiInputInfo[], selectedId: string) => void;
  onOutputsChanged: (outputs: MidiOutputInfo[]) => void;
  onStatusChanged: (status: MidiStatus) => void;
}

const MIDI_CHANNEL = 0;
const NOTE_ON = 0x90 | MIDI_CHANNEL;
const NOTE_OFF = 0x80 | MIDI_CHANNEL;
const CONTROL_CHANGE = 0xb0 | MIDI_CHANNEL;
const ALL_SOUND_OFF = 120;
const ALL_NOTES_OFF = 123;

export class MidiController {
  private access: MIDIAccess | null = null;
  private selectedInput: MIDIInput | null = null;
  private preferredName = '';
  private liveOutputNotes = new Map<number, MidiOutputInfo>();
  private outputAuditionTimer: ReturnType<typeof setTimeout> | null = null;
  private outputAudition: { pitch: number; output: MidiOutputInfo } | null = null;
  private scheduledOutputs = new Set<MIDIOutput>();

  constructor(private readonly callbacks: MidiControllerCallbacks) {}

  async connect(): Promise<void> {
    if (!navigator.requestMIDIAccess) {
      this.callbacks.onStatusChanged({
        state: 'unsupported',
        message: 'This browser does not offer MIDI access.',
      });
      return;
    }

    this.callbacks.onStatusChanged({
      state: 'requesting',
      message: 'Waiting for Chrome’s MIDI permission…',
    });

    this.access = await navigator.requestMIDIAccess({ sysex: false });
    this.access.onstatechange = () => this.refreshPorts();
    this.refreshPorts(true);
  }

  selectInput(id: string): void {
    if (!this.access) return;
    const input = this.access.inputs.get(id);
    if (!input || input.state !== 'connected') return;
    this.preferredName = input.name ?? 'MIDI keyboard';
    this.attach(input);
    this.publishInputs();
  }

  disconnect(): void {
    this.stopOutputSequence();
    this.releaseAllOutputNotes();
    if (this.access) this.access.onstatechange = null;
    this.detach();
    this.access = null;
    this.preferredName = '';
    this.callbacks.onOutputsChanged([]);
  }

  playOutputNote(output: MidiOutputInfo, pitch: number, velocity = 100, durationMs = 560): void {
    this.stopOutputAudition();
    const port = this.requireOutput(output);
    const normalizedPitch = clampMidi(pitch, 0);
    port.send([NOTE_ON, normalizedPitch, clampMidi(velocity, 1)]);
    this.outputAudition = { pitch: normalizedPitch, output };
    this.outputAuditionTimer = setTimeout(() => {
      this.sendOutputNoteOff(output, normalizedPitch);
      this.outputAudition = null;
      this.outputAuditionTimer = null;
    }, durationMs);
  }

  playLiveOutputNote(output: MidiOutputInfo, pitch: number, velocity: number): void {
    this.stopOutputAudition();
    const normalizedPitch = clampMidi(pitch, 0);
    const previous = this.liveOutputNotes.get(normalizedPitch);
    if (previous) this.sendOutputNoteOff(previous, normalizedPitch);
    this.requireOutput(output).send([
      NOTE_ON,
      normalizedPitch,
      clampMidi(velocity, 1),
    ]);
    this.liveOutputNotes.set(normalizedPitch, output);
  }

  releaseLiveOutputNote(pitch: number): void {
    const normalizedPitch = clampMidi(pitch, 0);
    const output = this.liveOutputNotes.get(normalizedPitch);
    if (!output) return;
    this.sendOutputNoteOff(output, normalizedPitch);
    this.liveOutputNotes.delete(normalizedPitch);
  }

  releaseAllOutputNotes(): void {
    this.stopOutputAudition();
    for (const [pitch, output] of this.liveOutputNotes) {
      this.sendOutputNoteOff(output, pitch);
    }
    this.liveOutputNotes.clear();
  }

  assertOutputsAvailable(outputs: readonly MidiOutputInfo[]): void {
    for (const output of outputs) this.requireOutput(output);
  }

  scheduleOutputSequence(
    events: readonly MidiOutputPlaybackEvent[],
    leadInMs = 60,
  ): void {
    this.stopOutputSequence();
    const startTime = performance.now() + leadInMs;
    for (const event of events) {
      const output = this.requireOutput(event.output);
      this.scheduledOutputs.add(output);
      const pitch = clampMidi(event.pitch, 0);
      output.send(
        [NOTE_ON, pitch, clampMidi(event.velocity, 1)],
        startTime + event.startMs,
      );
      output.send(
        [NOTE_OFF, pitch, 0],
        startTime + event.startMs + event.durationMs,
      );
    }
  }

  stopOutputSequence(): void {
    for (const output of this.scheduledOutputs) {
      try {
        (output as MIDIOutput & { clear?: () => void }).clear?.();
        output.send([CONTROL_CHANGE, ALL_NOTES_OFF, 0]);
        output.send([CONTROL_CHANGE, ALL_SOUND_OFF, 0]);
      } catch {
        // A physically disconnected port cannot receive cleanup messages.
      }
    }
    this.scheduledOutputs.clear();
  }

  private refreshPorts(chooseInitial = false): void {
    this.refreshInputs(chooseInitial);
    this.publishOutputs();
  }

  private refreshInputs(chooseInitial = false): void {
    if (!this.access) return;
    const connected = this.connectedInputs();

    if (
      this.selectedInput &&
      connected.some((input) => input.id === this.selectedInput?.id)
    ) {
      this.publishInputs();
      return;
    }

    if (this.selectedInput) this.detach();

    const reconnect = this.preferredName
      ? connected.find((input) => input.name === this.preferredName)
      : null;
    const initial = chooseInitial ? preferredInput(connected.map(toInputInfo)) : null;
    const next = reconnect ?? connected.find((input) => input.id === initial?.id) ?? null;

    if (next) {
      this.preferredName = next.name ?? 'MIDI keyboard';
      this.attach(next);
      this.publishInputs();
    } else {
      this.callbacks.onStatusChanged({
        state: 'disconnected',
        message: connected.length
          ? 'Choose a MIDI keyboard.'
          : 'No MIDI keyboard is connected.',
      });
      this.publishInputs();
    }
  }

  private connectedInputs(): MIDIInput[] {
    if (!this.access) return [];
    return Array.from(this.access.inputs.values())
      .filter((input) => input.state === 'connected')
      .sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''));
  }

  private connectedOutputs(): MIDIOutput[] {
    if (!this.access?.outputs) return [];
    return Array.from(this.access.outputs.values())
      .filter((output) => output.state === 'connected')
      .sort((left, right) => (left.name ?? '').localeCompare(right.name ?? ''));
  }

  private attach(input: MIDIInput): void {
    if (this.selectedInput?.id !== input.id) this.detach();
    this.selectedInput = input;
    input.onmidimessage = (event) => this.handleMessage(event);
    this.callbacks.onStatusChanged({
      state: 'connected',
      message: input.name ?? 'MIDI keyboard connected',
    });
  }

  private detach(): void {
    if (this.selectedInput) this.selectedInput.onmidimessage = null;
    this.selectedInput = null;
    this.callbacks.onReleaseAll();
  }

  private publishInputs(): void {
    this.callbacks.onInputsChanged(
      this.connectedInputs().map(toInputInfo),
      this.selectedInput?.id ?? '',
    );
  }

  private publishOutputs(): void {
    this.callbacks.onOutputsChanged(this.connectedOutputs().map(toOutputInfo));
  }

  private requireOutput(target: MidiOutputInfo): MIDIOutput {
    const output = this.findOutput(target);
    if (!output) throw new Error(`MIDI output “${target.name}” is not connected.`);
    return output;
  }

  private findOutput(target: MidiOutputInfo): MIDIOutput | null {
    if (!this.access) return null;
    const byId = this.access.outputs.get(target.id);
    if (byId?.state === 'connected') return byId;
    return this.connectedOutputs().find((output) =>
      (output.name ?? 'MIDI output') === target.name &&
      (output.manufacturer ?? '') === target.manufacturer
    ) ?? null;
  }

  private sendOutputNoteOff(output: MidiOutputInfo, pitch: number): void {
    this.findOutput(output)?.send([NOTE_OFF, clampMidi(pitch, 0), 0]);
  }

  private stopOutputAudition(): void {
    if (this.outputAuditionTimer) clearTimeout(this.outputAuditionTimer);
    this.outputAuditionTimer = null;
    if (this.outputAudition) {
      this.sendOutputNoteOff(this.outputAudition.output, this.outputAudition.pitch);
      this.outputAudition = null;
    }
  }

  private handleMessage(event: MIDIMessageEvent): void {
    if (!event.data) return;
    const message = parseMidiMessage(event.data);
    if (!message) return;
    if (message.type === 'note-on') {
      this.callbacks.onNoteOn(message.pitch, message.velocity);
    } else {
      this.callbacks.onNoteOff(message.pitch);
    }
  }
}

const toInputInfo = (input: MIDIInput): MidiInputInfo => ({
  id: input.id,
  name: input.name ?? 'MIDI keyboard',
  manufacturer: input.manufacturer ?? '',
});

const toOutputInfo = (output: MIDIOutput): MidiOutputInfo => ({
  id: output.id,
  name: output.name ?? 'MIDI output',
  manufacturer: output.manufacturer ?? '',
});

const clampMidi = (value: number, minimum: number) =>
  Math.min(127, Math.max(minimum, Math.round(value)));
