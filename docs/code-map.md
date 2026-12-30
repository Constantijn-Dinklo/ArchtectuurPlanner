# Code map

Where to look, and what else to check, when a change touches more than one place. It only lists what is hard to find by searching. When you move or rename something listed here, update this file in the same change.

## Backend: which service owns what

Routes check the request and call a service. In `backend/src/services/`:

- `resource.service.ts`: resources and the entries in their data sections
- `resourceObject.service.ts`: the definitions of objects
- `informationFlow.service.ts`: the only place that makes flows; also sending, linking again, "comes from" and removing one connection or all of them
- `connection.service.ts`: the only place that reads and writes connections
- `api.service.ts`: what an api carries

## When you change a type or role table

The backend and frontend each have one: `backend/src/types/resource.type.ts` and `connection.type.ts`, `frontend/src/types/resource.type.ts` and `connection.types.ts`. Change a rule in both: nothing checks that they are equal.

## When you change how information works

Problems:
- `informationProblems.service.ts` finds the problems and sets the severity; the kinds are in `informationProblem.types.ts`
- `informationChain.service.ts` finds the problems that only a whole route has, and takes their severity from `getSeverity`

Shared parts in the details:
- `InformationTree.vue`: every tree of information
- `InformationTreePicker.vue`: every picker of existing information; what it shows comes from `informationPicking.service.ts`
- `InformationRows.vue`: the tree of a data section (input, output, contains, uses, receives, provides), with removing, linking again and moving in and out of objects
- `InformationEditor.vue`: a tree with a picker, for what goes through a connection (`ConnectedResourcesSection.vue` in `InformationFlowsSection.vue`) and the definition of an object (`DataCatalogueCard.vue`)
- `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue`)
- `NewInformationRow.vue`: making new information
- `flowRepair.service.ts`: where an entry that nothing brings can come from

Views that use pickers or show information in their own way:
- Pickers: `OutputSection.vue`, `UsesSection.vue`, `ExternalDetails.vue`
- An arrow: `EdgeConnectionsDetail.vue`, `ConnectionEdge.vue`, `ConnectionProblems.vue`
- Connections: `ConnectionsDetail.vue`, `ConnectionTable.vue`, `ViaConnection.vue`
- The canvas: `ApplicationNode.vue`, `ExternalNode.vue` and `ComponentRows.vue`, with `NodeInformationItem.vue`; dragging is in `informationDrag.service.ts`
- The sidebar: `ApplicationBar.vue` (apis that no connection uses)

The rule for when a table holds an object is in two places: the canvas search (`canvas.projection.ts`) and the information chain (`informationChain.service.ts`).
