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
  economy: {
    // middle-class start: the house is furnished; this is the redecorating buffer
    startingFunds: 4000,
    resaleFactorNew: 0.75,
    wearPerUse: 0.004,
    minCondition: 0.3,
    billing: {
      periodDays: 7,
      utilitiesBase: 90,
      utilitiesPerObject: 3,
      streamingFee: 55,
      taxRate: 0.004,
      cutoffDays: 3,
      repoDays: 6,
    },
  },
  walkSpeed: 7, // meters per sim-minute (~7m per real second at x1)
  abandonMinutes: 0.8,
  maxQueuedActions: 6,
}
