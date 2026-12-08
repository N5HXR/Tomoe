# M7 test log — Expanding arrangement

## Automated and local checks

- [x] Note creation, movement, and right-edge resizing are not clamped at eight bars.
- [x] Playback end is derived from the final occupied measure.
- [x] The visible timeline retains at least eight bars and four trailing empty bars.
- [x] MIDI onset and release remain sixteenth-note quantized beyond bar 8.
- [x] Version 2 project files accept later notes and express a content-derived playback end.
- [x] Version 1 fixed eight-bar projects migrate to version 2 when opened.
- [x] Type/UI diagnostics, unit tests, and production build pass.

## Windows Chrome acceptance

- [ ] A note in bar 8 reveals later blank measures.
- [ ] Notes beyond bar 8 can be created, moved, resized, and deleted normally.
- [ ] Playback stops at the end of the last occupied measure.
- [ ] Removing the final late note shortens playback to the new last occupied measure.
- [ ] MPK Mini recording continues across bar 8 until Stop and captures the entire take.
- [ ] Stop resets the displayed position to `1.1.1`.
- [ ] A longer project survives browser save/open and disk save/open.

**Acceptance result:** Pending primary-user testing.
