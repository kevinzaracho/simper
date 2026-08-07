import type { CareerDef } from '@simper/core'

/**
 * Rabbit-hole career tracks (M6). Police becomes fully playable in M9;
 * until then it pays like everyone else.
 *
 * **`stations` is the whole of a working day.** `tickShift` takes a free one,
 * uses it, takes another, and `freeStation` only ever looks inside the sim's
 * own workplace — so a trade with two tools is a trade that does two things
 * from seven in the morning until four in the afternoon, and that is exactly
 * what the owner saw: *"están todos iguales, nadie parece hacer nada"*.
 * Measured over a four-hour shift before this list was widened, a worker
 * performed **two** distinct station interactions; a few managed three. The
 * dice were never the problem — `freeStation` already picks at random among
 * the free tools — there were simply only ever two tools to pick from.
 *
 * Two rules worth keeping when adding one:
 *
 * - **A station is an object with a `careerPerformance` interaction.**
 *   `freeStation` finds the work interaction by looking for that field rather
 *   than by a second list, so naming an object with no such interaction is
 *   naming nothing. This is why the canteen's stove and fridge were standing
 *   in the kitchen and the cook never touched either: they are house objects,
 *   and cooking dinner does not pay into anybody's career. The canteen has a
 *   `kitchen-range` and a `wash-up-sink` of its own now.
 * - **Every one of these must exist inside its own workplace**, which
 *   `interiors.test.ts > puts every trade the tools its career sends it to
 *   use` holds, and must be reachable once it is there, which
 *   `testkit/furnishedReach.test.ts` holds.
 */
export const CAREERS: CareerDef[] = [
  {
    id: 'business',
    workplaceId: 'venue-hall',
    // an office job is paperwork, a counter and a noticeboard; the computer
    // next to the desk has no work interaction on it, so it would never be
    // picked anyway
    stations: ['filing-cabinet', 'service-counter', 'ledger-desk', 'notice-board'],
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
    stations: ['prep-station', 'service-pass', 'kitchen-range', 'wash-up-sink'],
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
    stations: ['case-board', 'filing-cabinet', 'radio-desk', 'evidence-locker'],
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
    stations: ['exam-couch', 'medicine-cabinet', 'lab-bench', 'service-counter'],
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
    stations: ['hose-rack', 'kit-locker', 'radio-desk', 'tool-board'],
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
    stations: ['milking-stall', 'milk-churn', 'cheese-press', 'feed-bin'],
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
    // The one trade in the village that had a name and nowhere to go.
    //
    // Five residents were dealt `occupation: 'Farmhand'` with **no career at
    // all**, because "the paddocks are open ground with no door on them, so a
    // farmhand has no building to report to" — and the consequence, measured,
    // was five adults idle from dawn to dusk every single day. The paddocks
    // are still open ground; the answer is that the dairy is the farm's yard,
    // which is where a hand actually spends their morning: the feed bins, the
    // parlour, the pallets waiting by the door. It costs no new object, no new
    // mesh and no new building, and it puts seven people in the biggest shed
    // in the village instead of three.
    //
    // Hours are the herd's, an hour behind the milkers and an hour longer:
    // somebody has to be there when the milking is done.
    id: 'farming',
    workplaceId: 'venue-dairy',
    stations: ['feed-bin', 'pallet-stack', 'milking-stall', 'milk-churn'],
    name: 'Farm',
    startHour: 6,
    endHour: 15,
    workDays: [0, 1, 2, 3, 4, 5],
    levels: [
      { title: 'Farm Boy', dailyPay: 160 },
      { title: 'Farmhand', dailyPay: 225 },
      { title: 'Stockman', dailyPay: 310 },
      { title: 'Farm Manager', dailyPay: 420 },
    ],
  },
  {
    id: 'sawmill',
    workplaceId: 'venue-sawmill',
    stations: ['saw-bench', 'log-stack', 'lumber-rack', 'planer-bench'],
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
    stations: ['clay-press', 'brick-kiln', 'drying-rack', 'pallet-stack'],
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
    stations: ['shop-till', 'shop-shelf', 'service-counter', 'pallet-stack'],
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
    stations: ['repair-bay', 'tool-board', 'parts-shelf', 'service-counter'],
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
    stations: ['blackboard', 'filing-cabinet', 'marking-desk', 'notice-board'],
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
