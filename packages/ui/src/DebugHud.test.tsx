import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DebugHud } from './DebugHud'
import { TimeControls } from './TimeControls'

describe('DebugHud', () => {
  it('shows tick counter and fps', () => {
    const html = renderToStaticMarkup(
      <DebugHud ticks={42} entityCount={3} fps={60} expanded={false} onToggle={() => {}} />,
    )
    expect(html).toContain('tick 42')
    expect(html).toContain('fps 60')
    expect(html).not.toContain('entities')
  })

  it('shows details when expanded', () => {
    const html = renderToStaticMarkup(
      <DebugHud ticks={1} entityCount={7} fps={59} expanded={true} onToggle={() => {}} />,
    )
    expect(html).toContain('entities 7')
  })
})

describe('TimeControls', () => {
  it('renders clock, calendar and the active speed', () => {
    const html = renderToStaticMarkup(
      <TimeControls speed={2} onSpeedChange={() => {}} timeLabel="09:30" day={3} season="spring" />,
    )
    expect(html).toContain('09:30')
    expect(html).toContain('day 3')
    expect(html).toContain('spring')
    expect(html).toContain('aria-pressed="true"')
  })
})
