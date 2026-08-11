import type { AppearanceData } from '@simper/core'
import { CAREERS } from './careers'
import { HOUSEHOLDS } from './households'
import { ROUTINE_IDS } from './routines'
import { PLANNED_HOMES } from './townDerived'

/**
 * The village roll: everyone who lives here, and what they do with their day.
 *
 * The town had ten neighbours, which is why the school stood empty and half
 * the institutions had nobody in them. There are fifty-one now, dealt into the
 * households `households.ts` already fixed, so the number of beds in a house
 * and the number of people in it cannot disagree.
 *
 * Nothing is random: the same seed of arrays produces the same village every
 * time, which is what makes a save loadable and a test meaningful.
 */

export interface Resident {
  firstName: string
  lastName: string
  /**
   * Male or female — the pool their name was dealt from.
   *
   * The roll has always known this and always threw it away: the adults come
   * out of `MEN` and `WOMEN` and nothing recorded which. Now it travels with
   * the person, so the day something reads it, it is reading something true
   * rather than a guess made from a name at load time.
   */
  sex: 'male' | 'female'
  age: number
  role: 'student' | 'worker' | 'homemaker' | 'retired'
  /** Household id — the lot they live on. */
  household: string
  /** Index into `TOWN.npcHomes`. */
  homeIndex: number
  careerId?: string
  /** What they do, in words, for the roster panel. */
  occupation: string
  /**
   * A second role, over the top of the day job.
   *
   * The village pays two firefighters and two nurses. That is not a watch —
   * on any given day one of them is off, asleep, or is the person who got
   * hurt. The rest of the brigade is neighbours who drop the saw and go.
   */
  volunteer?: 'fire' | 'medical'
  /**
   * The daily programme they keep when nothing else claims them.
   *
   * A `routines.ts` id. Everybody off the payroll has one — that is the whole
   * point of it — and about a third of the wage earners have an evening as
   * well. The rest of the village stays in of an evening, which is also true
   * of villages.
   */
  routine?: string
  sleepHour: number
  wakeHour: number
  /**
   * Their face and their clothes, as swatch ids into `appearance.ts`.
   *
   * Was `colors`, four hexes, read by the renderer through a Map keyed on the
   * first name. It goes on the sim at spawn now — a face is a property of the
   * body, not a lookup on a name.
   */
  appearance: AppearanceData
}

const SURNAMES = [
  'Álvarez', 'Benítez', 'Cabrera', 'Duarte', 'Escobar', 'Ferreyra',
  'Gómez', 'Herrera', 'Ibarra', 'Juárez', 'Ledesma', 'Maidana',
  'Núñez', 'Ojeda', 'Paredes', 'Quiroga', 'Ramírez', 'Sosa',
]

const MEN = [
  'Ramón', 'Julio', 'Néstor', 'Aníbal', 'Osvaldo', 'Hugo', 'Rubén', 'Elbio',
  'Carlos', 'Mario', 'Fabián', 'Ernesto', 'Ariel', 'Walter', 'Damián',
  'Sergio', 'Lucho', 'Tito',
]
const WOMEN = [
  'Nélida', 'Marta', 'Susana', 'Olga', 'Beatriz', 'Alicia', 'Norma', 'Élida',
  'Silvia', 'Gladys', 'Mabel', 'Estela', 'Rosana', 'Claudia', 'Verónica',
  'Marisa', 'Teresa', 'Dora',
]
/**
 * The children, each with the sex their name carries.
 *
 * A pair rather than two parallel arrays: the two are dealt by one counter and
 * two arrays that must stay in step is how a village ends up with a boy called
 * Ornella the first time somebody inserts a name in the middle.
 */
