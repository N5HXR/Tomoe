# Simple DAW — Project Specification

**Status:** Initial implementation seed / v0.1  
**Working title:** Simple DAW (not a final product name)

## 1. Purpose

Build a genuinely approachable, browser-first music composition application for beginners who want to compose with software instruments and physical MIDI synthesizers. The application should behave like a musical notebook, not a recording studio console.

A user should be able to create a song, add instruments, place or play notes, listen, revise, save, and export a finished audio file without learning signal routing, plugin management, or conventional DAW recording workflows.

The primary design principle is **MIDI note data is the source of truth; captured hardware audio is a derived performance of that data.** Hardware synthesizers are first-class instruments, not an afterthought.

## 2. Requirements and scope

### Required capabilities

- **A. Piano roll:** create, select, move, resize, delete, copy and paste pitched notes on a beat-relative grid; audition notes while editing.
- **B. Multitrack composition:** each track has one assigned built-in software voice or external MIDI destination. Play tracks together with individual volume, mute and solo.
- **C. Persistence:** create, save, open and edit self-contained project files, including captured hardware performances.
- **D. Audio export:** render the complete song as a stereo WAV file, using software synthesis and captured hardware performances.
- **E. Hardware recording:** play a selected track's MIDI sequence into a physical instrument while recording its audio return. Support sequential overdubbing and replacement of a track's recorded performance, including reuse of one physical synthesizer for several sounds.
- **F. MIDI performance capture (secondary milestone):** record incoming notes into the piano roll, with a count-in and optional timing correction. Editing must remain possible after capture.

### Deliberate constraints

- One linear song timeline; no clip launcher, pattern hierarchy, scenes, or arrangement of reusable clip objects.
- One constant tempo and 4/4 time signature per song in the initial release.
- One instrument per track; no instrument layering within tracks.
- Note pitch, onset, duration and velocity only; no general MIDI CC, pitch bend, aftertouch or automation editor initially.
- One selected audio capture input and one playback output for the application; no buses, sends, inserts, routing graph or per-track input routing.
- Capture a whole hardware track at once; no waveform editing, punch-in, comping, time stretching, arbitrary audio clips or microphone-only tracks in v1.
- No VST/AU/LV2 hosting, plugin marketplace, sound design interface, external SoundFont manager, mixer console or advanced effects.
- No accounts, backend service, telemetry, cloud storage or network dependency for core operation after installation/caching.
- Do not introduce new user-facing abstractions merely to mirror conventional DAW features.

## 3. User experience

Use a single application window, with two principal views (or two panels within the same window). The exact visual layout should be refined through testing with a beginner musician.

### Song view

- Transport: play/pause, stop, return to beginning, current position, BPM and metronome toggle.
- List of named, color-coded instruments with a compact visualization of their notes along the shared timeline.
- Add, rename, delete and reorder tracks; select instrument; volume, mute and solo.
- Hardware tracks display recording status: Not recorded, Recorded, or Needs recording.
- Select a track to open its note editor; a hardware track also offers Record/Re-record.
- New/Open/Save and Export Song are prominent, uncomplicated actions.

### Notes view

- Vertical piano keyboard and horizontal beat/bar ruler.
- Click/tap empty space to add a note; drag to change pitch or time; resize its right edge to change duration; delete selected notes.
- Support multi-selection, clipboard, duplicate, undo/redo and scrolling/zooming.
- Musical note-length and snap choices (whole, half, quarter, eighth, sixteenth; triplets can wait).
- Sensible initial velocity and note length; provide simple velocity adjustment without requiring a separate editor window.
- Audition the selected instrument when playing keys or editing notes, where the instrument is available.
- Other tracks remain audible during song playback.

### Instrument chooser

Provide a short curated list such as piano, electric piano, organ, bass, guitar, strings, lead, pad and drums. Use one bundled, redistributable SoundFont and fixed voice mappings. External instrument selection exposes only MIDI device and channel, with optional patch label for human reference. Do not automatically send program changes in v1; the user chooses the sound on the hardware.

### Hardware recording workflow

1. Select the track and choose Record or Re-record.
2. Prompt the user to select the sound on the physical synth and verify its audio input level; show a simple input meter.
3. Start a guided recording pass from the beginning of the song. Send MIDI for the selected track only and capture its isolated audio return; optionally play other tracks from their cached/software audio for accompaniment.
4. Include a configurable internal release-tail interval after the final note, and compensate for measured capture latency.
5. Offer preview, Keep and Try Again. Cancel or a failed capture must preserve the previous recording.
6. On Keep, atomically associate the new performance and its source fingerprint with the track.

