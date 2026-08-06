import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActionQueueBar } from './ActionQueueBar'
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
      />,
    )
    expect(html).toContain('Hunger')
    expect(html).toContain('data-testid="need-energy"')
    expect(html).toContain('>64<')
    expect(html).toContain('Comfy')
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
          onToggle={() => {}}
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
})
