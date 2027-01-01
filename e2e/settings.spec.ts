import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import sdrRadios from './fixtures/sdr-radios.json' with { type: 'json' }
import {
  clearPersistedState,
  installCommsAppMocks,
  openSettingsGroups,
  waitForShellHydration,
} from './support/commsApp'

/** Comms's own Settings pages. The panel itself is tested in the platform's repo. */
test.describe('Comms settings', () => {
  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installCommsAppMocks(page)
  })

  // Regression: the picker sits inside a settings-datasource-row, whose hidden
  // overflow once clipped the absolutely positioned option list to the row's
  // own height — the dropdown reported itself open but nothing could be
  // chosen, so the APRS layer could never be enabled. Only a real layout shows
  // the clipping, hence an e2e check rather than a unit test.
  test('COMMS › APRS SDR picker drops its radio options into view', async ({ page }) => {
    await page.route('/api/sdr/radios', (route) => {
      void route.fulfill({ contentType: 'application/json', body: JSON.stringify(sdrRadios) })
    })
    await page.goto('/comms/')
    await waitForShellHydration(page)

    await page.getByRole('button', { name: /^settings$/i }).click()
    await page
      .locator(
        '#settings-sidebar .settings-nav-item:has(.settings-nav-item-label:text-is("COMMS"))',
      )
      .click()
    await expect(page.locator('#settings-section-heading')).toHaveText(/comms/i)
    await page.locator('.settings-nav').getByRole('link', { name: 'APRS' }).click()
    await expect(page.locator('#settings-section-heading')).toHaveText('COMMS › APRS')
    await openSettingsGroups(page)

    const trigger = page.getByRole('combobox', { name: 'APRS receive SDR' })
    await expect(trigger).toContainText(/not set/i)
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')

    const option = page.getByRole('listbox', { name: 'APRS receive SDR' }).getByRole('option', {
      name: /RTL-SDR v3/i,
    })
    // `toBeVisible` passes for an element clipped by an ancestor's overflow, so
    // check the option actually receives the pointer at its own centre.
    await expect(option).toBeVisible()
    const box = await option.boundingBox()
    expect(box).not.toBeNull()
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[role="option"]')?.textContent ?? '',
      [box!.x + box!.width / 2, box!.y + box!.height / 2],
    )
    expect(hit).toMatch(/RTL-SDR v3/i)
  })

  for (const [place, hasClipboard] of [
    ['a secure page', true],
    ['a page over plain http', false],
  ] as const) {
    test(`a mesh radio’s public key is copied whole from ${place}`, async ({ page, context }) => {
      const publicKey = '0123456789abcdef'.repeat(4)
      const radio = {
        publicKey,
        name: 'Base',
        transport: 'ble',
        connected: true,
        location: null,
        sharesLocation: false,
        lastConnectedAt: 1_798_000_000_000,
      }
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.route('**/api/comms/mesh/sending/radios', (route) =>
        route.fulfill({ json: { loginSet: false, signedIn: false, radios: [radio] } }),
      )
      if (!hasClipboard) {
        await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'clipboard'))
      }
      await page.goto('/settings/comms')
      await openSettingsGroups(page)
      await page.getByRole('button', { name: 'Edit Base' }).click()
      await expect(page.getByRole('group', { name: 'Public key' })).toHaveText(publicKey)
      await page.getByRole('button', { name: 'COPY PUBLIC KEY' }).click()
      await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
      // Pasted rather than read, as the page may have no clipboard to read.
      const search = page.getByPlaceholder('Search all settings')
      await search.focus()
      await page.keyboard.press('ControlOrMeta+V')
      await expect(search).toHaveValue(publicKey)
    })
  }

  for (const [device, width] of [
    ['a desktop', 1280],
    ['a phone', 375],
  ] as const) {
    test(`the switches of what MESHCORE draws start level with their titles on ${device}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/settings/comms')
      await openSettingsGroups(page)
      for (const [title, name] of [
        ['Mesh Links', 'Mesh links'],
        ['Mesh Uncertain Hops', 'Uncertain hops'],
      ] as const) {
        const toggle = (await page.getByRole('switch', { name, exact: true }).boundingBox())!
        const heading = (await page.getByText(title, { exact: true }).boundingBox())!
        expect(toggle.x, name).toBeCloseTo(heading.x, 0)
        expect(toggle.y, name).toBeGreaterThan(heading.y)
      }
    })

    test(`COMMS shows one page at a time on ${device}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/settings/comms')
      const cards = page.locator('#settings-panel .settings-group-card:visible')
      await expect(cards.locator('h3')).toHaveText([
        'COMPANION RADIO',
        'TRANSMIT',
        'CHANNELS & SCOPES',
        'MQTT BROKERS',
        'MAP & HISTORY',
      ])
      await openSettingsGroups(page)
      const mesh = await new AxeBuilder({ page }).include('#settings-panel').analyze()
      expect(mesh.violations).toEqual([])

      // By role, so a list hidden at this width doesn't count.
      await page.getByRole('link', { name: 'REPEATERS' }).click()
      await expect(page.locator('#settings-section-heading')).toHaveText('COMMS › REPEATERS')
      await expect(cards).toHaveCount(1)
      await expect(page.getByText('Update Repeater List')).toBeVisible()
      const repeaters = await new AxeBuilder({ page }).include('#settings-panel').analyze()
      expect(repeaters.violations).toEqual([])
    })
  }
})
