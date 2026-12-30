import { describe, it, expect } from 'vitest'
import type { SettingControl } from '@sentinel/shell-api/types/settings'
import JsonDataControl from '@sentinel/shell-api/settings/JsonDataControl.vue'
import { getSettingItems, getSettingsSections } from '@sentinel/shell-api/shell/settingsRegistry'
import { registerCommsSettings } from './settings'
import AprsLabelFieldsControl from './settings/AprsLabelFieldsControl.vue'
import AprsSdrSourceControl from './settings/AprsSdrSourceControl.vue'
import CommsAprsChannelControl from './settings/CommsAprsChannelControl.vue'
import CommsAprsKissServerControl from './settings/CommsAprsKissServerControl.vue'
import CommsAprsRetentionControl from './settings/CommsAprsRetentionControl.vue'
import CommsMeshBrokersControl from './settings/CommsMeshBrokersControl.vue'
import CommsMeshCompanionControl from './settings/CommsMeshCompanionControl.vue'
import CommsMeshLinksControl from './settings/CommsMeshLinksControl.vue'
import CommsMeshNodesShownControl from './settings/CommsMeshNodesShownControl.vue'
import CommsMeshRetentionControl from './settings/CommsMeshRetentionControl.vue'
import CommsMeshScopesControl from './settings/CommsMeshScopesControl.vue'
import CommsMeshSendingControl from './settings/CommsMeshSendingControl.vue'
import CommsMeshTrafficControl from './settings/CommsMeshTrafficControl.vue'
import CommsMeshUncertainHopsControl from './settings/CommsMeshUncertainHopsControl.vue'
import CommsRepeatersUpdateControl from './settings/CommsRepeatersUpdateControl.vue'
import MeshLabelFieldsControl from './settings/MeshLabelFieldsControl.vue'
import RepeaterLabelFieldsControl from './settings/RepeaterLabelFieldsControl.vue'

registerCommsSettings()

/**
 * Comms's part of the Settings catalogue: which control edits each setting, with
 * which props and events, and its card layout. Pinned, so moving a setting
 * can't silently change how it is edited.
 */
const EXPECTED: Array<[id: string, control: SettingControl]> = [
  [
    'comms-mesh-companion',
    { component: CommsMeshCompanionControl, emits: ['stage'], layout: 'full' },
  ],
  ['comms-mesh-sending', { component: CommsMeshSendingControl, layout: 'full' }],
  ['comms-mesh-scopes', { component: CommsMeshScopesControl, layout: 'full' }],
  ['comms-mesh-brokers', { component: CommsMeshBrokersControl, emits: ['stage'], layout: 'full' }],
  ['comms-mesh-traffic', { component: CommsMeshTrafficControl, emits: ['stage'] }],
  [
    'comms-mesh-retention',
    { component: CommsMeshRetentionControl, inline: true, emits: ['stage', 'commit'] },
  ],
  [
    'comms-mesh-nodes-shown',
    { component: CommsMeshNodesShownControl, inline: true, emits: ['stage', 'commit'] },
  ],
  ['comms-mesh-links', { component: CommsMeshLinksControl, emits: ['stage'] }],
  ['comms-mesh-uncertain-hops', { component: CommsMeshUncertainHopsControl, emits: ['stage'] }],
  [
    'comms-mesh-label-fields',
    { component: MeshLabelFieldsControl, emits: ['stage'], layout: 'half' },
  ],
  ['comms-aprs-sdr-source', { component: AprsSdrSourceControl, emits: ['stage'] }],
  [
    'comms-aprs-channel',
    { component: CommsAprsChannelControl, inline: true, emits: ['stage', 'commit'] },
  ],
  ['comms-aprs-kiss-server', { component: CommsAprsKissServerControl, emits: ['stage', 'commit'] }],
  [
    'comms-aprs-retention',
    { component: CommsAprsRetentionControl, inline: true, emits: ['stage', 'commit'] },
  ],
  [
    'comms-aprs-label-fields',
    { component: AprsLabelFieldsControl, emits: ['stage'], layout: 'half' },
  ],
  [
    'comms-repeater-label-fields',
    { component: RepeaterLabelFieldsControl, emits: ['stage'], layout: 'half' },
  ],
  ['comms-repeaters-update', { component: CommsRepeatersUpdateControl }],
  [
    'comms-repeaters-file',
    {
      component: JsonDataControl,
      props: {
        getUrl: '/api/comms/repeaters/file',
        postUrl: '/api/comms/repeaters/file',
        filename: 'uk_repeaters.json',
      },
      emits: ['stage'],
      layout: 'full',
    },
  ],
]

describe('Comms settings catalogue', () => {
  it('adds the COMMS page to the Settings nav', () => {
    expect(getSettingsSections()).toContainEqual({
      key: 'comms',
      label: 'COMMS',
      order: 40,
      domain: true,
    })
  })

  it('lists every setting in order, with the control that edits it', () => {
    const commsItems = getSettingItems().filter((item) => item.section === 'comms')
    expect(commsItems.map((item) => [item.id, item.control])).toEqual(EXPECTED)
  })

  it('labels every item with the section’s nav label', () => {
    const commsItems = getSettingItems().filter((item) => item.section === 'comms')
    expect(new Set(commsItems.map((item) => item.sectionLabel))).toEqual(new Set(['COMMS']))
  })
})
