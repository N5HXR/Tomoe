# Third-party notices

M0 locally serves the following third-party components. Exact license texts and the Ubuntu package copyright record are copied to `public/assets/licenses/` so they are included in production builds.

| Component | Version/source | License | Use |
|---|---|---|---|
| js-synthesizer | npm 1.13.0 | BSD 3-Clause | TypeScript/JavaScript wrapper and AudioWorklet code |
| FluidSynth Emscripten build | 2.4.6 asset distributed by js-synthesizer | LGPL 2.1 | WASM-backed SoundFont synthesis |
| TimGM6mb SoundFont | Ubuntu package `timgm6mb-soundfont` 1.3-5 | GPL 2 | Local M0 instrument bank |

TimGM6mb is compact and suitable for the local feasibility proof. The project's eventual public distribution license has not been selected. Re-evaluate the bundled SoundFont before public distribution and replace it if the project license is not GPL-compatible.

M0 General MIDI mappings use bank 0, with zero-based program numbers:

- Piano: program 0 (Acoustic Grand Piano)
- E-Piano: program 4 (Electric Piano 1)
- Synth Pad: program 89 (Pad 2 / Warm)

