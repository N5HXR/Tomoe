import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MidiController,
  parseMidiMessage,
  preferredInput,
  resolveMidiVelocity,
} from './midi-controller';

describe('parseMidiMessage', () => {
  it('parses note-on messages and preserves velocity', () => {
    expect(parseMidiMessage([0x92, 64, 87])).toEqual({
      type: 'note-on',
      pitch: 64,
      velocity: 87,
    });
  });

  it('treats note-on with zero velocity as note-off', () => {
    expect(parseMidiMessage([0x90, 60, 0])).toEqual({
      type: 'note-off',
      pitch: 60,
      velocity: 0,
    });
  });

  it('parses explicit note-off on any MIDI channel', () => {
    expect(parseMidiMessage([0x8f, 48, 32])).toEqual({
      type: 'note-off',
      pitch: 48,
      velocity: 32,
    });
  });

  it('ignores control changes and incomplete messages', () => {
    expect(parseMidiMessage([0xb0, 1, 127])).toBeNull();
    expect(parseMidiMessage([0x90, 60])).toBeNull();
  });
});

describe('preferredInput', () => {
  const input = (id: string, name: string) => ({ id, name, manufacturer: '' });

  it('prefers the shortest MPK Mini name when Chrome exposes several ports', () => {
    expect(
      preferredInput([
        input('other', 'Other keyboard'),
        input('long', 'MPK mini 3 MIDI Port 4'),
        input('short', 'MPK mini 3'),
        input('medium', 'MPK mini 3 MIDI'),
      ])?.id,
    ).toBe('short');
  });

  it('does not let an unrelated short name outrank an MPK Mini', () => {
    expect(
      preferredInput([
        input('other', 'X'),
        input('akai', 'MPK mini 3'),
      ])?.id,
    ).toBe('akai');
  });

  it('falls back to the first input and handles an empty list', () => {
    expect(preferredInput([input('first', 'Keyboard')])?.id).toBe('first');
    expect(preferredInput([])).toBeNull();
  });
});

describe('resolveMidiVelocity', () => {
  it('retains source velocity when expression is enabled', () => {
    expect(resolveMidiVelocity(37, true)).toBe(37);
    expect(resolveMidiVelocity(126, true)).toBe(126);
  });

  it('uses nominal velocity 100 when expression is disabled', () => {
    expect(resolveMidiVelocity(14, false)).toBe(100);
    expect(resolveMidiVelocity(124, false)).toBe(100);
  });
});

describe('MidiController', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('attaches the MPK Mini, forwards notes, and releases on disconnect', async () => {
    const other = fakeMidiInput('other', 'Other keyboard');
    const mpk = fakeMidiInput('akai', 'MPK mini 3');
    const inputs = new Map<string, MIDIInput>([
      [other.id, other],
      [mpk.id, mpk],
    ]);
    const access = {
      inputs,
      outputs: new Map<string, MIDIOutput>(),
      onstatechange: null,
    } as unknown as MIDIAccess;
    vi.stubGlobal('navigator', {
      requestMIDIAccess: vi.fn().mockResolvedValue(access),
    });

    const callbacks = {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
      onReleaseAll: vi.fn(),
      onInputsChanged: vi.fn(),
      onOutputsChanged: vi.fn(),
      onStatusChanged: vi.fn(),
    };
    const controller = new MidiController(callbacks);

    await controller.connect();
    expect(callbacks.onStatusChanged).toHaveBeenLastCalledWith({
      state: 'connected',
      message: 'MPK mini 3',
    });
    expect(callbacks.onInputsChanged).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'akai' })]),
      'akai',
    );

    mpk.onmidimessage?.({ data: new Uint8Array([0x90, 67, 91]) } as MIDIMessageEvent);
    mpk.onmidimessage?.({ data: new Uint8Array([0x90, 67, 0]) } as MIDIMessageEvent);
    expect(callbacks.onNoteOn).toHaveBeenCalledWith(67, 91);
    expect(callbacks.onNoteOff).toHaveBeenCalledWith(67);

    inputs.delete('akai');
    access.onstatechange?.({} as MIDIConnectionEvent);
    expect(callbacks.onReleaseAll).toHaveBeenCalled();
    expect(callbacks.onStatusChanged).toHaveBeenLastCalledWith({
      state: 'disconnected',
      message: 'Choose a MIDI keyboard.',
    });
  });

  it('discovers MIDI outputs and restores a saved target by device identity', async () => {
    const output = fakeMidiOutput('new-browser-id', 'FM-1');
    const access = {
      inputs: new Map<string, MIDIInput>(),
      outputs: new Map<string, MIDIOutput>([[output.id, output]]),
      onstatechange: null,
    } as unknown as MIDIAccess;
    vi.stubGlobal('navigator', {
      requestMIDIAccess: vi.fn().mockResolvedValue(access),
    });
    const callbacks = {
      onNoteOn: vi.fn(),
      onNoteOff: vi.fn(),
      onReleaseAll: vi.fn(),
      onInputsChanged: vi.fn(),
      onOutputsChanged: vi.fn(),
      onStatusChanged: vi.fn(),
    };
    const controller = new MidiController(callbacks);

    await controller.connect();
    expect(callbacks.onOutputsChanged).toHaveBeenLastCalledWith([
      { id: 'new-browser-id', name: 'FM-1', manufacturer: 'M-VAVE' },
    ]);

    const savedTarget = { id: 'old-browser-id', name: 'FM-1', manufacturer: 'M-VAVE' };
    controller.playLiveOutputNote(savedTarget, 40, 73);
    controller.releaseLiveOutputNote(40);
    expect(output.send).toHaveBeenNthCalledWith(1, [0x90, 40, 73]);
    expect(output.send).toHaveBeenNthCalledWith(2, [0x80, 40, 0]);
  });
});

function fakeMidiInput(id: string, name: string): MIDIInput {
  return {
    id,
    name,
    manufacturer: 'Test',
    state: 'connected',
    onmidimessage: null,
  } as unknown as MIDIInput;
}

function fakeMidiOutput(id: string, name: string): MIDIOutput {
  return {
    id,
    name,
    manufacturer: 'M-VAVE',
    state: 'connected',
    send: vi.fn(),
    clear: vi.fn(),
  } as unknown as MIDIOutput;
}
