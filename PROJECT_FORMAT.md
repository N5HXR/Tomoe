# Tomoe project format — version 5

Tomoe projects are UTF-8, plain-text JSON files. The conventional filename suffix is `.tomoe.json`. Browser-local saves contain the same serialized document as disk files.

## Compatibility contract

- `format` identifies a Tomoe project; `version` identifies its schema.
- Readers reject unsupported versions rather than guessing.
- Dates use ISO 8601 UTC strings.
- Musical time uses integer ticks: 960 ticks per beat and a 240-tick sixteenth-note grid.
- `song.playbackEnd` is currently `last-occupied-bar`. It remains separate from future loop regions.
- A project contains eight stable voice slots. MIDI/FluidSynth channel numbers are runtime details and are never saved.
- Part ids and note ids are stable and unique. Notes belong to their containing part.
- A configured part uses exactly one destination: a FluidSynth instrument or an external MIDI output. MIDI output identity is saved by browser id, name, and manufacturer so Tomoe can recover by device identity if the browser id changes. An empty slot has neither destination, is hidden, and has no notes.
- Notes in different parts may overlap freely. Notes at the same pitch may not overlap within one part.
- Versions 1 and 2 single-track projects and version 3 or 4 multi-part projects are validated and migrated to version 5 in memory. Saving writes version 5.

## Version 5 example

This abridged example shows configured and empty slot shapes; a valid document contains all eight slots.

```json
{
  "format": "tomoe-project",
  "version": 5,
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
  }
}
```

## Version 5 validation

Tomoe validates imported text before replacing the current piano roll. It requires supported song settings, eight valid voice slots, exactly one valid destination for each configured part, a six-digit hexadecimal color for every slot, an existing visible configured active part, globally unique ids, MIDI pitch and velocity ranges, safe grid-aligned note timing, and no same-pitch overlap inside a part. Cross-part overlap is valid. Invalid or newer documents produce a visible error and leave the current idea untouched.
