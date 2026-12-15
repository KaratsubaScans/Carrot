import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  plugins: [react()],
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
