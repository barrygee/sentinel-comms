import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { axe } from 'jest-axe'
import type { MeshRadio } from '@sentinel/meshcore/api/meshTypes'
import MeshRadioPublicKey from './MeshRadioPublicKey.vue'

/**
 * A radio's public key in its settings. What matters: what is copied is the whole key and nothing
 * else, it can be copied where the browser has no clipboard, and a copy that fails says so and
 * leaves the key selected.
 */

const PUBLIC_KEY = '0123456789abcdef'.repeat(4)
const RADIO: MeshRadio = {
  publicKey: PUBLIC_KEY,
  name: 'Base',
  transport: 'ble',
  connected: true,
  location: null,
  sharesLocation: false,
  lastConnectedAt: 1_800_000_000_000,
}

let wrapper: VueWrapper
/** What the older command copied: whatever was selected when it ran. */
let copiedFromSelection: string[]

const selected = () => getSelection()!.toString().trim()
const outcome = () => wrapper.get('[role="status"]').text()

/** Give the browser a clipboard that takes text this way, as on a secure page. */
function installClipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
}

/** The browser's older copy command, which copies what is selected, or refuses. */
function installCopyCommand(run: () => boolean): void {
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn((command: string) => command === 'copy' && run()),
  })
}

async function pressCopy(): Promise<void> {
  await wrapper.get('button').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  copiedFromSelection = []
  installCopyCommand(() => {
    copiedFromSelection.push(selected())
    return true
  })
  wrapper = mount(MeshRadioPublicKey, { props: { radio: RADIO }, attachTo: document.body })
})
afterEach(() => {
  wrapper.unmount()
  getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(document, 'execCommand')
})

it('shows the whole key under its own name, accessibly, and says nothing until asked', async () => {
  const keyText = wrapper.get('[role="group"]')
  expect(keyText.element.textContent).toBe(PUBLIC_KEY)
  const caption = document.getElementById(keyText.attributes('aria-labelledby')!)
  expect(caption?.textContent).toBe('Public key')
  expect(wrapper.get('button').text()).toBe('COPY PUBLIC KEY')
  expect(outcome()).toBe('')
  expect((await axe(wrapper.element as HTMLElement)).violations).toEqual([])
})

describe('copying', () => {
  it('puts exactly the key on the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    installClipboard(writeText)
    await pressCopy()
    expect(writeText.mock.calls).toEqual([[PUBLIC_KEY]])
    expect(copiedFromSelection).toEqual([])
    expect(outcome()).toBe('Copied.')
  })

  it('copies the selected key where the page has no clipboard', async () => {
    expect('clipboard' in navigator).toBe(false)
    await pressCopy()
    expect(copiedFromSelection).toEqual([PUBLIC_KEY])
    expect(outcome()).toBe('Copied.')
  })

  it.each<[string, () => void]>([
    ['the clipboard refuses', () => installClipboard(() => Promise.reject(new Error('denied')))],
    ['the older command refuses', () => installCopyCommand(() => false)],
    [
      'the older command throws',
      () =>
        installCopyCommand(() => {
          throw new Error('unsupported')
        }),
    ],
  ])('leaves the key selected and says so when %s', async (_reason, arrange) => {
    arrange()
    await pressCopy()
    expect(outcome()).toContain('could not be copied')
    expect(selected()).toBe(PUBLIC_KEY)
  })

  it('still copies where nothing can be selected', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    installClipboard(writeText)
    vi.spyOn(globalThis, 'getSelection').mockReturnValue(null)
    await pressCopy()
    expect(writeText).toHaveBeenCalledWith(PUBLIC_KEY)
    expect(outcome()).toBe('Copied.')
  })

  it('takes back what it said while it tries again', async () => {
    await pressCopy()
    expect(outcome()).toBe('Copied.')
    let finish = () => {}
    installClipboard(() => new Promise<void>((resolve) => (finish = resolve)))
    await pressCopy()
    expect(outcome()).toBe('')
    finish()
    await flushPromises()
    expect(outcome()).toBe('Copied.')
  })
})
