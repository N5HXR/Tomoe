<script lang="ts">
  import { onMount } from 'svelte';
  import {
    instrumentFamilies,
    instrumentById,
  } from '../lib/instruments';
  import type { MidiOutputInfo } from '../midi/midi-controller';
  import { PART_COLORS, partIsConfigured, type Part, type PartVoice } from '../model/part';

  export let part: Part;
  export let midiOutputs: MidiOutputInfo[] = [];
  export let disabled = false;
  export let onSave: (
    partId: string,
    voice: PartVoice,
    color: string,
  ) => void;
  export let onClose: () => void;

  let dialog: HTMLDialogElement;
  let destination: 'fluidsynth' | 'midi-output' = part.midiOutput
    ? 'midi-output'
    : 'fluidsynth';
  let instrumentId = part.instrumentId ?? 'piano';
  let midiOutputId = (
    part.midiOutput
      ? midiOutputs.find((output) =>
          output.id === part.midiOutput?.id ||
          (output.name === part.midiOutput?.name &&
            output.manufacturer === part.midiOutput?.manufacturer)
        )?.id ?? part.midiOutput.id
      : midiOutputs[0]?.id
  ) ?? '';
  let color = part.color;

  $: selectedInstrument = instrumentById(instrumentId);
  $: selectedOutput = midiOutputs.find((output) => output.id === midiOutputId) ??
    (part.midiOutput?.id === midiOutputId ? part.midiOutput : null);

  onMount(() => dialog.showModal());

  function closeFromBackdrop(event: MouseEvent) {
    if (event.target === dialog) dialog.close();
  }

  function save() {
    if (disabled) return;
    const voice: PartVoice | null = destination === 'fluidsynth'
      ? selectedInstrument
        ? { type: 'fluidsynth', instrumentId: selectedInstrument.id }
        : null
      : selectedOutput
        ? { type: 'midi-output', output: selectedOutput }
        : null;
    if (!voice) return;
    onSave(part.id, voice, color);
    dialog.close();
  }
</script>

<dialog
  bind:this={dialog}
  class="voice-dialog"
  aria-labelledby="voice-dialog-title"
  onclose={onClose}
  onclick={closeFromBackdrop}
