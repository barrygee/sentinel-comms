import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import CommsMeshAreaHint from './CommsMeshAreaHint.vue'

describe('CommsMeshAreaHint', () => {
  it('says how to draw, aloud too, with and without a mouse', () => {
    const hint = mount(CommsMeshAreaHint)
    expect(hint.attributes('role')).toBe('status')
    expect(hint.text()).toMatch(/Drag.*click two corners.*Enter.*Esc cancels/)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mount(CommsMeshAreaHint).element)).toHaveNoViolations()
  })
})