const KIDS: Array<{ name: string; sex: 'male' | 'female' }> = [
  { name: 'Ailén', sex: 'female' }, { name: 'Bruno', sex: 'male' },
  { name: 'Camila', sex: 'female' }, { name: 'Dante', sex: 'male' },
  { name: 'Emilia', sex: 'female' }, { name: 'Facundo', sex: 'male' },
  { name: 'Guada', sex: 'female' }, { name: 'Iván', sex: 'male' },
  { name: 'Jazmín', sex: 'female' }, { name: 'Kevin', sex: 'male' },
  { name: 'Lucía', sex: 'female' }, { name: 'Matías', sex: 'male' },
  { name: 'Nahuel', sex: 'male' }, { name: 'Ornella', sex: 'female' },
  { name: 'Priscila', sex: 'female' },
]

/**
 * Skin, hair, shirt, trousers — cycled so neighbours are tellable apart.
 *
 * **These seven sets are the village's face and they do not move.** They are
 * dealt round-robin below and travel on the sim itself now
 * (`Identity.appearance`) rather than being joined back to a person by first
 * name in the renderer, which is what `NPC_COLORS` used to do.
 *
 * They are **swatch ids** rather than hexes: `appearance.ts` owns the pigment,
 * because a colour copied into an entity is a copy no retune can reach. Every
 * id below resolves to the hex that set has always had, and `padron.test.ts`
 * pins all fifty-one resolved faces so a rename cannot repaint the village
 * quietly.
 */
const PALETTE: AppearanceData[] = [
  { skin: 'sand', hair: 'coal', shirt: 'sky', pants: 'graphite' },
  { skin: 'amber', hair: 'chestnut', shirt: 'sage', pants: 'denim' },
  { skin: 'cream', hair: 'auburn', shirt: 'rose', pants: 'navy' },
  { skin: 'umber', hair: 'black', shirt: 'wheat', pants: 'steel' },
  { skin: 'honey', hair: 'espresso', shirt: 'eucalyptus', pants: 'bark' },
  { skin: 'porcelain', hair: 'caramel', shirt: 'lilac', pants: 'slate' },
  { skin: 'clay', hair: 'jet', shirt: 'chambray', pants: 'olive' },
]

/**
 * The jobs the village has to fill, in the order they matter.
 *
 * The list is deliberately short. Fifty-odd people cannot staff a city: two at
 * the police post, one teacher, one at the first-aid post, a couple in the
 * kitchen, a shopkeeper, and the rest working the land, the dairy, the sawmill
 * and the kiln — which is where a village's money actually comes from.
 */
const POSTS: Array<{ careerId?: string; occupation: string; count: number }> = [
  { careerId: 'education', occupation: 'Teacher', count: 1 },
  { careerId: 'medicine', occupation: 'Nurse', count: 1 },
  { careerId: 'law-enforcement', occupation: 'Constable', count: 2 },
  { careerId: 'culinary', occupation: 'Cook', count: 2 },
  // One clerk, not two. A village office that needs two people behind the
  // counter is a village office in a different village, and the second post
  // is worth more standing at a saw bench: a workshop of three reads as a
  // skeleton crew and a workshop of four reads as a workshop.
  { careerId: 'business', occupation: 'Village Clerk', count: 1 },
  // A brigade of one is a person with a hose. Two is the smallest crew that
  // can work a scene in parallel, which is what a village actually musters.
  { careerId: 'fire-service', occupation: 'Firefighter', count: 2 },
  { careerId: 'medicine', occupation: 'Nurse', count: 1 },
  // These held a job title and nowhere to go: nineteen of the fifty-one had an
  // occupation and no career, so the shop never opened and the mill never ran.
  { careerId: 'shopkeeping', occupation: 'Shopkeeper', count: 2 },
  { careerId: 'dairy', occupation: 'Dairyman', count: 3 },
  // The last of the nineteen. A farmhand used to be dealt an occupation and no
  // career at all, on the grounds that the paddocks have no door to clock in
  // at — so five adults stood idle from dawn to dusk, every day, for ever. The
  // paddocks still have no door; the dairy is the farm's yard, and that is
  // where the feed bins, the parlour and the pallets are.
  { careerId: 'farming', occupation: 'Farmhand', count: 4 },
  { careerId: 'sawmill', occupation: 'Sawyer', count: 4 },
  { careerId: 'brickworks', occupation: 'Brickmaker', count: 3 },
  { careerId: 'mechanic', occupation: 'Mechanic', count: 1 },
]

