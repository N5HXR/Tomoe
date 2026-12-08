# M6 test log — Named project save and open

**Status:** Implementation verified locally; Windows-client acceptance pending  
**Date:** 2026-12-07

## Implemented scope

- One shared, versioned, plaintext JSON format for browser-local and disk projects.
- Project name, creation time, update time, song settings, selected instrument, complete note data, and MIDI velocity preference are retained.
- Browser-local names are unique case-insensitively.
- Browser saves are listed by most recent update with a visible date and time.
- Replacing an existing browser save requires explicit confirmation.
- Chrome's native Save File picker is used when available; saving again to the selected file requires explicit confirmation.
- Browsers without the picker receive a normal `.tomoe.json` download.
- File opening uses a standard file chooser and validates the complete document before applying it.
- Opening over a non-empty piano roll requires confirmation.
- Loading a project resets Undo/Redo so edits from another idea cannot leak across projects.

The schema and an annotated example are in `PROJECT_FORMAT.md`.

## Automated verification

- `svelte-check`: zero errors and zero warnings.
- Vitest: 35 tests passing across editing, playback, MIDI, recording, project format, and browser storage.
- Persistence tests cover readable JSON round-trip, schema version rejection, timestamps, note bounds, safe filenames, case-insensitive uniqueness, explicit replacement, recent-first ordering, and history reset.
- Production build: successful.

## Local Chrome verification

- Created a note and saved a named project in browser storage.
- Confirmed the save appears immediately with its update time.
- Opened a fresh page and restored the saved name and exact one-note piano roll.
- Confirmed opening over a modified piano roll prompts before replacement.
- Confirmed saving under an existing browser name prompts before replacement.

The native Windows save/open dialogs and downloaded-file round trip require acceptance on the target Windows client.

## Windows-client acceptance checklist

- [ ] Create several notes, choose a non-default instrument and velocity mode, and save under a new browser name.
- [ ] Refresh the page, open that browser save, and confirm its notes, instrument, and velocity mode are restored.
- [ ] Save the same browser name again; cancel the replacement prompt and confirm the old save remains, then repeat and approve replacement.
- [ ] Confirm a name differing only by letter case is treated as the same browser save.
- [ ] Choose **Save file**, select a location, and confirm a `.tomoe.json` file is created.
- [ ] Open the saved file in a text editor and confirm the project name, ISO dates, instrument, and readable notes are present.
- [ ] Modify the piano roll, choose **Open file**, and confirm Tomoe asks before replacing the current idea.
- [ ] Open the saved file and confirm its complete project state returns.
- [ ] Save to the same selected disk file again and confirm Tomoe asks before replacing it.
- [ ] Try opening invalid JSON or a manually changed unsupported version; confirm Tomoe reports an error and leaves the current idea unchanged.

M6 passes when the primary user can confidently name, save, leave, reopen, export, inspect, and re-import an idea without accidental replacement or loss.
