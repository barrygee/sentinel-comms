import { test, expect } from '@playwright/test'
import {
  clearPersistedState,
  installCommsAppMocks,
  waitForShellHydration,
} from './support/commsApp'

/** What differs because Comms is the app's only section, with no SDR section beside it. */
test.describe('Comms as an app of its own', () => {
  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installCommsAppMocks(page)
  })

  test('opens on Comms under its own name, with no section links', async ({ page }) => {
    await page.goto('/')
    await waitForShellHydration(page)

    await expect(page).toHaveURL(/\/comms\/$/)
    await expect(page).toHaveTitle('SENTINEL COMMS')
    await expect(page.getByRole('region', { name: /comms domain map/i })).toBeAttached()
    await expect(page.getByRole('navigation', { name: /domains/i })).toHaveCount(0)
  })

  test('a repeater lists its frequencies as text, with nothing to tune or save', async ({
    page,
  }) => {
    await page.goto('/comms/')
    await waitForShellHydration(page)
    await page.locator('[data-tab="search"]').click()
    await page.getByRole('option', { name: /^Repeater GB3NR,/i }).click()

    // The frequencies reached the page, so the missing buttons are not down to missing data.
    const details = page.locator('.comms-repeater-details')
    await expect(details).toContainText(/output · nfm/i)
    await expect(details).toContainText(/145\.\d{4}/)
    await expect(details.locator('.tune-frequency-cell')).toHaveCount(0)
    await expect(details.getByRole('button', { name: /frequency manager/i })).toHaveCount(0)
  })
})
