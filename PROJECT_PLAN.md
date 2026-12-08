# Simple DAW — Adaptive Project Plan

**Status:** M6 persistence implemented; Windows-client acceptance pending  
**Last updated:** 2026-12-07  
**Companion document:** `SPEC.md`

## 1. Immediate product outcome

The first usable product is a calm, dark-mode musical notebook for a new musician. It presents one eight-bar piano roll, lets the user draw and revise notes with a mouse, and plays those notes through a selected bundled software instrument.

The first user-acceptance session succeeds when the primary user can:

1. choose piano, electric piano, or a warm synth pad;
2. create a melodic line on an eight-bar grid;
3. move notes and change their lengths;
4. delete mistakes and use undo/redo;
5. play the result from the beginning; and
6. hear that her edits changed the music.

The interface fails this test if completing those actions requires understanding DAW terminology or if the editing gestures are confusing enough to interrupt musical experimentation.

## 2. Product constraints through the first MVP

- Desktop Chrome on the Windows 11 client is the only acceptance target.
- The app is served over HTTPS from the Ubuntu 22.04 host on the local Ethernet network. A local certificate may be trusted on the client.
- One software-instrument track, eight bars, constant 120 BPM, 4/4 time.
- Sixteenth-note snap and semitone pitch placement.
- Click empty space to create a quarter note.
- Drag the note body to move it; drag its left or right edge to resize it.
- Editing a note auditions its pitch.
- Play always starts at the beginning. Stop silences playback and returns to the beginning.
- Three curated voices: acoustic piano, electric piano, and warm synth pad.
- Dark appearance with warm, natural colors and low visual density.
- No help overlay in the initial test. The main actions should explain themselves.

Not required for the first MVP: saving, export, multiple tracks, loops, copy/paste, velocity editing, zoom controls, MIDI recording, hardware-synth playback, or audio capture.

## 3. Milestone policy

Milestones are intentionally small. A milestone is complete only when:

- its automated checks pass;
- the current build runs from the deployment URL on the Windows client;
- its observable acceptance checks pass; and
- any user feedback or technical deviation is recorded before starting the next milestone.

Later milestones remain broad until the preceding user-acceptance session supplies evidence about what matters next.

## 4. Initial milestones

### M0 — Secure software-synth proof

**Status:** Complete and accepted on the Windows client.

**Question answered:** Can the target browser reliably load the chosen WASM synthesizer and SoundFont over the actual local deployment path?

**Deliverable**

A deliberately small page served over HTTPS with an audio-start action, the three-instrument selector, and one playable test note. It includes visible loading and actionable error states.

**Engineering checks**

- Record the exact synthesizer package/version and asset-loading approach.
- Select a redistributable SoundFont and record its source, license, required notices, size, and the three preset mappings.
- Keep FluidSynth/WASM and SoundFont assets locally hosted; the app must not require a runtime CDN.
- Confirm audio initialization occurs from a user gesture and survives instrument changes.
- Confirm a production build serves all JavaScript, WASM, worklet, and SoundFont assets with correct paths and content types.

**Acceptance**

- The Windows client trusts the site certificate and opens the page without a security warning.
- Each of the three named instruments produces the expected audible test note through the USB audio setup.
- Switching instruments and replaying the note works at least ten times without a reload, silence, or a stuck note.
- A failed asset load is reported to the user instead of leaving an inert interface.

### M1 — Editable eight-bar piano roll

**Status:** Complete and accepted by the primary user on 2026-12-07.

**Question answered:** Are the basic note-editing gestures understandable and mechanically reliable?

**Deliverable**

An eight-bar piano roll backed by a UI-independent note model and undoable edit commands. It supports create, select, move, resize, delete, undo, and redo. Creating or changing a note's pitch provides immediate audio feedback through the selected voice.

**Engineering checks**

- Notes use integer musical ticks; UI coordinates do not become stored musical state.
- Unit tests cover boundary clamping, snapping, move, left/right resize, delete, undo, and redo.
- Notes cannot acquire negative starts, non-positive durations, or pitches outside MIDI 0–127.
- Repeated undo/redo restores the exact note collection and ordering-independent musical data.
- Canvas hit targets remain usable with both the mouse and trackball.

**Acceptance**

- The primary user can place at least eight notes at different pitches without instruction.
- She can move a note, shorten one, lengthen one, delete one, and undo the deletion.
- Every edit lands predictably on the sixteenth-note grid.
- Editing feels reversible; an accidental action does not force a restart.

### M2 — Playable piano-roll MVP

**Status:** Complete and accepted by the primary user on 2026-12-07.

