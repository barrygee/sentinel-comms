import type {
  MeshLink,
  MeshMessage,
  MeshNode,
  MeshHearing,
  MeshPacket,
  MeshPacketDetail,
  MeshPacketPage,
  MeshRadio,
  MeshRoute,
  MeshRouteStop,
  MeshSending,
  MeshSourceStatus,
} from '../api/meshTypes'

/** A fixed moment (Unix ms) the fixtures below are heard at. */
export const HEARD_AT = 1_800_000_000_000

/** Test data for the mesh specs: valid API shapes, each field open to change. */
export function meshNode(publicKey: string, fields: Partial<MeshNode> = {}): MeshNode {
  return {
    publicKey,
    name: `Node ${publicKey}`,
    role: 'repeater',
    latitude: 51,
    longitude: -1,
    firstHeardAt: HEARD_AT,
    lastHeardAt: HEARD_AT,
    lastActiveAt: HEARD_AT,
    ...fields,
  }
}

export function meshLink(
  fromPublicKey: string,
  toPublicKey: string,
  packetCount: number,
): MeshLink {
  return {
    fromPublicKey,
    toPublicKey,
    packetCount,
    firstHeardAt: HEARD_AT,
    lastHeardAt: HEARD_AT,
  }
}

/** A stop at `place` ([longitude, latitude]), or at one nobody knows. */
export function routeStop(
  publicKey: string | null,
  place: [longitude: number, latitude: number] | null,
  fields: Partial<MeshRouteStop> = {},
): MeshRouteStop {
  return {
    kind: 'hop',
    namedAs: publicKey ?? 'ff',
    publicKey,
    name: null,
    longitude: place?.[0] ?? null,
    latitude: place?.[1] ?? null,
    ambiguous: false,
    candidates: [],
    ...fields,
  }
}

export function travelled(...stops: MeshRouteStop[]): MeshRoute {
  return { meaning: 'travelled', stops }
}

export function ahead(...stops: MeshRouteStop[]): MeshRoute {
  return { meaning: 'ahead', stops }
}

/** One hearing, at `receivedAt`, of the packet `hash`. */
export function meshPacket(
  hash: string,
  {
    route = travelled(),
    receivedAt = HEARD_AT,
    ...fields
  }: Partial<MeshPacket> & { route?: MeshRoute; receivedAt?: number } = {},
): MeshPacket {
  return {
    hash,
    type: 'advert',
    channelName: null,
    message: null,
    observationCount: 1,
    firstHeardAt: receivedAt,
    lastHeardAt: receivedAt,
    sender: null,
    destination: null,
    hearing: {
      sourceId: 'mqtt:lan',
      observer: routeStop('observer', null, { kind: 'observer' }),
      routeType: 'flood',
      path: [],
      snr: null,
      rssi: null,
      receivedAt,
      rawHex: '',
      route,
    },
    ...fields,
  }
}

/** One page of the log, the last unless there is a time to go on looking back from. */
export function meshPacketPage(
  packets: MeshPacket[] = [],
  nextUntil: number | null = null,
): MeshPacketPage {
  return { packets, hasMore: nextUntil !== null, nextUntil }
}

/** One observer's hearing of a packet. */
export function meshHearing(fields: Partial<MeshHearing> = {}): MeshHearing {
  return { ...meshPacket('any').hearing, ...fields }
}

/** Everything known about the packet `hash`. */
export function meshPacketDetail(
  hash: string,
  fields: Partial<MeshPacketDetail> = {},
): MeshPacketDetail {
  const { sender: _sender, destination: _destination, hearing, ...facts } = meshPacket(hash)
  return { ...facts, details: {}, hearings: [hearing], ...fields }
}

export function meshSource(fields: Partial<MeshSourceStatus> = {}): MeshSourceStatus {
  return {
    id: 'mqtt:lan',
    kind: 'mqtt',
    label: 'Shed',
    state: 'live',
    error: null,
    packets: 0,
    lastPacketAt: null,
    nextAttemptAt: null,
    passwordSet: false,
    condition: null,
    ...fields,
  }
}

/** A radio of the operator's own, connected now. */
export function meshRadio(publicKey: string, fields: Partial<MeshRadio> = {}): MeshRadio {
  return {
    publicKey,
    name: `Radio ${publicKey}`,
    transport: 'ble',
    connected: true,
    location: null,
    sharesLocation: false,
    lastConnectedAt: HEARD_AT,
    ...fields,
  }
}

/** A message that came in on #test, unless `fields` say otherwise. */
export function meshMessage(id: number, fields: Partial<MeshMessage> = {}): MeshMessage {
  return {
    id,
    direction: 'in',
    status: 'received',
    packetHash: null,
    channelName: '#test',
    peerPublicKey: null,
    senderName: 'Bob',
    text: `message ${id}`,
    senderTimestamp: HEARD_AT / 1000,
    recordedAt: HEARD_AT + id,
    passedOn: false,
    ...fields,
  }
}

/** The whole public key of the contact Alice. */
export const ALICE_KEY = 'a1'.repeat(32)

/** Sending is on for this browser, by a radio with one channel and one contact. */
export function meshSending(fields: Partial<MeshSending> = {}): MeshSending {
  return {
    loginSet: true,
    signedIn: true,
    scopes: ['northeast', 'yorkshire'],
    contactNames: {},
    radio: {
      name: 'Base',
      channels: [{ index: 1, name: '#test', scope: '' }],
      contacts: [{ publicKey: ALICE_KEY, name: 'Alice' }],
      channelTextBytes: 20,
      directTextBytes: 30,
      defaultScope: '',
    },
    ...fields,
  }
}
