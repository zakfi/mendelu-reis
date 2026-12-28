import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

/** Fills the asset list into dist/sw.js, so every deploy installs a complete offline copy. */
function serviceWorkerAssets(): Plugin {
  return {
    name: 'service-worker-assets',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve(__dirname, 'dist');
      const swPath = path.join(dist, 'sw.js');
      const assets = fs
        .readdirSync(path.join(dist, 'assets'))
        .filter((f) => /\.(js|css)$/.test(f) || /inter-latin(-ext)?-wght/.test(f))
        .map((f) => `/assets/${f}`);
      const version = createHash('sha256')
        .update(fs.readFileSync(path.join(dist, 'index.html')))
        .update(assets.join())
        .digest('hex')
        .slice(0, 12);
      const sw = fs.readFileSync(swPath, 'utf8');
      fs.writeFileSync(
        swPath,
        sw.replace("'__VERSION__'", `'${version}'`).replace("['__ASSETS__']", JSON.stringify(assets))
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerAssets()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3847',
        changeOrigin: true,
      },
    },
  },
});
