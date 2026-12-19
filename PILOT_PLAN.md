# Plan

Work through the steps in order and tick items off as they are done. The earlier, longer plan (permissions, the pilot itself, the parked work) is in the git history, in commit `fc6071b`.

## The model

- **Resources** are made up of **sections**:
  - **Data sections** hold information fields and objects: an application's `input` and `output`, a table's `contains`
  - **Resource sections** (also called *resource containers*) hold other resources: an application's components (scripts) and endpoints, a database's tables
- **A section is identified by its resource and its name**: `{ resourceId, section }`. It is not stored on its own: data sections stay in the resource (`information.<section>`), and a child only stores its `parentId`
- **The type table** says which sections a type has. Each data section has a name and a role; each resource section has a name and the types it can hold. Two resource sections may later hold the same type; decide then how a child knows its section
- **The role table** (`DATA_ROLES`) says what a data section allows: whether it sends, receives or both, and which role it may receive from in the same resource (an `output` from the `input`)
- **A flow** is one field or object going from one data section to another. It shows both ends: `source: { resourceId, section }` and `target: { resourceId, section }`. A flow inside one resource is simply the same resource with two different sections
- **A connection** records that one resource depends on another. A flow between two resources goes through a connection between them, for now

## Step 1: Rename relations to flows

- [x] Rename "relation" to "flow" everywhere, without changing what it does: the models and collections, routes, services, stores, types and the words in the UI. The environments are cleaned, so no data has to move. The models are `FieldFlow` and `ObjectFlow` (collections `fieldflows` and `objectflows`), the routes are under `/informationFlows`

## Step 2: Sections in the type table

