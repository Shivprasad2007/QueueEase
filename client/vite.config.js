import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const clientRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(clientRoot, '..');
const defaultHttpsKey = path.join(repoRoot, 'certs', 'queueease-dev-key.pem');
const defaultHttpsCert = path.join(repoRoot, 'certs', 'queueease-dev.crt');

function resolveFromRepo(value, fallback) {
  if (!value) return fallback;
  return path.isAbsolute(value) ? value : path.resolve(repoRoot, value);
}

export default defineConfig(({ command }) => {
  // HTTPS is opt-in for local camera testing. Normal dev, test and production
  // builds keep the existing HTTP/default behavior unless explicitly enabled.
  const httpsEnabled = command === 'serve' && process.env.QUEUEEASE_HTTPS === 'true';
  const https = httpsEnabled
    ? {
        key: fs.readFileSync(
          resolveFromRepo(process.env.QUEUEEASE_HTTPS_KEY, defaultHttpsKey),
        ),
        cert: fs.readFileSync(
          resolveFromRepo(process.env.QUEUEEASE_HTTPS_CERT, defaultHttpsCert),
        ),
      }
    : undefined;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      ...(https ? { https } : {}),
      proxy: {
        '/api': {
          target: 'http://localhost:4000',
          changeOrigin: true,
        },
        '/socket.io': {
          target: 'http://localhost:4000',
          changeOrigin: true,
          ws: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) {
              return 'charts';
            }
            if (id.includes('lucide-react')) return 'icons';
            if (id.includes('html5-qrcode')) return 'qr-scanner';
            if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
              return 'realtime';
            }
            return 'vendor';
          },
        },
      },
    },
  };
});
