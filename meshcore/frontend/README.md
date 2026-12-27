# @sentinel/meshcore

The MeshCore live map's UI ([ADR 0012](../../../docs/adr/0012-meshcore-mesh.md)): map layers, and the panel of traffic, messages and nodes under the map. It works with the backend package `sentinel_meshcore` (`../backend/`).

It depends only on Vue, Pinia, MapLibre and `@sentinel/ui`, never on Sentinel's shell, so it runs in two hosts:

- **Sentinel**, as the MESH layer of COMMS (`services/sections/comms/frontend`), with its API under `/api/comms/mesh`.
- **On its own**, in the standalone app (added in a later change), with its API under `/api/mesh`.

Every API call goes through `createMeshApi(baseUrl)` (`src/api/meshApi.ts`), so the host chooses the base URL. Colours come from CSS custom properties (`--mesh-*`) with fallbacks. Sentinel's COMMS section maps its theme tokens onto them, and the standalone app sets its own.

| Folder                       | Holds                                                                                                                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/api/`                   | The API client, its types, and the live stream (`openMeshLiveStream`)                                                                                                                                                         |
| `src/stores/`                | `useMeshStore`: the nodes, links and counts, and what the operator chose to see. `useMeshLogStore`: the packets, their filters, and the panel's open tab. `useMeshMessagesStore`: the conversations, drafts and unread counts |
| `src/composables/`           | `useMeshStatus` polls the sources' status, `useMeshFeed` keeps the store live, `useMeshPacketLog` and `useMeshMessages` fill the panel, `useMeshMapLayers` draws it all on the host's map                                     |
| `src/map/`                   | The map layers (nodes, links, live packets), their symbols and their colours                                                                                                                                                  |
| `src/panel/`                 | `MeshPanel`: the panel under the map, with its tabs, search, resizing and folding                                                                                                                                             |
| `src/log/`                   | The Traffic tab: packets with their paths, filters, details and Replay                                                                                                                                                        |
| `src/messages/`              | The Channels and Direct tabs: conversations, and writing in them                                                                                                                                                              |
| `src/nodes/`                 | The Nodes tab                                                                                                                                                                                                                 |
| `src/legend/`, `src/status/` | `MeshInformation`: what the symbols mean, and the mesh's figures                                                                                                                                                              |
| `src/radio/`                 | `MeshScopes`: the channels’ scopes, for the host’s settings page                                                                                                                                                              |

A host calls `useMeshFeed(api, active)` and `useMeshMapLayers({ visible, ground })`, passes each map style load to `onStyleLoaded`, and shows `MeshWorkspace` in an element that covers the map. That has the key to the symbols at the top left, `MeshPanel` along the bottom, up to three quarters of its height, and `MeshChat` down the right while it is open. Clicks between them reach the map. Its `cover` event says how much of the map's right and bottom edges is covered. `ground` is the kind of basemap on screen (`dark`, `bright`, `mint` or `night`): MapLibre can't read CSS variables, so the colours drawn on the map are in `src/map/meshPalette.ts`. A packet is drawn as a line in its kind's colour, and the traffic list adds a shape and words to that. Nodes are dots, coloured by role on the mint map and all alike on the others, and the node list gives each role in words.

`MeshPanel` is the map's text equivalent. Its filters also apply to the packets drawn on the map, by the same rules as `GET <base>/packets` (`src/log/packetFilter.ts` must stay in step with `packet_log.py`). Replay and "Show on map" reach the map through `useMeshStore().requestOnMap`. A host whose panels can cover its map passes `coveredEdges` to `useMeshMapLayers`, and can listen with `onMapRequest` to uncover it.
