import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

// The pages are packed inside the iPhone app, so every address is relative.
export default defineConfig({
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
  base: './',
  plugins: [preact()],
  build: { target: 'safari16', chunkSizeWarningLimit: 900 },
  test: { environment: 'node' },
});
