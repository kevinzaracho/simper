import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'

export type Locale = 'en' | 'es'

export const LOCALES: Array<{ id: Locale; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
]

export const LOCALE_STORAGE_KEY = 'simper-locale'

/**
 * The player's saved language.
 *
 * Lives here rather than in the store because the two screens that render
 * outside React's provider tree — the boot screen and the crash screen — still
 * have to come up in the right language.
 */
export function storedLocale(): Locale {
  if (typeof localStorage === 'undefined') return 'en'
  return localStorage.getItem(LOCALE_STORAGE_KEY) === 'es' ? 'es' : 'en'
}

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

  // ── the front door ──────────────────────────────────────────────────────
  // The menu a returning player lands on, before any world exists.
  Play: 'Jugar',
  'New game': 'Partida nueva',
  'Your saved lives': 'Tus partidas',
  'Nobody has moved in yet.': 'Todavía no se mudó nadie.',
  Back: 'Volver',

  // ── what a sim looks like ───────────────────────────────────────────────
  Skin: 'Piel',
  Hair: 'Pelo',
  Sex: 'Sexo',
  // `t(option.label)` over `SEX_OPTIONS`, so the source scan cannot see these:
  // `i18n.test.ts` reads them off that table rather than off a copy.
  female: 'mujer',
  male: 'varón',
  // The swatch labels. These are `t(option.label)` over `SKIN_TONES` and
  // `HAIR_COLORS` in `packages/content`, which this package may not import — so
  // nothing here can check them, and the guard that can lives in
  // `apps/game/src/i18n-content.test.ts`, beside the tables themselves. It
  // reads the labels off the tables, so a ninth skin tone fails a test rather
  // than shipping in English.
  //
  // What was here before this comment was a *guess*: thirteen near-synonyms
  // written against an imagined table, of which not one was a shipped swatch
  // id — and the nine words the tables actually use, `Sand` (the default skin)
  // among them, had no Spanish at all. Add a word when you add a swatch, not
  // when you imagine one.
  //
  // Two grammars, on purpose. A skin is `la piel`, so those are colour *nouns*
  // and carry no gender to get wrong; hair is `el pelo`, so those are the
  // masculine forms a person would actually say — `pelo rubio`, never `rubia`.
  Porcelain: 'Porcelana',
  Cream: 'Crema',
  Sand: 'Arena',
  Honey: 'Miel',
  Amber: 'Ámbar',
  Clay: 'Arcilla',
  Umber: 'Tierra',
  Cocoa: 'Cacao',
  Jet: 'Azabache',
  Black: 'Negro',
  Coal: 'Carbón',
  Espresso: 'Chocolate',
  Chestnut: 'Castaño',
  Auburn: 'Cobrizo',
  Caramel: 'Caramelo',
  Ginger: 'Pelirrojo',
  Blonde: 'Rubio',
  Grey: 'Canoso',

  // ── HUD chrome ──────────────────────────────────────────────────────────
  settings: 'ajustes',
  save: 'guardar',
  friends: 'vínculos',
  buy: 'comprar',
  build: 'construir',
  BUILD: 'CONSTRUIR',
  day: 'día',
  Mood: 'Ánimo',
  mood: 'ánimo',
  Relationships: 'Vínculos',
  Memories: 'Recuerdos',
  'Nobody yet. Go say hi!': 'Todavía nadie. ¡Andá a saludar!',
  Friendship: 'Amistad',
  Romance: 'Romance',
  load: 'cargar',
  delete: 'borrar',
  Saves: 'Partidas',
  autosave: 'autoguardado',
  'Slot {n} — empty': 'Ranura {n} — vacía',
  // the action queue's ☕: the bar is full and they are staying with it anyway
  'staying on': 'se queda un rato más',

  // ── debug overlay ───────────────────────────────────────────────────────
  debug: 'debug',
  'tick {n}': 'tick {n}',
  'fps {n}': 'fps {n}',
  'entities {n}': 'entidades {n}',
  'sim 20 ticks/s': 'sim 20 ticks/s',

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
  speed: 'velocidad',
  Theme: 'Tema',
  night: 'noche',
  auto: 'auto',
  cancel: 'cancelar',

  // ── ground / interaction menus ──────────────────────────────────────────
  Spot: 'Lugar',
  '🚶 Go here': '🚶 Ir acá',
  '🚗 Drive: {what}': '🚗 Ir en auto: {what}',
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
  // the bare mode names, for places that print them next to their own label
  full: 'enteras',
  cutaway: 'cortadas',
  down: 'bajas',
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
  'floor {n}': 'piso {n}',
  'lower floor': 'piso de abajo',
  'upper floor': 'piso de arriba',

  // ── buy catalog ─────────────────────────────────────────────────────────
  'Catalog ({n})': 'Catálogo ({n})',
  'search…': 'buscar…',
  all: 'todo',
  quality: 'calidad',
  'click the lot to place · R rotates · Esc cancels':
    'clic en el terreno para colocar · R rota · Esc cancela',
  'Sell for': 'Vender por',
  'Reposition (R to turn)': 'Reubicar (R para girar)',
  'Eat the Meal': 'Comer',
  // catalogue categories
  appliances: 'electrodomésticos',
  comfort: 'confort',
  decor: 'decoración',
  electronics: 'electrónica',
  kitchen: 'cocina',
  lighting: 'iluminación',
  memorial: 'memorial',
  misc: 'varios',
  plumbing: 'sanitarios',
  storage: 'guardado',
  study: 'estudio',
  surfaces: 'superficies',
  vehicles: 'vehículos',
  venue: 'lugares',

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
  // the four art treatments — `t(option.label)` over `ART_STYLES`, so the
  // source scan cannot see these and `i18n.test.ts` reads them off the table
  'Art style': 'Estilo visual',
  Painted: 'Pintado',
  Blocks: 'Bloques',
  Flat: 'Plano',
  Classic: 'Clásico',
  master: 'general',
  sfx: 'efectos',
  ambience: 'ambiente',
  keybinds: 'controles',
  drag: 'arrastrar',
  wheel: 'rueda',
  'drive the camera': 'mover la cámara',
  'pan the ground / draw walls': 'desplazar el suelo / dibujar paredes',
  'zoom camera': 'zoom de cámara',
  'rotate object (buy mode)': 'rotar objeto (modo comprar)',
  'cancel selection': 'cancelar selección',

  // ── crash screen ────────────────────────────────────────────────────────
  'The simulation hiccuped': 'La simulación se trabó',
  'Reload the neighborhood': 'Recargar el barrio',

  // ── saves ───────────────────────────────────────────────────────────────
  Save: 'Guardar',
  Load: 'Cargar',
  Delete: 'Borrar',
  Autosave: 'Autoguardado',
  'Empty slot': 'Ranura vacía',

  // ── emergencies ─────────────────────────────────────────────────────────
  'Fire in town!': '¡Incendio en el pueblo!',
  'Somebody is hurt!': '¡Hay alguien lastimado!',
  'go there': 'ir',
  // What the trough beside the headline is measuring. Without this caption it
  // was a 60 px pill with nothing in it, next to something that is a button.
  response: 'respuesta',
  '{n}%': '{n} %',

  // ── an order that could not be carried out ──────────────────────────────
  // A player's instruction is the one thing that must never vanish quietly:
  // either it waits in the queue where it can be seen, or it says this.
  '{what}: somebody else got there first.': '{what}: alguien se le adelantó.',
  '{what}: there is no way through to it.': '{what}: no hay forma de llegar.',
  '{what}: it is not there any more.': '{what}: ya no está.',
  '{what}: they are not around any more.': '{what}: ya no está por acá.',
  '{what}: they walked off.': '{what}: se fue caminando.',
  '{what}: they are in the middle of something.': '{what}: está ocupado con otra cosa.',
  '{what}: the power is cut.': '{what}: está cortada la luz.',
  '{what}: the subscription is cut off.': '{what}: está cortado el servicio.',
  '{what}: you cannot afford it.': '{what}: no te alcanza la plata.',
  '{what}: too many orders queued already.': '{what}: ya hay demasiadas órdenes en la cola.',
  '{what}: their hands are full.': '{what}: tiene las manos ocupadas.',
  '{what}: they are not carrying it.': '{what}: no lo tiene en la mano.',
  '{what}: it could not be done.': '{what}: no se pudo.',

  // ── orders something else took away ─────────────────────────────────────
  // `clearQueue` is right about the sim and used to be silent to the player:
  // a shift starting emptied three orders at once and said nothing. The clause
  // is translated before it is spliced — a parameter is spliced verbatim.
  'Order cancelled: {why}.': 'Se canceló una orden: {why}.',
  '{n} orders cancelled: {why}.': 'Se cancelaron {n} órdenes: {why}.',
  'your shift started': 'empezó tu turno',
  'you were called out to an emergency': 'te llamaron a una emergencia',
  'your sim got hurt': 'tu sim se lastimó',
  'the visit was over': 'se terminó la visita',
  'something came up': 'surgió otra cosa',
  // The queue chip and the banner for a conversation: a catalogue term and a
  // person's name, kept apart so only the first goes through the dictionary.
  '{what} · {name}': '{what} · {name}',

  // ── duty ────────────────────────────────────────────────────────────────
  'On duty': 'De servicio',
  Score: 'Puntaje',
  'Shift complete': 'Turno terminado',
  'Report to the station': 'Presentarte en la comisaría',
  'Patrol the neighbourhood': 'Patrullar el barrio',
  'Head to the scene': 'Ir a la escena',
  'Arrest the suspect': 'Arrestar al sospechoso',
  'Clock out': 'Fichar salida',
  'arrests:': 'arrestos:',

  // ── game over ───────────────────────────────────────────────────────────
  'forgot that fridges exist': 'se olvidó de que existen las heladeras',
  'stayed out in the cold too long': 'se quedó demasiado tiempo en el frío',
  'melted under the summer sun': 'se derritió bajo el sol del verano',
  '{name} has died': '{name} murió',
  '{cause} on day {day}.': '{cause}, el día {day}.',
  'The Grim Reaper sends his regards — the funeral is tomorrow at 10:00.':
    'La Muerte manda saludos — el velorio es mañana a las 10:00.',
  'Move a new sim into town': 'Mudar un sim nuevo al pueblo',


  // ── el pueblo: lugares y calles ─────────────────────────────────────────
  // Los topónimos no se traducen: se escriben igual en los dos idiomas.
  "San Simón Chapel": "Capilla San Simón",
  "Village Office": "Delegación Municipal",
  "Rural School No. 7": "Escuela Rural Nº 7",
  "First-Aid Post": "Posta Sanitaria",
  "Police Post": "Destacamento Policial",
  "Fuel Station and Garage": "Estación y Taller",
  "The Hungry Simper Canteen": "Comedor El Simper Hambriento",
  "Volunteer Fire Brigade": "Bomberos Voluntarios",
  "General Store": "Almacén de Ramos Generales",
  "Social and Sports Club": "Club Social y Deportivo",
  "La Simpera Dairy": "Tambo La Simpera",
  "Sawmill": "Aserradero",
  "Brickworks": "Ladrillería",
  "North Paddock": "Potrero norte",
  "South Paddock": "Potrero sur",
  "Club Pitch": "Cancha del club",
  "Cemetery": "Cementerio",
  "Plaza San Martín": "Plaza San Martín",
  "Avenida San Martín": "Avenida San Martín",
  "Calle Rivadavia": "Calle Rivadavia",
  "Calle Mitre": "Calle Mitre",
  "Calle Güemes": "Calle Güemes",
  "Ruta Provincial 12": "Ruta Provincial 12",
  "Calle Belgrano": "Calle Belgrano",
  "Calle Sarmiento": "Calle Sarmiento",
  "Calle Alvear": "Calle Alvear",
  'House {n}': 'Casa {n}',

  // ── aviso de repianificación ────────────────────────────────────────────
  'Simperton was rebuilt': 'Simperton se reconstruyó',
  'This save is from before the town was replanned. Your sim came across with everything that is theirs — needs, memories, relationships, job and money. The old buildings did not: every street moved, so there was nowhere honest to put them.':
    'Esta partida es anterior a la replanificación del pueblo. Tu sim se vino con todo lo suyo: necesidades, recuerdos, vínculos, trabajo y plata. Los edificios viejos no: se movieron todas las calles, así que no había dónde ponerlos honestamente.',
  'Have a look around': 'Ir a ver',

  // ── object names ────────────────────────────────────────────────────────
  // Composed by the catalogue pipeline: the adjective trails the noun in
  // Spanish, which is exactly why these are templates and not concatenation.
  'Budget {base}': '{base} (económica)',
  'Deluxe {base}': '{base} de lujo',
  '{base} ({tint})': '{base} ({tint})',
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

  // ── the trades ──────────────────────────────────────────────────────────
  // Village workshop vocabulary, not catalogue-brand names: these are the
  // tools of a trade rather than things anybody chose from a showroom.
  Blackboard: 'Pizarrón',
  'Brick Kiln': 'Horno de ladrillos',
  'Case Board': 'Panel de casos',
  'Cheese Press': 'Prensa de quesos',
  'Clay Press': 'Prensa de arcilla',
  'Drying Rack': 'Secadero de ladrillos',
  'Evidence Locker': 'Armario de pruebas',
  'Examination Couch': 'Camilla de examen',
  'Feed Bin': 'Comedero',
  'Filing Cabinet': 'Archivador',
  'Hose Rack': 'Portamangueras',
  'Kit Locker': 'Ropero de equipo',
  'Kitchen Range': 'Cocina industrial',
  'Laboratory Bench': 'Mesada de laboratorio',
  'Ledger Desk': 'Escritorio de registros',
  'Log Stack': 'Pila de troncos',
  'Lumber Rack': 'Estante de tablas',
  'Medicine Cabinet': 'Botiquín',
  'Milk Churn': 'Tarro lechero',
  'Milking Stall': 'Sala de ordeñe',
  'Notice Board': 'Tablón de anuncios',
  'Pallet Stack': 'Palé de carga',
  'Parts Shelving': 'Estantería de repuestos',
  'Planer Bench': 'Cepilladora',
  'Prep Station': 'Mesa de preparación',
  'Pupil Desk': 'Pupitre',
  'Radio Desk': 'Mesa de radio',
  'Repair Bay': 'Foso de reparación',
  'Ripsaw Bench': 'Banco de sierra',
  'Service Counter': 'Mostrador de atención',
  'Service Pass': 'Mostrador de pase',
  'Shop Shelving': 'Góndola',
  'Shop Till': 'Caja registradora',
  "Teacher's Desk": 'Escritorio del maestro',
  'Tool Board': 'Tablero de herramientas',
  'Wash-Up Sink': 'Fregadero',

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
  // work: what a shift is actually made of
  'Attend Class': 'Ir a clase',
  'Check the Equipment': 'Revisar el equipo',
  'Churn the Butter': 'Batir la manteca',
  'File the Paperwork': 'Archivar los papeles',
  'Fire the Kiln': 'Encender el horno',
  'Mill Timber': 'Aserrar madera',
  'Milk the Herd': 'Ordeñar el rodeo',
  'Plate the Orders': 'Emplatar los pedidos',
  'Prep for Service': 'Preparar el servicio',
  'Press the Bricks': 'Prensar los ladrillos',
  'Repair an Engine': 'Reparar un motor',
  'Restock the Medicine': 'Reponer los remedios',
  'Review the Cases': 'Revisar los casos',
  'Run a Drill': 'Hacer un simulacro',
  'See a Patient': 'Atender un paciente',
  'Serve the Customers': 'Atender a los clientes',
  'Sharpen the Tools': 'Afilar las herramientas',
  'Sort the Lumber': 'Clasificar las tablas',
  'Stack Timber': 'Apilar la madera',
  'Stock the Shelves': 'Reponer la góndola',
  'Teach a Lesson': 'Dar clase',
  // the rest of a working day
  'Attend the Public': 'Atender al público',
  'Cook the Service': 'Cocinar el servicio',
  'Feed the Herd': 'Dar de comer al rodeo',
  'Load the Pallets': 'Cargar los palés',
  'Log the Evidence': 'Registrar las pruebas',
  'Mark the Books': 'Corregir los cuadernos',
  'Plane the Boards': 'Cepillar las tablas',
  'Post the Notices': 'Poner los anuncios',
  'Press the Cheese': 'Prensar el queso',
  'Rack the Bricks': 'Estibar los ladrillos',
  'Run the Samples': 'Procesar las muestras',
  'Sort the Parts': 'Ordenar los repuestos',
  'Update the Register': 'Actualizar el registro',
  'Wash Up the Service': 'Lavar la vajilla',
  'Work the Radio': 'Operar la radio',
  Cactus: 'Cactus',
  Cherry: 'Cereza',
  Ocean: 'Océano',
  Sage: 'Salvia',
  'Sky Blue': 'Celeste',
  Sunset: 'Atardecer',

  // ── town venues ─────────────────────────────────────────────────────────
  // Proper nouns get a Spanish-sounding equivalent rather than a literal
  // gloss: "Simperton Park" is a place in this town, not a description of one.
  'Zimbo-Mart Supermarket': 'Supermercado Zimbo-Mart',
  'Shop for Groceries (Ƶ120)': 'Hacer las compras (Ƶ120)',
  'Do the Shopping (Ƶ120)': 'Hacer las compras (Ƶ120)',
  'Fill the Tank': 'Cargar nafta',
  'Spend the Evening at the Club': 'Pasar la tarde en el club',
  'Go to Class': 'Ir a clase',
  'Get Seen To': 'Hacerse atender',
  'Report Something': 'Hacer una denuncia',
  'Pay the Bills': 'Pagar las cuentas',
  'Visit the Brigade': 'Pasar por el cuartel',
  'Buy Milk (Ƶ20)': 'Comprar leche (Ƶ20)',
  'Watch the Saw': 'Mirar el aserradero',
  'Watch the Kiln': 'Mirar el horno',
  'The Hungry Simper Diner': 'Parrilla El Simper Hambriento',
  'Eat Out (Ƶ40)': 'Comer afuera (Ƶ40)',
  'Pump & Go Gas Station': 'Estación de servicio Pump & Go',
  'Refuel the Car': 'Cargar nafta',
  'First Chapel of Simperton': 'Primera Capilla de Simperton',
  'Attend Service': 'Ir a misa',
  'Simperton Park': 'Parque de Simperton',
  'Take a Stroll': 'Dar una vuelta',
  // ── socials ─────────────────────────────────────────────────────────────
  Argue: 'Discutir',
  'Arrest!': '¡Arrestar!',
  Compliment: 'Halagar',
  'Deep Talk': 'Charla profunda',
  Flirt: 'Coquetear',
  'Tell a Joke': 'Contar un chiste',

  // ── traits ──────────────────────────────────────────────────────────────
  // One taste and one temper each, keyed on the ids in `balance.autonomy.
  // traits`. Runtime values, so the source scan cannot see them — they have
  // their own case in `i18n.test.ts`.
  bookish: 'lector',
  'couch-potato': 'de sillón',
  playful: 'juguetón',
  houseproud: 'prolijo',
  gregarious: 'gregario',
  sociable: 'sociable',
  private: 'reservado',
  homebody: 'casero',
  restless: 'inquieto',
  'their kind of thing': 'lo suyo',
  'not their thing': 'no es lo suyo',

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
  Hurt: 'Lastimado',
  'Patched Up': 'Curado',
  'Answered the Call': 'Acudió al llamado',
  'News Brain-rot': 'Cerebro frito por las noticias',
  Overheating: 'Recalentado',
  'Promoted!': '¡Ascendido!',
  'Repossessed!': '¡Le embargaron!',
  'Squeaky Clean': 'Impecable',
  Starving: 'Muerto de hambre',
  Stinky: 'Con olor',
  Sweltering: 'Achicharrado',
  'Well Rested': 'Descansado',

  // ── memories ────────────────────────────────────────────────────────────
  // Written in the second person: the panel only ever shows the player their
  // own memories, and "Conociste a X" reads far better than a bare infinitive.
  'Met {name}': 'Conociste a {name}',
  'Became good friends with {name}': 'Te hiciste muy amigo de {name}',
  'Argued with {name}': 'Te peleaste con {name}',
  'Shared a spark with {name}': 'Saltó una chispa con {name}',
  'Arrested {name}': 'Arrestaste a {name}',
  'Lost {name}': 'Perdiste a {name}',
  'Got a job: {title}': 'Conseguiste trabajo: {title}',
  'Promoted: {title}': 'Te ascendieron: {title}',
  'Missed a shift': 'Faltaste a un turno',
  'Was patched up after an accident': 'Te curaron después de un accidente',
  // ── the week ────────────────────────────────────────────────────────────
  week: 'semana',
  'Your week': 'Tu semana',
  'any hour': 'a cualquier hora',
  Asleep: 'Durmiendo',
  'Nothing claims your time. Find a job to change that.':
    'Nada te ocupa el tiempo. Conseguí trabajo y eso cambia.',
  '{hours} h of {day} are yours.': 'Te quedan {hours} h libres el {day}.',
  'Volunteer firefighter': 'Bombero voluntario',
  'Volunteer first responder': 'Socorrista voluntario',
  'A call takes you off whatever you were doing, work included.':
    'Un llamado te saca de lo que estés haciendo, del trabajo también.',
  'Join the volunteer brigade': 'Anotarte en la brigada',
  'No room to study today: {free} h free, and a sitting takes {need} h.':
    'Hoy no entra estudiar: {free} h libres, y una sentada lleva {need} h.',
  'Tight today: {free} h free after the shift.':
    'Hoy viene justo: {free} h libres después del turno.',
  'Your shift runs to {end}:00 and you sleep at {sleep}:00.':
    'Tu turno termina {end}:00 y te acostás {sleep}:00.',
  'The bell can pull you off a shift. You go back after.':
    'La campana te puede sacar del turno. Después volvés.',
  'Study for Work': 'Estudiar para el trabajo',
  Mon: 'lun',
  Tue: 'mar',
  Wed: 'mié',
  Thu: 'jue',
  Fri: 'vie',
  Sat: 'sáb',
  Sun: 'dom',
  // ── the village trades ──────────────────────────────────────────────────
  Dairy: 'Tambo',
  Farm: 'Campo',
  Shopkeeping: 'Almacén',
  Garage: 'Taller',
  'Farm Boy': 'Muchacho de campo',
  Farmhand: 'Peón de campo',
  Stockman: 'Puestero',
  'Farm Manager': 'Encargado de campo',
  Milker: 'Ordeñador',
  Dairyman: 'Tambero',
  Cheesemaker: 'Quesero',
  'Dairy Master': 'Maestro tambero',
  'Yard Hand': 'Peón de patio',
  Sawyer: 'Aserrador',
  'Head Sawyer': 'Aserrador jefe',
  'Mill Foreman': 'Capataz del aserradero',
  'Clay Hand': 'Peón de barro',
  Brickmaker: 'Ladrillero',
  'Kiln Master': 'Maestro hornero',
  'Works Foreman': 'Capataz de la ladrillería',
  'Counter Hand': 'Ayudante de mostrador',
  Shopkeeper: 'Almacenero',
  Storekeeper: 'Encargado del almacén',
  Merchant: 'Comerciante',
  'Grease Monkey': 'Aprendiz de taller',
  Mechanic: 'Mecánico',
  'Master Mechanic': 'Mecánico maestro',
  'Garage Owner': 'Dueño del taller',
  'Turned out for a fire': 'Saliste a apagar un incendio',
  'Turned out to help someone hurt': 'Saliste a asistir a un herido',
  'Finished a shift (1 arrest)': 'Terminaste el turno (1 arresto)',
  'Finished a shift ({n} arrests)': 'Terminaste el turno ({n} arrestos)',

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

