import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'three', '@react-three/fiber'],
  },
  test: {
    // Playwright owns e2e/**; vitest only runs unit tests
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
