export type MidiNoteMessage =
  | { type: 'note-on'; pitch: number; velocity: number }
  | { type: 'note-off'; pitch: number; velocity: number };

export interface MidiInputInfo {
  id: string;
  name: string;
  manufacturer: string;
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
  onStatusChanged: (status: MidiStatus) => void;
}

export class MidiController {
  private access: MIDIAccess | null = null;
  private selectedInput: MIDIInput | null = null;
  private preferredName = '';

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
    this.access.onstatechange = () => this.refreshInputs();
    this.refreshInputs(true);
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
    if (this.access) this.access.onstatechange = null;
    this.detach();
    this.access = null;
    this.preferredName = '';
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