/** Values spliced into a translated string's `{placeholders}`. */
export type TranslationParams = Record<string, string | number>

/**
 * Translate a source string, falling back to the English source itself.
 *
 * Placeholders are named (`{n}`, `{name}`) rather than positional so a
 * translation is free to reorder them — Spanish routinely does.
 */
export function translate(locale: Locale, source: string, params?: TranslationParams): string {
  const text = DICTIONARIES[locale][source] ?? source
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in params ? String(params[key]) : whole,
  )
}

/**
 * Whether `source` has a real entry for `locale`, as opposed to falling back
 * to English. `en` is trivially complete — the source strings *are* English.
 *
 * Exists for the coverage tests: "everything is translated" is a property the
 * suite can check, and the only way it stays true as strings are added.
 */
export function isTranslated(locale: Locale, source: string): boolean {
  return locale === 'en' || source in DICTIONARIES[locale]
}

export type Translator = (source: string, params?: TranslationParams) => string

/**
 * The pattern that joins an action to the sim it is about.
 *
 * Exported so the i18n coverage test can read it off here rather than off a
 * copy: it is chosen at runtime — only a social order has a name — so there is
 * no literal in the markup for the source scanner to find.
 */
export const ACTION_WITH_NAME = '{what} · {name}'

/**
 * An action's name for the screen: the catalogue term translated, the sim's
 * name spliced in as it is.
 *
 * `labelFor` used to hand back `` `${label} (${name})` `` already joined, and
 * that string cannot be in any dictionary — half of it is a proper noun dealt
 * at spawn — so every conversation in a Spanish game printed *"Tell a Joke
 * (Ramón Álvarez)"*, in the queue chip and in the refusal banner alike.
 *
 * The trap this exists to avoid is one this project has already paid for with
 * the weekday names in the agenda: **`translate()` splices parameters, it never
 * translates them.** Handing the whole composed string in as `{what}` would
 * have moved the same bug one level in and looked like a fix.
 */
