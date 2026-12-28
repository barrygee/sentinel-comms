import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { axe } from 'jest-axe'
import MeshSelectMenu, { type MeshSelectOption } from './MeshSelectMenu.vue'
import { clickOption, openOptions, optionLabel } from './testing/selectMenus'

/**
 * The dropdown. What matters: everything can be done from the keyboard, typing
 * finds an option in a long list, the options hold still while choosing, and
 * nothing closes but the list itself.
 */

const OPTIONS: MeshSelectOption<string | null>[] = [
  { value: null, label: 'Any node' },
  { value: 'aa11', label: 'Coast Relay', detail: 'Repeater' },
  { value: 'bb22', label: 'Dale Relay' },
  { value: 'cc33', label: 'Shed' },
]

enableAutoUnmount(afterEach)

interface MenuProps {
  modelValue: string | null
  selectedLabel: string
  disabled: boolean
  asWritten: boolean
  large: boolean
}

function mountMenu(props: Partial<MenuProps> = {}) {
  const heardOutside = vi.fn<(event: KeyboardEvent) => void>()
  const wrapper = mount(MeshSelectMenu, {
    props: {
      modelValue: null,
      options: OPTIONS,
      selectedLabel: 'Any node',
      accessibleName: 'Sender',
      ...props,
    },
    attachTo: document.body,
  })
  const trigger = wrapper.get('[role="combobox"]')
  document.body.onkeydown = heardOutside
  return {
    wrapper,
    trigger,
    heardOutside,
    labels: () => openOptions().map(optionLabel),
    /** The option the keyboard is on. */
    active: () => {
      const option = document.getElementById(trigger.attributes('aria-activedescendant') ?? '')
      return option && optionLabel(option)
    },
    chosen: () => wrapper.emitted('update:modelValue')?.map(([value]) => value) ?? [],
    /** Press a key; true when the page is kept from acting on it as well. */
    async press(key: string, modifiers: KeyboardEventInit = {}): Promise<boolean> {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...modifiers,
      })
      trigger.element.dispatchEvent(event)
      await nextTick()
      return event.defaultPrevented
    },
  }
}

