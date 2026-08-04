import type { CareerDef } from '@simper/core'

/**
 * Rabbit-hole career tracks (M6). Police becomes fully playable in M9;
 * until then it pays like everyone else.
 */
export const CAREERS: CareerDef[] = [
  {
    id: 'business',
    workplaceId: 'venue-office',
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
    workplaceId: 'venue-restaurant',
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
    workplaceId: 'venue-police',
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
  // The town already had a hospital, a fire station and a school standing
  // empty — buildings nobody worked in. These put sims inside them.
  {
    id: 'medicine',
    workplaceId: 'venue-hospital',
    name: 'Medicine',
    // hospitals run early and long; the pay ladder is the steepest in town
    startHour: 7,
    endHour: 16,
    workDays: [0, 1, 2, 3, 5],
    levels: [
      { title: 'Orderly', dailyPay: 200 },
      { title: 'Nurse', dailyPay: 300 },
      { title: 'Resident', dailyPay: 420 },
      { title: 'Surgeon', dailyPay: 620 },
    ],
  },
  {
    id: 'fire-service',
    workplaceId: 'venue-fire',
    name: 'Fire Service',
    // long shifts, fewer of them — three on, four off
    startHour: 8,
    endHour: 20,
    workDays: [1, 3, 5],
    levels: [
      { title: 'Probationer', dailyPay: 240 },
      { title: 'Firefighter', dailyPay: 340 },
      { title: 'Lieutenant', dailyPay: 450 },
      { title: 'Fire Chief', dailyPay: 580 },
    ],
  },
  {
    id: 'education',
    workplaceId: 'venue-school',
    name: 'Education',
    // school hours: the shortest day and the lightest pay, but every weekday
    startHour: 8,
    endHour: 15,
    workDays: [0, 1, 2, 3, 4],
    levels: [
      { title: 'Teaching Assistant', dailyPay: 150 },
      { title: 'Teacher', dailyPay: 250 },
      { title: 'Head of Year', dailyPay: 340 },
      { title: 'Headteacher', dailyPay: 470 },
    ],
  },
]
