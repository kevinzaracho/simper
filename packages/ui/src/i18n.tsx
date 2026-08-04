import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'

export type Locale = 'en' | 'es'

export const LOCALES: Array<{ id: Locale; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
]

/**
 * Translations keyed by the English source string, gettext-style.
 *
 * Keying on the source rather than on invented ids means content data
 * (`packages/content`) needs no parallel translation fields, and anything not
 * yet translated renders as readable English instead of a raw key like
 * `object.fridge.name`. Spanish here is rioplatense: second person `vos`,
 * and no Iberian `vosotros`.
 */
const ES: Record<string, string> = {
  // ── shell / creation ────────────────────────────────────────────────────
  'Who is moving into the little house?': '¿Quién se muda a la casita?',
  'First name': 'Nombre',
  'Last name': 'Apellido',
  'Start Living': 'Empezar a vivir',
  'or continue a life': 'o seguí una vida',
  'building the neighborhood…': 'construyendo el barrio…',
  'New Sim': 'Nuevo sim',

  // ── HUD chrome ──────────────────────────────────────────────────────────
  settings: 'ajustes',
  save: 'guardar',
  friends: 'vínculos',
  buy: 'comprar',
  build: 'construir',
  day: 'día',
  Mood: 'Ánimo',
  mood: 'ánimo',
  Relationships: 'Vínculos',
  Memories: 'Recuerdos',
  'Nobody yet. Go say hi!': 'Todavía nadie. ¡Andá a saludar!',
  Friendship: 'Amistad',
  Romance: 'Romance',

  // ── camera ──────────────────────────────────────────────────────────────
  'Zoom in': 'Acercar',
  'Zoom out': 'Alejar',
  'Camera zoom': 'Zoom de cámara',
  'Centre on your sim': 'Centrar en tu sim',
  'Follow your sim': 'Seguir a tu sim',
  'Lock camera to your sim': 'Fijar la cámara a tu sim',
  'Camera is following your sim': 'La cámara está siguiendo a tu sim',
  persp: 'persp',
  ortho: 'orto',
  cam: 'cám',

  // ── ground / interaction menus ──────────────────────────────────────────
  Spot: 'Lugar',
  '🚶 Go here': '🚶 Ir acá',
  '🎥 Look here': '🎥 Mirar acá',
  '🏠 Invite in': '🏠 Invitar a pasar',
  '🚪 Ask to leave': '🚪 Pedirle que se vaya',
  '🙅 Off my lawn': '🙅 Fuera de mi jardín',
  Sell: 'Vender',
  Cancel: 'Cancelar',

  // ── needs ───────────────────────────────────────────────────────────────
  Hunger: 'Hambre',
  Energy: 'Energía',
  Hygiene: 'Higiene',
  Bladder: 'Vejiga',
  Fun: 'Diversión',
  Social: 'Social',

  // ── time / weather ──────────────────────────────────────────────────────
  spring: 'primavera',
  summer: 'verano',
  autumn: 'otoño',
  winter: 'invierno',
  clear: 'despejado',
  rain: 'lluvia',
  snow: 'nieve',
  fog: 'niebla',
  heatwave: 'ola de calor',

  // ── build bar ───────────────────────────────────────────────────────────
  '▭ Wall': '▭ Pared',
  '▦ Floor': '▦ Piso',
  '🚪 Door': '🚪 Puerta',
  '⊞ Window': '⊞ Ventana',
  '𓊍 Stairs': '𓊍 Escalera',
  '✕ Delete': '✕ Borrar',
  'walls: full': 'paredes: enteras',
  'walls: cutaway': 'paredes: cortadas',
  'walls: down': 'paredes: bajas',
  'roof: gable': 'techo: a dos aguas',
  'roof: flat': 'techo: plano',
  'roof: none': 'techo: sin techo',
  plaster: 'revoque',
  sage: 'salvia',
  white: 'blanco',
  coral: 'coral',
  wood: 'madera',
  tile: 'cerámica',
  carpet: 'alfombra',
  concrete: 'cemento',

  // ── settings ────────────────────────────────────────────────────────────
  Settings: 'Ajustes',
  Graphics: 'Gráficos',
  Language: 'Idioma',
  Camera: 'Cámara',
  Walls: 'Paredes',
  Volume: 'Volumen',
  low: 'bajo',
  medium: 'medio',
  high: 'alto',
  master: 'general',
  sfx: 'efectos',
  ambience: 'ambiente',

  // ── saves ───────────────────────────────────────────────────────────────
  Save: 'Guardar',
  Load: 'Cargar',
  Delete: 'Borrar',
  Autosave: 'Autoguardado',
  'Empty slot': 'Ranura vacía',

  // ── duty ────────────────────────────────────────────────────────────────
  'On duty': 'De servicio',
  Score: 'Puntaje',
  'Shift complete': 'Turno terminado',
  'Report to the station': 'Presentarte en la comisaría',
  'Patrol the neighbourhood': 'Patrullar el barrio',
  'Head to the scene': 'Ir a la escena',
  'Arrest the suspect': 'Arrestar al sospechoso',
  'Clock out': 'Fichar salida',

  // ── game over ───────────────────────────────────────────────────────────
  'forgot that fridges exist': 'se olvidó de que existen las heladeras',
  'stayed out in the cold too long': 'se quedó demasiado tiempo en el frío',
  'melted under the summer sun': 'se derritió bajo el sol del verano',

  // ── object names ────────────────────────────────────────────────────────
  'Boomvox Stereo': 'Equipo Boomvox',
  'Bubbles Aquarium': 'Acuario Burbujas',
  'Canvas No. 5': 'Cuadro N.º 5',
  'Chatterbox Wall Phone': 'Teléfono de pared Chatterbox',
  'Chillbox AC Unit': 'Aire acondicionado Chillbox',
  'Cloudnine Double Bed': 'Cama doble Nube Nueve',
  'Cloudpuff Sofa': 'Sillón Nubecita',
  'Cozyloop Rug': 'Alfombra Cozyloop',
  'Curbside Mailbox': 'Buzón de la vereda',
  'Dreamer Single Bed': 'Cama de una plaza Soñador',
  'Drizzle Shower': 'Ducha Llovizna',
  'Eternal Rest Headstone': 'Lápida Descanso Eterno',
  'Fernando the Fern': 'Fernando el helecho',
  'Flamewell Stove': 'Cocina Flamewell',
  'Foldsworth Dresser': 'Cómoda Foldsworth',
  'Frostbite Fridge': 'Heladera Frostbite',
  'Funbox Console': 'Consola Funbox',
  'Gatherround Table': 'Mesa Gatherround',
  'Glowpole Lamp': 'Lámpara de pie Glowpole',
  'Lookinglass Mirror': 'Espejo Lookinglass',
  'Lowline Coffee Table': 'Mesa ratona Lowline',
  'Porcelain Throne': 'Trono de porcelana',
  'Prepwell Counter': 'Mesada Prepwell',
  'PrismVision TV': 'Tele PrismVision',
  'Scribbler Desk': 'Escritorio Scribbler',
  'Sitwell Chair': 'Silla Sitwell',
  'Snugg Armchair': 'Sillón individual Snugg',
  'Soaker Tub': 'Bañera Soaker',
  'Softbeam Sconce': 'Aplique Softbeam',
  'Splashly Sink': 'Pileta Splashly',
  'Tallboy Wardrobe': 'Placard Tallboy',
  'Thinkbox PC': 'Computadora Thinkbox',
  'Tidy Bin': 'Tacho Tidy',
  'Toastmaster Space Heater': 'Estufa Toastmaster',
  'Wordsworth Bookcase': 'Biblioteca Wordsworth',
  'Zapmaster Microwave': 'Microondas Zapmaster',
  'Zoomer Hatchback': 'Zoomer tres puertas',

  // ── interactions ────────────────────────────────────────────────────────
  'Binge Streamflix': 'Maratón de Streamflix',
  'Bubble Bath': 'Baño de espuma',
  'Bundle Up (Winterwear)': 'Abrigarse (ropa de invierno)',
  Chat: 'Charlar',
  'Cook a Meal': 'Cocinar una comida',
  'Doomscroll All Night': 'Doomscrollear toda la noche',
  'Dress Light (Summerwear)': 'Ponerse fresco (ropa de verano)',
  'Find a Job': 'Buscar trabajo',
  'Grab a Snack': 'Picar algo',
  'Heat a Snack': 'Calentar algo',
  'Listen to Music': 'Escuchar música',
  'Midnight Feast': 'Asalto a la heladera',
  'Pay Bills': 'Pagar las cuentas',
  'Pay Respects': 'Presentar respetos',
  'Play Console': 'Jugar a la consola',
  'Play Games': 'Jugar jueguitos',
  'Read a Book': 'Leer un libro',
  'Sit & Relax': 'Sentarse a relajar',
  Sit: 'Sentarse',
  Sleep: 'Dormir',
  'Take a Shower': 'Bañarse',
  'Tidy Up': 'Ordenar',
  'Use Toilet': 'Usar el baño',
  'Wash Hands': 'Lavarse las manos',
  'Watch TV': 'Mirar la tele',
  'Watch the Fish': 'Mirar los peces',
  'Watch the News': 'Mirar el noticiero',
  'Wear Everyday Clothes': 'Ponerse ropa de diario',
  'Go here': 'Ir acá',
  Cactus: 'Cactus',
  Cherry: 'Cereza',
  Ocean: 'Océano',
  Sage: 'Salvia',
  'Sky Blue': 'Celeste',
  Sunset: 'Atardecer',

  // ── socials ─────────────────────────────────────────────────────────────
  Argue: 'Discutir',
  'Arrest!': '¡Arrestar!',
  Compliment: 'Halagar',
  'Deep Talk': 'Charla profunda',
  Flirt: 'Coquetear',
  'Tell a Joke': 'Contar un chiste',

  // ── moodlets ────────────────────────────────────────────────────────────
  Bored: 'Aburrido',
  'Bossed Around': 'Mandoneado',
  Bursting: 'Que explota',
  Chilly: 'Con frío',
  Comfy: 'Cómodo',
  Exhausted: 'Agotado',
  'Food Coma': 'Modorra',
  Freezing: 'Congelándose',
  'Full Belly': 'Panza llena',
  Lonely: 'Solo',
  'Missed Work': 'Faltó al trabajo',
  Mourning: 'De duelo',
  'News Brain-rot': 'Cerebro frito por las noticias',
  Overheating: 'Recalentado',
  'Promoted!': '¡Ascendido!',
  'Repossessed!': '¡Le embargaron!',
  'Squeaky Clean': 'Impecable',
  Starving: 'Muerto de hambre',
  Stinky: 'Con olor',
  Sweltering: 'Achicharrado',
  'Well Rested': 'Descansado',

  // ── careers ─────────────────────────────────────────────────────────────
  Business: 'Empresarial',
  Culinary: 'Gastronomía',
  'Law Enforcement': 'Fuerzas de seguridad',
  Cadet: 'Cadete',
  Chief: 'Comisario',
  Detective: 'Detective',
  'Dish Scrubber': 'Bachero',
  'Head Chef': 'Chef ejecutivo',
  'Line Cook': 'Cocinero de línea',
  'Mailroom Clerk': 'Cadete de correspondencia',
  'Middle Manager': 'Jefe de área',
  'Office Drone': 'Oficinista',
  'Patrol Officer': 'Oficial de patrulla',
  'Sous Chef': 'Sous chef',
  'Vice President': 'Vicepresidente',
  Medicine: 'Medicina',
  'Fire Service': 'Bomberos',
  Education: 'Educación',
  Orderly: 'Camillero',
  Nurse: 'Enfermero',
  Resident: 'Residente',
  Surgeon: 'Cirujano',
  Probationer: 'Aspirante',
  Firefighter: 'Bombero',
  Lieutenant: 'Teniente',
  'Fire Chief': 'Jefe de bomberos',
  'Teaching Assistant': 'Auxiliar docente',
  Teacher: 'Maestro',
  'Head of Year': 'Jefe de ciclo',
  Headteacher: 'Director',
}

const DICTIONARIES: Record<Locale, Record<string, string>> = { en: {}, es: ES }

/** Translate a source string, falling back to the English source itself. */
export function translate(locale: Locale, source: string): string {
  return DICTIONARIES[locale][source] ?? source
}

export type Translator = (source: string) => string

const I18nContext = createContext<Translator>((s) => s)

/**
 * Locale for the presentational layer.
 *
 * A context, not the game store: `packages/ui` stays free of sim state, and
 * this carries no simulation data — only which language to render in.
 */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = useMemo<Translator>(() => (source: string) => translate(locale, source), [locale])
  return <I18nContext.Provider value={t}>{children}</I18nContext.Provider>
}

export function useT(): Translator {
  return useContext(I18nContext)
}
