import type { AppearanceData, Sex } from '@simper/core'
import type { GameSave } from './index'

const DB_NAME = 'simper-saves'
const STORE = 'slots'
const DB_VERSION = 1

/** What the load menu shows without deserializing the whole world. */
export interface SlotMeta {
  slotId: string
  label: string
  savedAtWallClock: number
  day: number
  timeLabel: string
  funds: number
  simName: string | null
  /**
   * What the sim in this save looks like, so a menu can draw a head without
   * deserialising a world — which is the whole reason `SlotMeta` exists
   * (ARCHITECTURE: "records carry a `SlotMeta` so menus never deserialize
   * worlds").
   *
   * **Optional, and it has to be.** `SlotMeta` is not versioned and there is
   * no migration for it: every record already sitting in a player's IndexedDB
   * was written without these. Absent means "written before appearance
   * existed", and a menu should draw the default sim rather than pretend.
   */
  appearance?: AppearanceData
  sex?: Sex
}

export interface SlotRecord {
  meta: SlotMeta
  save: GameSave
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'meta.slotId' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error as Error)
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error as Error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await requestToPromise(run(db.transaction(STORE, mode).objectStore(STORE)))
  } finally {
    db.close()
  }
}

export async function writeSlot(record: SlotRecord): Promise<void> {
  await withStore('readwrite', (store) => store.put(record))
}

export async function readSlot(slotId: string): Promise<SlotRecord | null> {
  const result = await withStore<SlotRecord | undefined>(
    'readonly',
    (store) => store.get(slotId) as IDBRequest<SlotRecord | undefined>,
  )
  return result ?? null
}

export async function listSlots(): Promise<SlotMeta[]> {
  const all = await withStore<SlotRecord[]>(
    'readonly',
    (store) => store.getAll() as IDBRequest<SlotRecord[]>,
  )
  return all.map((record) => record.meta).sort((a, b) => b.savedAtWallClock - a.savedAtWallClock)
}

export async function deleteSlot(slotId: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(slotId))
}
