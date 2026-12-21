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
- [x] A flow through an api connection is only for information the api carries (a field directly, or in an object the parts of it the api carries). Two resources connected by several apis: the flow names the connection, so the api it goes through. The backend checks it when a flow is made, when it moves to another connection, and when a connection gets another api
- [x] Removing information from an api removes the flows that went through it for that information, like removing it from a data section
- [x] The api shows which of what it carries is not used: no flow goes through any of its connections for it. It is marked on the information of the api (dashed), on its page and on the edge
- [x] When choosing what goes from A to B, only what the apis between them carry is offered

## Step 7: Linking a chain again

- [x] Information without a flow can be linked again from where it could come from, without picking it again: inside the resource (an output from its input), from its parent (an endpoint from its application's output), or through a connection into it (only what the connection lets through: through an api what it carries). Only places that hold it now are offered: one is a button, several a choice. Nothing is linked by itself (`flowRepair.service.ts`). Removing information from a data section only removes the flows of that section, so one link repairs the gap and the chain after it is still there

## Later: deleting

- [ ] Write down what happens when each thing is removed: a resource (with its children and flows), information from a data section, information from an api, a connection, an api. From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (MongoDB transactions need a replica set; otherwise a cleanup check)

## Later: Written by and Read by as InformationFlowsSection

- [ ] Look at `FileDetails.vue`: its Written by and Read by are a read-only list of the other ends of its flows. Work out how `InformationFlowsSection` can be used there, so it works both for resources that connections end at (an application, a script) and for resources that are reached through their parent and have no connections of their own (a file through its file location, a table through its database). Points found so far: the verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table, and the handling of a table or file picked without information yet assumes it is the other end. A table would get the same sections

## Step 8: Updating how information is handled

The design (agreed 2026-12-20), built in these steps. There is no migration: the environment is cleared before a step that changes how something is stored (1 to 4).

- [x] 1. One flow table: `FieldFlow` and `ObjectFlow` are one `InformationFlow` with a `kind` and an `informationId`. Everything works as before
- [x] 2. Entries: a data section holds entries instead of `fieldIds` and `objectIds`, and a flow end points to an entry. The chain and linking again follow the entries. The same information can be in a data section more than once:
  - Two resources that send the same field to one input each give it an entry; the details say where each came from. A table or file keeps one (`oneEntryPerInformation` in `DATA_ROLES`)
  - A new flow first uses an entry that nothing brings yet
  - The canvas still shows information once per data section, and the connection card groups its flows per field or object
  - What an api carries is only changed on the api itself. When the output of its application no longer has something, it stays on the api with a warning that nothing brings it there
- [x] 3. Objects in objects: `children` of an object, entries in an object entry, the rules for sending, removing and adding, and the check that an object never contains itself. Decided while building:
  - Sending an object again sends only what is new in it; the picker then says "(send what is new in it)"
  - An entry can be put in an object of the same data section, or taken out of it, in the details and by dragging on the canvas. Its flows stay with it, and places further on stay as they are
  - On the canvas, information can only be dragged within one resource: into or out of an object, or from the input to the output. Dragging it out of the node removes it from the object at that place
  - Putting an existing object somewhere without a flow (what an external element provides, or choosing a source) puts everything in its definition there
  - Linking an object again brings everything the object holds at the source
  - An object whose flow is removed stays while something in it still arrives another way
- [x] 4. Apis: an api has its own list of what it carries, as entries like those of a data section (`information` on the api), instead of pointing to the output of its application:
  - Adding an object copies what is in it in the output at that moment. Parts can be left out, so an api can offer only a part of Form
  - After that it only changes by hand. What the output gets later is offered in the object ("+ approval"); what the output no longer has stays, with a warning that nothing brings it there
  - Sending an object through the api only sends the parts of it the api carries
  - Removing something from the api removes the flows that went through it for that. The same field on its own and in an object are two things: one can go without the other
  - An api that carries something in an object counts as a place that has it: it cannot be removed from the definition of the object while the api still carries it there
- [x] 5. The tree: one collapsible tree to show information (`InformationTree.vue`) and one to pick it (`InformationTreePicker.vue`), instead of the separate pickers listed below:
  - The picker is a dropdown with the source as a tree, with checkboxes and a search box; several things can be picked at once
  - Each checkbox counts on its own: ticking an object ticks everything in it, and unticking a part then leaves that part out of the object. Ticking a part of an object that is not ticked sends that part on its own
  - What is already there is ticked and greyed. What is new in it can be ticked, and goes in there
  - The backend can leave parts of an object behind: `leaveOut` on a flow (entries), on an api (entries of its owner), and when putting an existing object somewhere (paths of ids in its definition)
  - "+ Put in" (moving an entry into an object of the same data section) stays a dropdown: it moves, it does not pick new information

### The model

- **A field is the identity of a piece of information**, as it is now: `{ id, fieldName, source, sourceMethod }`. The `email` column in a table and `email` in a message built from it are the same field, so its lineage goes on whatever it is packed in. Later: a type (integer, string, boolean, ...) and a repeated marker (a list).
- **An object groups fields and other objects**: `{ id, objectName, children: { kind: 'field' | 'object', id }[] }`. Its definition is everything it has been given anywhere, and can be empty while its contents are not known yet. An object never contains itself, also not further down. There are no versions: a form that grows is the same object. It has no source for now; that will likely come back.
- **A data section holds entries, of fields and of objects**: `{ entryId, kind: 'field' | 'object', informationId, parentEntryId }`. `parentEntryId` is the object entry it sits in, in the same data section, or null when it is loose (a table column). An object entry without children is an empty object. The same field or object can be in a section more than once, each time as its own entry; that is not forbidden, but later gets a warning about duplicate information.
- **Putting something in an object entry adds it to the definition** of the object when it is not in there yet. Nothing is added to the other places the object is. Something can only be removed from the definition when no place has it in that object any more; otherwise the message names those places. How a definition is shown is worked out later, with the data catalogue.

### Flows

- **A flow always goes from one data section to another**, and connects an entry there to an entry of the same field or object here: `{ kind, informationId, source: { resourceId, dataSection, entryId }, target: { resourceId, dataSection, entryId }, connectionId }`. `connectionId` is null for a flow inside one resource (input to output).
- **Fields and objects share one flow table**, with an index on `informationId`. The route of an object is every flow with its id, whatever is in it; the lineage of a field is the same query with the id of the field. `FieldFlow` and `ObjectFlow` become this one model.
- **Sending an object also sends what is in it**: a flow for the object, and one for each field and object in it. An empty object only has its own flow.
- **Sending a field only sends that field.** It is decoupled from its object: `name` in Form in App A output arrives loose in App B input. Only `name` flows; no flow of Form is made.
- **Removing an object also removes what is in it**: from a data section, its entry and the entries in it, with their flows; from a connection, its flow and the flows of what is in it. (Default for now, see the questions to the user.)
- **Adding a field to an object only adds it at that place**, also when the object already flows on from there. (Default for now, see the questions to the user.)

### Example 1: a field from App A output to App B input to App B output

| Data section | Entries |
|---|---|
| App A output | `a1` email |
| App B input | `b1` email |
| App B output | `b2` email |

| Flow of | From | To | Connection |
|---|---|---|---|
| email | App A output, `a1` | App B input, `b1` | A → B |
| email | App B input, `b1` | App B output, `b2` | none |

### Example 2: an object from App A output to App B input to App B output

Form holds `name` and `email`.

| Data section | Entries |
|---|---|
| App A output | `a1` Form, with `a2` name and `a3` email in it |
| App B input | `b1` Form, with `b2` name and `b3` email in it |
| App B output | `b4` Form, with `b5` name and `b6` email in it |

| Flow of | From | To | Connection |
|---|---|---|---|
| Form | App A output, `a1` | App B input, `b1` | A → B |
| name | App A output, `a2` | App B input, `b2` | A → B |
| email | App A output, `a3` | App B input, `b3` | A → B |
| Form | App B input, `b1` | App B output, `b4` | none |
| name | App B input, `b2` | App B output, `b5` | none |
| email | App B input, `b3` | App B output, `b6` | none |

The user sends Form once; the flows of what is in it are made with it. The route of Form is its own two flows. If Form were empty, those two flows would be the only ones, and the route would be the same.

### Example 3: an object that gets a field in App B output, on its way to App C input

Form holds `name` and `email`. App B adds `approval`, and is its source.

| Data section | Entries |
|---|---|
| App A output | `a1` Form, with `a2` name and `a3` email in it |
| App B input | `b1` Form, with `b2` name and `b3` email in it |
| App B output | `b4` Form, with `b5` name, `b6` email and `b7` approval in it |
| App C input | `c1` Form, with `c2` name, `c3` email and `c4` approval in it |

The flows from App A output to App B output are those of example 2. Then:

| Flow of | From | To | Connection |
|---|---|---|---|
| Form | App B output, `b4` | App C input, `c1` | B → C |
| name | App B output, `b5` | App C input, `c2` | B → C |
| email | App B output, `b6` | App C input, `c3` | B → C |
| approval | App B output, `b7` | App C input, `c4` | B → C |

- Adding `approval` to Form in App B output also adds it to the definition of Form. App A output and App B input stay as they are.
- Here `approval` was in Form before Form was sent to App C. Had Form already flowed to App C, `approval` would only be in App B output, until the user sends it on.
- No flow arrives at `b7`: the lineage of `approval` starts there. App B is its source, so there is no warning.
- The route of Form is one line from App A output to App C input, and it is the same Form all the way.

### Open points

- Choosing where a field lands: when Form is already in App C input and `approval` is sent there on its own later, it arrives loose, next to Form. It can then be put in Form by hand. Still to decide: whether the picker should offer that choice when sending

### Questions to the user (later)

Until these are built, the default is used without asking.

- [ ] Removing an object with fields or objects in it: ask whether what is in it is removed as well. Default: it is removed, with its flows
- [ ] Adding a field to an object that already flows on: ask whether the field should cascade further down the chain. Default: it is only added at that place

### Where information is handled now

- [ ] Change how information fields and objects are handled, as above. Information is added, picked and removed in many places, each with its own pickers; check all of them when changing it:
  - Shared editors:
    - `InformationTree.vue`: every tree of information, and `InformationTreePicker.vue`: every picker of existing information (`informationPicking.service.ts` makes what it shows)
    - `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue`)
    - `NewInformationRow.vue`: new information in a data section, an object, an external element or a definition
    - `InformationEditor.vue`: a tree with a picker, for what goes through a connection (in `ConnectedResourcesSection.vue`, part of `InformationFlowsSection.vue`) and what an object contains (in `DataCatalogueCard.vue`)
    - `InformationRows.vue`: the tree of a data section, with removing, linking again, adding to an object, and putting in or taking out (in the input, output, contains, uses and provides sections)
  - Using the picker:
    - `OutputSection.vue`: forwarding from the input
    - `UsesSection.vue`: what an endpoint uses from its application's output
    - `ExternalDetails.vue`: what an external element provides, from every object and field
    - `EdgeConnectionsDetail.vue`: the tree of what goes through a connection, and on an api connection everything the api carries
  - Elsewhere:
    - `DataCatalogueCard.vue`: what an object contains, deleting information, its source
    - `ApplicationNode.vue`, with `NodeInformationItem.vue`: dragging fields and objects on the canvas

## Later: passing information backwards

- [ ] Allow information to be passed backwards, from the resource that receives it to the one that sends it. Now: the input of App B is filled in first, and only later it turns out that App A sends it. The field or object has to be made again in the output of App A, which gives it another id. When it is then sent on to App B, it arrives next to the one that was already there, and linking again does not offer to connect the two, as it only looks for the same id. Wanted: choose from App B that App A sends it, so App A gets the same field or object in its output (an object with what is in it), with a flow to the entry App B already has

## Later: tests

- [ ] Tests for the rules in the type tables: `canFlow`, `receivesFromParent`, the flow paths and the warnings

## Later: a resource of more than one type

- [ ] Something like SharePoint is an application, but also holds files (or lists that are like tables). Work out whether a resource can have more than one type, or a type that combines the sections of both

## Later: connections as dependencies

- [ ] Work out what it means that a connection records a dependency: does a flow between two resources keep its `connectionId`, or is it enough that the two resources are connected? And how do two tables in one database depend on each other (a view on a table)?
