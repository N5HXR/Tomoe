# M4 test log — Akai MPK Mini live audition

**Status:** PASS — accepted with the physical MPK Mini on the Windows client  
**Date:** 2026-12-07

## Implemented scope

- A single **Connect keyboard** action requests Web MIDI access without SysEx permission.
- Chrome-reported MIDI inputs are listed when more than one is available.
- An input whose name matches MPK Mini is preferred automatically.
- MIDI note-on, note-off, channel variation, and note-on with velocity zero are handled.
- Key velocity is passed unchanged to FluidSynth.
- **Use key velocity** is enabled by default. Turning it off sends every new live note at nominal velocity 100.
- Held live notes are released on device disconnection, input change, instrument change, transport stop, or page shutdown.
- Reconnecting a device with the same reported name restores it even if Chrome assigns a different identifier.
- MIDI input auditions the selected voice but never creates, selects, moves, or deletes piano-roll notes.
- Permission denial or missing hardware leaves mouse editing and melody playback usable.

## Automated verification

- `svelte-check`: zero errors and zero warnings.
- Vitest: 21 tests passing across the note model, edit history, transport, MIDI parsing, preferred-device selection, and connection lifecycle.
- The controller test verifies MPK preference, velocity forwarding, zero-velocity note release, selected-input publication, and release-all behavior on disconnect.
- Production build: successful.

## Local Chrome verification

- **Connect keyboard** remains disabled until sound is ready.
- The Web MIDI request is made only from the button gesture.
- The browser's denied-permission result produces a visible, retryable status.
- Piano-roll creation and playback remain available after MIDI permission is denied.
- The browser console remains free of application errors.

The in-app test browser has no permitted physical MIDI device. The Windows client and MPK Mini are required for the remaining checks.

## Windows client progress

The project owners confirmed that Chrome requested MIDI permission, accepted the grant, exposed the available input sources, and produced software-instrument notes from MPK Mini key presses after the correct source was selected.

## Physical-controller acceptance checklist

Connect the MPK Mini to the Windows computer, reload `https://172.16.0.236:5173/`, and choose **Start sound**.

- [x] Choose **Connect keyboard** and allow MIDI access when Chrome asks.
- [x] Select the correct Chrome-reported MPK Mini input source.
- [x] Play and release individual keys; every press should sound and every release should stop.
- [x] Play a chord and release its keys in a different order; no voice should stick.
- [x] With **Use key velocity** enabled, play the same key softly and firmly; confirm the firm press sounds stronger.
- [x] Turn **Use key velocity** off and repeat; confirm soft and firm presses now have the same nominal strength.
- [x] Select Piano, E-Piano, and Synth Pad in turn; confirm the keyboard follows the selected voice.
- [x] Confirm the piano-roll note count does not change while playing the keyboard.
- [x] Hold a key and unplug the MPK Mini; confirm the sound stops and the status reports disconnection.
- [x] Reconnect the MPK Mini; confirm it reconnects automatically and plays again.
- [x] Confirm mouse note creation and melody playback still work after the disconnect/reconnect test.

M4 passes when the MPK Mini feels immediate, respects key velocity and release, survives disconnection without a stuck note, and does not complicate or alter piano-roll composition.

## Acceptance result

The project owners completed the remaining physical-controller checks and explicitly marked M4 as a PASS on 2026-12-07. No stuck-note, device-recovery, velocity-mode, instrument-selection, or piano-roll-isolation defects were reported.
