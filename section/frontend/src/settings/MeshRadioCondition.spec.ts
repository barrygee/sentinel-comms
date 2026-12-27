import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import { radioCondition } from '../testing/radioCondition'
import MeshRadioCondition from './MeshRadioCondition.vue'

/** The connected radio's own details. What matters: each is named, and an empty list isn't shown. */

describe('MeshRadioCondition', () => {
  it('lists what the radio says of itself, each under its name', async () => {
    const wrapper = mount(MeshRadioCondition, {
      props: { condition: radioCondition({ batteryMv: 3_987, firmware: 'v1.12' }) },
    })
    expect(wrapper.text()).toMatch(/^Radio\s*Battery\s*About 81% \(3\.99 V\)\s*Firmware\s*v1\.12$/)
    const results = await axe(wrapper.element, { rules: { region: { enabled: false } } })
    expect(results).toHaveNoViolations()
  })

  it('shows nothing when the radio says nothing', () => {
    const wrapper = mount(MeshRadioCondition, { props: { condition: radioCondition() } })
    expect(wrapper.text()).toBe('')
  })
})
