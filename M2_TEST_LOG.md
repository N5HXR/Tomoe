# M2 test log — Playable piano-roll MVP

**Status:** PASS — accepted by the primary user  
**Date:** 2026-12-07

## Implemented scope

- Play always begins at the start of the eight-bar song.
- Notes are scheduled in FluidSynth's AudioWorklet sequencer from integer musical ticks.
- The playhead display follows the browser audio clock, not animation timing.
- A warm, restrained playhead is drawn through the ruler and piano roll.
- The position readout uses bar.beat.sixteenth notation.
- The piano roll follows the playhead horizontally through later bars.
- Stop removes pending sequencer events, silences active voices, returns the playhead to `1.1.1`, and scrolls back to the beginning.
- Instrument changes are available while stopped and intentionally locked during playback.
- Editing during playback stops and resets transport before applying the edit.

## Automated verification

- `svelte-check`: zero errors and zero warnings.
- Vitest: 14 tests passing across the note model, edit history, and transport schedule.
- Transport tests cover tick/time conversion, the exact 16-second eight-bar duration at 120 BPM, and deterministic event ordering.
- Production build: successful.

## Local Chrome interaction verification

- FluidSynth reached **Sound ready** and played a multi-note piano-roll sequence.
- Play advanced the position readout and visible playhead from the beginning.
- Playback disabled Play and instrument changes while enabling Stop.
- Stop immediately restored `1.1.1` and re-enabled the stopped controls.
- Changing from Piano to E-Piano while stopped succeeded and remained selected.
- Ten rapid Play/Stop cycles completed with no console errors, missing UI state transitions, or stuck transport state.

Audible output and stuck-note behavior still require confirmation on the Windows client through the actual USB audio path.

## Primary-user acceptance checklist

Reload `https://172.16.0.236:5173/` for a blank roll, then choose **Start sound**.

- [x] Create a short melody that uses notes in several bars.
- [x] Choose each of the three instruments and confirm the melody changes sound.
- [x] Press Play and confirm playback starts at bar 1.
- [x] Confirm the playhead and position readout make it clear where playback is.
- [x] Press Stop during a sounding note; confirm sound stops and the position returns to `1.1.1`.
- [x] Move a note or change its length, replay, and hear the difference.
- [x] Perform ten Play/Stop cycles and confirm there are no stuck or missing notes.
- [x] Build and revise an eight-bar melodic idea without workflow instruction.
- [x] Record any action that needed a prompt, mistaken gesture, unclear label, interruption, or spontaneously requested feature.

M2 passes when the primary user completes the edit–play–revise loop without needing to learn DAW concepts.

## Acceptance result

The project owners reported that every listed test worked well and accepted M2 on 2026-12-07. No workflow problems were reported, so the M3 usability checkpoint does not currently require an implementation pass.
