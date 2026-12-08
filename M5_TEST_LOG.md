# M5 test log — MPK Mini performance capture

**Status:** PASS — accepted with the physical MPK Mini on the Windows client  
**Date:** 2026-12-07

## Implemented scope

- Record is available only when sound and a MIDI keyboard are connected.
- When Chrome exposes several MPK Mini ports, the shortest MPK Mini input name is selected by default; manual source selection remains available.
- Recording always begins at bar 1 after a visible three-second `3, 2, 1` count-in.
- Existing notes play as backing during the new take.
- Incoming notes sound live and capture pitch, effective velocity, onset, and release.
- Onset and release are independently snapped to the nearest sixteenth note.
- Very short taps receive a one-sixteenth minimum duration.
- Notes are clamped to the eight-bar song boundary.
- Stop during count-in cancels without modifying the piano roll.
- Stop during recording closes held notes, commits the take, silences playback, and returns to `1.1.1`.
- Reaching the end of bar 8 or disconnecting the MIDI input safely completes the take.
- The complete take is committed as one Undo action.
- Mouse editing is disabled during count-in and recording to keep the take deterministic.

## Automated verification

- `svelte-check`: zero errors and zero warnings.
- Vitest: 27 tests passing across editing, playback, MIDI connection, velocity modes, and recording timing.
- Recording tests cover independent nearest-sixteenth onset/release snapping, minimum tap duration, song-end clamping, and rejection of onsets beyond bar 8.
- Production build: successful.

## Local Chrome verification

- Record is visibly present and remains disabled until a MIDI input is connected.
- Play, Record, Stop, source selection, velocity mode, and instrument controls have mutually safe enabled states.
- The in-app browser cannot grant access to a physical MIDI device, so the real count-in and capture flow requires the Windows client and MPK Mini.

## Physical-controller acceptance checklist

Reload `https://172.16.0.236:5173/`, choose **Start sound**, connect the MPK Mini, and select its input.

- [ ] Choose **Record** and confirm a clearly visible `3, 2, 1` count-in appears.
- [ ] Press Stop during a second count-in and confirm no notes are added.
- [ ] Record four separated notes; confirm their pitches and approximate positions are correct.
- [ ] Record one short tap and one held note; confirm release affects their displayed lengths.
- [ ] Confirm every recorded onset and release edge lies on the sixteenth-note grid.
- [ ] Record a chord and release its keys in a different order; confirm all notes and lengths appear without a stuck voice.
- [ ] Record while existing piano-roll notes are present; confirm those notes play as backing and remain unchanged.
- [ ] Stop while holding a key; confirm the note is completed, audio stops, and the position returns to `1.1.1`.
- [ ] Choose Undo once and confirm the entire take disappears while older notes remain.
- [ ] Record near the end of bar 8; confirm recording ends cleanly and no note extends beyond the song.
- [ ] Confirm **Use key velocity** still determines whether recorded notes retain source velocity or nominal velocity 100.

M5 passes when the primary user can understand the count-in, perform a short phrase, see predictably quantized notes and lengths, stop safely, and undo the take without instruction.

## Acceptance result

The project owners reported that the physical recording checks worked well and proceeded to persistence as the next critical feature. M5 was accepted on 2026-12-07.
