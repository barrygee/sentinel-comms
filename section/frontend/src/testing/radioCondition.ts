import type { MeshRadioCondition } from '@sentinel/meshcore/api/meshTypes'

/** What a radio says of itself: nothing but `fields`. */
export function radioCondition(fields: Partial<MeshRadioCondition> = {}): MeshRadioCondition {
  return {
    batteryMv: null,
    storageUsedKb: null,
    storageTotalKb: null,
    model: null,
    firmware: null,
    uptimeS: null,
    noiseFloorDbm: null,
    ...fields,
  }
}
