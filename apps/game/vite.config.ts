import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'],
  },
  server: {
    // Vite refuses any Host header it does not recognise, so a tunnelled dev
    // server answers "Blocked request" instead of the game. Scoped to the
    // quick-tunnel domain rather than `true`: the point of the check is that
    // an arbitrary host cannot reach a dev server bound to 0.0.0.0.
    allowedHosts: ['.trycloudflare.com'],
  },
  build: {
    // three + react vendors split from game code; the recast WASM shim is
    // already its own async chunk
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'recast', test: /node_modules[\\/].*recast-navigation/, priority: 25 },
            {
              name: 'three',
              test: /node_modules[\\/](three|@react-three|postprocessing|maath)/,
              priority: 20,
            },
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler|zustand)/,
              priority: 15,
            },
            { name: 'vendor', test: /node_modules/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    // Playwright owns e2e/**; vitest only runs unit tests
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