describe('MeshSelectMenu', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.onkeydown = null
  })

  it('shows the choice, and lists the options on a click, at the current one', async () => {
    const menu = mountMenu({ modelValue: 'bb22', selectedLabel: 'Dale Relay' })
    expect(menu.trigger.text()).toBe('Dale Relay')
    expect(menu.trigger.attributes()).toMatchObject({
      'aria-label': 'Sender',
      'aria-expanded': 'false',
    })
    expect(menu.active()).toBeNull()
    await menu.trigger.trigger('click')
    expect(menu.trigger.attributes('aria-expanded')).toBe('true')
    expect(menu.labels()).toEqual(['Any node', 'Coast Relay', 'Dale Relay', 'Shed'])
    expect(menu.active()).toBe('Dale Relay')
    const selected = openOptions().filter((option) => option.ariaSelected === 'true')
    expect(selected.map(optionLabel)).toEqual(['Dale Relay'])
    expect(openOptions()[1]!.textContent).toContain('Repeater')
    const list = document.getElementById(menu.trigger.attributes('aria-controls')!)!
    expect(list.getAttribute('role')).toBe('listbox')
    expect(list.getAttribute('aria-label')).toBe('Sender')
  })

  it('starts at the first option when the choice isn’t one of them', async () => {
    const menu = mountMenu({ modelValue: 'gone', selectedLabel: 'gone' })
    await menu.trigger.trigger('click')
    expect(menu.active()).toBe('Any node')
  })

  it('chooses with the mouse, highlighting what is under it', async () => {
    const menu = mountMenu()
    await menu.trigger.trigger('click')
    openOptions()[2]!.dispatchEvent(new MouseEvent('mousemove'))
    await nextTick()
    expect(menu.active()).toBe('Dale Relay')
    await clickOption('Coast Relay')
    expect(menu.chosen()).toEqual(['aa11'])
    expect(openOptions()).toEqual([])
    expect(menu.trigger.attributes('aria-activedescendant')).toBeUndefined()
  })

  it.each(['Enter', ' ', 'ArrowDown', 'ArrowUp'])('opens on “%s”', async (key) => {
    const menu = mountMenu()
    expect(await menu.press(key)).toBe(true)
    expect(menu.active()).toBe('Any node')
    expect(menu.chosen()).toEqual([])
  })

  it('leaves other keys to the page while closed', async () => {
    const menu = mountMenu()
    expect(await menu.press('d')).toBe(false)
    expect(await menu.press('Escape')).toBe(false)
    expect(menu.heardOutside).toHaveBeenCalledTimes(2)
    expect(openOptions()).toEqual([])
  })

  it('moves with the arrows, round both ends, and to each end', async () => {
    const menu = mountMenu()
    await menu.press('Enter')
    const visited: (string | null)[] = []
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowDown', 'End', 'Home']) {
      expect(await menu.press(key)).toBe(true)
      visited.push(menu.active())
    }
    expect(visited).toEqual(['Shed', 'Any node', 'Coast Relay', 'Shed', 'Any node'])
  })

  it.each(['Enter', ' '])('chooses the highlighted option on “%s”', async (key) => {
    const menu = mountMenu()
    await menu.press('Enter')
    await menu.press('ArrowDown')
    expect(await menu.press(key)).toBe(true)
    expect(menu.chosen()).toEqual(['aa11'])
    expect(openOptions()).toEqual([])
  })

  it('closes on Escape, keeping it from the panel around it, and changes nothing', async () => {
    const menu = mountMenu()
    await menu.press('Enter')
    menu.heardOutside.mockClear()
    await menu.press('Escape')
    expect(openOptions()).toEqual([])
    expect(menu.heardOutside).not.toHaveBeenCalled()
    expect(menu.chosen()).toEqual([])
  })

  it('closes on Tab, and lets it move on', async () => {
    const menu = mountMenu()
    await menu.press('Enter')
    expect(await menu.press('Tab')).toBe(false)
    expect(openOptions()).toEqual([])
    expect(menu.chosen()).toEqual([])
  })

  describe('typing', () => {
    async function type(menu: ReturnType<typeof mountMenu>, text: string): Promise<void> {
      for (const character of text) await menu.press(character)
    }

    it('goes to the first option with that anywhere in its label, spaces and all', async () => {
      const menu = mountMenu()
      await menu.press('Enter')
      await type(menu, 'RELAY')
      expect(menu.active()).toBe('Coast Relay')
      vi.advanceTimersByTime(1_001)
      await type(menu, 'e re')
      expect(menu.active()).toBe('Dale Relay')
      expect(menu.chosen()).toEqual([])
    })

    it('goes to the option whose value starts with that', async () => {
      const menu = mountMenu()
      await menu.press('Enter')
      await type(menu, 'cc3')
      expect(menu.active()).toBe('Shed')
    })

    it('stays where it is when nothing matches', async () => {
      const menu = mountMenu()
      await menu.press('Enter')
      await menu.press('End')
      await type(menu, 'zebra')
      expect(menu.active()).toBe('Shed')
    })

    it('starts afresh after a pause, when a space chooses again', async () => {
      const menu = mountMenu()
      await menu.press('Enter')
      await type(menu, 'sh')
      vi.advanceTimersByTime(1_001)
      await type(menu, 'd')
      expect(menu.active()).toBe('Any node')
      vi.advanceTimersByTime(1_001)
      await menu.press(' ')
      expect(menu.chosen()).toEqual([null])
    })

    it('starts afresh when opened again', async () => {
      const menu = mountMenu()
      await menu.press('Enter')
      await type(menu, 'c')
      await menu.press('Escape')
      await menu.press('Enter')
      await menu.press('s')
      expect(menu.active()).toBe('Coast Relay')
      await menu.press('h')
      expect(menu.active()).toBe('Shed')
    })

    it.each([
      ['a browser shortcut', 'd', { metaKey: true }],
      ['a Ctrl shortcut', 'd', { ctrlKey: true }],
      ['an Alt shortcut', 'd', { altKey: true }],
      ['a function key', 'F5', {}],
    ])('leaves %s to the browser', async (_label, key, modifiers) => {
      const menu = mountMenu()
      await menu.press('Enter')
      expect(await menu.press(key, modifiers)).toBe(false)
      expect(menu.active()).toBe('Any node')
      expect(menu.labels()).toHaveLength(4)
    })
  })

  it('keeps the options where they are when they change meanwhile, until opened again', async () => {
    const menu = mountMenu()
    await menu.press('Enter')
    await menu.press('ArrowDown')
    await menu.wrapper.setProps({ options: [...OPTIONS].reverse() })
    expect(menu.active()).toBe('Coast Relay')
    await menu.press('Escape')
    await menu.press('Enter')
    expect(menu.labels()[0]).toBe('Shed')
  })

  it('does nothing while disabled', async () => {
    const menu = mountMenu({ disabled: true })
    expect(menu.trigger.attributes('aria-disabled')).toBe('true')
    await menu.trigger.trigger('click')
    expect(await menu.press('Enter')).toBe(false)
    expect(openOptions()).toEqual([])
  })

  it('is not marked disabled when it isn’t', () => {
    expect(mountMenu().trigger.attributes('aria-disabled')).toBeUndefined()
  })

  it.each([
    [true, true],
    [false, false],
  ])('writes labels as they are only when asked: %s', async (asWritten, isAsWritten) => {
    const menu = mountMenu({ asWritten })
    await menu.press('Enter')
    const list = openOptions()[0]!.parentElement!
    for (const element of [menu.trigger.element, list]) {
      expect(element.classList.contains('mesh-select-menu--as-written')).toBe(isAsWritten)
    }
  })

  it('scrolls the list only as far as the highlighted option needs', async () => {
    // Rows of 34 px in a list two rows high.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(68)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(34)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return [...this.parentElement!.children].indexOf(this) * 34
    })
    const menu = mountMenu()
    await menu.press('Enter')
    const list = openOptions()[0]!.parentElement!
    const scrolled: number[] = []
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp']) {
      await menu.press(key)
      await nextTick()
      scrolled.push(list.scrollTop)
    }
    expect(scrolled).toEqual([0, 34, 68, 68, 34, 0])
  })

  it('is content to close before it has scrolled to an option', async () => {
    const menu = mountMenu()
    await menu.press('Enter')
    // In one go: scrolling waits a tick, and an error then would fail the run.
    void menu.press('ArrowDown')
    await menu.press('Escape')
    await nextTick()
    expect(openOptions()).toEqual([])
  })

  it('takes its looks, closed and open, and grows to its longest option only when large', async () => {
    const { wrapper, trigger } = mountMenu({ asWritten: true, large: true })
    await trigger.trigger('click')
    const popup = document.querySelector<HTMLElement>('.mesh-select-menu-popup')!
    const looks = ['mesh-select-menu--as-written', 'mesh-select-menu--large']
    expect(trigger.classes()).toEqual(expect.arrayContaining(looks))
    expect([...popup.classList]).toEqual(expect.arrayContaining(looks))
    expect([popup.style.width, popup.style.minWidth]).toEqual(['', '0px'])
    wrapper.unmount()

    const plain = mountMenu()
    await plain.trigger.trigger('click')
    const plainPopup = document.querySelector<HTMLElement>('.mesh-select-menu-popup')!
    expect(plainPopup.className).not.toMatch(/--large|--as-written/)
    expect([plainPopup.style.width, plainPopup.style.minWidth]).toEqual(['0px', ''])
  })

  it('has no accessibility violations, closed or open', async () => {
    const menu = mountMenu()
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations()
    await menu.press('Enter')
    expect(openOptions()).toHaveLength(4)
    expect(await axe(document.body, { rules: { region: { enabled: false } } })).toHaveNoViolations()
  })
})
