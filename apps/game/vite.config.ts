import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'],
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
