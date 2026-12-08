import { svelte } from '@sveltejs/vite-plugin-svelte';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const certificatePath = resolve('.cert/tomoe-server.crt');
const privateKeyPath = resolve('.cert/tomoe-server.key');
const https =
  process.env.TOMOE_HTTP !== '1' &&
  existsSync(certificatePath) &&
  existsSync(privateKeyPath)
    ? {
        cert: readFileSync(certificatePath),
        key: readFileSync(privateKeyPath),
      }
    : undefined;

export default defineConfig({
  plugins: [svelte()],
  server: {
    https,
  },
  preview: {
    https,
  },
  build: {
    target: 'es2022',
  },
});
