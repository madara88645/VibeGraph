import { env } from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  publicDir: mode === 'offline' ? false : 'public',
  build:
    mode === 'offline'
      ? {
          outDir: 'dist-offline',
          // The offline viewer has no origin from which to load another chunk.
          assetsInlineLimit: 256 * 1024,
          // One file by design. Keep the regular build's 500 KB warning.
          chunkSizeWarningLimit: 950,
          modulePreload: false,
          rollupOptions: { output: { inlineDynamicImports: true } },
        }
      : {
          rollupOptions: {
            output: {
              // Keep stable vendor code cacheable across UI releases.
              manualChunks(id) {
                if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
                if (/node_modules\/(@reactflow|reactflow|d3-[^/]+|zustand)\//.test(id)) return 'canvas';
                if (/node_modules\/(dagre|graphlib|lodash)\//.test(id)) return 'dagre';
              },
            },
          },
        },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test-setup.js',
  },
  server: {
    proxy: {
      '/api': {
        target: env.VIBEGRAPH_API_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
}));
