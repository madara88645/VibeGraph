import { env } from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // XYFlow ships a compatibility shim for React 17/18. We use the
  // compiler runtime already included with our React 19 dependency.
  resolve: { alias: { 'react-compiler-runtime': 'react/compiler-runtime' } },
  publicDir: mode === 'offline' ? false : 'public',
  build:
    mode === 'offline'
      ? {
          outDir: 'dist-offline',
          // The offline viewer has no origin from which to load another chunk.
          assetsInlineLimit: 256 * 1024,
          // One file including Agent Lab. Keep the regular build's 500 KB warning.
          chunkSizeWarningLimit: 1000,
          modulePreload: false,
          rolldownOptions: { output: { codeSplitting: false } },
        }
      : {
          rolldownOptions: {
            output: {
              // Keep stable vendor code cacheable across UI releases.
              codeSplitting: {
                groups: [
                  { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\//, priority: 30 },
                  { name: 'canvas', test: /node_modules\/(@xyflow|d3-[^/]+|zustand)\//, priority: 20 },
                  { name: 'dagre', test: /node_modules\/@dagrejs\//, priority: 10 },
                ],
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
