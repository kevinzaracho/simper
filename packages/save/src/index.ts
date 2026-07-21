export const SAVE_SCHEMA_VERSION = 0

export interface SaveEnvelope {
  schemaVersion: number
  savedAtTick: number
  data: unknown
}

export function encodeSave(envelope: SaveEnvelope): string {
  return JSON.stringify(envelope)
}

export function decodeSave(text: string): SaveEnvelope {
  const parsed: unknown = JSON.parse(text)
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as SaveEnvelope).schemaVersion !== 'number' ||
    typeof (parsed as SaveEnvelope).savedAtTick !== 'number' ||
    !('data' in parsed)
  ) {
    throw new Error('Invalid save envelope')
  }
  return parsed as SaveEnvelope
}
