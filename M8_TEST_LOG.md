# M8 test log — Concurrent instrument parts

## Automated and local checks

- [x] Three initial parts have stable ids, distinct saved colors, and independent note collections.
- [x] Playback events retain part ownership for independent FluidSynth channels.
- [x] Cross-part overlap is allowed; same-pitch overlap within one part is detected and rejected.
- [x] Global note undo/redo preserves visibility changes.
- [x] Version 3 round-trips parts, colors, visibility, active selection, and notes.
- [x] Version 2 single-track projects migrate into the matching one of three available parts.
- [x] Browser smoke test created exact-overlap Piano and Pad notes with distinct rendering.
- [x] Duplicate same-part creation left the note count unchanged.
- [x] Hiding Piano removed its drawing while retaining its note and the all-part song length.
- [x] Browser save/reload restored two parts' notes, Piano hidden, and Pad active.
- [x] FluidSynth initialized all parts and concurrent playback completed at `1.1.1` without an error.
- [x] Type/UI diagnostics, unit tests, and production build pass.

## Windows Chrome and MPK Mini acceptance

- [ ] Create notes in Piano, E-Piano, and Synth Pad; hear all three during Play.
- [ ] Confirm exact cross-part overlaps remain recognizable and editable by switching the active part.
- [ ] Hide a sounding part; confirm it disappears visually but still plays.
- [ ] Confirm activating a hidden part reveals it automatically.
- [ ] Attempt mouse overlaps within one part during create, move, and resize; confirm no overlap is committed.
- [ ] Record a short MPK Mini phrase into each active part and hear the expected instrument.
- [ ] Undo and redo edits made across different parts.
- [ ] Save and reopen through browser storage and disk; confirm notes, visibility, colors, and active part.
- [ ] Confirm the last occupied measure across all parts controls playback end.

**Acceptance result:** Pending primary-user testing.
