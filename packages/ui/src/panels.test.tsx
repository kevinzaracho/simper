import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActionQueueBar } from './ActionQueueBar'
import { CreationScreen } from './CreationScreen'
import { InteractionMenu } from './InteractionMenu'
import { NeedsPanel } from './NeedsPanel'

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
