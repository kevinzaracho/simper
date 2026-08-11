import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type React from 'react'
import { ActionQueueBar } from './ActionQueueBar'
import { AlertBanner } from './AlertBanner'
import { CreationScreen } from './CreationScreen'
import { I18nProvider } from './i18n'
import { InteractionMenu } from './InteractionMenu'
import { MainMenu } from './MainMenu'
import { NeedsPanel } from './NeedsPanel'
import { SchedulePanel } from './SchedulePanel'
import { SettingsPanel } from './SettingsPanel'
import { TimeControls } from './TimeControls'

describe('NeedsPanel', () => {
  it('renders needs, mood and moodlets', () => {
    const html = renderToStaticMarkup(
      <NeedsPanel
        needs={[
          { id: 'hunger', label: 'Hunger', value: 72 },
          { id: 'energy', label: 'Energy', value: 18 },
        ]}
        mood={64}
        moodlets={[{ id: 'comfy', label: 'Comfy', weight: 5 }]}
        traits={['couch-potato', 'restless']}
      />,
    )
    expect(html).toContain('Hunger')
    expect(html).toContain('data-testid="need-energy"')
    expect(html).toContain('>64<')
    expect(html).toContain('Comfy')
    expect(html).toContain('data-testid="trait-couch-potato"')
  })

  it('says nothing about traits when a save predates them', () => {
    const html = renderToStaticMarkup(
      <NeedsPanel needs={[]} mood={50} moodlets={[]} traits={[]} />,
    )
    expect(html).not.toContain('data-testid="traits"')
  })
})

describe('ActionQueueBar', () => {
  it('renders chips with phases and hides when empty', () => {
    const html = renderToStaticMarkup(
      <ActionQueueBar
        actions={[
          { id: 1, label: 'Sleep', phase: 'performing' },
          { id: 2, label: 'Watch TV', phase: 'queued' },
        ]}
        onCancel={() => {}}
      />,
    )
    expect(html).toContain('Sleep')
    expect(html).toContain('data-phase="queued"')
    expect(renderToStaticMarkup(<ActionQueueBar actions={[]} onCancel={() => {}} />)).toBe('')
  })

  /**
   * The pair: the posture and the pastime, side by side. A sim watching
   * television used to show one chip reading *Sentarse*, which is the true
   * half of a two-part answer and the useless half.
   */
  it('shows a posture and its companion, and tells a linger apart', () => {
    const html = renderToStaticMarkup(
      <ActionQueueBar
        actions={[
          { id: 1, label: 'Sit', phase: 'performing' },
          { id: 2, label: 'Watch TV', phase: 'performing', lingering: true },
        ]}
        onCancel={() => {}}
      />,
    )
    expect(html).toContain('Sit')
    expect(html).toContain('Watch TV')
    expect(html).toContain('data-linger=""')
    // the icon is the tell: ▶ is still topping the bar up, ☕ is staying on
    expect(html).toContain('▶')
    expect(html).toContain('☕')
  })

  /**
   * A conversation, in Spanish, whole.
   *
   * `labelFor` used to hand the bar `Tell a Joke (Ramón Álvarez)` as one
   * string. No dictionary can hold that — half of it is a name dealt at spawn
   * — so every conversation in the game printed in English. The two halves
   * arrive apart now and only the first goes through the dictionary.
   */
  it('translates a social order and leaves the name alone', () => {
    const html = renderToStaticMarkup(
      <I18nProvider locale="es">
        <ActionQueueBar
          actions={[{ id: 1, label: 'Tell a Joke', name: 'Ramón Álvarez', phase: 'moving' }]}
          onCancel={() => {}}
        />
      </I18nProvider>,
    )
    expect(html).toContain('Contar un chiste')
    expect(html).toContain('Ramón Álvarez')
    expect(html, 'the English label survived into a Spanish game').not.toContain('Tell a Joke')
  })
})

describe('AlertBanner', () => {
  const es = (node: React.ReactElement) =>
    renderToStaticMarkup(<I18nProvider locale="es">{node}</I18nProvider>)

  it('says how many orders went and what took them, in Spanish', () => {
    const html = es(
      <AlertBanner
        alerts={[]}
        onFocus={() => {}}
        cancellation={{ id: 1, count: 3, reason: 'shift' }}
      />,
    )
    expect(html).toContain('data-testid="orders-cancelled"')
    expect(html).toContain('Se cancelaron 3 órdenes: empezó tu turno.')
  })

  it('agrees its verb with a single order', () => {
    const html = es(
      <AlertBanner
        alerts={[]}
        onFocus={() => {}}
        cancellation={{ id: 2, count: 1, reason: 'injury' }}
      />,
    )
    expect(html).toContain('Se canceló una orden: tu sim se lastimó.')
  })

  it('still says something when nobody has written words for the reason', () => {
    const html = es(
      <AlertBanner
        alerts={[]}
        onFocus={() => {}}
        cancellation={{ id: 3, count: 2, reason: 'a reason from the future' }}
      />,
    )
    expect(html).toContain('surgió otra cosa')
  })

  it('translates a refused conversation without translating the name', () => {
    const html = es(
      <AlertBanner
        alerts={[]}
        onFocus={() => {}}
        refusal={{ id: 4, what: 'Tell a Joke', name: 'Ramón Álvarez', reason: 'target-moved' }}
      />,
    )
    expect(html).toContain('Contar un chiste · Ramón Álvarez: se fue caminando.')
  })
})