**Question answered:** Does editing and hearing an eight-bar melody form an enjoyable, understandable creative loop?

**Deliverable**

Integrate transport scheduling with the M1 editor and M0 synthesizer. Add Play, Stop, a restrained moving playhead, and the three-instrument selector in the initial calm notebook visual design.

**Engineering checks**

- Transport timing is driven by the audio clock rather than animation frames.
- A testable scheduler produces correctly ordered note starts and durations.
- Stop releases active voices, clears future scheduled work where the synth interface permits, and resets the playhead.
- Changing instruments while stopped changes both audition and playback sound.
- Ten consecutive play/stop cycles leave no sounding or missing notes.

**Human acceptance gate**

Starting from a blank roll and without a help overlay, the primary user creates an eight-bar melodic idea, revises its pitches or durations, and hears the revision. During the session, record:

- actions that required a verbal prompt;
- mistaken gestures and whether she recovered independently;
- controls or labels she did not understand;
- moments where the interface interrupted her musical intention; and
- features she spontaneously asks for.

The milestone passes when she can complete the creative loop without learning DAW concepts. Setup help for certificate or browser audio permission does not count as workflow help.

### M3 — First usability revision

**Status:** Checkpoint complete; no usability changes requested after M2 acceptance.

**Question answered:** Which small changes remove the most friction observed in M2?

Scope this milestone only after the M2 session. Address the most consequential observed problems before adding capabilities. Prefer a few changes with repeatable acceptance checks over general visual polish.

The second acceptance session repeats the M2 task and compares prompt count, mistaken gestures, and independent recovery with the first session.

### M4 — Akai MPK Mini live audition

**Status:** Complete and accepted on the Windows client with the physical MPK Mini on 2026-12-07.

**Question answered:** Can the USB controller make the selected software instrument feel immediate and dependable without complicating the piano roll?

**Deliverable**

A simple Connect keyboard action and device status. MIDI note-on, note-off, and velocity from the Akai MPK Mini play the currently selected software voice. MIDI input does not create or edit piano-roll notes in this milestone.

**Engineering checks**

- Request Web MIDI access only in response to a clear user action and without SysEx permission.
- Identify inputs by the browser-provided name while tolerating reconnects or identifier changes.
- Treat note-on with velocity zero as note-off.
- Release held software notes on disconnect, device change, or audio shutdown.
- Denied permission and missing/disconnected devices leave mouse composition fully usable.

**Acceptance**

- Chrome requests permission and the user can select the MPK Mini.
- Playing and releasing keys produces and stops the expected notes for all three voices.
- Changing the selected instrument changes the keyboard sound.
- Disconnecting the controller while a key is held does not leave a stuck note.
- The piano roll remains unchanged after keyboard audition.

### M5 — MPK Mini performance capture

**Status:** Complete and accepted on the Windows client with the physical MPK Mini on 2026-12-07.

**Question answered:** Can the primary user turn a keyboard performance into editable piano-roll notes without learning a recording workflow?

**Deliverable**

A Record control that starts at bar 1 after a visible `3, 2, 1` count-in. Existing piano-roll notes play as backing. MPK Mini note onset, release, pitch, and effective velocity are captured into the current piano roll. Onset and release are independently snapped to the nearest sixteenth-note boundary, with a one-sixteenth minimum duration. Each completed take is one undoable edit.

**Engineering checks**

- Recording is available only after sound and a MIDI input are connected.
- Stop during count-in cancels without changing notes.
- Stop or song end closes held notes, silences voices, and returns to the beginning.
- Timing conversion uses the audio clock rather than animation frames.
- Recorded notes remain inside the eight-bar song and have positive duration.
- Disconnecting the selected MIDI input safely ends the current take.

**Acceptance**

- The count-in is visually unmistakable and gives enough preparation time.
- Short taps, held notes, repeated notes, and chords appear at the expected pitch and approximate musical time.
- Captured onset and release positions lie on the sixteenth-note grid.
- Existing notes can be heard while recording a second part.
- Stop and Undo are understandable and never leave a sounding note.

### M6 — Named project save and open

**Status:** Complete and accepted on the Windows client on 2026-12-07.

**Question answered:** Can the primary user safely leave an idea and return to it later, while retaining a portable, inspectable copy?

**Deliverable**

Named projects can be saved to and opened from browser local storage or a plaintext `.tomoe.json` file. The versioned document records creation/update times, fixed song settings, instrument, notes, and MIDI velocity preference. Existing names require confirmation before replacement. Imported data is validated before it can replace the piano roll.

**Engineering checks**

