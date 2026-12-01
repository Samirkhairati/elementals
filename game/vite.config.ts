import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import { SCRIPT_FILE, scriptLines } from './vite-plugin-script-lines';
import { debugRelay } from './vite-plugin-debug-relay';

// Port contract: GAME_PORT (set by scripts/dev.mjs) > PORT (legacy) > 5175.
const PORT = parseInt(process.env.GAME_PORT || process.env.PORT || '5175', 10);
const WORKTREE_NAME = process.env.WORKTREE_NAME || process.env.VITE_WORKTREE_NAME || '';

export default defineConfig({
  // Project scripts keep their lines (error locations name the author's line); esbuild leaves them to the plugin.
  plugins: [scriptLines(fileURLToPath(new URL('../shared/script', import.meta.url))), debugRelay()],
  esbuild: { exclude: [/\.js$/, SCRIPT_FILE] },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('../shared', import.meta.url)),
      // The SDK the project's scripts import (project/scripts, copied to src/project-scripts).
      elementals: fileURLToPath(new URL('../shared/script/index.ts', import.meta.url)),
    },
  },
  define: {
    'import.meta.env.VITE_WORKTREE_NAME': JSON.stringify(WORKTREE_NAME),
    'import.meta.env.VITE_PORT': JSON.stringify(String(PORT)),
  },
  server: {
    port: PORT,
    // Fail loudly on a collision instead of silently moving to another port
    // (the dev banner would then print the wrong URL).
    strictPort: true,
    // shared/ (engine data contract) lives outside the game package root.
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
  }
});
