import { describe, expect, it } from 'vitest';
import { instrumentById, instruments } from './instruments';

describe('FluidSynth instrument catalog', () => {
  it('exposes every General MIDI program exactly once', () => {
    expect(instruments).toHaveLength(128);
    expect(new Set(instruments.map((instrument) => instrument.program)).size).toBe(128);
    expect(instruments[0].program).toBe(0);
    expect(instruments[127].program).toBe(127);
  });

  it('keeps the original three voice identities on their established programs', () => {
    expect(instrumentById('piano')?.program).toBe(0);
    expect(instrumentById('electric-piano')?.program).toBe(4);
    expect(instrumentById('warm-pad')?.program).toBe(89);
  });
});
