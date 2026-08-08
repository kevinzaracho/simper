import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type React from 'react'
import { ActionQueueBar } from './ActionQueueBar'
import { AlertBanner } from './AlertBanner'
import { CreationScreen } from './CreationScreen'
import { I18nProvider } from './i18n'
import { InteractionMenu } from './InteractionMenu'
import { NeedsPanel } from './NeedsPanel'
import { SchedulePanel } from './SchedulePanel'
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
