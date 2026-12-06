# Plan

Work through the steps in order and tick items off as they are done. The earlier, longer plan (permissions, the pilot itself, the parked work) is in the git history, in commit `fc6071b`.

## The model

- **Resources** are made up of **sections**:
  - **Data sections** hold information fields and objects: an application's `input` and `output`, a table's `contains`
  - **Resource sections** (also called *resource containers*) hold other resources: an application's components (scripts) and endpoints, a database's tables
- **A section is identified by its resource and its name**: `{ resourceId, section }`. It is not stored on its own: data sections stay in the resource (`information.<section>`), and a child only stores its `parentId`
- **The type table** says which sections a type has. Each data section has a name and a role; each resource section has a name and the types it can hold. Two resource sections may later hold the same type; decide then how a child knows its section
- **The role table** (now `SLOTS`) says what a data section allows: whether it sends, receives or both, and which role it may receive from in the same resource (an `output` from the `input`)
- **A flow** is one field or object going from one data section to another. It shows both ends: `source: { resourceId, section }` and `target: { resourceId, section }`. A flow inside one resource is simply the same resource with two different sections
- **A connection** records that one resource depends on another. A flow between two resources goes through a connection between them, for now

## Step 1: Rename relations to flows

- [x] Rename "relation" to "flow" everywhere, without changing what it does: the models and collections, routes, services, stores, types and the words in the UI. The environments are cleaned, so no data has to move. The models are `FieldFlow` and `ObjectFlow` (collections `fieldflows` and `objectflows`), the routes are under `/informationFlows`

## Step 2: Sections in the type table

- [ ] Replace `slots` in the type table by data sections, each with a name and a role. `SLOTS` becomes the role table, and takes over `internalFlows` as "this role may receive from that role of the same resource"
- [ ] Replace `children` in the type table by resource sections, each with a name and the types it can hold. Which parents a type can be in is worked out from them, and `connectedThroughParent` and `flowFromParent` stay per type in a section. The details pages show a section per resource section (an application's Components), driven by the table

## Step 3: Flows show their sections

- [ ] The backend: a flow stores `source: { resourceId, section }` and `target: { resourceId, section }` instead of the resource ids and types. `connectionId` stays: required between two resources, empty inside one. Creating a flow checks the roles of the two sections in the role table. Removing information from a section removes the flows of that section, so the special case for flows inside a resource goes (`getSlotRelationFilter`). Remove the one-time migration scripts (`migrate:resources`, `migrate:connection-kinds`)
- [ ] The frontend: the flow store and types use the two ends. The input, output and contains sections (`slotInformation.service.ts`) read the section from the flow instead of working it out, and the canvas and the information chain take the resource from the ends

## Later: connections as dependencies

- [ ] Work out what it means that a connection records a dependency: does a flow between two resources keep its `connectionId`, or is it enough that the two resources are connected? And how do two tables in one database depend on each other (a view on a table)?
