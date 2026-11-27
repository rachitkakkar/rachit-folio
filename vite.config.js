import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { marketMiddleware } from './server/market.js';
import { registerPortfolioApi } from './server/portfolio-api.js';

const localServer = { host: '127.0.0.1', port: 4173, strictPort: true };
const database = process.env.FOLIO_DB_PATH
  ? resolve(process.env.FOLIO_DB_PATH)
  : fileURLToPath(new URL('./.folio/portfolio.sqlite', import.meta.url));
const buildDirectory = fileURLToPath(new URL('./dist', import.meta.url));
if (database === buildDirectory || database.startsWith(buildDirectory + sep)) {
  throw new Error('FOLIO_DB_PATH must be outside the build output directory.');
}

function registerApis(server) {
  registerPortfolioApi(server, database);
  server.middlewares.use('/api/market', marketMiddleware);
}

export default defineConfig({
  publicDir: false,
  server: {
    ...localServer,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.folio/**', database, `${database}-*`] },
    watch: { ignored: ['**/.folio/**', database, `${database}-*`] },
  },
  preview: localServer,
  plugins: [
    react(),
    {
      name: 'local-folio-api',
      configureServer: registerApis,
      configurePreviewServer: registerApis,
    },
  ],
});
