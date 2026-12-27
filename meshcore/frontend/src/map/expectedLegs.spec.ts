import { describe, expect, it } from 'vitest'
import type { MeshNode } from '../api/meshTypes'
import { meshNode } from '../testing/meshFixtures'
import { expectedLegs } from './expectedLegs'

/**
 * The hops a sent message is expected to make, as lines on the map. What
 * matters: none is ever drawn as certain, and a node without a place leaves no gap.
 */

const PLACED = { latitude: 0 }
const NODES: ReadonlyMap<string, MeshNode> = new Map(
  [
    meshNode('radio', { ...PLACED, longitude: 0 }),
    meshNode('hill', { ...PLACED, longitude: 1 }),
    meshNode('coast', { ...PLACED, longitude: 2 }),
    meshNode('beside', { ...PLACED, longitude: 1 }),
    meshNode('hidden', { latitude: null, longitude: null }),
  ].map((node) => [node.publicKey, node]),
)

const hop = (step: number, fromPublicKey: string, toPublicKey: string) => ({
  step,
  fromPublicKey,
  toPublicKey,
})

describe('expectedLegs', () => {
  it('draws each hop from node to node, none of them certain', () => {
    expect(expectedLegs([hop(0, 'radio', 'hill'), hop(1, 'hill', 'coast')], NODES)).toEqual([
      { step: 0, leg: { from: [0, 0], to: [1, 0], certain: false } },
      { step: 1, leg: { from: [1, 0], to: [2, 0], certain: false } },
    ])
  })

  it.each(['hidden', 'never heard of'])('goes on from the last known place past one %s', (key) => {
    expect(expectedLegs([hop(0, 'radio', key), hop(1, key, 'coast')], NODES)).toEqual([
      { step: 1, leg: { from: [0, 0], to: [2, 0], certain: false } },
    ])
  })

  it('leaves out a hop between nodes in one place, or from nowhere known', () => {
    expect(expectedLegs([hop(0, 'hill', 'beside')], NODES)).toEqual([])
    expect(expectedLegs([hop(0, 'hidden', 'hill')], NODES)).toEqual([])
  })
})
