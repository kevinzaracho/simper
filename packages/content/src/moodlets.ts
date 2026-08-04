import type { MoodletDefinition } from '@simper/core'

/**
 * Moodlet catalog. `low-<need>` ids are conditional distress moodlets managed
 * by the moodlet system; ids without duration are "while" moodlets active only
 * during an interaction; the rest are timed buffs/debuffs.
 */
export const MOODLETS: MoodletDefinition[] = [
  { id: 'low-hunger', label: 'Starving', weight: -15 },
  { id: 'low-energy', label: 'Exhausted', weight: -12 },
  { id: 'low-hygiene', label: 'Stinky', weight: -10 },
  { id: 'low-bladder', label: 'Bursting', weight: -12 },
  { id: 'low-fun', label: 'Bored', weight: -8 },
  { id: 'low-social', label: 'Lonely', weight: -8 },
  { id: 'comfy', label: 'Comfy', weight: 5 },
  { id: 'well-rested', label: 'Well Rested', weight: 10, durationMinutes: 240 },
  { id: 'full-belly', label: 'Full Belly', weight: 10, durationMinutes: 180 },
  { id: 'squeaky-clean', label: 'Squeaky Clean', weight: 8, durationMinutes: 180 },
  { id: 'bossed-around', label: 'Bossed Around', weight: -8, durationMinutes: 45 },
  { id: 'promoted', label: 'Promoted!', weight: 15, durationMinutes: 480 },
  { id: 'missed-work', label: 'Missed Work', weight: -8, durationMinutes: 240 },
  { id: 'brain-rot', label: 'News Brain-rot', weight: -6, durationMinutes: 120 },
  { id: 'repo-man', label: 'Repossessed!', weight: -12, durationMinutes: 480 },
  { id: 'mourning', label: 'Mourning', weight: -20, durationMinutes: 2880 },
  // sore for a while afterwards, but glad somebody came
  { id: 'hurt', label: 'Hurt', weight: -22, durationMinutes: 240 },
  { id: 'patched-up', label: 'Patched Up', weight: 6, durationMinutes: 360 },
  // worth more than the stipend, and lasts longer than the soot
  { id: 'answered-the-call', label: 'Answered the Call', weight: 14, durationMinutes: 480 },
  { id: 'food-coma', label: 'Food Coma', weight: -6, durationMinutes: 120 },
  { id: 'chilly', label: 'Chilly', weight: -8 },
  { id: 'freezing', label: 'Freezing', weight: -25 },
  { id: 'sweltering', label: 'Sweltering', weight: -8 },
  { id: 'overheating', label: 'Overheating', weight: -22 },
]
