import type { MeshRadioCondition } from '../api/meshTypes'
import { durationLabel } from '../log/packetText'

/** One thing a radio says of itself. */
export interface RadioConditionFact {
  label: string
  value: string
}

/**
 * How full a one-cell lithium battery is at each voltage, fullest first. It drops slowly in the
 * middle and fast at the end, so a straight line would say half when little is left.
 */
const LITHIUM_CHARGE = [
  { millivolts: 4_200, percent: 100 },
  { millivolts: 4_060, percent: 90 },
  { millivolts: 3_980, percent: 80 },
  { millivolts: 3_920, percent: 70 },
  { millivolts: 3_870, percent: 60 },
  { millivolts: 3_820, percent: 50 },
  { millivolts: 3_790, percent: 40 },
  { millivolts: 3_770, percent: 30 },
  { millivolts: 3_740, percent: 20 },
  { millivolts: 3_680, percent: 10 },
  { millivolts: 3_450, percent: 5 },
  { millivolts: 3_000, percent: 0 },
] as const

/** Roughly how much charge a radio's battery has left, in percent, from its voltage. */
export function batteryPercent(batteryMv: number): number {
  let above: (typeof LITHIUM_CHARGE)[number] = LITHIUM_CHARGE[0]
  for (const point of LITHIUM_CHARGE) {
    if (batteryMv >= point.millivolts) {
      const share = (batteryMv - point.millivolts) / (above.millivolts - point.millivolts || 1)
      return Math.min(100, Math.round(point.percent + share * (above.percent - point.percent)))
    }
    above = point
  }
  return 0
}

/** A battery's charge and the voltage it is worked out from: `About 82% (3.99 V)`. */
export function batteryLabel(batteryMv: number): string {
  return `About ${batteryPercent(batteryMv)}% (${(batteryMv / 1_000).toFixed(2)} V)`
}

/** What a radio says of itself, in words, without what it leaves out. */
export function radioConditionFacts(condition: MeshRadioCondition): RadioConditionFact[] {
  const { batteryMv, storageUsedKb, storageTotalKb, model, firmware, uptimeS, noiseFloorDbm } =
    condition
  const facts: { label: string; value: string | null }[] = [
    { label: 'Battery', value: batteryMv === null ? null : batteryLabel(batteryMv) },
    {
      label: 'Storage used',
      value:
        storageUsedKb === null || storageTotalKb === null
          ? null
          : `${storageUsedKb.toLocaleString()} of ${storageTotalKb.toLocaleString()} kB`,
    },
    { label: 'Model', value: model },
    { label: 'Firmware', value: firmware },
    { label: 'Running for', value: uptimeS === null ? null : durationLabel(uptimeS * 1_000) },
    { label: 'Noise floor', value: noiseFloorDbm === null ? null : `${noiseFloorDbm} dBm` },
  ]
  return facts.filter((fact): fact is RadioConditionFact => fact.value !== null)
}
