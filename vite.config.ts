import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1500 }, server: { port: 5210, strictPort: true, proxy: { '/api': 'http://127.0.0.1:' + (process.env.PORT || 5211) } } });
