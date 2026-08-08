import type { InteractionDefinition } from '@simper/core'
import { WORK_ENERGY_SCALE } from './balance'
import type { BaseObjectSpec } from './pipeline'

/**
 * A work station's per-minute cost, with the energy term scaled to a shift.
 *
 * Only energy: hygiene empties in a day and a half and a shower fixes it in
 * twenty minutes, so a filthy sawyer is a sawyer with somewhere to go. Energy
 * is the one need whose only cure is the end of the day.
 */
function shiftCost(
  perMinute: NonNullable<InteractionDefinition['perMinute']>,
): NonNullable<InteractionDefinition['perMinute']> {
  if (perMinute.energy === undefined) return perMinute
  return {
    ...perMinute,
    energy: Number((perMinute.energy * WORK_ENERGY_SCALE).toFixed(4)),
  }
}

/** Shorthand builders keep the catalog readable. */
const act = (
  partial: Partial<InteractionDefinition> &
    Pick<InteractionDefinition, 'id' | 'label' | 'durationMinutes'>,
): InteractionDefinition => ({
  pose: 'standing-use',
  standOffset: { x: 0, z: 0.8 },
  performSpot: 'stand',
  advertised: {},
  ...partial,
})

const COMMON_TINTS = [
  { suffix: 'blue', label: 'Sky Blue', tint: '#8fb8de' },
  { suffix: 'sage', label: 'Sage', tint: '#a8c9a0' },
]

/**
 * A tool of the trade: one building, one job, one thing to do at it.
 *
 * Everything these have in common is forced here rather than repeated twenty
 * times, so a new trade cannot quietly ship a station that is advertised to
 * autonomy (the whole village queueing to fire the kiln) or one that pays no
 * career performance (a day's work worth nothing).
 */
function station(spec: {
  id: string
  name: string
  price: number
  footprint: { w: number; d: number }
  work: {
    id: string
    label: string
    activity: NonNullable<InteractionDefinition['activity']>
    durationMinutes: number
    /**
     * Career performance per minute. Left alone, a full shift on the tools is
     * worth about four points — roughly a promotion a working week, with the
     * end-of-day mood bonus on top.
     */
    rate?: number
    perMinute?: InteractionDefinition['perMinute']
    skillGain?: Record<string, number>
    standOffset?: { x: number; z: number }
  }
  providesSurface?: boolean
  surfaceHeight?: number
}): BaseObjectSpec {
  const { work } = spec
  return {
    id: spec.id,
    name: spec.name,
    price: spec.price,
    category: 'trade',
    footprint: spec.footprint,
    tiers: ['standard'],
    ...(spec.providesSurface === true ? { providesSurface: true } : {}),
    ...(spec.surfaceHeight === undefined ? {} : { surfaceHeight: spec.surfaceHeight }),
    interactions: [
      act({
        id: work.id,
        label: work.label,
        activity: work.activity,
        durationMinutes: work.durationMinutes,
        careerPerformance: work.rate ?? 0.01,
        // A day's work costs a little of the body; it is not meant to be
        // ruinous, but it is why the break-room and the staff toilet exist.
        //
        // The authored numbers below say which trades are heavy and which are
        // not, and that ordering is worth keeping; what they may add up to over
        // a nine-hour shift is `WORK_ENERGY_SCALE`, because the energy bar and
        // the waking day are the same length by construction and every point a
        // job takes comes off the far end of the evening. See balance.ts.
        perMinute: shiftCost(work.perMinute ?? { energy: -0.05, hygiene: -0.04 }),
        ...(work.skillGain ? { skillGain: work.skillGain } : {}),
        standOffset: work.standOffset ?? { x: 0, z: 0.8 },
        // Never advertised. A job is somewhere you are sent, not something the
        // neighbours wander in off the street to have a go at.
        advertised: {},
      }),
    ],
  }
}