/** One entry per post to be filled, expanded from the counts above. */
const VACANCIES = POSTS.flatMap((post) =>
  Array.from({ length: post.count }, () => ({
    careerId: post.careerId,
    occupation: post.occupation,
  })),
)

/**
 * Who keeps which programme, dealt in the order the roll is built.
 *
 * Counters rather than a random draw, for the same reason everything else in
 * this file is: the same arrays produce the same village every time, so a save
 * loads and a test means something. The alternation is what keeps the chapel
 * and the club from filling and emptying together.
 */
const ROUTINE_ROTA = {
  retired: ['parish-day', 'club-day'],
  homemaker: ['keeps-house-a', 'keeps-house-b'],
  // Two in three children go out after school; the third goes home, which is
  // both true of children and what keeps the club from being a crèche.
  student: ['after-school-club', 'after-school-canteen', undefined],
  // …and every other wage earner has somewhere to be once the shift ends.
  // The village's trades finish early — the dairy at one, the farm at three,
  // the mill and the works at four — so this is the difference between a
  // village with an afternoon and thirteen people standing in their kitchens.
  // Not all of them: half go home, because half a village in the club every
  // night is a different lie.
  worker: [undefined, 'after-shift-club', undefined, 'after-shift-canteen'],
} as const

function buildRoll(): Resident[] {
  const out: Resident[] = []
  let man = 0
  let woman = 0
  let kid = 0
  let vacancy = 0
  let colour = 0
  const dealt: Record<keyof typeof ROUTINE_ROTA, number> = {
    retired: 0,
    homemaker: 0,
    student: 0,
    worker: 0,
  }
  const routineFor = (role: keyof typeof ROUTINE_ROTA): string | undefined => {
    const rota = ROUTINE_ROTA[role]
    return rota[dealt[role]++ % rota.length]
  }

  HOUSEHOLDS.forEach((house, i) => {
    const lastName = SURNAMES[i % SURNAMES.length]!
    const homeIndex = PLANNED_HOMES.findIndex((h) => h.id === house.lotId)
    const children = Math.max(0, house.size - 2)

    // the two adults
    for (let a = 0; a < Math.min(2, house.size); a++) {
      const male = a === 0
      const firstName = male ? MEN[man++ % MEN.length]! : WOMEN[woman++ % WOMEN.length]!
      // a couple of the older households have retired; the rest work
      const retired = i % 7 === 3
      const post = retired ? undefined : VACANCIES[vacancy++]
      const age = retired ? 66 + ((i * 3) % 12) : 27 + ((i * 5 + a * 3) % 32)
      const role = retired ? 'retired' : post ? 'worker' : 'homemaker'
      const routine = routineFor(role)
      out.push({
        firstName,
        lastName,
        sex: male ? 'male' : 'female',
        age,
        role,
        household: house.lotId,
        homeIndex,
        careerId: post?.careerId,
        ...(routine ? { routine } : {}),
        occupation: retired ? 'Retired' : (post?.occupation ?? 'Keeps the house'),
        // whoever works the earliest shift is up first; nobody keeps city hours
        sleepHour: 22 + (i % 2),
        wakeHour: 6 + (a % 2),
        appearance: PALETTE[colour++ % PALETTE.length]!,
      })
    }

    // and the children, who go to school
    for (let c = 0; c < children; c++) {
      const routine = routineFor('student')
      const child = KIDS[kid++ % KIDS.length]!
      out.push({
        firstName: child.name,
        lastName,
        sex: child.sex,
        age: 6 + ((i * 2 + c * 5) % 11),
        role: 'student',
        household: house.lotId,
        homeIndex,
        ...(routine ? { routine } : {}),
        occupation: 'Pupil',
        sleepHour: 21,
        wakeHour: 7,
        appearance: PALETTE[colour++ % PALETTE.length]!,
      })
    }
  })
  return out
}

