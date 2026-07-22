import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { GameSave } from './index'
import { deleteSlot, listSlots, readSlot, writeSlot } from './slots'

function fakeSave(tick: number): GameSave {
  return {
    schemaVersion: 1,
    savedAtTick: tick,
    player: 12,
    sim: { fake: true } as unknown as GameSave['sim'],
  }
}

function record(slotId: string, wallClock: number, tick = 100) {
  return {
    meta: {
      slotId,
      label: slotId,
      savedAtWallClock: wallClock,
      day: 2,
      timeLabel: '10:30',
      funds: 3500,
      simName: 'Bella Prueba',
    },
    save: fakeSave(tick),
  }
}

describe('IndexedDB save slots', () => {
  beforeEach(async () => {
    for (const meta of await listSlots()) await deleteSlot(meta.slotId)
  })

  it('writes, reads back and lists slots newest-first', async () => {
    await writeSlot(record('slot-1', 1000))
    await writeSlot(record('autosave', 2000))

    const loaded = await readSlot('slot-1')
    expect(loaded?.save.savedAtTick).toBe(100)
    expect(loaded?.meta.simName).toBe('Bella Prueba')

    const metas = await listSlots()
    expect(metas.map((m) => m.slotId)).toEqual(['autosave', 'slot-1'])
  })

  it('overwrites a slot in place and deletes cleanly', async () => {
    await writeSlot(record('slot-1', 1000, 100))
    await writeSlot(record('slot-1', 3000, 999))
    expect((await readSlot('slot-1'))?.save.savedAtTick).toBe(999)
    expect(await listSlots()).toHaveLength(1)

    await deleteSlot('slot-1')
    expect(await readSlot('slot-1')).toBeNull()
    expect(await listSlots()).toHaveLength(0)
  })
})