Avoid conventional record-arm, monitoring and routing controls. Do not monitor the input through software by default; prevent feedback and double monitoring. Hardware audio must be connected to an isolated line-level input, not an output loop containing the full mix.

### Export workflow

Export Song checks that every audible hardware track has a current recorded performance. If not, guide the user through recording missing/stale tracks one at a time. Do not silently substitute old audio or omit missing instruments. Once ready, render software instruments, mix recordings using track gains and mute/solo state, and write a stereo WAV including release tails.

## 4. Platform and implementation stack

**Decision:** browser-first; do not use Godot or a desktop wrapper for the initial implementation. HTML controls are adequate for the application shell and Canvas 2D is sufficient for the piano roll. This is a proposed implementation choice, subject to the hardware feasibility gate below.

| Area | Preferred technology |
|---|---|
| Language | TypeScript, strict mode |
| UI | Svelte |
| Build/dev tooling | Vite |
| Piano roll / song overview | Canvas 2D with HTML controls |
| External MIDI | Web MIDI API |
| Audio playback/mixing | Web Audio API |
| Capture | getUserMedia + AudioWorklet, raw PCM |
| Software synth | js-synthesizer (FluidSynth WASM), bundled SoundFont |
| Offline export | OfflineAudioContext where appropriate, or explicit block-based PCM rendering |
| Project format | Versioned JSON + ZIP containing lossless WAV recordings |
| Local recovery | IndexedDB |
| Deployment | Static HTTPS site, eventually installable offline PWA |
| Tests | Unit tests for pure logic; browser integration tests and real-device acceptance tests |

Target desktop Chrome/Chromium initially, on Linux and other supported desktop systems. Use HTTPS or localhost. Detect missing Web MIDI, audio permissions and unavailable hardware, and provide actionable errors. Software-only composition should remain usable when MIDI is absent or denied. Do not claim other browser/mobile support without testing.

Candidate dependencies (verify current APIs, compatibility, licenses and redistribution terms before adoption):

- https://github.com/jet2jet/js-synthesizer
- https://github.com/FluidSynth/fluidsynth
- https://github.com/ryohey/signal (MIT-licensed browser MIDI editor; reference implementation, not a required fork)
- https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API

A future Tauri/Rust desktop host may reuse the frontend and substitute native MIDI/audio backends if browser hardware limitations warrant it. Do not implement that backend now.

## 5. Architecture

Keep musical state independent from UI and device APIs. Prefer simple modules and explicit interfaces over a generalized plugin system.

```text
UI (Svelte + Canvas)
    |
Composition model / editing commands / undo history
    |
Transport and event scheduling
    |---------------------|----------------------|
Software synth        External MIDI          Recorded PCM
    |                     |                      |
    |                 Hardware synth             |
    |                     |                      |
    |                Audio capture --------------|
    |                                            |
    +-------------- Audio mixer ----------------+
                           |
                    Playback / WAV export
```

Suggested source layout (adapt as needed):

```text
src/
  model/          Song, Track, Note, instrument and recording types
  editing/        Commands, selection operations, history, quantization
  transport/      Musical clock, event ordering, scheduling, seek/stop
  midi/           Device discovery, timestamped output, input capture
  audio/          Audio graph, capture, PCM buffers, mixing, WAV encoding
  synth/          Software instrument adapter and curated voice catalog
  project/        Serialization, archive validation, autosave/recovery
  ui/             Svelte components and Canvas editors
  tests/          Unit and integration tests
public/           Licensed SoundFont, WASM assets as required
```

### Timing and transport

- Use integer musical ticks, initially 960 ticks per quarter note (PPQ). Convert ticks to seconds or sample indices at the transport boundary, not in the editing model.
- Use the audio clock as playback master. The visual playhead follows transport time; animation frames do not trigger notes.
- Use timestamped MIDI output and a rolling lookahead scheduler (initial experiment: wake every 20 ms, schedule 100 ms ahead). Schedule software events against audio/sample time using the synth's supported worklet or rendering mechanism.
- Map MIDI's performance-time timestamps to the audio clock; use getOutputTimestamp where available, accounting for the appropriate clock and output latency semantics. Measure actual timing rather than assuming browser APIs guarantee precision.
- On stop/seek, clear queued MIDI output and release active notes; track note ownership and handle overlapping same-pitch events explicitly. Reset software voices and scheduled playback. Reconstruct active notes at seek where feasible; restarting an envelope cannot perfectly reproduce an arbitrary hardware synth's prior state.
- Handle disconnect, audio-context suspension, and background throttling. Require the application to remain foregrounded during hardware capture if reliable scheduling otherwise cannot be established. Abort incomplete captures rather than marking them current.

