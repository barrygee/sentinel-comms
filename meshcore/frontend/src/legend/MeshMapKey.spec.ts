import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import CloseIcon from '@sentinel/ui/icons/CloseIcon.vue'
import KeyIcon from '@sentinel/ui/icons/KeyIcon.vue'
import MeshInformation from './MeshInformation.vue'
import MeshMapKey from './MeshMapKey.vue'

/** The key's button on the map. What matters: it opens and closes by mouse and keyboard, and says which. */

let key: VueWrapper
const button = () => key.get('button')
const contents = () => key.findComponent(MeshInformation)
/** Which icons its button has. */
const iconsShown = () => [
  ...(key.findComponent(KeyIcon).exists() ? ['key'] : []),
  ...(key.findComponent(CloseIcon).exists() ? ['close'] : []),
]

beforeEach(() => {
  setActivePinia(createPinia())
  key = mount(MeshMapKey, { props: { status: null, ground: 'mint' }, attachTo: document.body })
})
afterEach(() => key.unmount())

describe('MeshMapKey', () => {
  it('opens what the symbols mean, for the map on screen, and closes it', async () => {
    expect(iconsShown()).toEqual(['key'])
    expect(button().attributes('aria-expanded')).toBe('false')
    expect(button().attributes('aria-controls')).toBeUndefined()
    expect(contents().exists()).toBe(false)
    await button().trigger('click')
    expect(button().attributes('aria-expanded')).toBe('true')
    expect(button().attributes('aria-controls')).toBe(contents().attributes('id'))
    expect(contents().props()).toEqual({ status: null, ground: 'mint' })
    expect(iconsShown()).toEqual(['close'])
    await button().trigger('click')
    expect(contents().exists()).toBe(false)
    expect(iconsShown()).toEqual(['key'])
  })

  it('is called Key, open or closed, in words only a pointer or a screen reader finds', async () => {
    for (let press = 0; press < 2; press++) {
      expect(button().text()).toBe('')
      expect(button().attributes()).toMatchObject({ 'aria-label': 'Key', title: 'Key' })
      await button().trigger('click')
    }
  })

  it('closes with Escape, back to its button', async () => {
    await button().trigger('click')
    const opened = contents().element as HTMLElement
    opened.focus()
    await contents().trigger('keydown', { key: 'Escape' })
    expect(contents().exists()).toBe(false)
    expect(document.activeElement).toBe(button().element)
  })

  it('leaves the keyboard where it is when Escape finds it closed', async () => {
    await key.trigger('keydown', { key: 'Escape' })
    expect(document.activeElement).toBe(document.body)
    expect(contents().exists()).toBe(false)
  })

  it('has no accessibility violations, open or closed', async () => {
    expect(await axe(key.element)).toHaveNoViolations()
    await button().trigger('click')
    expect(await axe(key.element)).toHaveNoViolations()
  })
})