>
  <section>
    <header>
      <div>
        <span class="eyebrow">Track settings</span>
        <h2 id="voice-dialog-title">{partIsConfigured(part) ? `Change ${part.name}` : `Choose ${part.name}`}</h2>
      </div>
      <button class="close-button" type="button" onclick={() => dialog.close()} aria-label="Close">×</button>
    </header>

    <label class="field destination-field">
      <span>Destination</span>
      <select bind:value={destination} disabled={disabled}>
        <option value="fluidsynth">FluidSynth</option>
        <option value="midi-output">MIDI Out</option>
      </select>
    </label>

    {#if destination === 'fluidsynth'}
      <label class="field">
        <span>Instrument</span>
        <select bind:value={instrumentId} disabled={disabled}>
          {#each instrumentFamilies as family}
            <optgroup label={family.name}>
              {#each family.instruments as instrument}
                <option value={instrument.id}>{instrument.name}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
        <small>{selectedInstrument?.family} · program {(selectedInstrument?.program ?? 0) + 1}</small>
      </label>
    {:else}
      <label class="field">
        <span>MIDI output</span>
        <select bind:value={midiOutputId} disabled={disabled || midiOutputs.length === 0}>
          {#if part.midiOutput && !midiOutputs.some((output) => output.id === part.midiOutput?.id)}
            <option value={part.midiOutput.id}>{part.midiOutput.name} (not connected)</option>
          {/if}
          {#each midiOutputs as output}
            <option value={output.id}>
              {output.name}{output.manufacturer ? ` · ${output.manufacturer}` : ''}
            </option>
          {/each}
        </select>
        <small>
          {midiOutputs.length > 0
            ? 'Notes are sent on MIDI channel 1.'
            : 'Use Connect MIDI in the toolbar, then reopen this dialog.'}
        </small>
      </label>
    {/if}

    <fieldset disabled={disabled}>
      <legend>Track color</legend>
      <div class="color-row">
        {#each PART_COLORS as choice}
          <button
            type="button"
            class:selected={color.toLowerCase() === choice.toLowerCase()}
            style={`--choice: ${choice}`}
            aria-label={`Use color ${choice}`}
            aria-pressed={color.toLowerCase() === choice.toLowerCase()}
            onclick={() => color = choice}
          ></button>
        {/each}
        <label class="custom-color" title="Choose a custom color">
          <input type="color" bind:value={color} />
          <span>Custom</span>
        </label>
      </div>
    </fieldset>

    <footer>
      <button type="button" onclick={() => dialog.close()}>Cancel</button>
      <button
        class="save-button"
        type="button"
        onclick={save}
        disabled={disabled || (destination === 'midi-output' && !selectedOutput)}
      >Use voice</button>
    </footer>
  </section>
</dialog>

<style>
  .voice-dialog {
    width: min(520px, calc(100vw - 32px));
    padding: 0;
    border: 1px solid #53584f;
    border-radius: 18px;
    color: #e8e3d7;
    background: #202520;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.58);
  }

  .voice-dialog::backdrop {
    background: rgba(11, 14, 11, 0.72);
    backdrop-filter: blur(2px);
  }

  section {
    padding: 22px;
  }

  header,
  footer,
  .color-row {
    display: flex;
    align-items: center;
  }

  header {
    justify-content: space-between;
    margin-bottom: 20px;
  }

  .eyebrow {
    color: #c39b6c;
    font-size: 0.68rem;
    font-weight: 750;
    letter-spacing: 0.13em;
    text-transform: uppercase;
  }

  h2 {
    margin: 4px 0 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1.35rem;
    font-weight: 500;
  }

  button,
  select,
  input {
    font: inherit;
  }

  button {
    min-height: 36px;
    padding: 0 14px;
    border: 1px solid #4a5048;
    border-radius: 9px;
    color: #d7d2c6;
    background: #2b302b;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    border-color: #866944;
    color: #f0dfc7;
  }

  .close-button {
    width: 34px;
    min-height: 34px;
    padding: 0;
    font-size: 1.35rem;
  }

  .field {
    display: grid;
    gap: 7px;
  }

  .destination-field {
    margin-bottom: 14px;
  }

  .field > span,
  legend {
    color: #bcb8ad;
    font-size: 0.78rem;
    font-weight: 700;
  }

  select {
    width: 100%;
    min-height: 42px;
    padding: 0 12px;
    border: 1px solid #4a5048;
    border-radius: 9px;
    color: #ece7db;
    background: #292e29;
  }

  small {
    color: #878d85;
    font-size: 0.72rem;
  }

  fieldset {
    margin: 20px 0 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 9px;
  }

  .color-row {
    gap: 9px;
    flex-wrap: wrap;
  }

  .color-row > button {
    width: 29px;
    min-height: 29px;
    padding: 0;
    border: 3px solid #202520;
    border-radius: 50%;
    background: var(--choice);
    box-shadow: 0 0 0 1px #555b52;
  }

  .color-row > button.selected {
    box-shadow: 0 0 0 2px #f0d6ab;
  }

  .custom-color {
    display: flex;
    align-items: center;
    gap: 7px;
    color: #9da29a;
    font-size: 0.72rem;
    cursor: pointer;
  }

  .custom-color input {
    width: 32px;
    height: 29px;
    padding: 1px;
    border: 1px solid #555b52;
    border-radius: 7px;
    background: #292e29;
  }

  footer {
    justify-content: flex-end;
    gap: 9px;
    margin-top: 24px;
  }

  .save-button {
    border-color: #806444;
    color: #f0dfc7;
    background: #493b2c;
  }
</style>