### Playback and recording semantics

- Software tracks play through the built-in synth, using isolated logical voices/channels as necessary; support more tracks than a single MIDI channel bank by using additional synth instances or an explicit supported limit.
- A current hardware recording is the default playback source for that track; do not simultaneously send its MIDI to hardware.
- For missing/stale recordings, live MIDI preview is allowed when connected and explicitly indicated. Never assume several tracks sharing the same device/channel can play different patches simultaneously. Warn about conflicting live destinations and offer single-track preview or recording.
- A disconnected hardware device must not prevent playback of an existing current recording.
- A stale recording remains available as a previous take, but normal playback must clearly identify it if auditioned; export requires a current take.
- Capture timeline begins at song origin (with silence before the first note if necessary). Keep alignment metadata and trim/pad according to measured latency; do not independently trim leading silence from each take.
- Measure round-trip latency and residual jitter with loopback / repeatable transients. A hardware-specific response delay may remain even after interface calibration. Provide a simple correction setting only if necessary.
- Request unprocessed audio capture (disable echo cancellation, automatic gain control and noise suppression where supported). Inspect actual settings and handle mono/stereo inputs correctly.

### Mixing and export

Use floating-point PCM internally, with a common output sample rate (initial preference 48 kHz, respecting actual device/context rates and resampling as needed). Track gain, mute and solo must behave consistently in playback and export. Provide headroom and clipping indication; if needed, apply one global peak attenuation to the exported mix, not per-track normalization. Export 16-bit PCM stereo WAV initially. Allow software voices and hardware tails to finish; prevent abrupt truncation where practical.

## 6. Data model and persistence

The project archive is the portable source of truth. Use a custom extension (provisionally `.song`) and an explicit schema version.

```text
my-song.song
  song.json
  recordings/
    track-<uuid>.wav
```

Illustrative schema (not a formal JSON Schema; implementation must define and validate one):

```json
{
  "version": 1,
  "title": "My Song",
  "tempo": 120,
  "beatsPerBar": 4,
  "ticksPerBeat": 960,
  "tracks": [
    {
      "id": "track-001",
      "name": "Bass",
      "instrument": {
        "type": "midi",
        "deviceId": "device-hint",
        "deviceName": "My Synth",
        "channel": 1,
        "patchLabel": "Warm Bass"
      },
      "gain": 0.8,
      "muted": false,
      "notes": [
        { "id": "note-001", "pitch": 48, "start": 0, "duration": 960, "velocity": 100 }
      ],
      "recording": {
        "file": "recordings/track-001.wav",
        "sourceHash": "sha256:...",
        "sampleRate": 48000,
        "channels": 2,
        "alignmentSamples": 0
      }
    }
  ]
}
```

Software instruments instead use `{ "type": "software", "voiceId": "piano" }`. Recording is optional. Use stable track/note identifiers, MIDI pitches 0–127, note-on velocity 1–127, positive duration, nonnegative onset, and user-visible MIDI channels 1–16 (convert to zero-based at API boundary). Song length is derived from the notes and any required performance tails. Solo and transient UI/device selections need not be persisted.

### Recording validity

Compute a deterministic fingerprint from canonical, sorted playback-relevant note data, tempo, PPQ, hardware instrument assignment and any relevant recording configuration. Exclude note IDs, display names, colors, gain, mute and solo. Use SHA-256 or equivalent stable hash. The recording status is derived from whether audio exists and the fingerprint matches.

- Changing notes, tempo or instrument assignment invalidates affected captures; undoing changes may restore validity.
- Mix changes do not invalidate captures.
- The application cannot observe arbitrary physical synth patch or knob changes. Provide a manual Re-record action and treat patch labels as advisory metadata.
- Device IDs may not survive migration/reconnection; preserve name hints and allow remapping without discarding existing audio. Explicitly distinguish remapping a physical connection from changing the intended instrument.

### File handling

