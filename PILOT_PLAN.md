# Plan

Work through the steps in order and tick items off as they are done. Finished steps are not repeated here; they are in the git history. The earlier, longer plan (permissions, the pilot itself, the parked work) is in commit `fc6071b`, and the steps up to and including how information is handled (step 8) end at commit `624569e`.

## The model

### Resources and sections

- **Resources** are made up of **sections**, as the type table says:
  - **Data sections** hold information: an application's `input` and `output`, a table's `contains`, an endpoint's `uses`, an external element's `provides` and `receives`
  - **Resource sections** hold other resources: an application's components (scripts) and endpoints, a database's tables, a file location's files
- **A section is identified by its resource and its name**: `{ resourceId, section }`. Data sections are stored in the resource (`information.<section>`); a child only stores its `parentId`
- **The role table** (`DATA_ROLES`) says what a data section allows: whether it sends or receives, what it receives from inside the resource (an `output` from the `input`) or from its parent (an endpoint from the application's `output`), and whether it holds information once (`oneEntryPerInformation`: a table or file)
- **Rules live in the type and role tables**, not in checks per type

### Information

- **A field is the identity of a piece of information**: `{ id, fieldName, source, sourceMethod }`. The `email` column in a table and `email` in a message built from it are the same field. Later: a type (integer, string, ...) and a repeated marker (a list)
- **An object groups fields and other objects**: `{ id, objectName, children: { kind, id }[] }`. Its definition is everything it has been given anywhere. It never contains itself, also not further down. There are no versions: a form that grows is the same object
- **A source is never set automatically**: people choose it on purpose
- **A data section holds entries**: `{ entryId, kind, informationId, parentEntryId }`. `parentEntryId` is the object entry it sits in, or null when it is loose. The same information can be in a section more than once, each time as its own entry (later: a warning about duplicates)
- **Putting something in an object entry adds it to the definition** of the object, and nowhere else. It can only be removed from the definition when no place (data section or api) has it in that object any more

### Flows

- **A flow connects an entry in one data section to an entry of the same field or object in another**: `{ kind, informationId, source: { resourceId, dataSection, entryId }, target: { ... }, connectionId }`. Fields and objects share one flow table. `connectionId` is null inside one resource (input to output) and between an application and its endpoints
- **Sending an object also sends what is in it**: a flow for the object and one for each part, as far as the connection lets it through. Parts can be left out when picking (`leaveOut`, only used while the flows are made). Sending it again sends only what is new
- **Sending a field only sends that field**: `name` from Form arrives loose, without a flow of Form
- **Removing an object also removes what is in it**, with the flows. An object whose flow is removed stays while something in it still arrives another way
- **A connection records that one resource depends on another.** A flow between two resources goes through one
- **Information without a flow can be linked again** from where it could come from (`flowRepair.service.ts`); nothing is linked by itself

### Apis

- **An api is what an application or external element publishes**, not a resource: in the information chain it is the arrow. It has its own list of entries (`information` on the api)
- **Adding an object copies what is in it at that moment**, without the parts that are left out. After that it only changes by hand: what the owner gets later is offered in the object, what the owner no longer has stays, with a warning
- **A flow through an api connection is only for what the api carries**, and sending an object through it only sends the parts the api carries. Removing something from the api removes those flows

### How problems are shown

One scheme everywhere, worked out in one place (`informationNotes.service.ts` for data sections), so the details and the canvas never disagree:
- **Red (error)**: broken. It does not get here the way it should (nothing brings it from its source, or an api that does not send it), or an api lists what its owner no longer has
- **Yellow (warning)**: worth a look. Nothing uses it, or it has no source
- **Grey italic**: only shown for context, e.g. what is already there in a picker
- A note on something in an object also shows on the object. Resources drawn as rows inside an application (scripts, endpoints) have no colour for now

### Where information is handled

Check all of these when changing how information works:
- Shared parts:
  - `InformationTree.vue`: every tree of information. `InformationTreePicker.vue`: every picker of existing information, with what it shows made by `informationPicking.service.ts`
  - `InformationRows.vue`: the tree of a data section, with removing, linking again, making something new in an object, and putting in or taking out. Used by the input, output, contains, uses and provides sections
  - `InformationEditor.vue`: a tree with a picker, for what goes through a connection (`ConnectedResourcesSection.vue` in `InformationFlowsSection.vue`) and what an object contains (`DataCatalogueCard.vue`)
  - `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue`)
  - `NewInformationRow.vue`: new information in a data section, an object, an external element or a definition