- [x] Call slots "data sections" in the code as well (`DataSection`, `getDataSection`, `dataSectionInformation.service.ts`)
- [x] Replace `slots` in the type table by data sections, each with a name and a role (and in the frontend a label: a table's `contains` is called Columns). `onlyFields` moved from the type to the data section: a table's `contains` only holds fields. `SLOTS` became the role table `DATA_ROLES`, and took over `internalFlows` as `receivesInsideFrom` (an `output` receives from the `input`); `getInternalFlows` works the flows out from it. What a data section allows is asked by type and name (`getDataSectionRule(type, dataSection)`), so it follows the role. Each details page names the sections it shows (`<InputSection>`, `<ResourceSection section="components">`); a section component knows its own data section
- [x] Replace `children` in the type table by resource sections, each with a name and the types it holds (and in the frontend a label and an empty text). Which parents a type can be in is worked out from them, and `connectedThroughParent` stays per type in a section. Flows from a parent came with the endpoints (step 4). `ResourceSection.vue` (was `ComponentsSection.vue`) shows one resource section, from the table: an application's Components, a file location's Files and a database's Tables (instead of its own list). The server has its section in the table, but no list on its page

## Step 3: Flows show their sections

- [x] The backend: a flow stores `source: { resourceId, dataSection }` and `target: { resourceId, dataSection }` instead of the resource ids and types. `connectionId` stays: required between two resources, empty inside one. Creating a flow checks the roles of the two sections in the role table. Removing information from a section removes the flows of that section, so the special case for flows inside a resource goes (`getDataSectionFlowFilter`). Remove the one-time migration scripts (`migrate:resources`, `migrate:connection-kinds`)
- [x] The frontend: the flow store and types use the two ends. The input, output and contains sections (`dataSectionInformation.service.ts`) read the section from the flow instead of working it out, and the canvas and the information chain take the resource from the ends
- [x] Removing a field or object from a data section removes every flow into and out of that section, without exceptions
- [x] Warnings: information in a data section warns only when no flow ends there. Without a source it says "No source"; with a source that is not this resource it says "Nothing brings it here"; in its source there is no warning. Sources are never assigned automatically: people choose them on purpose

## Step 4: Endpoints are resources

- [x] An endpoint (dashboard, map, download, report, screen, other) is a resource type: a child of an application only, in its `endpoints` resource section. Its kind is `endpointType`, like a file's `fileType`. The `Endpoint` model, its routes and store are gone; no data is moved, as the environments are cleaned
- [x] It has one data section, `uses`, with the role `uses`: it receives from its parent's `output` (`receivesFromParent`) and goes with its last flow. A flow from the parent into it has no connection (`connectionId` stays empty): being inside the application connects them. A type whose data sections neither send nor receive between resources is never the end of a connection
- [x] The endpoint has the component details (name, endpoint type, description) and a Uses section that picks from what the application outputs; on the canvas it is a row in the application node, under its own Endpoints title. Output that only goes to an endpoint is used, since that is a flow out of the output. In the information chain an endpoint is a step like a script or file

## Step 5: External elements are ordinary resources

- [x] Remove `externalSourceFlow.service.ts` and `keepExternalSourceFlowsInSync`: no flows are added automatically any more. People choose flows from what an external element provides, like from any other resource. Removing information from `provides` already removes its flows (step 3), and what `receives` holds already follows the flows to it (`followsFlows`)

## Step 6: An api says what goes through it

An api stays what an application or external element publishes, not a resource: in the information chain it is the arrow, not a box. It says itself which fields and objects it carries, taken from the owner's sending data sections (as now). Its connection is the way it goes, and the api is what may go that way:
- [x] A flow through an api connection is only for information the api carries (a field directly or inside a carried object). Two resources connected by several apis: the flow names the connection, so the api it goes through. The backend checks it when a flow is made, when it moves to another connection, and when a connection gets another api
- [x] Removing information from an api removes the flows that went through it for that information, like removing it from a data section
- [x] The api shows which of what it carries is not used: no flow goes through any of its connections for it. It is marked on the information of the api (dashed), on its page and on the edge
- [x] When choosing what goes from A to B, only what the apis between them carry is offered

## Step 7: Linking a chain again

- [x] Information without a flow can be linked again from where it could come from, without picking it again: inside the resource (an output from its input), from its parent (an endpoint from its application's output), or through a connection into it (only what the connection lets through: through an api what it carries). Only places that hold it now are offered: one is a button, several a choice. Nothing is linked by itself (`flowRepair.service.ts`). Removing information from a data section only removes the flows of that section, so one link repairs the gap and the chain after it is still there

## Later: deleting

- [ ] Write down what happens when each thing is removed: a resource (with its children and flows), information from a data section, information from an api, a connection, an api. From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (MongoDB transactions need a replica set; otherwise a cleanup check)

## Later: Written by and Read by as InformationFlowsSection

- [ ] Look at `FileDetails.vue`: its Written by and Read by are a read-only list of the other ends of its flows. Work out how `InformationFlowsSection` can be used there, so it works both for resources that connections end at (an application, a script) and for resources that are reached through their parent and have no connections of their own (a file through its file location, a table through its database). Points found so far: the verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table, and the handling of a table or file picked without information yet assumes it is the other end. A table would get the same sections

## Later: updating how information is handled

- [ ] Change how information fields and objects are handled (to be worked out). Information is added, picked and removed in many places, each with its own pickers; check all of them when changing it:
  - Shared editors:
    - `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue` and on an api connection in `EdgeConnectionsDetail.vue`)
    - `NewInformationRow.vue`: new information in a data section (in `InputSection.vue`, `OutputSection.vue`, `ContainsSection.vue`)
    - `InformationEditor.vue`: what goes through a connection (in `ConnectedResourcesSection.vue`, part of `InformationFlowsSection.vue`), and the fields of an object (in `DataCatalogueCard.vue`)
    - `InformationRows.vue`: the rows of a data section, with removing and linking again (in the input, output, contains and uses sections)
  - Pickers of their own:
    - `OutputSection.vue`: forwarding from the input
    - `UsesSection.vue`: what an endpoint uses from its application's output
    - `ExternalDetails.vue`: what an external element provides (inline, not a shared editor)
    - `EdgeConnectionsDetail.vue`: the chips of what goes through a connection
  - Elsewhere:
    - `DataCatalogueCard.vue`: the fields of an object, deleting information, its source
    - `ApplicationNode.vue`: dragging a field out of an object on the canvas

## Later: tests

- [ ] Tests for the rules in the type tables: `canFlow`, `receivesFromParent`, the flow paths and the warnings

## Later: a resource of more than one type

- [ ] Something like SharePoint is an application, but also holds files (or lists that are like tables). Work out whether a resource can have more than one type, or a type that combines the sections of both

## Later: connections as dependencies

- [ ] Work out what it means that a connection records a dependency: does a flow between two resources keep its `connectionId`, or is it enough that the two resources are connected? And how do two tables in one database depend on each other (a view on a table)?