- The version 1 schema and forward-compatibility policy are documented in `PROJECT_FORMAT.md`.
- Browser-save names are unique case-insensitively and sorted by most recent update.
- Overwriting a browser entry or an already-selected disk file requires confirmation.
- Chrome's native file picker supplies disk-path and existing-file confirmation; a download fallback remains available for browsers without it.
- Invalid JSON, unsupported versions, invalid instruments, duplicate note ids, and out-of-bounds notes are rejected without changing the current project.
- Loading resets edit history and restores instrument, notes, and velocity mode.

**Acceptance**

- Save an idea locally, refresh, and reopen it with the same notes and sound.
- Confirm duplicate names cannot silently create a second browser entry.
- Save a disk file, inspect its text, and open it again.
- Confirm both browser and disk replacement paths ask before overwriting.
- Confirm a malformed file reports an understandable error and preserves the current idea.

### M7 — Expanding arrangement

**Status:** Implemented and locally verified; Windows-client acceptance pending.

**Question answered:** Can the primary user grow an idea beyond eight bars without managing song-length settings?

**Deliverable**

The piano roll begins with eight visible bars and always keeps four empty bars beyond the last occupied bar. Notes can be created, moved, resized, loaded, and recorded at any non-negative musical position. Playback starts at bar 1 and stops at the end of the last occupied bar. MIDI recording is open-ended and continues until Stop so that recording itself can extend the song.

The saved format is version 2. It records `last-occupied-bar` as a playback-end policy rather than a fixed bar count. Version 1 eight-bar projects migrate on open. Playback range remains independent of any future loop regions.

**Engineering checks**

- Editing and MIDI capture have no eight-bar clamp.
- The timeline expands when notes or the recording playhead enter later measures.
- Playback end is the measure boundary after the final sounding note.
- Deleting the final late note reduces the derived playback range.
- Recording does not stop at the previous content end or former eight-bar boundary.
- Version 1 files and browser saves remain readable; new saves use version 2.
- Stop returns the transport to `1.1.1`.

**Acceptance**

- Add a note in bar 8 and confirm later blank measures appear.
- Add, move, and resize notes beyond bar 8 using the same gestures as earlier measures.
- Confirm Play stops at the end of the last occupied measure, not after a fixed eight bars.
- Delete the last note in the final measure and confirm playback now ends earlier.
- Record with the MPK Mini across bar 8, stop manually, and confirm all notes remain editable.
- Save, refresh, and reopen the longer idea with its timing intact.

### M8 — Concurrent instrument parts on one piano roll

**Status:** Implemented and locally verified; Windows-client acceptance pending.

**Question answered:** Can the primary user compose and revise several simultaneous instruments without leaving the shared piano roll?

**Deliverable**

Piano, electric piano, and synth pad are independent colored parts on one piano roll. Five additional slots can be configured from the complete 128-program General MIDI soundfont catalog. Every slot has a user-selectable color. One part is active and editable; other visible parts are subdued and offset for context. Visibility affects drawing only, never playback. Selecting a part forces it visible. Mouse creation and MPK Mini recording enter the active part. Playback uses independent FluidSynth channels and ends after the final occupied measure across all parts.

The model provides eight stable voice slots. Project format version 4 saves configured and empty slots, instrument, color, visibility, notes, and active selection. Versions 1 through 3 migrate on open.

**Engineering checks**

- Each part has a stable id and an independently programmed FluidSynth channel.
- Runtime channel numbers are not stored in project files.
- Cross-part note overlap is valid and displayed with color, offset, and overlap markers.
- Only the active part participates in hit testing and editing.
- Same-pitch temporal overlap within one part is prevented during mouse and MIDI entry and rejected on import.
- Activating a hidden part makes it visible; hiding a part never mutes it.
- Undo and redo follow note edits across parts without reverting visibility settings.
- Song length is derived from notes in every part, including hidden parts.
- Version 3 validates one to eight parts, global id uniqueness, colors, visibility, active selection, and note timing.

**Acceptance**

- Create different notes in all three instruments and hear them play concurrently.
- Place exact same-pitch/time notes in two parts; confirm both are visibly represented and either can be edited by activating its part.
- Hide one part and confirm its notes disappear but remain audible during playback.
- Attempt a same-part overlap and confirm no duplicate/overlapping note is created.
- Record with the MPK Mini into each selected part and confirm ownership and instrument sound.
- Undo and redo edits made in different parts.
- Save, refresh, and reopen the project; confirm notes, colors, visibility, and active part return.

### M9 — Browser hardware-feasibility gate

