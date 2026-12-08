# M0 test log — Secure software-synth proof

**Status:** Accepted on the Windows client  
**Date:** 2026-12-07

## Implemented configuration

| Item | Value |
|---|---|
| Host | Ubuntu 22.04, `atlantis` |
| Client target | Windows 11, desktop Chrome |
| Client URL | `https://172.16.0.236:5173/` |
| Node.js / npm | 24.19.0 / 11.17.0 |
| TypeScript | 6.0.3 |
| Svelte / Vite | 5.60.2 / 8.4.1 |
| Synth wrapper | js-synthesizer 1.13.0 |
| FluidSynth browser asset | 2.4.6 Emscripten build |
| SoundFont | TimGM6mb from Ubuntu `timgm6mb-soundfont` 1.3-5 |
| SoundFont size | 5,969,788 bytes |
| Presets | GM bank 0 programs 0, 4, and 89 |

License texts and package copyright metadata are in `public/assets/licenses/` and summarized in `THIRD_PARTY_NOTICES.md`.

## Completed checks

- `svelte-check` reports zero errors and zero warnings.
- Vite production build completes successfully.
- npm audit reports zero known vulnerabilities.
- The production build contains the SoundFont, FluidSynth script, AudioWorklet script, and license notices.
- HTTPS returns 200 for the application, 5.7 MB SoundFont, and AudioWorklet asset.
- Local Chrome reaches **Ready to play** after loading FluidSynth and the SoundFont.
- Piano, E-Piano, and Synth Pad selection state changes correctly.
- Each selected voice accepts a test-note action.
- Ten repeated piano test-note actions produce no visible error or disabled state.
- The interface was visually inspected at a desktop viewport in the dark, warm notebook treatment.
- The server certificate contains `atlantis`, `atlantis.local`, `172.16.0.236`, `10.0.2.134`, and `127.0.0.1` subject alternative names.

The automated browser can verify worklet initialization and UI state, but it cannot judge audible output from the physical Windows audio chain. That remains a human acceptance check.

## Windows acceptance checklist

- [x] Install `.cert/tomoe-local-ca.crt` in the Windows trusted-root store and restart Chrome.
- [x] Open `https://172.16.0.236:5173/` from the Windows client.
- [x] Choose **Start sound** and reach **Ready to play**.
- [x] Confirm Piano produces an audible middle C through the USB interface, mixer, and monitors.
- [x] Confirm E-Piano produces an audible middle C.
- [x] Confirm Synth Pad produces an audible middle C.
- [x] Confirm the first sound workflow is operational.

M0 was accepted by the users on 2026-12-07 after all three provided instruments produced the test note.
