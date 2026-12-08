# Tomoe

Tomoe is a deliberately simple browser-first musical notebook. Development is following the adaptive milestones in `PROJECT_PLAN.md`.

Try the hosted version at **[n5hxr.github.io/Tomoe](https://n5hxr.github.io/Tomoe/)**.

## Current milestone

The playable piano-roll MVP, MPK Mini live audition, MIDI recording, and project persistence are complete and accepted. The current M8 build adds concurrent colored instrument parts on one shared piano roll, with independent visibility, playback channels, active-part editing, and version-3 project persistence.

## Development stack

- TypeScript in strict mode
- Svelte 5
- Vite 8
- js-synthesizer / FluidSynth WASM
- TimGM6mb SoundFont for local M0 testing

The current app has no application backend. Vite's Node-based server provides development and production-preview hosting, while all synthesis runs in Chrome. TypeScript remains a viable choice if a small Node server is needed later.

## Run locally

Install dependencies:

```sh
npm install
```

Create or refresh the local HTTPS certificate if needed:

```sh
npm run cert:create -- 172.16.0.236 atlantis 10.0.2.134
```

Start the development server:

```sh
npm run dev
```

Open `https://172.16.0.236:5173/` from the Windows client. See `LOCAL_HTTPS.md` for the one-time certificate trust setup.

## Validate

```sh
npm run check
npm test
npm run build
```

The production output is written to `dist/`. Run `npm run preview` to serve that build over HTTPS on port 4173.

## License

Tomoe is available under the [MIT License](LICENSE).
