import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { useMeshLogStore } from '../stores/meshLogStore'
import { useMeshStore } from '../stores/meshStore'
import { meshPacket, meshPacketPage, meshRadio, routeStop } from '../testing/meshFixtures'
import MeshLogFilters from './MeshLogFilters.vue'
import MeshOwnTrafficFilter from './MeshOwnTrafficFilter.vue'

/**
 * Asking for the operator's own traffic. What matters: each radio has its own in and out, they
 * add up, and both what is listed and what is read from the API follow.
 */

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  useMeshStore().ownRadios = [meshRadio('aa', { name: 'Base' }), meshRadio('bb', { name: 'Van' })]
})

function mountFilter() {
  const filter = mount(MeshOwnTrafficFilter, { attachTo: document.body })
  /** The button for one way of one radio's traffic, found as a screen reader would. */
  const way = (radioName: string, direction: 'In' | 'Out') => {
    const radio = filter
      .findAll('.mesh-own-traffic-radio')
      .find(
        (group) => filter.get(`[id="${group.attributes('aria-labelledby')}"]`).text() === radioName,
      )!
    return radio.findAll('button').find((button) => button.text() === direction)!
  }
  return { filter, way, log: useMeshLogStore() }
}

describe('MeshOwnTrafficFilter', () => {
  it('asks for each way of each radio’s traffic, and shows which it asks for', async () => {
    const { way, log } = mountFilter()
    expect(log.apiFilters()).toMatchObject({ outboundFrom: undefined, inboundTo: undefined })
    await way('Base', 'Out').trigger('click')
    await way('Van', 'Out').trigger('click')
    await way('Van', 'In').trigger('click')
    expect(log.apiFilters()).toMatchObject({ outboundFrom: ['aa', 'bb'], inboundTo: ['bb'] })
    const pressed = () =>
      (['Base', 'Van'] as const).flatMap((radioName) =>
        (['In', 'Out'] as const).map((direction) =>
          way(radioName, direction).attributes('aria-pressed'),
        ),
      )
    expect(pressed()).toEqual(['false', 'true', 'true', 'true'])
    await way('Van', 'Out').trigger('click')
    expect(log.apiFilters()).toMatchObject({ outboundFrom: ['aa'], inboundTo: ['bb'] })
    expect(pressed()).toEqual(['false', 'true', 'true', 'false'])
  })

  it('narrows what is listed at once, counts as a filter, and is cleared with the rest', async () => {
    const { way, log } = mountFilter()
    log.finishRead(
      meshPacketPage([
        meshPacket('own', { sender: routeStop('aa', null) }),
        meshPacket('other', { sender: routeStop('cc', null) }),
      ]),
    )
    await way('Base', 'Out').trigger('click')
    expect(log.shownPackets.map(({ hash }) => hash)).toEqual(['own'])
    expect(log.activeFilterCount).toBe(1)
    log.clearFilters()
    expect(log.activeFilterCount).toBe(0)
    expect(log.apiFilters().outboundFrom).toBeUndefined()
  })

  it('is offered with the other filters only once there is a radio', async () => {
    const filters = mount(MeshLogFilters)
    expect(filters.findComponent(MeshOwnTrafficFilter).exists()).toBe(true)
    useMeshStore().ownRadios = []
    await filters.vm.$nextTick()
    expect(filters.findComponent(MeshOwnTrafficFilter).exists()).toBe(false)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountFilter().filter.element)).toHaveNoViolations()
  })
})
