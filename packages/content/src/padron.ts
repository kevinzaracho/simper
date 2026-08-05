import { CAREERS } from './careers'
import { HOUSEHOLDS } from './households'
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
  sleepHour: number
  wakeHour: number
  colors: { skin: string; shirt: string; pants: string; hair: string }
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
const KIDS = [
  'Ailén', 'Bruno', 'Camila', 'Dante', 'Emilia', 'Facundo', 'Guada', 'Iván',
  'Jazmín', 'Kevin', 'Lucía', 'Matías', 'Nahuel', 'Ornella', 'Priscila',
]

/** Skin, shirt, trousers, hair — cycled so neighbours are tellable apart. */
const PALETTE = [
  { skin: '#e8b48f', shirt: '#8fb8de', pants: '#4a5264', hair: '#2f2a26' },
  { skin: '#c98d5f', shirt: '#a8c9a0', pants: '#5a7ea6', hair: '#5b4632' },
  { skin: '#f0c9a6', shirt: '#e0a3a3', pants: '#3f4a5c', hair: '#7a4b2a' },
  { skin: '#a9714a', shirt: '#d8c98f', pants: '#556070', hair: '#241d18' },
  { skin: '#dda57c', shirt: '#9fb5a4', pants: '#6b5a4a', hair: '#3f3128' },
  { skin: '#efd0b4', shirt: '#c2a8d4', pants: '#404a54', hair: '#8a6a3f' },
  { skin: '#b8825a', shirt: '#8fa9c4', pants: '#4d4438', hair: '#1f1a16' },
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
  { careerId: 'business', occupation: 'Village Clerk', count: 2 },
  // A brigade of one is a person with a hose. Two is the smallest crew that
  // can work a scene in parallel, which is what a village actually musters.
  { careerId: 'fire-service', occupation: 'Firefighter', count: 2 },
  { careerId: 'medicine', occupation: 'Nurse', count: 1 },
  // These held a job title and nowhere to go: nineteen of the fifty-one had an
  // occupation and no career, so the shop never opened and the mill never ran.
  { careerId: 'shopkeeping', occupation: 'Shopkeeper', count: 2 },
  { careerId: 'dairy', occupation: 'Dairyman', count: 3 },
  { careerId: 'sawmill', occupation: 'Sawyer', count: 3 },
  { careerId: 'brickworks', occupation: 'Brickmaker', count: 3 },
  // The paddocks are open ground with no door on them, so a farmhand has no
  // building to report to. They work the land around the village and stay in
  // their own routine — the one occupation that is honestly not a commute.
  { occupation: 'Farmhand', count: 5 },
  { careerId: 'mechanic', occupation: 'Mechanic', count: 1 },
]

/** One entry per post to be filled, expanded from the counts above. */
const VACANCIES = POSTS.flatMap((post) =>
  Array.from({ length: post.count }, () => ({
    careerId: post.careerId,
    occupation: post.occupation,
  })),
)

function buildRoll(): Resident[] {
  const out: Resident[] = []
  let man = 0
  let woman = 0
  let kid = 0
  let vacancy = 0
  let colour = 0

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
      out.push({
        firstName,
        lastName,
        age,
        role: retired ? 'retired' : post ? 'worker' : 'homemaker',
        household: house.lotId,
        homeIndex,
        careerId: post?.careerId,
        occupation: retired ? 'Retired' : (post?.occupation ?? 'Keeps the house'),
        // whoever works the earliest shift is up first; nobody keeps city hours
        sleepHour: 22 + (i % 2),
        wakeHour: 6 + (a % 2),
        colors: PALETTE[colour++ % PALETTE.length]!,
      })
    }

    // and the children, who go to school
    for (let c = 0; c < children; c++) {
      out.push({
        firstName: KIDS[kid++ % KIDS.length]!,
        lastName,
        age: 6 + ((i * 2 + c * 5) % 11),
        role: 'student',
        household: house.lotId,
        homeIndex,
        occupation: 'Pupil',
        sleepHour: 21,
        wakeHour: 7,
        colors: PALETTE[colour++ % PALETTE.length]!,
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