function tradeStations(): BaseObjectSpec[] {
  return [
    // ── sawmill ──
    station({
      id: 'saw-bench',
      name: 'Ripsaw Bench',
      price: 1400,
      footprint: { w: 1.9, d: 0.9 },
      work: {
        id: 'mill-timber',
        label: 'Mill Timber',
        activity: 'working',
        durationMinutes: 40,
        skillGain: { handiness: 1.1 },
        perMinute: { energy: -0.08, hygiene: -0.07 },
      },
    }),
    station({
      id: 'log-stack',
      name: 'Log Stack',
      price: 320,
      footprint: { w: 2.2, d: 1 },
      work: {
        id: 'stack-timber',
        label: 'Stack Timber',
        activity: 'carrying',
        durationMinutes: 30,
        perMinute: { energy: -0.1, hygiene: -0.06 },
      },
    }),
    station({
      id: 'lumber-rack',
      name: 'Lumber Rack',
      price: 420,
      footprint: { w: 1.6, d: 0.6 },
      work: {
        id: 'sort-lumber',
        label: 'Sort the Lumber',
        activity: 'tidying',
        durationMinutes: 25,
      },
    }),
    // ── brickworks ──
    station({
      id: 'brick-kiln',
      name: 'Brick Kiln',
      price: 2200,
      footprint: { w: 2, d: 1.6 },
      work: {
        id: 'fire-kiln',
        label: 'Fire the Kiln',
        activity: 'working',
        durationMinutes: 45,
        skillGain: { handiness: 1 },
        // the hottest job in the village, and it shows on whoever does it
        perMinute: { energy: -0.09, hygiene: -0.11 },
      },
    }),
    station({
      id: 'clay-press',
      name: 'Clay Press',
      price: 1100,
      footprint: { w: 1.4, d: 0.9 },
      work: {
        id: 'press-bricks',
        label: 'Press the Bricks',
        activity: 'working',
        durationMinutes: 35,
        skillGain: { handiness: 0.8 },
        perMinute: { energy: -0.08, hygiene: -0.1 },
      },
    }),
    // ── dairy ──
    station({
      id: 'milking-stall',
      name: 'Milking Stall',
      price: 900,
      footprint: { w: 1.8, d: 1.2 },
      work: {
        id: 'milk-herd',
        label: 'Milk the Herd',
        activity: 'working',
        durationMinutes: 35,
        perMinute: { energy: -0.07, hygiene: -0.09 },
      },
    }),
    station({
      id: 'milk-churn',
      name: 'Milk Churn',
      price: 700,
      footprint: { w: 0.9, d: 0.9 },
      work: {
        id: 'churn-butter',
        label: 'Churn the Butter',
        activity: 'working',
        durationMinutes: 30,
        skillGain: { cooking: 0.9 },
      },
    }),
    // ── the shop ──
    station({
      id: 'shop-shelf',
      name: 'Shop Shelving',
      price: 480,
      footprint: { w: 1.8, d: 0.5 },
      work: {
        id: 'stock-shelves',
        label: 'Stock the Shelves',
        activity: 'tidying',
        durationMinutes: 30,
      },
    }),
    station({
      id: 'shop-till',
      name: 'Shop Till',
      price: 640,
      footprint: { w: 1.2, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 1,
      work: {
        id: 'serve-customers',
        label: 'Serve the Customers',
        activity: 'talking',
        durationMinutes: 40,
        skillGain: { charisma: 1 },
        // standing behind a till all day is tiring, not dirty
        perMinute: { energy: -0.05, social: 0.06 },
      },
    }),
    // ── the garage ──
    station({
      id: 'repair-bay',
      name: 'Repair Bay',
      price: 1800,
      footprint: { w: 2.2, d: 1.4 },
      work: {
        id: 'repair-engine',
        label: 'Repair an Engine',
        activity: 'working',
        durationMinutes: 45,
        skillGain: { handiness: 1.3 },
        perMinute: { energy: -0.07, hygiene: -0.12 },
      },
    }),
    station({
      id: 'tool-board',
      name: 'Tool Board',
      price: 380,
      footprint: { w: 1.4, d: 0.3 },
      work: {
        id: 'sharpen-tools',
        label: 'Sharpen the Tools',
        activity: 'working',
        durationMinutes: 25,
        skillGain: { handiness: 0.7 },
      },
    }),
    // ── the school ──
    station({
      id: 'blackboard',
      name: 'Blackboard',
      price: 340,
      footprint: { w: 2.2, d: 0.2 },
      work: {
        id: 'teach-lesson',
        label: 'Teach a Lesson',
        activity: 'talking',
        durationMinutes: 45,
        skillGain: { charisma: 1.2 },
        perMinute: { energy: -0.06, social: 0.08 },
      },
    }),
    // ── the clinic ──
    station({
      id: 'exam-couch',
      name: 'Examination Couch',
      price: 1200,
      footprint: { w: 1.9, d: 0.8 },
      work: {
        id: 'see-patient',
        label: 'See a Patient',
        activity: 'working',
        durationMinutes: 40,
        skillGain: { logic: 1.1 },
        perMinute: { energy: -0.06, social: 0.05 },
      },
    }),
    station({
      id: 'medicine-cabinet',
      name: 'Medicine Cabinet',
      price: 760,
      footprint: { w: 1, d: 0.4 },
      work: {
        id: 'restock-medicine',
        label: 'Restock the Medicine',
        activity: 'tidying',
        durationMinutes: 25,
        skillGain: { logic: 0.6 },
      },
    }),
    // ── the canteen kitchen ──
    station({
      id: 'prep-station',
      name: 'Prep Station',
      price: 980,
      footprint: { w: 1.6, d: 0.8 },
      providesSurface: true,
      surfaceHeight: 0.95,
      work: {
        id: 'prep-service',
        label: 'Prep for Service',
        activity: 'cooking',
        durationMinutes: 40,
        skillGain: { cooking: 1.3 },
        perMinute: { energy: -0.07, hygiene: -0.08 },
      },
    }),
    station({
      id: 'service-pass',
      name: 'Service Pass',
      price: 620,
      footprint: { w: 1.6, d: 0.6 },
      providesSurface: true,
      surfaceHeight: 1.05,
      work: {
        id: 'plate-orders',
        label: 'Plate the Orders',
        activity: 'cooking',
        durationMinutes: 30,
        skillGain: { cooking: 0.8 },
      },
    }),
    // ── the office and the station ──
    station({
      id: 'filing-cabinet',
      name: 'Filing Cabinet',
      price: 420,
      footprint: { w: 0.9, d: 0.6 },
      work: {
        id: 'file-paperwork',
        label: 'File the Paperwork',
        activity: 'tidying',
        durationMinutes: 35,
        // the dullest job in the village, and priced accordingly in fun
        perMinute: { energy: -0.05, fun: -0.06 },
      },
    }),
    station({
      id: 'case-board',
      name: 'Case Board',
      price: 540,
      footprint: { w: 1.6, d: 0.2 },
      work: {
        id: 'review-cases',
        label: 'Review the Cases',
        activity: 'reading',
        durationMinutes: 40,
        skillGain: { logic: 1 },
      },
    }),
    // ── the fire station ──
    station({
      id: 'hose-rack',
      name: 'Hose Rack',
      price: 700,
      footprint: { w: 1.4, d: 0.5 },
      work: {
        id: 'check-equipment',
        label: 'Check the Equipment',
        activity: 'working',
        durationMinutes: 30,
        skillGain: { handiness: 0.9 },
      },
    }),
    station({
      id: 'kit-locker',
      name: 'Kit Locker',
      price: 560,
      footprint: { w: 1.2, d: 0.6 },
      work: {
        id: 'drill-kit',
        label: 'Run a Drill',
        activity: 'working',
        durationMinutes: 35,
        perMinute: { energy: -0.11, hygiene: -0.06, fun: 0.04 },
      },
    }),
    // ── a second, third and fourth thing to do ────────────────────────────
    //
    // Measured over a four-hour shift, a worker performed **two** distinct
    // station interactions, a few of them three. `freeStation` already picks
    // at random among the free tools in the building, so the selection was
    // never the problem: most trades simply owned two tools, and the
    // brickworks had three stations for three workers, which is no slack at
    // all. These are the rest of each trade's day.
    //
    // Three of them are deliberately shared — a counter, a noticeboard and a
    // radio are the same object wherever they stand — and the rest are as
    // particular as a cheese press, because "every workplace looks the same"
    // is the complaint this is answering.
    station({
      id: 'service-counter',
      name: 'Service Counter',
      price: 720,
      footprint: { w: 1.6, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 1,
      work: {
        id: 'attend-public',
        label: 'Attend the Public',
        activity: 'talking',
        durationMinutes: 40,
        skillGain: { charisma: 1 },
        perMinute: { energy: -0.05, social: 0.06 },
      },
    }),
    station({
      id: 'ledger-desk',
      name: 'Ledger Desk',
      price: 520,
      footprint: { w: 1.3, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 0.75,
      work: {
        id: 'update-register',
        label: 'Update the Register',
        activity: 'reading',
        durationMinutes: 35,
        skillGain: { logic: 0.8 },
        perMinute: { energy: -0.05, fun: -0.05 },
      },
    }),
    station({
      id: 'notice-board',
      name: 'Notice Board',
      price: 260,
      footprint: { w: 1.4, d: 0.2 },
      work: {
        id: 'post-notices',
        label: 'Post the Notices',
        activity: 'tidying',
        durationMinutes: 25,
      },
    }),
    station({
      id: 'kitchen-range',
      name: 'Kitchen Range',
      price: 1600,
      footprint: { w: 1.4, d: 0.8 },
      work: {
        id: 'cook-service',
        label: 'Cook the Service',
        activity: 'cooking',
        durationMinutes: 40,
        skillGain: { cooking: 1.2 },
        perMinute: { energy: -0.08, hygiene: -0.09 },
      },
    }),
    station({
      id: 'wash-up-sink',
      name: 'Wash-Up Sink',
      price: 540,
      footprint: { w: 1.2, d: 0.7 },
      work: {
        // the first rung of the culinary ladder is called Dish Scrubber and
        // until now there was nothing in the building to scrub a dish in
        id: 'wash-up-service',
        label: 'Wash Up the Service',
        activity: 'washing',
        durationMinutes: 30,
        perMinute: { energy: -0.07, hygiene: -0.1 },
      },
    }),
    station({
      id: 'radio-desk',
      name: 'Radio Desk',
      price: 880,
      footprint: { w: 1.2, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 0.78,
      work: {
        id: 'work-radio',
        label: 'Work the Radio',
        activity: 'talking',
        durationMinutes: 35,
        skillGain: { charisma: 0.7 },
        perMinute: { energy: -0.04, social: 0.05 },
      },
    }),
    station({
      id: 'evidence-locker',
      name: 'Evidence Locker',
      price: 640,
      footprint: { w: 1, d: 0.5 },
      work: {
        id: 'log-evidence',
        label: 'Log the Evidence',
        activity: 'tidying',
        durationMinutes: 30,
        skillGain: { logic: 0.7 },
      },
    }),
    station({
      id: 'lab-bench',
      name: 'Laboratory Bench',
      price: 1500,
      footprint: { w: 1.6, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 0.95,
      work: {
        id: 'run-samples',
        label: 'Run the Samples',
        activity: 'working',
        durationMinutes: 35,
        skillGain: { logic: 1.2 },
        perMinute: { energy: -0.06, hygiene: -0.04 },
      },
    }),
    station({
      id: 'cheese-press',
      name: 'Cheese Press',
      price: 950,
      footprint: { w: 1.1, d: 0.9 },
      work: {
        id: 'press-cheese',
        label: 'Press the Cheese',
        activity: 'working',
        durationMinutes: 35,
        skillGain: { cooking: 1 },
        perMinute: { energy: -0.08, hygiene: -0.07 },
      },
    }),
    station({
      id: 'feed-bin',
      name: 'Feed Bin',
      price: 380,
      footprint: { w: 1.6, d: 0.7 },
      work: {
        id: 'feed-herd',
        label: 'Feed the Herd',
        activity: 'carrying',
        durationMinutes: 30,
        perMinute: { energy: -0.1, hygiene: -0.08 },
      },
    }),
    station({
      id: 'planer-bench',
      name: 'Planer Bench',
      price: 1300,
      footprint: { w: 1.7, d: 0.8 },
      work: {
        id: 'plane-boards',
        label: 'Plane the Boards',
        activity: 'working',
        durationMinutes: 35,
        skillGain: { handiness: 1 },
        perMinute: { energy: -0.08, hygiene: -0.08 },
      },
    }),
    station({
      id: 'drying-rack',
      name: 'Drying Rack',
      price: 460,
      footprint: { w: 1.8, d: 0.6 },
      work: {
        id: 'rack-bricks',
        label: 'Rack the Bricks',
        activity: 'carrying',
        durationMinutes: 30,
        perMinute: { energy: -0.1, hygiene: -0.09 },
      },
    }),
    station({
      id: 'pallet-stack',
      name: 'Pallet Stack',
      price: 300,
      footprint: { w: 1.2, d: 1 },
      work: {
        id: 'load-pallets',
        label: 'Load the Pallets',
        activity: 'carrying',
        durationMinutes: 30,
        perMinute: { energy: -0.11, hygiene: -0.06 },
      },
    }),
    station({
      id: 'parts-shelf',
      name: 'Parts Shelving',
      price: 520,
      footprint: { w: 1.6, d: 0.5 },
      work: {
        id: 'sort-parts',
        label: 'Sort the Parts',
        activity: 'tidying',
        durationMinutes: 25,
        skillGain: { handiness: 0.6 },
      },
    }),
    station({
      id: 'marking-desk',
      name: "Teacher's Desk",
      price: 480,
      footprint: { w: 1.4, d: 0.7 },
      providesSurface: true,
      surfaceHeight: 0.75,
      work: {
        id: 'mark-books',
        label: 'Mark the Books',
        activity: 'reading',
        durationMinutes: 35,
        skillGain: { logic: 0.9 },
        perMinute: { energy: -0.05, fun: -0.04 },
      },
    }),
    // ── the classroom's other half ──
    //
    // Not a trade: this is where the children go. It carries the school's own
    // `attend-class`, which is why `freeStation` takes an interaction id — a
    // desk full of nine-year-olds is not paying into anybody's career.
    {
      id: 'pupil-desk',
      name: 'Pupil Desk',
      price: 180,
      category: 'trade',
      // desk *and* the bench behind it. Sizing it to the desk alone put the
      // bench outside the footprint, which means outside the collision box and
      // outside the nav obstacle: a row of seats you could walk through.
      footprint: { w: 1, d: 1.15 },
      tiers: ['standard'],
      providesSurface: true,
      surfaceHeight: 0.68,
      interactions: [
        act({
          id: 'attend-class',
          label: 'Attend Class',
          activity: 'reading',
          durationMinutes: 55,
          perMinute: { fun: -0.05, social: 0.08 },
          skillGain: { logic: 1.1 },
          pose: 'sitting',
          // A desk is approached from behind, exactly like a dining chair
          // (GOTCHAS, "A chair is approached from behind"): the front of it is
          // where the desktop is, and there is a child's knees under that.
          //
          // 1.15 rather than 0.85 because of the navmesh, not the furniture.
          // The desk is 1.15 deep, so at 0.85 the child stood 0.275 m off its
          // own edge — inside the erosion band recast leaves round every
          // obstacle, and therefore on no walkable polygon at all. Measured
          // with the real town mesh: **three of the classroom's twenty desks
          // were reachable**, and at eight in the morning three children stood
          // on the doorstep for the whole lesson.
          standOffset: { x: 0, z: -1.15 },
          performSpot: 'on-object',
          advertised: {},
        }),
      ],
    },
  ]
}

/**
 * How far clear of a piece's own edge whoever uses it has to stand.
 *
 * A navmesh number, not a furniture number. The town mesh voxelises at
 * `cs: 0.35`: recast rounds every obstacle *out* to the voxel grid and then
 * erodes one cell round what it rasterised, so an approach spot within about
 * 0.7 m of the thing it belongs to has no polygon under it at all. The sim
 * cannot path there, autonomy picks the object anyway, and you get the failure
 * mode this project has now shipped three times — 29,116 `no-path` failures in
 * eight sim-hours, seventeen classroom desks nobody could sit at, and
 * **thirty-one of the village's fifty-five beds nobody could get into**.
 */
export const APPROACH = 0.75

/**
 * Push every approach spot clear of the footprint it belongs to.
 *
 * The direction stays exactly as authored — a bed is got into from the side, a
 * chair is approached from behind, and those are facts about furniture that no
 * navmesh gets a vote on. Only the *distance* is corrected, and only outwards,
 * so this can never pull a spot in and can never change which side of a piece
 * its user stands on.
 *
 * Doing it here rather than object by object is deliberate. `act()`'s default
 * is `{x: 0, z: 0.8}` and it cannot see a footprint, so every deep piece in
 * the catalogue quietly stood its user inside itself: the brick kiln is 1.6 m
 * deep, which put the worker 0.0 m from its edge, and the repair bay 0.1 m.
 * A rule in one place cannot be forgotten by the next object somebody adds.
 */
function clearOwnFootprint(spec: BaseObjectSpec): BaseObjectSpec {
  const reachX = spec.footprint.w / 2 + APPROACH
  const reachZ = spec.footprint.d / 2 + APPROACH
  return {
    ...spec,
    interactions: spec.interactions.map((interaction) => {
      const { x, z } = interaction.standOffset
      const out = Math.max(Math.abs(x) / reachX, Math.abs(z) / reachZ)
      if (out === 0 || out >= 1) return interaction
      const scale = 1 / out
      return {
        ...interaction,
        standOffset: {
          x: Math.round(x * scale * 1000) / 1000,
          z: Math.round(z * scale * 1000) / 1000,
        },
      }
    }),
  }
}

const AUTHORED: BaseObjectSpec[] = [
  // ── Sleep ────────────────────────────────────────────────────────────────
  {
    id: 'bed-basic',
    name: 'Dreamer Single Bed',
    price: 900,
    category: 'comfort',
    footprint: { w: 1.5, d: 2 },
    interactions: [
      act({
        id: 'sleep',
        activity: 'sleeping',
        label: 'Sleep',
        // The ceiling on a night, not its length: `untilMorning` is what ends
        // it, at the sleeper's own `wakeHour`. Fourteen hours because the
        // longest night anybody in the village keeps is nine and three
        // quarters (asleep at exhaustion, 14.3 h after waking, up at
        // `wakeHour`) and 600 came within eighteen minutes of cutting it
        // short — a cap that fires before morning is a cap that reintroduces
        // the drift, one bed at a time.
        durationMinutes: 840,
        // **A night has to pay for the day that follows it, on the worst bed in
        // the catalogue, with an hour of it spent at the lavatory.** That is the
        // whole of this number and it was 0.35, which does not.
        //
        // It is a *gross* rate: `tickNeedsDecay` runs on everybody, sleepers
        // included, so the bed is fighting 0.105 a minute the whole time. At
        // 0.35 the budget tier — which is what every house in the village is
        // furnished with, ×0.7 — nets **0.14**, and a day costs 90 points, so
        // repaying one takes 10.7 h in bed with nothing going wrong. Measured
        // over five days on seed 20260804 once `untilMorning` had anchored the
        // night to `wakeHour`: sims were in bed a median of **9.3 h** and still
        // got up on **58** energy, because a night is two or three bouts with
        // lavatory trips between them, and the trips cost about twenty points
        // of fill and drain together. They were then exhausted by four in the
        // afternoon: **21 of 52 asleep at 16:00.**
        //
        // At 0.5 the budget tier nets 0.245 — a full bar in 6.8 h — so the
        // village's own beds carry two and a half hours of slack for a broken
        // night, and the faster tiers are held to morning by `untilMorning`
        // rather than tipping the sleeper out at midnight.
        perMinute: { energy: 0.5 },
        completeWhenFull: 'energy',
        untilMorning: true,
        interruptWhenCritical: ['bladder', 'hunger'],
        grantsMoodlet: 'well-rested',
        pose: 'lying',
        standOffset: { x: 1.15, z: 0.3 },
        performSpot: 'on-object',
        advertised: { energy: 80 },
      }),
    ],
  },
  {
    id: 'bed-double',
    name: 'Cloudnine Double Bed',
    price: 1700,
    category: 'comfort',
    footprint: { w: 2, d: 2.1 },
    interactions: [
      act({
        id: 'sleep',
        activity: 'sleeping',
        label: 'Sleep',
        // As `bed-basic`: a ceiling, not a length. See `untilMorning`.
        durationMinutes: 840,
        // …and the same arithmetic, keeping the double bed's old 1.14× edge
        // over the single. It buys a shorter night, not a longer one.
        perMinute: { energy: 0.56 },
        completeWhenFull: 'energy',
        untilMorning: true,
        interruptWhenCritical: ['bladder', 'hunger'],
        grantsMoodlet: 'well-rested',
        pose: 'lying',
        standOffset: { x: 1.4, z: 0.3 },
        performSpot: 'on-object',
        advertised: { energy: 90 },
      }),
    ],
  },
  // ── Kitchen ──────────────────────────────────────────────────────────────
  {
    id: 'fridge-basic',
    name: 'Frostbite Fridge',
    price: 600,
    category: 'kitchen',
    footprint: { w: 0.8, d: 0.8 },
    interactions: [
      act({
        id: 'grab-snack',
        activity: 'eating',
        label: 'Grab a Snack',
        durationMinutes: 12,
        onComplete: { hunger: 28 },
        pose: 'eating',
        standOffset: { x: 0, z: 0.85 },
        advertised: { hunger: 30 },
      }),
      act({
        // questionable lifestyle choice #1
        id: 'midnight-feast',
        activity: 'eating',
        label: 'Midnight Feast',
        durationMinutes: 20,
        onComplete: { hunger: 60, fun: 8, hygiene: -8 },
        grantsMoodlet: 'food-coma',
        pose: 'eating',
        standOffset: { x: 0, z: 0.85 },
        advertised: {},
      }),
    ],
  },
  {
    id: 'stove-basic',
    name: 'Flamewell Stove',
    price: 450,
    category: 'kitchen',
    footprint: { w: 0.8, d: 0.8 },
    interactions: [
      act({
        // Half an hour at the stove and the cook used to be full, standing
        // there. Now it makes a meal: the plate goes in their hands and they
        // carry it to a table. The hunger comes from eating it.
        id: 'cook-meal',
        activity: 'cooking',
        label: 'Cook a Meal',
        durationMinutes: 22,
        onComplete: { fun: 4 },
        produces: 'meal',
        skillGain: { cooking: 1.2 },
        consumesGrocery: true,
        standOffset: { x: 0, z: 0.85 },
        advertised: { hunger: 70 },
      }),
    ],
  },
  {
    id: 'microwave',
    name: 'Zapmaster Microwave',
    price: 240,
    category: 'kitchen',
    footprint: { w: 0.5, d: 0.4 },
    slot: 'surface',
    interactions: [
      act({
        id: 'heat-snack',
        activity: 'cooking',
        label: 'Heat a Snack',
        durationMinutes: 8,
        onComplete: { hunger: 20 },
        pose: 'eating',
        standOffset: { x: 0, z: 0.7 },
        advertised: { hunger: 18 },
      }),
    ],
  },
  {
    id: 'counter',
    name: 'Prepwell Counter',
    price: 260,
    category: 'kitchen',
    footprint: { w: 1, d: 0.65 },
    providesSurface: true,
    surfaceHeight: 0.96,
    interactions: [],
  },
  // ── Bathroom ─────────────────────────────────────────────────────────────
  {
    id: 'sink-basic',
    name: 'Splashly Sink',
    price: 180,
    category: 'plumbing',
    footprint: { w: 0.6, d: 0.6 },
    interactions: [
      act({
        id: 'wash-hands',
        activity: 'washing',
        label: 'Wash Hands',
        durationMinutes: 4,
        perMinute: { hygiene: 3 },
        standOffset: { x: 0, z: 0.75 },
        advertised: { hygiene: 12 },
      }),
    ],
  },
  {
    id: 'toilet-basic',
    name: 'Porcelain Throne',
    price: 350,
    category: 'plumbing',
    footprint: { w: 0.6, d: 0.8 },
    interactions: [
      act({
        id: 'use-toilet',
        activity: 'none',
        label: 'Use Toilet',
        durationMinutes: 6,
        perMinute: { bladder: 18 },
        completeWhenFull: 'bladder',
        pose: 'sitting',
        performSpot: 'on-object',
        advertised: { bladder: 80 },
      }),
    ],
  },
  {
    id: 'shower-basic',
    name: 'Drizzle Shower',
    price: 550,
    category: 'plumbing',
    footprint: { w: 0.9, d: 0.9 },
    interactions: [
      act({
        id: 'take-shower',
        activity: 'grooming',
        label: 'Take a Shower',
        durationMinutes: 15,
        perMinute: { hygiene: 7 },
        completeWhenFull: 'hygiene',
        grantsMoodlet: 'squeaky-clean',
        performSpot: 'on-object',
        standOffset: { x: 0, z: 0.9 },
        advertised: { hygiene: 75 },
      }),
    ],
  },
  {
    id: 'bathtub',
    name: 'Soaker Tub',
    price: 950,
    category: 'plumbing',
    footprint: { w: 1.6, d: 0.8 },
    interactions: [
      act({
        id: 'bubble-bath',
        activity: 'grooming',
        label: 'Bubble Bath',
        durationMinutes: 30,
        perMinute: { hygiene: 4, fun: 0.6 },
        completeWhenFull: 'hygiene',
        grantsMoodlet: 'squeaky-clean',
        whileMoodlet: 'comfy',
        pose: 'sitting',
        performSpot: 'on-object',
        standOffset: { x: 0, z: 0.85 },
        advertised: { hygiene: 60, fun: 15 },
      }),
    ],
  },
  // ── Seating ──────────────────────────────────────────────────────────────
  {
    id: 'sofa-basic',
    name: 'Cloudpuff Sofa',
    price: 700,
    category: 'comfort',
    footprint: { w: 2, d: 0.9 },
    tints: COMMON_TINTS,
    interactions: [
      act({
        id: 'sit-relax',
        activity: 'none',
        concurrency: 'posture',
        label: 'Sit & Relax',
        durationMinutes: 45,
        perMinute: { fun: 0.5 },
        whileMoodlet: 'comfy',
        pose: 'sitting',
        performSpot: 'on-object',
        standOffset: { x: 0, z: 0.85 },
        advertised: { fun: 18 },
      }),
    ],
  },
  {
    id: 'armchair',
    name: 'Snugg Armchair',
    price: 360,
    category: 'comfort',
    footprint: { w: 1, d: 0.9 },
    tints: COMMON_TINTS,
    interactions: [
      act({
        id: 'sit-relax',
        activity: 'none',
        concurrency: 'posture',
        label: 'Sit & Relax',
        durationMinutes: 30,
        perMinute: { fun: 0.35 },
        whileMoodlet: 'comfy',
        pose: 'sitting',
        performSpot: 'on-object',
        standOffset: { x: 0, z: 0.8 },
        advertised: { fun: 10 },
      }),
    ],
  },
  {
    id: 'chair-dining',
    name: 'Sitwell Chair',
    price: 120,
    category: 'comfort',
    footprint: { w: 0.5, d: 0.5 },
    tints: COMMON_TINTS,
    interactions: [
      act({
        id: 'sit',
        activity: 'none',
        concurrency: 'posture',
        label: 'Sit',
        durationMinutes: 20,
        perMinute: { fun: 0.1 },
        pose: 'sitting',
        performSpot: 'on-object',
        // Behind the chair, not in front of it. A chair at a table faces the
        // table, so an approach spot in front of it is a spot inside the
        // table — and the pathfinder rightly said `no-path` to every seat in
        // every dining room in the village.
        standOffset: { x: 0, z: -0.6 },
        advertised: {},
      }),
    ],
  },
  // ── Surfaces ─────────────────────────────────────────────────────────────
  {
    id: 'table-dining',
    name: 'Gatherround Table',
    price: 460,
    category: 'surfaces',
    footprint: { w: 1.4, d: 0.9 },
    providesSurface: true,
    surfaceHeight: 0.755,
    interactions: [
      act({
        // Ambient, so it rides alongside sitting down: the sim walks to a
        // chair, sits, and then eats, a mouthful at a time, instead of
        // arriving full. It is off the menu unless there is a plate in hand.
        id: 'eat-meal',
        activity: 'eating',
        label: 'Eat the Meal',
        // Eighteen minutes at four points a minute, not twenty-five at 2.4.
        // Splitting cooking from eating nearly doubled the time between "I am
        // hungry" and "I am fed" — thirty minutes became sixty — and over two
        // sim-weeks that margin was thin enough that a working sim sometimes
        // starved. The meal is worth the same; it just is not slow twice.
        durationMinutes: 18,
        perMinute: { hunger: 4, fun: 0.3, social: 0.4 },
        completeWhenFull: 'hunger',
        requiresCarried: 'meal',
        grantsMoodlet: 'full-belly',
        concurrency: 'ambient',
        pose: 'eating',
        standOffset: { x: 0, z: 0.9 },
        advertised: {},
      }),
    ],
  },
  {
    id: 'coffee-table',
    name: 'Lowline Coffee Table',
    price: 240,
    category: 'surfaces',
    footprint: { w: 1, d: 0.6 },
    providesSurface: true,
    surfaceHeight: 0.39,
    interactions: [],
  },
  {
    id: 'desk',
    name: 'Scribbler Desk',
    price: 340,
    category: 'surfaces',
    footprint: { w: 1.2, d: 0.65 },
    providesSurface: true,
    surfaceHeight: 0.75,
    interactions: [
      act({
        // A desk with nothing to do at it was furniture. This is the same
        // evening as the bookcase, at the place you would actually spend it.
        id: 'study',
        activity: 'typing',
        label: 'Study for Work',
        durationMinutes: 90,
        perMinute: { fun: -0.2 },
        skillGain: { logic: 1.5 },
        careerPerformance: 0.2,
        standOffset: { x: 0, z: 0.65 },
        advertised: {},
      }),
    ],
  },
  // ── Electronics ──────────────────────────────────────────────────────────
  {
    id: 'tv-basic',
    name: 'PrismVision TV',
    price: 800,
    category: 'electronics',
    footprint: { w: 1.2, d: 0.4 },
    interactions: [
      act({
        id: 'watch-tv',
        activity: 'watching',
        concurrency: 'ambient',
        label: 'Watch TV',
        durationMinutes: 90,
        perMinute: { fun: 1.4 },
        completeWhenFull: 'fun',
        requiresService: 'power',
        standOffset: { x: 0, z: 0.7 },
        advertised: { fun: 50 },
      }),
      act({
        id: 'watch-news',
        activity: 'watching',
        concurrency: 'ambient',
        label: 'Watch the News',
        durationMinutes: 60,
        perMinute: { fun: 0.7 },
        requiresService: 'power',
        skillGain: { logic: -0.6 },
        grantsMoodlet: 'brain-rot',
        standOffset: { x: 0, z: 0.7 },
        advertised: {},
      }),
      act({
        id: 'watch-stream',
        activity: 'watching',
        concurrency: 'ambient',
        label: 'Binge Streamflix',
        durationMinutes: 90,
        perMinute: { fun: 2.0 },
        completeWhenFull: 'fun',
        requiresService: 'streaming',
        standOffset: { x: 0, z: 0.7 },
        advertised: { fun: 60 },
      }),
    ],
  },
  {
    id: 'stereo',
    name: 'Boomvox Stereo',
    price: 480,
    category: 'electronics',
    footprint: { w: 0.6, d: 0.4 },
    interactions: [
      act({
        id: 'listen-music',
        activity: 'none',
        concurrency: 'ambient',
        label: 'Listen to Music',
        durationMinutes: 45,
        perMinute: { fun: 1.1 },
        completeWhenFull: 'fun',
        standOffset: { x: 0, z: 0.7 },
        advertised: { fun: 30 },
      }),
    ],
  },
  {
    id: 'computer',
    name: 'Thinkbox PC',
    price: 1100,
    category: 'electronics',
    footprint: { w: 0.6, d: 0.5 },
    slot: 'surface',
    interactions: [
      act({
        id: 'play-games',
        activity: 'typing',
        label: 'Play Games',
        durationMinutes: 60,
        perMinute: { fun: 1.6 },
        completeWhenFull: 'fun',
        requiresService: 'power',
        skillGain: { logic: 0.4 },
        standOffset: { x: 0, z: 0.8 },
        advertised: { fun: 45 },
      }),
      act({
        id: 'find-job',
        activity: 'typing',
        label: 'Find a Job',
        durationMinutes: 15,
        special: 'find-job',
        requiresService: 'power',
        standOffset: { x: 0, z: 0.8 },
        advertised: {},
      }),
      act({
        // questionable lifestyle choice #2
        id: 'doomscroll',
        activity: 'typing',
        label: 'Doomscroll All Night',
        durationMinutes: 120,
        perMinute: { fun: 0.9, energy: -0.25 },
        requiresService: 'power',
        skillGain: { logic: -0.4 },
        grantsMoodlet: 'brain-rot',
        standOffset: { x: 0, z: 0.8 },
        advertised: {},
      }),
    ],
  },
  {
    id: 'game-console',
    name: 'Funbox Console',
    price: 620,
    category: 'electronics',
    footprint: { w: 0.4, d: 0.3 },
    slot: 'surface',
    interactions: [
      act({
        id: 'play-console',
        activity: 'typing',
        concurrency: 'ambient',
        label: 'Play Console',
        durationMinutes: 50,
        perMinute: { fun: 1.5 },
        completeWhenFull: 'fun',
        standOffset: { x: 0, z: 0.9 },
        advertised: { fun: 38 },
      }),
    ],
  },
  {
    id: 'phone-wall',
    name: 'Chatterbox Wall Phone',
    price: 180,
    category: 'electronics',
    footprint: { w: 0.3, d: 0.15 },
    slot: 'wall',
    interactions: [
      act({
        id: 'chat',
        activity: 'talking',
        label: 'Chat',
        durationMinutes: 20,
        perMinute: { social: 1.2, fun: 0.3 },
        completeWhenFull: 'social',
        standOffset: { x: 0, z: 0.5 },
        advertised: { social: 30 },
      }),
    ],
  },
  // ── Study & misc ─────────────────────────────────────────────────────────
  {
    id: 'bookcase-basic',
    name: 'Wordsworth Bookcase',
    price: 400,
    category: 'study',
    footprint: { w: 1, d: 0.35 },
    interactions: [
      act({
        id: 'read-book',
        activity: 'reading',
        concurrency: 'ambient',
        label: 'Read a Book',
        durationMinutes: 60,
        perMinute: { fun: 1.0 },
        completeWhenFull: 'fun',
        skillGain: { logic: 0.8 },
        standOffset: { x: 0, z: 0.7 },
        advertised: { fun: 35 },
      }),
      act({
        // The thing an evening is spent on. Reading is for fun and studying
        // costs you some — it is the trade a timetable exists to make you
        // weigh, and the only route to a promotion that is not "turn up
        // cheerful for a fortnight".
        id: 'study',
        activity: 'reading',
        label: 'Study for Work',
        durationMinutes: 90,
        perMinute: { fun: -0.25 },
        skillGain: { logic: 1.4 },
        careerPerformance: 0.18,
        standOffset: { x: 0, z: 0.7 },
        // never autonomous: nobody studies because they felt like it
        advertised: {},
      }),
    ],
  },
  {
    id: 'aquarium',
    name: 'Bubbles Aquarium',
    price: 780,
    category: 'decor',
    footprint: { w: 1, d: 0.45 },
    tiers: ['standard', 'lux'],
    interactions: [
      act({
        id: 'watch-fish',
        activity: 'watching',
        concurrency: 'ambient',
        label: 'Watch the Fish',
        durationMinutes: 12,
        perMinute: { fun: 0.8 },
        standOffset: { x: 0, z: 0.65 },
        advertised: { fun: 8 },
      }),
    ],
  },
  {
    id: 'trash-can',
    name: 'Tidy Bin',
    price: 40,
    category: 'misc',
    footprint: { w: 0.4, d: 0.4 },
    tiers: ['standard'],
    interactions: [
      act({
        id: 'tidy-up',
        activity: 'tidying',
        label: 'Tidy Up',
        // A pastime, not a chore, and it was neither: five minutes of nothing
        // at all — no `perMinute`, nothing advertised — so no sim in the
        // history of this game had ever chosen it. Pottering is half of what
        // "having a life" looks like from the outside, and the `houseproud`
        // taste needs something to be house-proud about. Six is far below
        // `minScore` on its own; it is only ever reachable through
        // `leisureAppetite`, which is exactly right for tidying up.
        durationMinutes: 8,
        perMinute: { fun: 0.3, hygiene: -0.06 },
        standOffset: { x: 0, z: 0.6 },
        advertised: { fun: 6 },
      }),
    ],
  },
  {
    id: 'car-hatchback',
    name: 'Zoomer Hatchback',
    price: 6500,
    category: 'vehicles',
    footprint: { w: 1.9, d: 4.2 },
    tiers: ['cheap', 'standard'],
    tints: [{ suffix: 'red', label: 'Cherry', tint: '#d4574a' }],
    interactions: [],
  },
  {
    id: 'mailbox',
    name: 'Curbside Mailbox',
    price: 60,
    category: 'misc',
    footprint: { w: 0.3, d: 0.3 },
    tiers: ['standard'],
    interactions: [
      act({
        id: 'pay-bills',
        activity: 'typing',
        label: 'Pay Bills',
        durationMinutes: 5,
        special: 'pay-bills',
        standOffset: { x: 0, z: 0.6 },
        advertised: {},
      }),
    ],
  },
  {
    id: 'gravestone',
    name: 'Eternal Rest Headstone',
    price: 250,
    category: 'memorial',
    footprint: { w: 0.7, d: 0.3 },
    tiers: ['standard'],
    interactions: [
      act({
        id: 'pay-respects',
        activity: 'none',
        label: 'Pay Respects',
        durationMinutes: 10,
        perMinute: { social: 0.5 },
        standOffset: { x: 0, z: 0.7 },
        advertised: {},
      }),
    ],
  },
  // ── Storage ──────────────────────────────────────────────────────────────
  {
    id: 'dresser',
    name: 'Foldsworth Dresser',
    price: 380,
    category: 'storage',
    footprint: { w: 1.1, d: 0.5 },
    interactions: [
      act({
        id: 'dress-everyday',
        activity: 'grooming',
        label: 'Wear Everyday Clothes',
        durationMinutes: 4,
        special: 'outfit-everyday',
        standOffset: { x: 0, z: 0.7 },
        advertised: {},
      }),
      act({
        id: 'dress-cold',
        activity: 'grooming',
        label: 'Bundle Up (Winterwear)',
        durationMinutes: 4,
        special: 'outfit-cold',
        standOffset: { x: 0, z: 0.7 },
        advertised: {},
      }),
      act({
        id: 'dress-hot',
        activity: 'grooming',
        label: 'Dress Light (Summerwear)',
        durationMinutes: 4,
        special: 'outfit-hot',
        standOffset: { x: 0, z: 0.7 },
        advertised: {},
      }),
    ],
  },
  {
    id: 'space-heater',
    name: 'Toastmaster Space Heater',
    price: 320,
    category: 'appliances',
    footprint: { w: 0.4, d: 0.4 },
    providesWarmth: true,
    interactions: [],
  },
  {
    id: 'ac-unit',
    name: 'Chillbox AC Unit',
    price: 520,
    category: 'appliances',
    footprint: { w: 0.6, d: 0.35 },
    providesCooling: true,
    interactions: [],
  },
  {
    id: 'wardrobe',
    name: 'Tallboy Wardrobe',
    price: 560,
    category: 'storage',
    footprint: { w: 1.2, d: 0.6 },
    interactions: [],
  },
  // ── Lighting & decor ─────────────────────────────────────────────────────
  {
    id: 'lamp-floor',
    name: 'Glowpole Lamp',
    price: 150,
    category: 'lighting',
    footprint: { w: 0.35, d: 0.35 },
    interactions: [],
  },
  {
    id: 'lamp-wall',
    name: 'Softbeam Sconce',
    price: 95,
    category: 'lighting',
    footprint: { w: 0.3, d: 0.15 },
    slot: 'wall',
    interactions: [],
  },
  {
    id: 'painting',
    name: 'Canvas No. 5',
    price: 320,
    category: 'decor',
    footprint: { w: 0.9, d: 0.1 },
    slot: 'wall',
    tints: [
      { suffix: 'sunset', label: 'Sunset', tint: '#f5a98f' },
      { suffix: 'ocean', label: 'Ocean', tint: '#8fb8de' },
    ],
    interactions: [],
  },
  {
    id: 'mirror',
    name: 'Lookinglass Mirror',
    price: 270,
    category: 'decor',
    footprint: { w: 0.7, d: 0.1 },
    slot: 'wall',
    interactions: [],
  },
  {
    id: 'plant-potted',
    name: 'Fernando the Fern',
    price: 160,
    category: 'decor',
    footprint: { w: 0.45, d: 0.45 },
    tints: [{ suffix: 'cactus', label: 'Cactus', tint: '#a8c9a0' }],
    interactions: [],
  },
  {
    id: 'rug',
    name: 'Cozyloop Rug',
    price: 190,
    category: 'decor',
    footprint: { w: 2, d: 1.4 },
    walkable: true,
    tints: COMMON_TINTS,
    interactions: [],
  },
  // ── The trades ───────────────────────────────────────────────────────────
  //
  // Every workplace in the village used to be furnished out of the house
  // catalogue: the sawmill got a kitchen counter, two bookcases and a bin, and
  // the owner walked into his own workplace and found nothing in it that had
  // anything to do with timber. These are the tools of each trade, and a shift
  // is a loop over them (`CareerDef.stations`).
  //
  // Rules that hold for all of them:
  //  - one tier only. A kiln is not sold in budget, standard and deluxe.
  //  - `advertised: {}` without exception. Nobody fires a kiln for fun, and an
  //    advertised score would have the whole town wander in to have a go.
  //  - `careerPerformance` is what makes the day count: turning up and doing
  //    the work now climbs the ladder in the same currency studying pays in.
  //  - work is tiring and dirty, which is why F3 put a staff toilet and a
  //    break area in every one of these buildings.
  ...tradeStations(),
]

export const BASES: BaseObjectSpec[] = AUTHORED.map(clearOwnFootprint)