Before substantial multitrack or hardware-track UI work, perform the narrow hardware experiment described as M0 in `SPEC.md`: timestamped MIDI output, isolated audio capture, latency/alignment measurement, drift testing, stop/disconnect behavior, PCM mixing, and WAV generation.

This is an engineering harness, not a product UI. Its result is a written go/no-go decision for browser-based hardware rendering, including the exact Chrome, Windows, MIDI device, synthesizer, audio interface, sample rate, and measured timing behavior. Automated mocks do not satisfy this gate.

## 5. Later roadmap — intentionally coarse

Ordering after M9 should be revisited using acceptance feedback and hardware measurements.

- **Composition notebook:** volume/mute/solo, song overview, and software-only WAV export.
- **MIDI performance refinement:** optional timing correction controls and any capture improvements requested during M5 acceptance.
- **Hardware performance rendering:** guided sequential MIDI playback and audio capture, take approval, recording validity, recorded-track playback, and final mixed export.
- **Resilience and distribution:** recovery, offline caching, bounded project loading, better device recovery, and usability refinement.

Each becomes a set of small milestones only when it is the next product objective.

## 6. Validated technical constraints and open decisions

- Web MIDI requires a secure context and explicit browser permission. The local HTTPS plan is therefore part of product setup, not merely deployment polish.
- `js-synthesizer` currently documents a FluidSynth WASM core and AudioWorklet integration, but its published asset/module conventions must be proven with the chosen Vite build during M0.
- The `js-synthesizer` wrapper and its FluidSynth binary have different licenses. The SoundFont has its own independent license. All three must be recorded before redistribution.
- Do not select a SoundFont merely because it is downloadable or labeled free. Redistribution and modification terms must explicitly fit the project.

Open decisions that should be made during, not before, the relevant milestone:

- exact SoundFont and preset bank/program mappings (M0);
- visible piano pitch range and horizontal/vertical sizing (M1);
- note colors, typography, playhead treatment, and control labels (M2);
- which observed usability issues deserve M3 scope (M3);
- MIDI device-selection behavior if Chrome reports several inputs (M4); and
- whether measured browser hardware behavior justifies the planned hardware workflow (M9).

## 7. Decision record

| Date | Decision | Reason |
|---|---|---|
| 2026-12-07 | First MVP is one eight-bar software track with no persistence or export. | Shortest path to testing the central creative loop. |
| 2026-12-07 | Initial voices are piano, electric piano, and warm synth pad. | Inviting pitched sounds without adding drum-specific editing behavior. |
| 2026-12-07 | Mouse editing precedes MIDI support. | Separates piano-roll usability from device integration risk. |
| 2026-12-07 | MPK Mini support begins with live audition only. | Provides immediate musical value with a small, independently testable scope. |
| 2026-12-07 | Hardware feasibility follows the playable MVP but precedes extensive product expansion. | Gets an early creative artifact into the user's hands without ignoring the largest technical risk. |
| 2026-12-07 | M1 passed every listed primary-user acceptance check. | The basic piano-roll editing gestures are ready to support the complete playback loop in M2. |
| 2026-12-07 | M2 passed every listed primary-user acceptance check. | The complete edit–play–revise loop worked well on the target Windows and USB-audio setup. |
| 2026-12-07 | M3 requires no implementation pass at this point. | The M2 session produced no reported workflow friction to correct before adding MIDI audition. |
| 2026-12-07 | M4 passed physical MPK Mini acceptance, including optional velocity expression. | Live controller audition is dependable and remains isolated from piano-roll editing. |
| 2026-12-07 | M5 passed physical MPK Mini recording acceptance. | Count-in, quantized onset/release capture, safe Stop, and whole-take Undo worked on the target setup. |
| 2026-12-07 | Project persistence uses a versioned, human-readable JSON document shared by browser and disk saves. | One validated representation keeps local and portable saves consistent while leaving room for future schema versions. |
| 2026-12-07 | M6 passed primary-user persistence acceptance. | Browser and disk save/open, overwrite confirmation, filename editing, and `.tomoe.json` filtering work on the target client. |
| 2026-12-07 | M7 derives playback end from content and keeps loop regions separate. | The song can grow without a length-setting workflow, while later looping can remain an independent arrangement feature. |
| 2026-12-07 | Concurrent instruments use independent parts under one shared piano-roll UI, capped at eight. | This preserves the notebook workflow while bounding colors, overlap display, saved state, and synthesizer channel allocation. |
| 2026-12-08 | Eight stable slots expose all 128 General MIDI programs; five begin unconfigured. | More voices remain discoverable without introducing a separate track-management screen or loading another soundfont. |
