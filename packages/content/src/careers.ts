import type { CareerDef } from '@simper/core'

/**
 * Rabbit-hole career tracks (M6). Police becomes fully playable in M9;
 * until then it pays like everyone else.
 */
export const CAREERS: CareerDef[] = [
  {
    id: 'business',
    workplaceId: 'venue-hall',
    // an office job is paperwork; the computer next to it has no work
    // interaction on it, so it would never be picked anyway
    stations: ['filing-cabinet'],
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
    stations: ['prep-station', 'service-pass'],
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
    stations: ['case-board', 'filing-cabinet'],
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
    workplaceId: 'venue-clinic',
    stations: ['exam-couch', 'medicine-cabinet'],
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
    stations: ['hose-rack', 'kit-locker'],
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
  // ── the village's own trades ──────────────────────────────────────────────
  // Nineteen of the fifty-one held an occupation with no career behind it, so
  // the shopkeeper never opened the shop and the sawyer never went to the mill:
  // they had a job title and nowhere to go. These are the buildings the plan
  // already drew standing empty. The player can take any of them too — a
  // village job is the whole point of living in a village.
  {
    id: 'dairy',
    workplaceId: 'venue-dairy',
    stations: ['milking-stall', 'milk-churn'],
    name: 'Dairy',
    // cows do not keep office hours; up before everyone and done by lunch
    startHour: 5,
    endHour: 13,
    workDays: [0, 1, 2, 3, 4, 5],
    levels: [
      { title: 'Milker', dailyPay: 170 },
      { title: 'Dairyman', dailyPay: 240 },
      { title: 'Cheesemaker', dailyPay: 330 },
      { title: 'Dairy Master', dailyPay: 440 },
    ],
  },
  {
    id: 'sawmill',
    workplaceId: 'venue-sawmill',
    stations: ['saw-bench', 'log-stack', 'lumber-rack'],
    name: 'Sawmill',
    startHour: 7,
    endHour: 16,
    workDays: [0, 1, 2, 3, 4],
    levels: [
      { title: 'Yard Hand', dailyPay: 180 },
      { title: 'Sawyer', dailyPay: 260 },
      { title: 'Head Sawyer', dailyPay: 350 },
      { title: 'Mill Foreman', dailyPay: 470 },
    ],
  },
  {
    id: 'brickworks',
    workplaceId: 'venue-brickworks',
    stations: ['clay-press', 'brick-kiln'],
    name: 'Brickworks',
    startHour: 7,
    endHour: 16,
    workDays: [0, 1, 2, 3, 4],
    levels: [
      { title: 'Clay Hand', dailyPay: 175 },
      { title: 'Brickmaker', dailyPay: 250 },
      { title: 'Kiln Master', dailyPay: 340 },
      { title: 'Works Foreman', dailyPay: 450 },
    ],
  },
  {
    id: 'shopkeeping',
    workplaceId: 'venue-store',
    stations: ['shop-till', 'shop-shelf'],
    name: 'Shopkeeping',
    // the longest day in town, because the shop is shut when nobody is in it
    startHour: 8,
    endHour: 19,
    workDays: [0, 1, 2, 3, 4, 5],
    levels: [
      { title: 'Counter Hand', dailyPay: 165 },
      { title: 'Shopkeeper', dailyPay: 240 },
      { title: 'Storekeeper', dailyPay: 320 },
      { title: 'Merchant', dailyPay: 430 },
    ],
  },
  {
    id: 'mechanic',
    workplaceId: 'venue-gas',
    stations: ['repair-bay', 'tool-board'],
    name: 'Garage',
    startHour: 8,
    endHour: 17,
    workDays: [0, 1, 2, 3, 4],
    levels: [
      { title: 'Grease Monkey', dailyPay: 190 },
      { title: 'Mechanic', dailyPay: 270 },
      { title: 'Master Mechanic', dailyPay: 370 },
      { title: 'Garage Owner', dailyPay: 490 },
    ],
  },
  {
    id: 'education',
    workplaceId: 'venue-school',
    stations: ['blackboard', 'filing-cabinet'],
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
