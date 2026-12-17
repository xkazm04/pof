import { defineConfig } from 'vite';
// base './' keeps the build playable from any sub-path (the owner report serves /games/<id>/).
export default defineConfig({ base: './', server: { port: Number(process.env.PORT || 4500), strictPort: true, host: '127.0.0.1' }, build: { target: 'esnext', chunkSizeWarningLimit: 5000 } });
