import type { Page } from '@playwright/test'
import {
  DEPLOYED_SECTIONS,
  installDefaultMocks,
} from '../../sentinel/frontend/vue/e2e/support/mockApi'
import commsRepeatersFixture from '../fixtures/comms-repeaters.json' with { type: 'json' }

export { openSettingsGroups } from '../../sentinel/frontend/vue/e2e/support/settingsGroups'
export { waitForShellHydration } from '../../sentinel/frontend/vue/e2e/support/hydrationGate'
export { clearPersistedState } from '../../sentinel/frontend/vue/e2e/support/seedStore'

/** Answers `path` with `body` as JSON. */
async function fulfillJson(page: Page, path: string, body: unknown): Promise<void> {
  await page.route(path, (route) => {
    void route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
  })
}

/**
 * The backend of the Comms app, as its browser specs see it: the platform's
 * stubs, with Comms as the only section beside the radio hub and the two SDR
 * Managers. The three fixture repeaters are listed, and no APRS SDR is chosen;
 * a spec changes that with `page.route()` after this.
 */
export async function installCommsAppMocks(page: Page): Promise<void> {
  await installDefaultMocks(page)

  // As the real backend lists this app: its section, then the radio services.
  await fulfillJson(page, '/api/app/sections', {
    sections: [
      { id: 'comms', kind: 'section', remoteEntry: '/remotes/comms/remoteEntry.js' },
      ...DEPLOYED_SECTIONS,
    ],
  })
  await fulfillJson(page, '/api/settings', { comms: { enabled: true }, app: {} })
  await fulfillJson(page, '/api/settings/comms', {})

  await fulfillJson(page, '**/api/comms/aprs/stations', {
    stations: [],
    objects: [],
    messages: [],
    kiss: null,
    receiverError: null,
  })
  await fulfillJson(page, '**/api/comms/repeaters', commsRepeatersFixture)
  // The editable JSON document behind Settings › COMMS › REPEATERS.
  await page.route('**/api/comms/repeaters/file', (route) => {
    if (route.request().method() !== 'GET') {
      void route.fulfill({ status: 204 })
      return
    }
    void route.fulfill({ json: { stations: commsRepeatersFixture.stations } })
  })
}
