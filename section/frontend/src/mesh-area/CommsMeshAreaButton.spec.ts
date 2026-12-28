import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import CommsMeshAreaButton from './CommsMeshAreaButton.vue'
import { MESH_AREA_BUTTON_ID } from './meshAreaButtonId'

const mountButton = (isDrawing: boolean, isOpen: boolean, onClick = vi.fn()) =>
  mount(CommsMeshAreaButton, { props: { isDrawing, isOpen }, attrs: { onClick } })

describe('CommsMeshAreaButton', () => {
  it('passes its click on', async () => {
    const onClick = vi.fn()
    const button = mountButton(false, false, onClick)
    expect(button.attributes()).toMatchObject({
      id: MESH_AREA_BUTTON_ID,
      'aria-label': 'Zoom in on area',
    })
    await button.trigger('click')
    expect(onClick).toHaveBeenCalledOnce()
  })

  it.each([
    [false, false, false, 'false'],
    [true, false, true, 'true'],
    [false, true, true, 'false'],
  ])('drawing %s, open %s: lit %s, pressed %s', (isDrawing, isOpen, isLit, pressed) => {
    const button = mountButton(isDrawing, isOpen)
    expect(button.classes('active')).toBe(isLit)
    expect(button.attributes('aria-pressed')).toBe(pressed)
  })

  it('has no accessibility violations', async () => {
    expect(await axe(mountButton(true, false).element)).toHaveNoViolations()
  })
})
