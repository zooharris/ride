import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { noticesPlugin } from './scripts/noticesPlugin';

// The pages are packed inside the iPhone app, so every address is relative.
export default defineConfig({
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  base: './',
  // Open-source notices for what this build ships; the build stops if a shipped license isn't allowed (9 Dec 2026).
  plugins: [preact(), noticesPlugin()],
  build: { target: 'safari16', chunkSizeWarningLimit: 900 },
  test: { environment: 'node' },
});
