import { defineConfig } from 'vite';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  plugins: [react(), {
    // Stamp a unique build version into dist/sw.js so every deploy gets
    // fresh SW caches (public/sw.js is the template).
    name: 'stamp-sw-version',
    closeBundle() {
      const sw = path.resolve(__dirname, 'dist/sw.js');
      if (!existsSync(sw)) return;
      const version = `${new Date().toISOString().replace(/[^0-9]/g, '')}-${randomUUID().slice(0, 8)}`;
      writeFileSync(sw, readFileSync(sw, 'utf8').split('__BUILD_VERSION__').join(version));
    },
  }],
  resolve: { alias: {
    components: path.resolve(__dirname, 'src/components'),
    pages: path.resolve(__dirname, 'src/pages'),
    hooks: path.resolve(__dirname, 'src/hooks'),
    types: path.resolve(__dirname, 'src/types'),
    utils: path.resolve(__dirname, 'src/utils'),
    assets: path.resolve(__dirname, 'src/assets'),
    config: path.resolve(__dirname, 'src/config.ts'),
  }},
  build: { sourcemap: false, outDir: 'dist' },
  server: { host: '127.0.0.1', port: 3000 },
});
