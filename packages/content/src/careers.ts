import type { CareerDef } from '@simper/core'

/**
 * Rabbit-hole career tracks (M6). Police becomes fully playable in M9;
 * until then it pays like everyone else.
 */
export const CAREERS: CareerDef[] = [
  {
    id: 'business',
    name: 'Business',
    startHour: 9,
    endHour: 17,
    workDays: [0, 1, 2, 3, 4],
    levels: [
      { title: 'Mailroom Clerk', dailyPay: 180 },
      { title: 'Office Drone', dailyPay: 240 },
      { title: 'Middle Manager', dailyPay: 330 },
      { title: 'Vice President', dailyPay: 460 },
    ],
  },
  {
    id: 'culinary',
    name: 'Culinary',
    startHour: 14,
    endHour: 22,
    workDays: [1, 2, 3, 4, 5],
    levels: [
      { title: 'Dish Scrubber', dailyPay: 160 },
      { title: 'Line Cook', dailyPay: 230 },
      { title: 'Sous Chef', dailyPay: 320 },
      { title: 'Head Chef', dailyPay: 450 },
    ],
  },
  {
    id: 'law-enforcement',
    name: 'Law Enforcement',
    startHour: 8,
    endHour: 16,
    workDays: [0, 1, 2, 4, 5],
    playable: true,
    levels: [
      { title: 'Cadet', dailyPay: 190 },
      { title: 'Patrol Officer', dailyPay: 260 },
      { title: 'Detective', dailyPay: 360 },
      { title: 'Chief', dailyPay: 500 },
    ],
  },
]