describe('CreationScreen', () => {
  it('starts with a disabled button and no default name', () => {
    const html = renderToStaticMarkup(<CreationScreen onCreate={() => {}} />)
    expect(html).toContain('disabled')
    expect(html).toContain('value=""')
  })

  /**
   * A first-ever boot has no saved life to go back to, and this game has
   * already shipped a screenful of controls drawn at full strength and dead.
   */
  it('offers a way back only when there is somewhere to go back to', () => {
    const alone = renderToStaticMarkup(<CreationScreen onCreate={() => {}} />)
    expect(alone).not.toContain('creation-back')
    const returning = renderToStaticMarkup(
      <CreationScreen onCreate={() => {}} onBack={() => {}} />,
    )
    expect(returning).toContain('data-testid="creation-back"')
  })

  it('draws the appearance picker only when the tables arrive with it', () => {
    const bare = renderToStaticMarkup(<CreationScreen onCreate={() => {}} />)
    expect(bare).not.toContain('appearance-picker')

    const html = renderToStaticMarkup(
      <CreationScreen
        onCreate={() => {}}
        appearance={{
          skins: [{ id: 'tone-1', label: 'Fair', hex: '#e9c3a8' }],
          hairs: [{ id: 'hair-black', label: 'Black', hex: '#2b2118' }],
          value: { skin: 'tone-1', hair: 'hair-black', sex: 'f' },
          onChange: () => {},
        }}
      />,
    )
    expect(html).toContain('data-testid="skin-tone-1"')
    expect(html).toContain('data-testid="hair-hair-black"')
    expect(html).toContain('data-testid="sex-f"')
    // the pigment is content's, and it reaches the chip as a chip
    expect(html).toContain('#e9c3a8')
  })

  /**
   * The portrait frame is drawn whenever the slot is *given*, `null` included:
   * the composition root mounts the canvas a frame after the door paints, and
   * a card that jumps sideways on frame two is worse than an empty frame.
   */
  it('keeps room for the sim even before there is a sim to draw', () => {
    expect(renderToStaticMarkup(<CreationScreen onCreate={() => {}} />)).not.toContain(
      'sim-preview',
    )
    expect(
      renderToStaticMarkup(<CreationScreen onCreate={() => {}} preview={null} />),
    ).toContain('data-testid="sim-preview"')
  })
})

describe('MainMenu', () => {
  const slots = [
    { slotId: 'slot-1', label: 'Slot 1', day: 3, timeLabel: '08:05', funds: 1200, simName: 'Salva Vidas' },
    { slotId: 'autosave', label: 'autosave', day: 1, timeLabel: '19:40', funds: 940, simName: null },
  ]
  const noop = () => {}
  const menu = (props: Partial<React.ComponentProps<typeof MainMenu>> = {}) =>
    renderToStaticMarkup(
      <MainMenu
        slots={slots}
        selectedSlot={null}
        onSelectSlot={noop}
        onPlay={noop}
        onNewGame={noop}
        onSettings={noop}
        {...props}
      />,
    )

  it('lists every saved life under the id the suite already drives', () => {
    const html = menu()
    expect(html).toContain('data-testid="load-slot-slot-1"')
    expect(html).toContain('Salva Vidas')
    expect(html).toContain('data-testid="load-slot-autosave"')
    // a slot with no sim in it falls back to its own label, translated
    expect(html).toContain('data-testid="menu-play"')
    expect(html).toContain('data-testid="menu-new-game"')
    expect(html).toContain('data-testid="menu-settings"')
  })

  /**
   * `onPlay` carries no argument, so the selection is the only thing that says
   * which life it starts. A fallback to the first row here would be a second
   * answer to a question the store is already answering — and the two would
   * disagree the first time somebody deleted a slot. It stays disabled instead.
   */
  it('will not play a life nobody has chosen', () => {
    expect(menu()).toContain('disabled')
    const armed = menu({ selectedSlot: 'slot-1' })
    expect(armed).not.toContain('disabled')
    expect(armed).toContain('aria-pressed="true"')
  })

  it('says so when there is nothing to continue, in Spanish', () => {
    const html = renderToStaticMarkup(
      <I18nProvider locale="es">
        <MainMenu
          slots={[]}
          selectedSlot={null}
          onSelectSlot={noop}
          onPlay={noop}
          onNewGame={noop}
          onSettings={noop}
        />
      </I18nProvider>,
    )
    expect(html).toContain('Todavía no se mudó nadie.')
    expect(html).toContain('Partida nueva')
    expect(html).not.toContain('load-slot-')
  })

  it('grows a delete only when somebody can handle one', () => {
    expect(menu()).not.toContain('menu-delete-')
    expect(menu({ onDeleteSlot: noop })).toContain('data-testid="menu-delete-slot-1"')
  })

  it('offers the language switch here too, because a returning player never sees creation', () => {
    expect(menu()).not.toContain('menu-locale-')
    expect(menu({ locale: 'es', onLocale: noop })).toContain('data-testid="menu-locale-es"')
  })
})

