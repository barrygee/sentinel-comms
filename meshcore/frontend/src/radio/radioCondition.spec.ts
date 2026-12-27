import { describe, expect, it } from 'vitest'
import type { MeshRadioCondition } from '../api/meshTypes'
import { batteryLabel, batteryPercent, radioConditionFacts } from './radioCondition'

/**
 * What a radio says of itself, in words. What matters: the charge is a fair estimate that never
 * leaves 0 to 100 %, and nothing the radio left out is made up.
 */

const SILENT: MeshRadioCondition = {
  batteryMv: null,
  storageUsedKb: null,
  storageTotalKb: null,
  model: null,
  firmware: null,
  uptimeS: null,
  noiseFloorDbm: null,
}

describe('batteryPercent', () => {
  it.each([
    [2_500, 0],
    [3_000, 0],
    [3_225, 3],
    [3_450, 5],
    [3_820, 50],
    [3_845, 55],
    [3_987, 81],
    [4_200, 100],
    // While it charges.
    [4_350, 100],
  ])('makes %i mV %i %%', (millivolts, percent) => {
    expect(batteryPercent(millivolts)).toBe(percent)
  })

  it('never says more charge for less voltage', () => {
    const percents = Array.from({ length: 160 }, (_unused, step) =>
      batteryPercent(2_900 + step * 10),
    )
    expect(percents).toEqual([...percents].sort((first, second) => first - second))
  })
})

describe('radioConditionFacts', () => {
  it('says all that the radio does', () => {
    const facts = radioConditionFacts({
      batteryMv: 3_987,
      storageUsedKb: 0,
      storageTotalKb: 1_024,
      model: 'Heltec T096',
      firmware: 'v1.12',
      uptimeS: 0,
      noiseFloorDbm: -112,
    })
    expect(facts).toEqual([
      { label: 'Battery', value: batteryLabel(3_987) },
      { label: 'Storage used', value: `0 of ${(1_024).toLocaleString()} kB` },
      { label: 'Model', value: 'Heltec T096' },
      { label: 'Firmware', value: 'v1.12' },
      { label: 'Running for', value: '0 ms' },
      { label: 'Noise floor', value: '-112 dBm' },
    ])
    expect(batteryLabel(3_987)).toBe('About 81% (3.99 V)')
  })

  it('leaves out what it doesn’t', () => {
    expect(radioConditionFacts(SILENT)).toEqual([])
    expect(radioConditionFacts({ ...SILENT, storageUsedKb: 5 })).toEqual([])
    expect(radioConditionFacts({ ...SILENT, storageTotalKb: 5 })).toEqual([])
  })
})
