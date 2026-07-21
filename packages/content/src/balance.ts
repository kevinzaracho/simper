import type { SimBalance } from '@simper/core'

/**
 * All simulation balance numbers. Tuned via headless tests
 * (testkit → "unattended sim survives 3 days"), not vibes.
 */
export const BALANCE: SimBalance = {
  needs: {
    // Positive = how much drains per sim-minute.
    decayPerMinute: {
      hunger: 0.11, // empty in ~15h
      energy: 0.105, // 16h awake day
      hygiene: 0.07,
      bladder: 0.28, // ~6h
      fun: 0.1,
      social: 0.03, // nobody to talk to until M5; slow burn
    },
    distressThresholds: {
      hunger: 15,
      energy: 15,
      hygiene: 20,
      bladder: 15,
      fun: 20,
      social: 15,
    },
  },
  autonomy: {
    graceMinutes: 5,
    minScore: 8,
    distanceCost: 0.3,
    bossedCommandCount: 5,
    bossedWindowMinutes: 20,
  },
  walkSpeed: 7, // meters per sim-minute (~7m per real second at x1)
  abandonMinutes: 0.8,
  maxQueuedActions: 6,
}
