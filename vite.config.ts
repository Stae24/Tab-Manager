import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';

// Content scripts run as classic scripts and cannot use static ES imports.
// Bundle contentScript.ts separately as a self-contained IIFE.
function classicContentScript(): Plugin {
  return {
    name: 'classic-content-script',
    apply: 'build',
    async closeBundle() {
      await esbuild({
        entryPoints: ['src/contentScript.ts'],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'chrome114',
        outfile: 'dist/contentScript.js',
        define: { 'process.env.NODE_ENV': '"production"' },
        logLevel: 'warning'
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), classicContentScript()],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        background: 'src/background.ts'
      },
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules/@dnd-kit')) return 'vendor-dnd';
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
          return undefined;
        },
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background') {
            return 'background.js';
          }
          return 'assets/[name]-[hash].js';
        }
      }
    }
  }
});