Use ordinary file upload/open and download/save as the portable baseline; optional File System Access API can improve repeated saves. Autosave to IndexedDB for crash recovery, not as the sole persistence mechanism. Validate project structure, numeric ranges, schema version, archive paths and decompressed size limits; reject malformed or unsupported archives without losing the currently open project. Treat loaded files as data only. Include all audio required to replay captured tracks without the original hardware.

## 7. MIDI performance recording and timing correction

When recording notes, select one input and destination track, provide a four-beat count-in, capture timestamped note-on/off pairs, convert them to ticks, and support playback of existing accompaniment. Handle note-on with velocity zero as note-off, unfinished notes on stop, and avoid MIDI echo loops or doubled local synth playback. Preserve velocity.

Provide a simple **Tidy timing** command with grid resolution and optionally correction strength. Move note onsets toward the nearest grid position while preserving duration by default:

```text
newStart = round(start + strength * (round(start / grid) * grid - start))
```

Strength ranges from 0 to 1. Preview without repeatedly modifying the original data; commit as one undoable edit. Sustain pedal capture and other expressive controllers are outside initial scope; disclose this limitation when relevant.

## 8. Implementation milestones

### M0 — Hardware feasibility gate (before extensive GUI work)

Build a minimal test harness in the browser that enumerates MIDI ports, plays a curated software voice, sends timestamped notes to a physical synth, captures its isolated audio in PCM, aligns and mixes the result with software audio, and exports a valid WAV. Measure onset error, repeatability, drift across a multi-minute passage, and behavior on stop/disconnect. Verify unprocessed stereo/mono capture and actual device settings. Document browser/OS/device tested and measured results. Proposed initial target: after calibration, repeatable hardware onset alignment within roughly 10 ms for a sharp transient, with no material accumulated drift; refine based on measured hardware behavior. If browser reliability is inadequate, document the blocker and revisit native hosting before investing further.

### M1 — Software-only composition notebook

Implement the model, edit history, song/notes views, transport, curated synth voices, project open/save and WAV export. Deliver a usable software-only application.

### M2 — External MIDI and note capture

Implement MIDI device selection, external audition/playback, connection handling, performance capture and Tidy timing. Test queued-event cleanup and same-device conflicts.

### M3 — Hardware performance rendering

Implement sequential capture, take preview/acceptance, alignment, recording fingerprints, recorded playback, archive persistence, and guided final export. Verify two tracks using different patches on one physical synth.

### M4 — Usability and distribution

Add autosave/recovery, polish keyboard/touch interactions, improve error messages, implement offline caching/PWA if practical, and run beginner usability tests. Avoid introducing advanced features until concrete user needs justify them.

## 9. Acceptance criteria

- A beginner can create a three-instrument song, edit notes, play it, save/reopen it, and export a WAV without configuring an audio graph or knowing DAW terminology.
- Undo/redo correctly restores note edits and track operations; save/load preserves exact musical timing and accepted recordings.
- A software-only project works with MIDI permission denied and no connected synth.
- Two tracks assigned to the same physical synth can be recorded sequentially with distinct patches and played together from their captured audio.
- Editing one hardware track marks its recording stale without invalidating unrelated tracks; tempo changes invalidate relevant recordings; mix changes do not.
- Failed/canceled re-recording leaves the prior take intact; the export workflow never silently uses a stale or missing performance.
- Stop, seek and device disconnect do not leave queued or sounding notes under normal controllable conditions; reconnect failures are reported and recovery is possible.
- Captured tracks remain aligned throughout playback and export within the measured tolerance established in M0; WAV export is playable and has no unintended clipping or truncated tails.
- A saved project with hardware takes can be reopened and played without the hardware present.
- Core editing, synthesis and file handling work offline once required assets are cached (M4).

## 10. Guidance for the implementation agent

Treat this specification as the initial requirements contract, not a mandate to invent a full DAW. Start with M0; keep the feasibility harness small and independent of the eventual UI. Do not report physical device tests as passed unless they were actually performed. Automated mocks are useful but do not replace hardware verification.

Before adding dependencies, verify current APIs and licensing, particularly FluidSynth/WASM and the bundled SoundFont. Record important deviations from the proposed architecture in a short decision log. Keep the composition model testable without browser hardware, use bounded memory for capture and project loading, and provide clear failure handling. Favor incremental working milestones over a large speculative framework.

Open decisions: final project name, SoundFont selection and license, exact visual layout, practical track/song size limits, latency/tail defaults, and whether a desktop backend is ultimately necessary. The proposed browser stack and numerical timing parameters are initial engineering choices, not empirically validated guarantees.
