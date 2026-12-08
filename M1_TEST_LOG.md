# M1 test log — Editable eight-bar piano roll

**Status:** PASS — accepted by the primary user  
**Date:** 2026-12-07

## Implemented scope

- One eight-bar piano roll at 120 BPM and 4/4.
- Integer musical timing at 960 ticks per beat.
- Sixteenth-note grid at 240 ticks.
- Three-octave visible workspace from C3 through C6; the model accepts MIDI 0–127.
- Click empty grid space to create a quarter note.
- Select and drag a note body to change its time or pitch.
- Drag either edge to change duration while preserving a one-grid-cell minimum.
- Delete the selected note with the button or Delete/Backspace.
- Undo/redo with buttons or Ctrl+Z/Ctrl+Y.
- Audition a note when it is created or moved to another pitch, when sound is active.
- Scrollable grid with a bar ruler that remains visible during vertical scrolling.

## Automated verification

- `svelte-check`: zero errors and zero warnings.
- Vitest: 11 tests passing across the note model and history.
- Production build: successful.
- Tests cover creation snapping, song/pitch clamping, movement, both resize edges, minimum duration, replacement, deletion, undo, redo, redo invalidation, and defensive history snapshots.

## Local Chrome interaction verification

- Started FluidSynth and reached **Sound ready**.
- Created a snapped quarter note and received the selected state.
- Moved the note in time and by one semitone.
- Lengthened the note using its right edge.
- Undid and redid the resize.
- Deleted the selected note.
- Undid the deletion and restored the exact edited note.
- Verified note count, action availability, selection state, and Canvas rendering after each action.

## Primary-user acceptance checklist

Open `https://172.16.0.236:5173/` and choose **Start sound**.

- [x] Place at least eight notes at different pitches without instruction.
- [x] Confirm each new note lands on the intended sixteenth-note column.
- [x] Drag one note to a new pitch and hear the new pitch.
- [x] Drag one note to a new time.
- [x] Shorten one note using an edge.
- [x] Lengthen one note using an edge.
- [x] Delete one note and restore it with Undo.
- [x] Redo an undone edit.
- [x] Scroll horizontally to later bars and place a note there.
- [x] Report any gesture, label, note target, or scrolling behavior that feels confusing.

M1 passes when the primary user can perform the creation and revision sequence without learning DAW concepts. Whole-melody playback is deliberately part of M2, not this acceptance test.

## Acceptance result

The project owners reported that every listed test behaved correctly and explicitly marked M1 as a PASS on 2026-12-07. No usability defects were recorded for this milestone.
