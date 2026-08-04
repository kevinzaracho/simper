import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // These are acceptance simulations, not unit tests: each one builds a real
    // recast navmesh and runs days of sim-time. Vitest's 5 s default is far too
    // tight for that on anything but a fast machine, which showed up as three
    // or four tests "failing" at random every run — pure noise that buried real
    // regressions. The police spec already opted out with its own 120 s budget.
    testTimeout: 120_000,
    hookTimeout: 60_000,
    // keep vitest away from Playwright specs, per the repo-wide convention
    include: ['src/**/*.test.ts'],
  },
})
