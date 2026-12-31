<template>
  <!-- With no APRS source set, the APRS layer gets the no-data card
       AIR and SEA use for the same state — but only while APRS is on show,
       and with the rails kept up: REPEATERS, the grid locator, range rings and
       location need no radio or internet, so the rest of COMMS stays usable and
       the operator can switch to it. Anything else is a banner over APRS. -->
  <!-- MESHCORE with no MeshCore source: the same card, rails kept up. -->
  <NoDataOverlay
    v-if="meshShown && meshSourceMissing"
    domain="comms"
    keep-map-chrome
    :title="NO_MESH_SOURCE_TITLE"
    :message="NO_MESH_SOURCE_MESSAGE"
    @open-settings="settingsStore.openPanel('comms', 'MESHCORE')"
  />
  <SettingsLinkedNoticeBanner
    v-else-if="meshShown && meshConfigMessage"
    class="comms-source-notice"
    :message="meshConfigMessage"
  />
  <NoDataOverlay
    v-else-if="aprsShown && receiverMissing"
    domain="comms"
    keep-map-chrome
    :title="NO_RECEIVER_TITLE"
    :message="NO_RECEIVER_MESSAGE"
    @open-settings="settingsStore.openPanel('comms', 'APRS')"
  />
  <SettingsLinkedNoticeBanner
    v-else-if="aprsShown && message"
    class="comms-source-notice"
    :message="message"
  />
</template>

<script setup lang="ts">
/**
 * Says why the Comms map's MESHCORE or APRS layer is empty or going stale, when the
 * reason is one the operator can act on. MESHCORE needs a MeshCore source (a
 * companion radio or an MQTT broker); until one is set, choosing MESHCORE shows the
 * no-source card, and a refused MeshCore configuration shows a banner. APRS comes from the designated SDR or a KISS
 * TNC; until one is chosen, choosing APRS shows the card AIR and SEA use for
 * the same state, with the rails left up. A chosen SDR that can't be started, or a
 * TNC that can't be reached, is a banner. Nothing shows unless `aprsShown`, so
 * REPEATERS (which needs no radio or internet) is never covered; a live source
 * needs no announcement.
 */
import { computed } from 'vue'
import NoDataOverlay from '@sentinel/ui/overlays/NoDataOverlay.vue'
import SettingsLinkedNoticeBanner from '@sentinel/shell-api/overlays/SettingsLinkedNoticeBanner.vue'
import { useSettingsStore } from '@sentinel/shell-api/stores/settings'
import { hasAprsSource } from './composables/aprsSource'
import type { MeshStatus } from '@sentinel/meshcore/api/meshTypes'
import type { AprsKissInfo } from './stores/comms'

const props = defineProps<{
  kiss?: AprsKissInfo | null
  /** Why the chosen APRS SDR couldn't be started, or null while nothing is wrong with it. */
  receiverError?: string | null
  /** Whether an APRS layer is on show; the notice is hidden otherwise. */
  aprsShown: boolean
  /** Whether MESHCORE is the layer on show; its notices are hidden otherwise. */
  meshShown?: boolean
  /** The MeshCore sources' status, or null before the first read. */
  meshStatus?: MeshStatus | null
}>()

const settingsStore = useSettingsStore()

/** The card's wording, matched by AIR's and SEA's missing-receiver cards. */
const NO_RECEIVER_TITLE = 'No SDR configured.'
/** MESHCORE's card: the MeshCore sources are a companion radio or brokers the operator adds. */
const NO_MESH_SOURCE_TITLE = 'No MeshCore source configured.'
const NO_MESH_SOURCE_MESSAGE =
  'Mesh traffic comes from your MeshCore companion radio or an MQTT broker you add. Set one under Settings › COMMS › MESHCORE to continue.'
const NO_RECEIVER_MESSAGE =
  'Stations come from an SDR Manager device tuned to APRS, or a KISS TNC. Choose one under Settings › COMMS › APRS to continue.'

/**
 * No SDR designated and no TNC set. Read from the settings so the card appears
 * (and clears) the moment a setting changes, not at the next stations poll.
 */
const receiverMissing = computed(() => !hasAprsSource())

/** No MeshCore source is set (and the settings themselves are fine). Unknown until the first read. */
const meshSourceMissing = computed(
  () => !!props.meshStatus && !props.meshStatus.configured && !props.meshStatus.configError,
)

/** Why the MeshCore settings were refused, as a banner, or null when they weren't. */
const meshConfigMessage = computed<string | null>(() => {
  const error = props.meshStatus?.configError
  return error
    ? `The MeshCore settings can't be used — ${error}. Check Settings › COMMS › MESHCORE.`
    : null
})

/** The chosen APRS SDR couldn't be started, or null when it could. The backend keeps trying. */
const receiverMessage = computed<string | null>(() =>
  props.receiverError
    ? `${props.receiverError}. Check it in Settings › SDR. Comms tries again every minute; stations shown may be stale.`
    : null,
)

/** What to say about the KISS TNC connection, or null when there is nothing to. */
const kissMessage = computed<string | null>(() => {
  const kiss = props.kiss
  if (kiss?.status === 'invalid-config') {
    return `The KISS TNC address can't be used${kiss.error ? ` — ${kiss.error}` : ''}. Check Settings › COMMS › APRS.`
  }
  if (kiss?.status === 'reconnecting') {
    return `Can't reach the KISS TNC${kiss.server ? ` at ${kiss.server}` : ''}${kiss.error ? ` — ${kiss.error}` : ''}. Retrying.`
  }
  return null
})

/** The APRS banner. The SDR and the TNC are separate sources, so both can need saying at once. */
const message = computed<string | null>(
  () => [receiverMessage.value, kissMessage.value].filter(Boolean).join(' ') || null,
)
</script>
