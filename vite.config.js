import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { marketMiddleware } from './server/market.js';

const localServer = { host: '127.0.0.1', port: 4173, strictPort: true };

export default defineConfig({
  server: localServer,
  preview: localServer,
  plugins: [
    react(),
    {
      name: 'local-market-data',
      configureServer(server) {
        server.middlewares.use('/api/market', marketMiddleware);
      },
      configurePreviewServer(server) {
        server.middlewares.use('/api/market', marketMiddleware);
      },
    },
  ],
});
