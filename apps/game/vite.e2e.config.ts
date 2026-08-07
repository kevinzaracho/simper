import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * A frozen dev server for measuring the Playwright suite.
 *
 * HMR off and the watcher blind: another agent committing to `packages/core`
 * mid-run would otherwise full-reload the page under a spec, and the failure
 * looks like a layout bug (GOTCHAS, "Tests").
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'],
  },
  server: {
    hmr: false,
    watch: { ignored: ['**/*'] },
  },
})