describe('SettingsPanel', () => {
  const base = {
    open: true as const,
    graphics: 'medium' as const,
    artStyle: 'base' as const,
    onArtStyle: () => {},
    uiTheme: 'night' as const,
    onUiTheme: () => {},
    volumes: { master: 0.8, sfx: 0.8, ambience: 0.5 },
    locale: 'en' as const,
    onLocale: () => {},
    onGraphics: () => {},
    onVolume: () => {},
  }

  /**
   * The same panel is the front door's Configuración, where there is no camera
   * to flip and no walls to cut down.
   */
  it('drops the camera and wall rows when there is no world to point them at', () => {
    const inGame = renderToStaticMarkup(
      <SettingsPanel
        {...base}
        cameraMode="perspective"
        cutaway="cutaway"
        onCameraToggle={() => {}}
        onCycleCutaway={() => {}}
      />,
    )
    expect(inGame).toContain('data-testid="settings-camera"')
    expect(inGame).toContain('data-testid="settings-cutaway"')

    const frontDoor = renderToStaticMarkup(<SettingsPanel {...base} />)
    expect(frontDoor).not.toContain('settings-camera')
    expect(frontDoor).not.toContain('settings-cutaway')
    // and the rest of the panel is still there
    expect(frontDoor).toContain('data-testid="graphics-medium"')
  })
})

describe('TimeControls', () => {
  /**
   * The bar had a day number and a season and never said which day of the
   * week it was — the field simply did not exist, while the store had held
   * `today` since the schedule panel shipped.
   */
  it('says the weekday, in the reader’s language, beside the day number', () => {
    const html = renderToStaticMarkup(
      <I18nProvider locale="es">
        <TimeControls
          speed={1}
          onSpeedChange={() => {}}
          timeLabel="08:05"
          day={1}
          weekday="Mon"
          season="spring"
        />
      </I18nProvider>,
    )
    expect(html).toContain('data-testid="clock-weekday"')
    expect(html).toContain('lun')
    expect(html).not.toContain('Mon')
    // the day number keeps its own element: m11-saves asserts on it
    expect(html).toContain('data-testid="clock-day"')
  })

  it('omits the weekday element when no weekday is supplied', () => {
    const html = renderToStaticMarkup(
      <TimeControls
        speed={0}
        onSpeedChange={() => {}}
        timeLabel="08:05"
        day={1}
        season="spring"
      />,
    )
    expect(html).not.toContain('clock-weekday')
  })
})

describe('SchedulePanel', () => {
  /**
   * `dayNames` arrives as English source keys and the panel translates them.
   * It used to index them straight into the DOM, so the Spanish build read
   * "Te quedan 7 h libres el Mon."
   */
  it('translates the weekday keys it is handed', () => {
    const html = renderToStaticMarkup(
      <I18nProvider locale="es">
        <SchedulePanel
          open
          dayNames={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
          today={0}
          commitments={[{ kind: 'work', label: 'Sawyer', days: [0, 1], startHour: 8, endHour: 17 }]}
          conflicts={[]}
          freeHoursToday={7}
          brigadeRole={null}
        />
      </I18nProvider>,
    )
    expect(html).toContain('lun')
    expect(html).toContain('mar')
    expect(html).not.toContain('Mon')
    expect(html).not.toContain('Tue')
  })
})

describe('InteractionMenu', () => {
  it('lists options under the object title', () => {
    const html = renderToStaticMarkup(
      <InteractionMenu
        title="Frostbite Fridge"
        options={[{ id: 'grab-snack', label: 'Grab a Snack' }]}
        x={100}
        y={100}
        onPick={() => {}}
        onClose={() => {}}
      />,
    )
    expect(html).toContain('Frostbite Fridge')
    expect(html).toContain('data-testid="interaction-grab-snack"')
  })

  it('marks what this sim is and is not into, and stays quiet otherwise', () => {
    const html = renderToStaticMarkup(
      <InteractionMenu
        title="Chatterbox TV"
        options={[
          { id: 'watch-tv', label: 'Watch TV', taste: 'like' },
          { id: 'read-book', label: 'Read', taste: 'dislike' },
          { id: 'tidy-up', label: 'Tidy up' },
        ]}
        x={100}
        y={100}
        onPick={() => {}}
        onClose={() => {}}
      />,
    )
    expect(html).toContain('data-taste="like"')
    expect(html).toContain('data-testid="taste-read-book"')
    // most of the catalogue is nobody's taste either way, and a marker on
    // every row would be a marker that says nothing
    expect(html).not.toContain('data-testid="taste-tidy-up"')
  })
})
