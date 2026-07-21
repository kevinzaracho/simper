import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DebugHud } from './DebugHud'

describe('DebugHud', () => {
  it('shows the tick counter', () => {
    const html = renderToStaticMarkup(
      <DebugHud ticks={42} entityCount={3} expanded={false} onToggle={() => {}} />,
    )
    expect(html).toContain('tick 42')
    expect(html).not.toContain('entities')
  })

  it('shows details when expanded', () => {
    const html = renderToStaticMarkup(
      <DebugHud ticks={1} entityCount={7} expanded={true} onToggle={() => {}} />,
    )
    expect(html).toContain('entities 7')
  })
})
