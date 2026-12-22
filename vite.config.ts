import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { port: 5178, strictPort: true, hmr: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