/**
 * The brigade list: who answers the bell on top of their own trade.
 *
 * Read as "the first two sawyers, the mechanic, and so on". Nobody who already
 * answers it for a living is on here — a paid firefighter does not volunteer
 * to be a firefighter — and the shortfall is deliberate: `crewTarget` in
 * balance is higher than the payroll, so an ordinary fire reaches this list.
 *
 * Trades that are already out of doors and holding a tool go on the fire list.
 * The medical list is the ones a village would actually trust with a
 * first-aid box: the teacher, the shopkeepers, one of the dairymen.
 */
const BRIGADE: Array<{ occupation: string; role: 'fire' | 'medical'; count: number }> = [
  { occupation: 'Sawyer', role: 'fire', count: 2 },
  { occupation: 'Mechanic', role: 'fire', count: 1 },
  { occupation: 'Brickmaker', role: 'fire', count: 2 },
  { occupation: 'Farmhand', role: 'fire', count: 2 },
  { occupation: 'Teacher', role: 'medical', count: 1 },
  { occupation: 'Shopkeeper', role: 'medical', count: 2 },
  { occupation: 'Dairyman', role: 'medical', count: 1 },
]

function enlistBrigade(roll: Resident[]): void {
  for (const entry of BRIGADE) {
    const eligible = roll.filter((r) => r.occupation === entry.occupation && r.role === 'worker')
    // A count that cannot be filled means the trade was renamed or resized and
    // the brigade quietly shrank. Say so at import rather than shipping a
    // village where the bell rings and three people are listed to answer it.
    if (eligible.length < entry.count) {
      throw new Error(
        `padron: the brigade wants ${entry.count} × ${entry.occupation}, the village has ${eligible.length}`,
      )
    }
    for (let i = 0; i < entry.count; i++) eligible[i]!.volunteer = entry.role
  }
}

export const PADRON: Resident[] = buildRoll()
enlistBrigade(PADRON)

/** Everyone on a volunteer list, for the roster panel and for tests. */
export const BRIGADE_MEMBERS = PADRON.filter((r) => r.volunteer !== undefined)

export const STUDENTS = PADRON.filter((r) => r.role === 'student')
export const WORKERS = PADRON.filter((r) => r.role === 'worker')

/**
 * Every career must lead somewhere the village actually has.
 *
 * Checked at import: renaming a building and leaving a career pointing at the
 * old id is silent — the sim walks to a workplace that is not on the map. It
 * is exactly what happened to the clinic and the village office when the plan
 * replaced the old town's hospital and offices.
 */
{
  const held = new Set(PADRON.map((r) => r.careerId).filter(Boolean))
  const known = new Set(CAREERS.map((c) => c.id))
  const unknown = [...held].filter((id) => !known.has(id!))
  if (unknown.length > 0) {
    throw new Error(`padron: nobody can hold ${unknown.join(', ')} — no such career`)
  }
}

/**
 * …and every routine must be a routine that exists.
 *
 * Same failure mode as the careers above and the same answer: a `Resident`
 * naming a programme nobody wrote is a person with nowhere to be, and nothing
 * in the game would say so — they would simply stand in the front room, which
 * is the exact bug this whole file's rota exists to end.
 */
{
  const kept = new Set(PADRON.map((r) => r.routine).filter(Boolean))
  const known = new Set(ROUTINE_IDS)
  const unknown = [...kept].filter((id) => !known.has(id!))
  if (unknown.length > 0) {
    throw new Error(`padron: nobody can keep ${unknown.join(', ')} — no such routine`)
  }
}