export function actionText(t: Translator, label: string, name?: string): string {
  return name === undefined ? t(label) : t(ACTION_WITH_NAME, { what: t(label), name })
}

/** A catalogue name, either whole or as the parts it was composed from. */
export interface ComposedName {
  name: string
  nameTemplate?: string
  nameParams?: Record<string, string>
}

/**
 * Translate a catalogue name.
 *
 * A whole-name entry always wins, so any composition that reads badly in a
 * language can be overridden by spelling it out in the dictionary. Otherwise
 * the template and each of its parts are translated separately — they are all
 * catalogue terms, so translating the parts is always right here.
 */
export function translateName(locale: Locale, def: ComposedName): string {
  if (isTranslated(locale, def.name) || !def.nameTemplate) return translate(locale, def.name)
  const params = def.nameParams
    ? Object.fromEntries(
        Object.entries(def.nameParams).map(([key, value]) => [key, translate(locale, value)]),
      )
    : undefined
  return translate(locale, def.nameTemplate, params)
}

const I18nContext = createContext<Locale>('en')

/**
 * Locale for the presentational layer.
 *
 * A context, not the game store: `packages/ui` stays free of sim state, and
 * this carries no simulation data — only which language to render in.
 */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={locale}>{children}</I18nContext.Provider>
}

export function useLocale(): Locale {
  return useContext(I18nContext)
}

export function useT(): Translator {
  const locale = useLocale()
  return useMemo<Translator>(
    () => (source: string, params?: TranslationParams) => translate(locale, source, params),
    [locale],
  )
}

/** `useT` for catalogue names composed from a template and its parts. */
export function useName(): (def: ComposedName) => string {
  const locale = useLocale()
  return useMemo(() => (def: ComposedName) => translateName(locale, def), [locale])
}
