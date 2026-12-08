# Tomoe project format — version 7

The project manifest is UTF-8, plain-text JSON. Portable saves use the `.tomoe.zip` suffix and contain `project.json` plus one `audio/` asset per recorded layer. Tomoe continues to open legacy `.tomoe.json` files. Browser-local saves keep the same JSON manifest in Web Storage and binary audio in IndexedDB.

## Compatibility contract

- `format` identifies a Tomoe project; `version` identifies its schema.
- Readers reject unsupported versions rather than guessing.
- Dates use ISO 8601 UTC strings.
- Musical time uses integer ticks: 960 ticks per beat and a 240-tick sixteenth-note grid.
- `song.playbackEnd` is currently `last-occupied-bar`. It remains separate from future loop regions.
- A project contains eight stable voice slots. MIDI/FluidSynth channel numbers are runtime details and are never saved.
- Part ids and note ids are stable and unique. Notes belong to their containing part.
- A configured part uses exactly one destination: a FluidSynth instrument or an external MIDI output. MIDI output identity is saved by browser id, name, and manufacturer so Tomoe can recover by device identity if the browser id changes. An empty slot has neither destination, is hidden, and has no notes.
- `audio.takes` contains up to four named audio-layer manifests. Each records stable identity, timeline start, decoded duration, playback gain, mute state, and media type. Binary audio is never embedded in the JSON manifest.
- Notes in different parts may overlap freely. Notes at the same pitch may not overlap within one part.
- Versions 1 and 2 single-track projects, version 3–5 multi-part projects, and version 6 single-audio-take projects are validated and migrated to version 7 in memory. Saving writes version 7.

## Version 7 example

This abridged example shows configured and empty slot shapes; a valid document contains all eight slots.

```json
{
  "format": "tomoe-project",
  "version": 7,
  "metadata": {
    "name": "Evening melody",
    "createdAt": "2026-12-08T01:20:00.000Z",
    "updatedAt": "2026-12-08T01:32:00.000Z"
  },
  "song": {
    "beatsPerBar": 4,
    "bpm": 120,
    "grid": "1/16",
    "playbackEnd": "last-occupied-bar"
  },
  "parts": [
    {
      "id": "part-piano",
      "name": "Piano",
      "instrumentId": "piano",
      "midiOutput": null,
      "color": "#D6A15F",
      "visible": true,
      "notes": [
        {
          "id": "6c3ce57e-d37f-43fd-a156-11536ec5d9b2",
          "pitch": 64,
          "start": 240,
          "duration": 480,
          "velocity": 91
        }
      ]
    },
    {
      "id": "part-warm-pad",
      "name": "Synth Pad",
      "instrumentId": "warm-pad",
      "midiOutput": null,
      "color": "#9A86B8",
      "visible": false,
      "notes": []
    },
    {
      "id": "part-4",
      "name": "FM-1",
      "instrumentId": null,
      "midiOutput": {
        "id": "browser-output-id",
        "name": "FM-1",
        "manufacturer": "M-VAVE"
      },
      "color": "#C97868",
      "visible": true,
      "notes": []
    }
  ],
  "workspace": {
    "activePartId": "part-piano"
  },
  "settings": {
    "useMidiVelocity": true
  },
  "audio": {
    "takes": [{
      "assetId": "6fb08e92-8c9c-4a44-901b-43221df479ab",
      "name": "Warm synth",
      "startTick": 3840,
      "durationSeconds": 12.48,
      "gainDb": 15,
      "muted": false,
      "mimeType": "audio/webm;codecs=opus"
    }]
  }
}
```

For every entry in `audio.takes`, the bundle contains a corresponding asset such as `audio/6fb08e92-8c9c-4a44-901b-43221df479ab.webm`.

## Version 7 validation

Tomoe validates imported manifests before replacing the current piano roll. It requires supported song settings, eight valid voice slots, exactly one valid destination for each configured part, a six-digit hexadecimal color for every slot, an existing visible configured active part, globally unique ids, MIDI pitch and velocity ranges, safe grid-aligned note timing, and no same-pitch overlap inside a part. Audio metadata permits at most four layers and requires each to have a unique nonempty asset id, a name, nonnegative start tick, finite positive duration, a gain from −24 through +24 dB, a mute flag, and an audio media type. A bundle must contain every corresponding binary asset. Cross-part overlap is valid. Invalid or newer documents produce a visible error and leave the current idea untouched.