- Using the picker: `OutputSection.vue` (forwarding from the input), `UsesSection.vue` (an endpoint), `ExternalDetails.vue` (what an external element provides)
- Only showing: `EdgeConnectionsDetail.vue` (what goes through a connection, and on an api connection the rest of what the api carries, yellow)
- Elsewhere: `DataCatalogueCard.vue` (definition, deleting, source), `ApplicationNode.vue` with `NodeInformationItem.vue` (dragging on the canvas), the information chain (`informationChain.service.ts`) and the canvas search (`canvas.projection.ts`). Those two treat a table as holding an object when it has a column for each field of the object

## Step 9: Clean up the models

Small, and best done before passing information backwards, since that adds to how sources and entries are used. The environment is cleared afterwards.

- [x] Remove `models/information/resourceField.model.ts`: nothing uses it
- [x] Remove `entityType` from `ViewNode`: it is written when a resource is made, but never read, and its values are from before scripts, tables and endpoints were their own types (`'component'`)
- [x] Make the source of a field or object only `{ resourceId }`: `resourceType` can be looked up, and `componentId` is from before files were resources (a file is stored as its file location plus the file). Touches `informationSource.service.ts`, the source routes, the data catalogue, the information chain and the "Nothing brings it here" note
- [x] `Api.applicationId` is the owner, which can also be an external element: renamed to `ownerId` (and `getApplicationApis` to `getOwnerApis`), its type matches `required` (was `ObjectId | null`)
- Kept on purpose: `createdBy` on an environment and `addedBy` on a member are written but never read; they say who did it, which will be wanted for permissions

## Step 10: Passing information backwards

Now the input of App B can be filled in first, and only later it turns out that App A sends it. The field or object then has to be made again in the output of App A, which gives it another id, and linking again does not connect the two. Wanted: from App B, say that App A sends it. App A then gets the same field or object (an object with what is in it), with a flow to the entry App B already has.

- [ ] 1. Backend, one operation "comes from": given an entry that nothing brings yet (the target) and a data section of another resource (or the same resource) that can send to it, with the connection between them:
  - Check the roles and the connection like any flow (`checkFlowEnds`, `checkFlowConnection`)
  - Copy the entry, and for an object what is in it there, into the sending data section, with the same ids. Parts that already arrive at the target another way are left out. When the sender already has an entry of it that sends nowhere, use that one instead of making a new one
  - Make the flows from the new entries to the entries that are already there (a flow end can already name its `entryId`)
  - Sources are not touched: the warning moves to App A, so the chain can be filled in further backwards from there
- [ ] 2. In the details: on an entry with "Nothing brings it here" or "No source", a button "Comes from…" offering the places that could send it: resources connected into this one, the input of the same resource for an output, the application's output for an endpoint. It is the opposite of linking again, which offers places that already have it
- [ ] 3. In Receives from: the picker for what App A sends also offers what App B already has that nothing brings, in its own group
- [ ] 4. Tests on a throwaway database: a field, an object with an object in it, a part that already arrives, a sender that already has it, and an api connection
- Questions before building:
  - Through an api connection: should the information also be added to the api, or should it only be offered when the api already carries it?
  - Should it only be offered on entries that nothing brings, or also replace a flow that is there?

## Questions to the user (later)

Until these are built, the default is used without asking.

- [ ] Removing an object with fields or objects in it: ask whether what is in it is removed as well. Default: it is removed, with its flows
- [ ] Adding a field to an object that already flows on: ask whether it should go further down the chain. Default: it is only added at that place (and on an api only on the api)

## Later

- [ ] **Deleting**: write down what happens when each thing is removed (a resource with its children and flows, information from a data section or an api, a connection, an api). From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (MongoDB transactions need a replica set; otherwise a cleanup check)
- [ ] **Editing connections in the connection card again**: how it goes, the description, removing it or what goes through it. They were taken out for now. Also: adding to the api from an api connection
- [ ] **Picking existing information without a flow** in an input or in what a table or file contains: now only new information can be made there, which gives a new id. An external element can already pick existing information
- [ ] **Written by and Read by as `InformationFlowsSection`** (`FileDetails.vue`): make the section work for resources reached through their parent (a file through its file location, a table through its database). The verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table
- [ ] **A warning about duplicate information** in one data section
- [ ] **Tests** for the rules in the type tables: `canFlow`, `receivesFromParent`, the flow paths and the notes
- [ ] **A resource of more than one type**: something like SharePoint is an application, but also holds files or lists
- [ ] **Connections as dependencies**: does a flow between two resources keep its `connectionId`, or is it enough that they are connected? How do two tables in one database depend on each other (a view on a table)?
